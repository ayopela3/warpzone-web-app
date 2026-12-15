/**
 * Email identity helpers.
 *
 * Accounts are keyed by email (`users.email` is UNIQUE), so every path that
 * reads or writes an account must agree on what "the same email" means.
 * Rule: normalize on the way in, compare normalized, store normalized.
 *
 * Without this, "User@Gmail.com", "user@gmail.com " and "user@gmail.com" are
 * three different accounts that no admin can tell apart.
 */

export const MAX_EMAIL_LENGTH = 254

/**
 * A deliberately boring address check: one "@", no whitespace, and a TLD of at
 * least two letters. Stricter than a bare dot-check (it rejects "a@b.1"), and
 * nowhere near RFC 5322 — real validation is delivery, not a regex.
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/

/**
 * Canonical form of an address: trimmed and lowercased.
 * Domains are case-insensitive, and no mainstream provider treats the local
 * part as case-sensitive, so this is safe and prevents duplicate accounts.
 */
export function normalizeEmail(raw: unknown): string {
  if (typeof raw !== "string") return ""
  return raw.trim().toLowerCase()
}

/** True when `email` is a plausible address of acceptable length. */
export function isValidEmail(email: unknown): boolean {
  if (typeof email !== "string") return false
  if (email.length === 0 || email.length > MAX_EMAIL_LENGTH) return false
  return EMAIL_PATTERN.test(email)
}

/**
 * Misspellings of mail providers people actually use here.
 *
 * Keyed by the full domain, never by TLD alone — ".co" is a real TLD, so
 * "hello@acme.co" must never be "corrected". Only a domain in this map is
 * ever flagged, which keeps false positives at zero.
 */
const DOMAIN_CORRECTIONS: Readonly<Record<string, string>> = Object.freeze({
  // Google
  "gmail.con": "gmail.com",
  "gmail.cm": "gmail.com",
  "gmail.cmo": "gmail.com",
  "gmail.comm": "gmail.com",
  "gmail.co": "gmail.com",
  "gmail.om": "gmail.com",
  "gmial.com": "gmail.com",
  "gmai.com": "gmail.com",
  "gmaill.com": "gmail.com",
  "gamil.com": "gmail.com",
  "gmail.col": "gmail.com",
  "googlemail.con": "googlemail.com",
  // Yahoo
  "yahoo.con": "yahoo.com",
  "yahoo.cm": "yahoo.com",
  "yahoo.co": "yahoo.com",
  "yaho.com": "yahoo.com",
  "yahooo.com": "yahoo.com",
  "yhaoo.com": "yahoo.com",
  // Microsoft
  "outlook.con": "outlook.com",
  "outlook.co": "outlook.com",
  "outlok.com": "outlook.com",
  "outloook.com": "outlook.com",
  "hotmail.con": "hotmail.com",
  "hotmail.co": "hotmail.com",
  "hotmial.com": "hotmail.com",
  "hotmai.com": "hotmail.com",
  "hotmall.com": "hotmail.com",
  "live.con": "live.com",
  // Apple
  "icloud.con": "icloud.com",
  "icloud.co": "icloud.com",
  "iclould.com": "icloud.com",
  "icloud.cm": "icloud.com",
  // Proton
  "proton.con": "proton.me",
  "protonmail.con": "protonmail.com",
})

/**
 * Suggests a correction for a mistyped provider domain, or null when the
 * address looks fine. The caller decides what to do with it — this never
 * rewrites the address on the user's behalf.
 *
 * `suggestEmailCorrection("user@gmail.con")` → "user@gmail.com"
 */
export function suggestEmailCorrection(email: unknown): string | null {
  const normalized = normalizeEmail(email)
  const at = normalized.lastIndexOf("@")
  if (at <= 0 || at === normalized.length - 1) return null

  const localPart = normalized.slice(0, at)
  const domain = normalized.slice(at + 1)
  const corrected = DOMAIN_CORRECTIONS[domain]

  if (!corrected || corrected === domain) return null
  return `${localPart}@${corrected}`
}
