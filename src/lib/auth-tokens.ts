/**
 * One-time tokens for links we email: password reset and email change.
 *
 * The rules, all enforced here so the four routes cannot drift apart:
 *   - A token is 32 random bytes, base64url — unguessable, URL-safe.
 *   - Only its SHA-256 hash is stored (`auth_tokens.token_hash`). The raw
 *     token lives in the email and nowhere else.
 *   - It expires one hour after issue.
 *   - It is consumed by a single guarded UPDATE, so it works once even if two
 *     requests race with it.
 *   - Issuing a new one retires the user's older unused ones of that purpose.
 *
 * Deliberately free of `@/` imports and Next APIs, so the unit tests in
 * tests/unit/ can load it with plain `node --test`.
 */

export type AuthTokenPurpose = "password_reset" | "email_change"

export const AUTH_TOKEN_PURPOSES: readonly AuthTokenPurpose[] = ["password_reset", "email_change"]

export const AUTH_TOKEN_TTL_MS = 60 * 60 * 1000

/** 32 bytes of base64url without padding is always 43 characters. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/

/**
 * The slice of the D1 API these helpers use. Structural, so a test can hand
 * in a small SQLite-backed stand-in.
 */
export interface TokenDb {
  prepare(sql: string): TokenStatement
}

export interface TokenStatement {
  bind(...values: unknown[]): TokenStatement
  first<T = unknown>(): Promise<T | null>
  run(): Promise<{ meta: { changes: number } }>
}

function base64url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** A fresh raw token for a link. Never store this; store `hashToken(token)`. */
export function generateToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)))
}

/** True when `value` has the exact shape `generateToken` produces. */
export function isWellFormedToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value)
}

/** Lowercase hex SHA-256 of the token: what goes in `auth_tokens.token_hash`. */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")
}

/** When a token issued at `now` stops working, as stored in `expires_at`. */
export function tokenExpiry(now: Date = new Date()): string {
  return new Date(now.getTime() + AUTH_TOKEN_TTL_MS).toISOString()
}

/** The rule the consuming UPDATE applies, for code that only reads a row. */
export function isTokenUsable(
  row: { expires_at: string; used_at: string | null },
  now: Date = new Date(),
): boolean {
  return row.used_at === null && row.expires_at > now.toISOString()
}

/**
 * Mint a token for `userId` and store its hash. Earlier unused tokens of the
 * same purpose are retired first, so only the newest link in the inbox works.
 * Returns the raw token for the email.
 */
export async function issueAuthToken(
  db: TokenDb,
  {
    userId,
    purpose,
    newEmail = null,
    now = new Date(),
  }: { userId: string; purpose: AuthTokenPurpose; newEmail?: string | null; now?: Date },
): Promise<string> {
  const token = generateToken()
  const tokenHash = await hashToken(token)

  await retireAuthTokens(db, userId, purpose, now)
  await db
    .prepare(
      `INSERT INTO auth_tokens (id, user_id, token_hash, purpose, new_email, expires_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(crypto.randomUUID(), userId, tokenHash, purpose, newEmail, tokenExpiry(now))
    .run()

  return token
}

/** Stamp every unused token of `purpose` for `userId` as used. */
export async function retireAuthTokens(
  db: TokenDb,
  userId: string,
  purpose: AuthTokenPurpose,
  now: Date = new Date(),
): Promise<void> {
  await db
    .prepare(
      `UPDATE auth_tokens SET used_at = ?, updated_at = datetime('now')
       WHERE user_id = ? AND purpose = ? AND used_at IS NULL`,
    )
    .bind(now.toISOString(), userId, purpose)
    .run()
}

export interface ConsumedToken {
  userId: string
  newEmail: string | null
}

/**
 * Spend a token. Returns who it belongs to, or null when it is malformed,
 * unknown, of another purpose, expired or already used — callers must treat
 * all of those the same, so a response never says which.
 *
 * Single use comes from the UPDATE's own WHERE clause: of two concurrent
 * calls, exactly one changes the row and gets it back.
 */
export async function consumeAuthToken(
  db: TokenDb,
  token: unknown,
  purpose: AuthTokenPurpose,
  now: Date = new Date(),
): Promise<ConsumedToken | null> {
  if (!isWellFormedToken(token)) return null
  const tokenHash = await hashToken(token)
  const nowIso = now.toISOString()

  const row = await db
    .prepare(
      `UPDATE auth_tokens SET used_at = ?, updated_at = datetime('now')
       WHERE token_hash = ? AND purpose = ? AND used_at IS NULL AND expires_at > ?
       RETURNING user_id, new_email`,
    )
    .bind(nowIso, tokenHash, purpose, nowIso)
    .first<{ user_id: string; new_email: string | null }>()

  if (!row) return null
  return { userId: row.user_id, newEmail: row.new_email }
}
