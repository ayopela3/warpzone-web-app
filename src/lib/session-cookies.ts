/**
 * One place that knows how auth cookies are named, scoped and cleared.
 *
 * Two cookies carry a signed-in user:
 *   - the session cookie (`__Secure-wz_session` over HTTPS, `wz_session` on
 *     plain HTTP in local dev) — httpOnly, the actual credential;
 *   - `wz_role` — HMAC-signed, readable by the Edge middleware, which cannot
 *     reach the database to look a role up.
 *
 * Both are written at sign-in, refreshed by `GET /api/auth/session`, and
 * cleared together. Keeping that in one module is what stops the two from
 * drifting apart, which is how a user ends up half signed in.
 */

import { NextRequest, NextResponse } from "next/server"
import { signCookieValue } from "./cookie-sign"

export const ROLE_COOKIE = "wz_role"
export const SESSION_COOKIE = "wz_session"
export const SECURE_SESSION_COOKIE = "__Secure-wz_session"

/** Set briefly by the session endpoint so a failed refresh cannot loop. */
export const REFRESH_MARKER_COOKIE = "wz_refreshed"
export const REFRESH_MARKER_MAX_AGE = 30

export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60

/** HTTPS in production, plain HTTP for `next dev` and the local preview. */
export function isSecureRequest(request: NextRequest): boolean {
  return request.url.startsWith("https://")
}

export function sessionCookieName(request: NextRequest): string {
  return isSecureRequest(request) ? SECURE_SESSION_COOKIE : SESSION_COOKIE
}

/**
 * The session id a request carries, from either cookie name or a Bearer
 * header. The header is still accepted so clients from the previous release,
 * which sent the id from localStorage, keep working for one deploy.
 */
export function readSessionId(request: NextRequest): string | undefined {
  return (
    request.cookies.get(SECURE_SESSION_COOKIE)?.value ??
    request.cookies.get(SESSION_COOKIE)?.value ??
    request.headers.get("Authorization")?.replace("Bearer ", "") ??
    undefined
  )
}

function baseCookieOptions(request: NextRequest) {
  return {
    secure: isSecureRequest(request),
    sameSite: "lax" as const,
    path: "/",
  }
}

/**
 * Write both cookies for a signed-in user. `wz_role` must stay readable by
 * the Edge middleware, so it cannot be httpOnly or carry the __Secure- prefix;
 * its HMAC signature is what makes it trustworthy.
 */
export async function applyAuthCookies(
  response: NextResponse,
  request: NextRequest,
  { sessionId, role }: { sessionId: string; role: string },
): Promise<NextResponse> {
  const options = { ...baseCookieOptions(request), maxAge: SESSION_TTL_SECONDS }

  response.cookies.set(ROLE_COOKIE, await signCookieValue(role), {
    ...options,
    httpOnly: false,
  })

  response.cookies.set(sessionCookieName(request), sessionId, {
    ...options,
    httpOnly: true,
  })

  return response
}

/**
 * Remove every auth cookie. Both session cookie names are cleared, so a
 * browser that still holds the plain-HTTP one from an earlier environment
 * does not keep looking signed in.
 */
export function clearAuthCookies(response: NextResponse, request: NextRequest): NextResponse {
  const options = { ...baseCookieOptions(request), maxAge: 0 }

  response.cookies.set(ROLE_COOKIE, "", { ...options, httpOnly: false })
  response.cookies.set(SESSION_COOKIE, "", { ...options, httpOnly: true })
  response.cookies.set(SECURE_SESSION_COOKIE, "", { ...options, httpOnly: true })

  return response
}

/**
 * Mark that a role refresh was just attempted. The middleware refuses to send
 * the same request round the refresh hop twice while this is set, so a
 * refresh that cannot fix the cookie degrades to the sign-in page instead of
 * bouncing the user in a loop.
 */
export function markRefreshAttempt(response: NextResponse, request: NextRequest): NextResponse {
  response.cookies.set(REFRESH_MARKER_COOKIE, "1", {
    ...baseCookieOptions(request),
    httpOnly: false,
    maxAge: REFRESH_MARKER_MAX_AGE,
  })
  return response
}
