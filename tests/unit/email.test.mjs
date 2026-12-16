/**
 * Unit tests for the email identity helpers.
 *
 * Run: node --test tests/unit/email.test.mjs
 *
 * Plain .mjs + node:test so it runs with zero dependencies — Node strips the
 * types off the imported .ts module.
 */
import test from "node:test"
import assert from "node:assert/strict"

import {
  normalizeEmail,
  isValidEmail,
  suggestEmailCorrection,
  MAX_EMAIL_LENGTH,
} from "../../src/lib/email.ts"

test("normalizeEmail trims and lowercases", () => {
  assert.equal(normalizeEmail("  User@Gmail.COM "), "user@gmail.com")
  assert.equal(normalizeEmail("user@gmail.com"), "user@gmail.com")
  assert.equal(normalizeEmail("\tUSER@GMAIL.COM\n"), "user@gmail.com")
})

test("normalizeEmail collapses the variants that used to create duplicate accounts", () => {
  const variants = ["user@gmail.com", "User@Gmail.com", "USER@GMAIL.COM", " user@gmail.com "]
  const normalized = new Set(variants.map(normalizeEmail))
  assert.equal(normalized.size, 1, "all variants must resolve to one identity")
})

test("normalizeEmail is safe on non-strings", () => {
  for (const value of [null, undefined, 42, {}, []]) {
    assert.equal(normalizeEmail(value), "")
  }
})

test("isValidEmail accepts ordinary addresses", () => {
  for (const email of [
    "user@gmail.com",
    "first.last+tag@gmail.com",
    "warpzone_ph@proton.me",
    "a@b.co",
  ]) {
    assert.equal(isValidEmail(email), true, `${email} should be valid`)
  }
})

test("isValidEmail rejects malformed addresses", () => {
  for (const email of [
    "",
    "user",
    "user@",
    "@gmail.com",
    "user@gmail",
    "user @gmail.com",
    "user@gmail.1",
    "user@@gmail.com",
    null,
    undefined,
  ]) {
    assert.equal(isValidEmail(email), false, `${JSON.stringify(email)} should be invalid`)
  }
})

test("isValidEmail enforces the length cap", () => {
  const longLocal = "a".repeat(MAX_EMAIL_LENGTH)
  assert.equal(isValidEmail(`${longLocal}@gmail.com`), false)
  assert.equal(isValidEmail(`${"a".repeat(MAX_EMAIL_LENGTH - 10)}@gmail.com`), true)
})

test("suggestEmailCorrection catches the typo that caused the duplicate account", () => {
  assert.equal(suggestEmailCorrection("user@gmail.con"), "user@gmail.com")
})

test("suggestEmailCorrection catches common provider typos", () => {
  const cases = {
    "a@gmail.co": "a@gmail.com",
    "a@gmial.com": "a@gmail.com",
    "a@gamil.com": "a@gmail.com",
    "a@yahoo.con": "a@yahoo.com",
    "a@hotmial.com": "a@hotmail.com",
    "a@outlook.con": "a@outlook.com",
    "a@icloud.con": "a@icloud.com",
    "a@protonmail.con": "a@protonmail.com",
  }
  for (const [input, expected] of Object.entries(cases)) {
    assert.equal(suggestEmailCorrection(input), expected, `${input} → ${expected}`)
  }
})

test("suggestEmailCorrection normalizes before suggesting", () => {
  assert.equal(suggestEmailCorrection("  user@Gmail.CON "), "user@gmail.com")
})

test("suggestEmailCorrection leaves good addresses alone", () => {
  for (const email of [
    "user@gmail.com",
    "warpzone_ph@proton.me",
    "admin@warpzone.com",
    "hello@acme.co", // .co is a real TLD — never "corrected"
    "team@startup.io",
    "",
    "not-an-email",
    "@gmail.con",
  ]) {
    assert.equal(suggestEmailCorrection(email), null, `${email} should not be flagged`)
  }
})

test("suggestEmailCorrection only ever changes the domain", () => {
  const suggestion = suggestEmailCorrection("first.last+tag@gmail.con")
  assert.equal(suggestion, "first.last+tag@gmail.com")
})
