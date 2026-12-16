import { NextRequest, NextResponse } from "next/server"
import { verifyCookieValue } from "@/lib/cookie-sign"
import { REFRESH_MARKER_COOKIE, SECURE_SESSION_COOKIE, SESSION_COOKIE } from "@/lib/session-cookies"

/**
 * Role-based route protection middleware.
 *
 * Cookie used: `wz_role`  (set by /api/auth/signin, refreshed by
 * /api/auth/session, cleared by /api/auth/signout)
 * Values: "admin" | "seller" | "regular-user" | undefined (guest)
 *
 * The cookie is HMAC-signed and verification fails closed, so an unsigned or
 * tampered value is simply a guest. When the browser holds a session but no
 * usable role — the role changed, or the cookie predates the current signing
 * secret — the request takes one hop through /auth/refresh, which re-reads
 * the role from the database. That hop is what keeps a secret rotation or a
 * seller approval from looking like a logout.
 *
 * Access matrix:
 * ┌─────────────────────┬───────┬──────┬────────┬───────┐
 * │ Route               │ Guest │ User │ Seller │ Admin │
 * ├─────────────────────┼───────┼──────┼────────┼───────┤
 * │ /shop*              │  ✅   │  ✅  │  ✅    │  ❌   │
 * │ /auctions*          │  ✅   │  ✅  │  ✅    │  ❌   │
 * │ /tournaments*       │  ✅   │  ✅  │  ✅    │  ❌   │
 * │ /cart               │  ✅   │  ✅  │  ✅    │  ❌   │
 * │ /pre-order*         │  ✅   │  ✅  │  ✅    │  ❌   │
 * │ /checkout*          │  ❌   │  ✅  │  ✅    │  ❌   │
 * │ /dashboard*         │  ❌   │  ✅  │  ✅    │  ❌   │
 * │ /seller*            │  ❌   │  ❌  │  ✅    │  ✅   │
 * │ /admin*             │  ❌   │  ❌  │  ❌    │  ✅   │
 * └─────────────────────┴───────┴──────┴────────┴───────┘
 */

type Role = "admin" | "seller" | "regular-user"

const VALID_ROLES: Role[] = ["admin", "seller", "regular-user"]

const BUYER_ONLY_PATHS = ["/shop", "/auctions", "/tournaments", "/cart", "/pre-order"]
const AUTH_REQUIRED_PATHS = ["/checkout", "/dashboard"]
const SELLER_PATHS = ["/seller"]
const ADMIN_PATHS = ["/admin"]

function startsWith(pathname: string, prefixes: string[]): boolean {
  return prefixes.some((p) => pathname === p || pathname.startsWith(p + "/"))
}

function redirectTo(url: string, request: NextRequest): NextResponse {
  return NextResponse.redirect(new URL(url, request.url))
}

/** Does this browser hold a session cookie, whatever the role cookie says? */
function hasSessionCookie(request: NextRequest): boolean {
  return !!(
    request.cookies.get(SECURE_SESSION_COOKIE)?.value ??
    request.cookies.get(SESSION_COOKIE)?.value
  )
}

/**
 * Worth one trip through /auth/refresh? Only if there is a session to check
 * and we have not just tried — the marker cookie set by /api/auth/session
 * bounds this to a single hop, so a role that genuinely does not grant access
 * ends at the sign-in page or the homepage rather than in a loop.
 */
function canRefreshRole(request: NextRequest): boolean {
  if (request.cookies.get(REFRESH_MARKER_COOKIE)?.value) return false
  return hasSessionCookie(request)
}

function refreshThen(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl
  return redirectTo(`/auth/refresh?next=${encodeURIComponent(pathname + search)}`, request)
}

function signInThen(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl
  return redirectTo(`/auth/signin?next=${encodeURIComponent(pathname + search)}`, request)
}

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname } = request.nextUrl

  // Verify HMAC signature — an unsigned or tampered cookie is treated as guest
  const rawRole = request.cookies.get("wz_role")?.value ?? null
  const verifiedRole = rawRole ? await verifyCookieValue(rawRole) : null
  const role = (VALID_ROLES.includes(verifiedRole as Role) ? verifiedRole : null) as Role | null

  const isGuest = role === null
  const isAdmin = role === "admin"
  const isSeller = role === "seller"

  // ── Admin routes ─────────────────────────────────────────────────────────
  if (startsWith(pathname, ADMIN_PATHS)) {
    if (!isAdmin && canRefreshRole(request)) return refreshThen(request)
    if (isGuest) return signInThen(request)
    if (!isAdmin) return redirectTo("/", request)
    return NextResponse.next()
  }

  // ── Seller-only routes ────────────────────────────────────────────────────
  if (startsWith(pathname, SELLER_PATHS)) {
    if (!isAdmin && !isSeller && canRefreshRole(request)) return refreshThen(request)
    if (isGuest) return signInThen(request)
    if (!isAdmin && !isSeller) return redirectTo("/", request)
    return NextResponse.next()
  }

  // ── Dashboard (user + seller only) ────────────────────────────────────────
  if (startsWith(pathname, AUTH_REQUIRED_PATHS)) {
    if (isGuest && canRefreshRole(request)) return refreshThen(request)
    if (isGuest) return signInThen(request)
    if (isAdmin) return redirectTo("/admin", request)
    return NextResponse.next()
  }

  // ── Buyer-only routes (shop, auctions, cart, etc.) ────────────────────────
  // Sellers are also buyers — they can browse the shop, cart, auctions, and
  // tournaments in addition to their seller capabilities.
  if (startsWith(pathname, BUYER_ONLY_PATHS)) {
    if (isAdmin) return redirectTo("/admin", request)
    return NextResponse.next()
  }

  return NextResponse.next()
}

export const config = {
  matcher: [
    "/shop/:path*",
    "/auctions/:path*",
    "/tournaments/:path*",
    "/cart",
    "/pre-order/:path*",
    "/checkout/:path*",
    "/dashboard/:path*",
    "/seller/:path*",
    "/admin/:path*",
  ],
}
