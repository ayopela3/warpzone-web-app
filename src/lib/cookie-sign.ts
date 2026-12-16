/**
 * HMAC-SHA256 cookie signing utilities.
 *
 * Cookie value format: `<payload>.<base64url-signature>`
 *
 * The signature covers `payload` using `COOKIE_SECRET` from env.
 *
 * Fail-closed rule: a missing secret is a development convenience, never a
 * production one. Without it, `verifyCookieValue` previously returned the
 * payload unverified, so anyone could hand-write `wz_role=admin` and walk
 * past the Edge route guard in `src/middleware.ts`. In production a missing
 * secret now makes every verification fail instead.
 */

const ALGORITHM = { name: "HMAC", hash: "SHA-256" }

/**
 * True only outside production. Local `next dev` has no Worker secrets, so
 * the unsigned fallback keeps it usable; a deployed Worker never qualifies.
 */
function devFallbackAllowed(): boolean {
  return process.env.NODE_ENV !== "production"
}

let missingSecretWarned = false

function warnMissingSecret(): void {
  if (missingSecretWarned) return
  missingSecretWarned = true
  console.error(
    "COOKIE_SECRET is not set. Role cookies cannot be verified, so every " +
      "role-guarded route will be treated as guest. Set it with `wrangler secret put COOKIE_SECRET`.",
  )
}

/**
 * Import the COOKIE_SECRET as a CryptoKey.
 * Returns null if the env var is not set.
 */
async function getKey(): Promise<CryptoKey | null> {
  const secret = process.env.COOKIE_SECRET
  if (!secret) return null
  const enc = new TextEncoder()
  return crypto.subtle.importKey("raw", enc.encode(secret), ALGORITHM, false, ["sign", "verify"])
}

/**
 * Base64url-encode a Uint8Array (no padding, URL-safe).
 */
function b64urlEncode(buf: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(buf)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "")
}

/**
 * Sign a payload string and return `<payload>.<signature>`.
 * With no secret configured the payload is returned unsigned — which only
 * verifies in development, where the same fallback applies.
 */
export async function signCookieValue(payload: string): Promise<string> {
  const key = await getKey()
  if (!key) {
    warnMissingSecret()
    return payload
  }

  const enc = new TextEncoder()
  const sigBuf = await crypto.subtle.sign(ALGORITHM, key, enc.encode(payload))
  const sig = b64urlEncode(sigBuf)
  return `${payload}.${sig}`
}

/**
 * Verify a signed cookie value and return the original payload.
 * Returns null if the signature is missing, malformed or does not match —
 * and, in production, if no secret is configured at all.
 */
export async function verifyCookieValue(signed: string): Promise<string | null> {
  const key = await getKey()
  if (!key) {
    warnMissingSecret()
    if (!devFallbackAllowed()) return null

    // Development only: accept the unsigned value, stripping any trailing
    // ".xxx" left over from a previously signed environment.
    const dotIdx = signed.lastIndexOf(".")
    return dotIdx === -1 ? signed : signed.slice(0, dotIdx)
  }

  const dotIdx = signed.lastIndexOf(".")
  if (dotIdx === -1) return null // no signature present

  const payload = signed.slice(0, dotIdx)
  const sigB64 = signed.slice(dotIdx + 1)

  // Re-decode base64url → ArrayBuffer
  const padded = sigB64.replace(/-/g, "+").replace(/_/g, "/")
  let binary: string
  try {
    binary = atob(padded)
  } catch {
    return null
  }
  const sigBuf = Uint8Array.from(binary, (c) => c.charCodeAt(0))

  const enc = new TextEncoder()
  const valid = await crypto.subtle.verify(ALGORITHM, key, sigBuf, enc.encode(payload))
  return valid ? payload : null
}
