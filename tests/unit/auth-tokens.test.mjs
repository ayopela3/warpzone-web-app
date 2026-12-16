/**
 * Unit tests for the one-time link tokens behind password reset and email
 * change: hashing, expiry and single use.
 *
 * The database tests run the real migration against node:sqlite through a
 * small adapter shaped like the slice of D1 the helpers use, so the SQL that
 * enforces expiry and single use is what is under test — not a mock of it.
 *
 * Run: node --test tests/unit/auth-tokens.test.mjs
 */
import test from "node:test"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"

import {
  AUTH_TOKEN_TTL_MS,
  consumeAuthToken,
  generateToken,
  hashToken,
  isTokenUsable,
  isWellFormedToken,
  issueAuthToken,
  retireAuthTokens,
  tokenExpiry,
} from "../../src/lib/auth-tokens.ts"

const MIGRATION = readFileSync(
  new URL("../../prisma/migrations/20261216_auth_tokens/migration.sql", import.meta.url),
  "utf8",
)

/** A fresh in-memory database with users + auth_tokens, behind a D1-like API. */
function makeDb() {
  const sqlite = new DatabaseSync(":memory:")
  sqlite.exec("PRAGMA foreign_keys = ON")
  sqlite.exec("CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL)")
  sqlite.exec(MIGRATION)
  sqlite.prepare("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)").run("user-1", "user@gmail.com", "x")
  sqlite.prepare("INSERT INTO users (id, email, password_hash) VALUES (?, ?, ?)").run("user-2", "other@gmail.com", "x")

  const db = {
    prepare(sql) {
      let params = []
      const statement = {
        bind(...values) {
          params = values
          return statement
        },
        async first() {
          return sqlite.prepare(sql).get(...params) ?? null
        },
        async run() {
          const result = sqlite.prepare(sql).run(...params)
          return { meta: { changes: Number(result.changes) } }
        },
      }
      return statement
    },
  }
  return { db, sqlite }
}

const T0 = new Date("2026-12-16T05:00:00.000Z")
const minutes = (n) => new Date(T0.getTime() + n * 60 * 1000)

// ---------------------------------------------------------------------------
// Token shape and hashing
// ---------------------------------------------------------------------------

test("generateToken produces 43-char base64url tokens that are well formed", () => {
  const token = generateToken()
  assert.equal(token.length, 43)
  assert.match(token, /^[A-Za-z0-9_-]+$/)
  assert.ok(isWellFormedToken(token))
})

test("generateToken does not repeat", () => {
  const seen = new Set(Array.from({ length: 500 }, generateToken))
  assert.equal(seen.size, 500)
})

test("isWellFormedToken rejects anything else", () => {
  for (const bad of [undefined, null, 42, "", "short", "a".repeat(42), "a".repeat(44), `${"a".repeat(42)}=`, `${"a".repeat(42)}/`]) {
    assert.equal(isWellFormedToken(bad), false, `accepted ${String(bad)}`)
  }
})

test("hashToken is a stable lowercase SHA-256 hex digest", async () => {
  // SHA-256("abc"), the FIPS 180-2 test vector.
  assert.equal(await hashToken("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
  const token = generateToken()
  assert.equal(await hashToken(token), await hashToken(token))
  assert.match(await hashToken(token), /^[0-9a-f]{64}$/)
})

test("different tokens hash differently", async () => {
  assert.notEqual(await hashToken(generateToken()), await hashToken(generateToken()))
})

test("only the hash is stored, never the raw token", async () => {
  const { db, sqlite } = makeDb()
  const token = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  const row = sqlite.prepare("SELECT * FROM auth_tokens").get()
  assert.equal(row.token_hash, await hashToken(token))
  assert.ok(!Object.values(row).includes(token))
})

// ---------------------------------------------------------------------------
// Expiry
// ---------------------------------------------------------------------------

test("tokens expire one hour after issue", () => {
  assert.equal(AUTH_TOKEN_TTL_MS, 60 * 60 * 1000)
  assert.equal(tokenExpiry(T0), "2026-12-16T06:00:00.000Z")
})

test("isTokenUsable applies expiry and use", () => {
  const row = { expires_at: tokenExpiry(T0), used_at: null }
  assert.equal(isTokenUsable(row, minutes(59)), true)
  assert.equal(isTokenUsable(row, minutes(60)), false)
  assert.equal(isTokenUsable(row, minutes(61)), false)
  assert.equal(isTokenUsable({ ...row, used_at: minutes(1).toISOString() }, minutes(2)), false)
})

test("a token works just before expiry", async () => {
  const { db } = makeDb()
  const token = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  assert.deepEqual(await consumeAuthToken(db, token, "password_reset", minutes(59)), {
    userId: "user-1",
    newEmail: null,
  })
})

test("a token is refused at and after expiry", async () => {
  const { db } = makeDb()
  const token = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  assert.equal(await consumeAuthToken(db, token, "password_reset", minutes(60)), null)
  assert.equal(await consumeAuthToken(db, token, "password_reset", minutes(120)), null)
})

// ---------------------------------------------------------------------------
// Single use
// ---------------------------------------------------------------------------

test("a token works exactly once", async () => {
  const { db, sqlite } = makeDb()
  const token = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  assert.ok(await consumeAuthToken(db, token, "password_reset", minutes(1)))
  assert.equal(await consumeAuthToken(db, token, "password_reset", minutes(2)), null)
  const row = sqlite.prepare("SELECT used_at FROM auth_tokens").get()
  assert.equal(row.used_at, minutes(1).toISOString())
})

test("two racing consumers: exactly one wins", async () => {
  const { db } = makeDb()
  const token = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  const results = await Promise.all([
    consumeAuthToken(db, token, "password_reset", minutes(1)),
    consumeAuthToken(db, token, "password_reset", minutes(1)),
  ])
  assert.equal(results.filter(Boolean).length, 1)
})

test("issuing a new token retires the previous unused one", async () => {
  const { db } = makeDb()
  const first = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  const second = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: minutes(5) })
  assert.equal(await consumeAuthToken(db, first, "password_reset", minutes(6)), null)
  assert.ok(await consumeAuthToken(db, second, "password_reset", minutes(6)))
})

