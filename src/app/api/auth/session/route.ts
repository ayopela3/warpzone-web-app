import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveUser } from "@/lib/auth"
import {
  applyAuthCookies,
  clearAuthCookies,
  markRefreshAttempt,
  readSessionId,
} from "@/lib/session-cookies"

/**
 * GET /api/auth/session — who the request actually is, according to the
 * database rather than according to the browser.
 *
 * The client used to decide it was signed in because a key existed in
 * localStorage, which nothing ever cleared: sessions expire after 7 days, so
 * people sat in a signed-in-looking UI where every call returned 401. This is
 * the authority the client hydrates from instead.
 *
 * It also re-issues `wz_role` on every call, which fixes two other problems:
 * a role changed by an admin (a seller being approved) reaches the user
 * without them signing out and back in, and cookies signed under an older
 * secret are replaced silently.
 *
 * Never returns 401 — a signed-out visitor is a normal answer, so this is
 * safe to call on every page load. A database outage returns 503 so the
 * client can keep its current state rather than treating a blip as a logout.
 */

const NO_STORE = { "Cache-Control": "no-store" }

export async function GET(request: NextRequest): Promise<NextResponse> {
  try {
    const db = await getDb()
    if (!db) {
      return NextResponse.json(
        { success: false, error: "Database not available" },
        { status: 503, headers: NO_STORE },
      )
    }

    // No credential at all: a plain guest. Clear anything stale the browser
    // still holds so the UI cannot disagree with the server.
    if (!readSessionId(request)) {
      const response = NextResponse.json(
        { success: true, authenticated: false },
        { headers: NO_STORE },
      )
      return clearAuthCookies(response, request)
    }

    const user = await resolveUser(request, db)

    // Expired, deleted or orphaned session.
    if (!user) {
      const response = NextResponse.json(
        { success: true, authenticated: false, reason: "session-expired" },
        { headers: NO_STORE },
      )
      return clearAuthCookies(response, request)
    }

    // A banned account is signed out here rather than left in a state where
    // the UI works and every write is refused.
    if (user.isBanned) {
      const response = NextResponse.json(
        {
          success: true,
          authenticated: false,
          reason: "banned",
          banReason: user.banReason ?? null,
        },
        { headers: NO_STORE },
      )
      return clearAuthCookies(response, request)
    }

    const profile = await db
      .prepare("SELECT full_name FROM profiles WHERE user_id = ?")
      .bind(user.userId)
      .first<{ full_name: string | null }>()

    const response = NextResponse.json(
      {
        success: true,
        authenticated: true,
        userId: user.userId,
        userRole: user.role,
        profileComplete: !!profile?.full_name?.trim(),
      },
      { headers: NO_STORE },
    )

    const sessionId = readSessionId(request) as string
    await applyAuthCookies(response, request, { sessionId, role: user.role })

    // Only the middleware's refresh hop arms the loop guard. Ordinary
    // hydration calls must not, or the marker would still be live the next
    // time a stale role cookie needs that hop and the user would be bounced
    // to the homepage instead.
    if (request.nextUrl.searchParams.get("hop") === "1") {
      return markRefreshAttempt(response, request)
    }
    return response
  } catch (error) {
    console.error("Session lookup error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to resolve session" },
      { status: 503, headers: NO_STORE },
    )
  }
}
