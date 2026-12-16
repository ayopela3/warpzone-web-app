/**
 * Unit tests for the `?next=` destination validator.
 *
 * Run: node --test tests/unit/safe-redirect.test.mjs
 */
import test from "node:test"
import assert from "node:assert/strict"

import { safeNextPath } from "../../src/lib/safe-redirect.ts"

test("keeps ordinary in-app paths, query string included", () => {
  assert.equal(safeNextPath("/checkout"), "/checkout")
  assert.equal(safeNextPath("/dashboard/orders/42"), "/dashboard/orders/42")
  assert.equal(safeNextPath("/shop?page=2&sort=price"), "/shop?page=2&sort=price")
})

test("refuses to leave the site", () => {
  // The open-redirect shapes: absolute, protocol-relative, backslash variant.
  assert.equal(safeNextPath("https://evil.example/login"), "/")
  assert.equal(safeNextPath("//evil.example"), "/")
  assert.equal(safeNextPath("/\\evil.example"), "/")
  assert.equal(safeNextPath("javascript:alert(1)"), "/")
})

test("refuses anything that is not a rooted path", () => {
  assert.equal(safeNextPath("checkout"), "/")
  assert.equal(safeNextPath(""), "/")
  assert.equal(safeNextPath("   "), "/")
  assert.equal(safeNextPath(null), "/")
  assert.equal(safeNextPath(undefined), "/")
  assert.equal(safeNextPath(42), "/")
})

test("refuses control characters and whitespace", () => {
  assert.equal(safeNextPath("/checkout\nLocation: https://evil.example"), "/")
  assert.equal(safeNextPath("/check out"), "/")
  assert.equal(safeNextPath("/checkout\u0000"), "/")
})

test("never points back at an auth hop, which is how loops start", () => {
  assert.equal(safeNextPath("/auth/refresh"), "/")
  assert.equal(safeNextPath("/auth/refresh?next=%2Fseller"), "/")
  assert.equal(safeNextPath("/auth/signin"), "/")
  assert.equal(safeNextPath("/auth/signin?next=%2Fcheckout"), "/")
})

test("honours a caller-supplied fallback", () => {
  assert.equal(safeNextPath("https://evil.example", "/dashboard"), "/dashboard")
  assert.equal(safeNextPath("/cart", "/dashboard"), "/cart")
})