test("issuing does not retire another user's or another purpose's tokens", async () => {
  const { db } = makeDb()
  const otherUser = await issueAuthToken(db, { userId: "user-2", purpose: "password_reset", now: T0 })
  const change = await issueAuthToken(db, {
    userId: "user-1",
    purpose: "email_change",
    newEmail: "new@gmail.com",
    now: T0,
  })
  await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: minutes(1) })
  assert.deepEqual(await consumeAuthToken(db, otherUser, "password_reset", minutes(2)), {
    userId: "user-2",
    newEmail: null,
  })
  assert.deepEqual(await consumeAuthToken(db, change, "email_change", minutes(2)), {
    userId: "user-1",
    newEmail: "new@gmail.com",
  })
})

test("retireAuthTokens kills outstanding links", async () => {
  const { db } = makeDb()
  const token = await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  await retireAuthTokens(db, "user-1", "password_reset", minutes(1))
  assert.equal(await consumeAuthToken(db, token, "password_reset", minutes(2)), null)
})

test("a token only works for its own purpose", async () => {
  const { db } = makeDb()
  const token = await issueAuthToken(db, {
    userId: "user-1",
    purpose: "email_change",
    newEmail: "new@gmail.com",
    now: T0,
  })
  assert.equal(await consumeAuthToken(db, token, "password_reset", minutes(1)), null)
  // The wrong-purpose attempt must not have spent it.
  assert.ok(await consumeAuthToken(db, token, "email_change", minutes(1)))
})

test("unknown and malformed tokens are refused", async () => {
  const { db } = makeDb()
  await issueAuthToken(db, { userId: "user-1", purpose: "password_reset", now: T0 })
  assert.equal(await consumeAuthToken(db, generateToken(), "password_reset", minutes(1)), null)
  assert.equal(await consumeAuthToken(db, "", "password_reset", minutes(1)), null)
  assert.equal(await consumeAuthToken(db, undefined, "password_reset", minutes(1)), null)
  assert.equal(await consumeAuthToken(db, { token: "x" }, "password_reset", minutes(1)), null)
})

test("the purpose column rejects unknown purposes", () => {
  const { sqlite } = makeDb()
  assert.throws(() =>
    sqlite
      .prepare("INSERT INTO auth_tokens (id, user_id, token_hash, purpose, expires_at) VALUES (?, ?, ?, ?, ?)")
      .run("t", "user-1", "h", "admin_grant", tokenExpiry(T0)),
  )
})

test("the token hash is unique", () => {
  const { sqlite } = makeDb()
  const insert = sqlite.prepare(
    "INSERT INTO auth_tokens (id, user_id, token_hash, purpose, expires_at) VALUES (?, ?, ?, 'password_reset', ?)",
  )
  insert.run("t1", "user-1", "same", tokenExpiry(T0))
  assert.throws(() => insert.run("t2", "user-1", "same", tokenExpiry(T0)))
})

test("the migration is re-runnable", () => {
  const { sqlite } = makeDb()
  assert.doesNotThrow(() => sqlite.exec(MIGRATION))
})
