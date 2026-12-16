import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getDb } from "@/lib/db"
import {
  rateLimit,
  getClientIP,
  createRateLimitResponse,
  recordRateLimitHit,
  clearRateLimit,
} from "@/lib/rate-limit"
import { applyAuthCookies, SESSION_TTL_SECONDS } from "@/lib/session-cookies"
import { normalizeEmail } from "@/lib/email"
/**
 * Rate limiting here guards accounts, not addresses in a building.
 *
 * It used to be 5 requests per minute per IP, counting successes. Behind
 * carrier-grade NAT or one shop's wifi that is a handful of ordinary people
 * signing in before everyone on that address is locked out for a minute —
 * while a password sprayer spread across many addresses sailed past. Now only
 * failures count: an account takes 5 wrong passwords per 15 minutes, an
 * address 20 across all accounts per 5 minutes as an abuse ceiling, and a
 * correct password clears the account's record entirely.
 */
const PAIR_WINDOW_MS = 15 * 60 * 1000
const PAIR_MAX_FAILURES = 5
const ACCOUNT_WINDOW_MS = 60 * 60 * 1000
const ACCOUNT_MAX_FAILURES = 30
const IP_WINDOW_MS = 5 * 60 * 1000
const IP_MAX_FAILURES = 20

export async function POST(request: NextRequest) {
  try {
    let body: { email?: unknown; password?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json(
        { success: false, error: "Invalid request" },
        { status: 400 },
      )
    }

    const password = typeof body.password === "string" ? body.password : ""

    // Match the canonical form stored by signup, so case and stray whitespace
    // in the sign-in field never look like "no such account".
    const email = normalizeEmail(body.email)

    // Malformed submissions are refused without spending anyone's allowance.
    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required" },
        { status: 400 },
      )
    }

    const clientIP = getClientIP(request)

    // The strict limit is per account *and* address. Keying it on the account
    // alone would let anyone who knows an email lock its owner out for a
    // quarter of an hour; keying it on the address alone is the shared-wifi
    // problem. The looser per-account limit still catches an attempt spread
    // across many addresses.
    const pairKey = `signin:${email}:${clientIP}`
    const accountKey = `signin-acct:${email}`
    const ipKey = `signin-ip:${clientIP}`

    // Checked, not spent: see the note above.
    const pairLimit = await rateLimit(request, pairKey, {
      windowMs: PAIR_WINDOW_MS,
      maxRequests: PAIR_MAX_FAILURES,
      consume: false,
    })
    if (!pairLimit.success) return createRateLimitResponse(pairLimit)

    const accountLimit = await rateLimit(request, accountKey, {
      windowMs: ACCOUNT_WINDOW_MS,
      maxRequests: ACCOUNT_MAX_FAILURES,
      consume: false,
    })
    if (!accountLimit.success) return createRateLimitResponse(accountLimit)

    const ipLimit = await rateLimit(request, ipKey, {
      windowMs: IP_WINDOW_MS,
      maxRequests: IP_MAX_FAILURES,
      consume: false,
    })
    if (!ipLimit.success) return createRateLimitResponse(ipLimit)

    const recordFailure = async () => {
      await recordRateLimitHit(request, pairKey)
      await recordRateLimitHit(request, accountKey)
      await recordRateLimitHit(request, ipKey)
    }

    const db = await getDb()
    if (!db) {
      return NextResponse.json(
        { success: false, error: "Database not available" },
        { status: 503 },
      )
    }

    // Find user by email
    const user = (await db
      .prepare("SELECT id, email, password_hash FROM users WHERE lower(email) = ?")
      .bind(email)
      .first()) as { id: string; email: string; password_hash: string } | null

    if (!user) {
      await recordFailure()
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401 },
      )
    }

    // Verify password
    const isValidPassword = bcrypt.compareSync(password, user.password_hash)
    if (!isValidPassword) {
      await recordFailure()
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401 },
      )
    }

    // Get user profile with role and ban state
    const profile = (await db
      .prepare(
        "SELECT role, is_banned, ban_reason FROM profiles WHERE user_id = ?",
      )
      .bind(user.id)
      .first()) as {
      role: string
      is_banned: number
      ban_reason: string | null
    } | null

    if (profile?.is_banned === 1) {
      const reason = profile.ban_reason ? `: ${profile.ban_reason}` : "."
      return NextResponse.json(
        { success: false, error: `Your account has been suspended${reason}` },
        { status: 403 },
      )
    }

    const userRole = profile?.role || "regular-user"

    // Fetch full_name to determine if profile is complete
    const profileDetails = (await db
      .prepare("SELECT full_name FROM profiles WHERE user_id = ?")
      .bind(user.id)
      .first()) as { full_name: string | null } | null
    const profileComplete = !!(profileDetails?.full_name?.trim())

    // The password was right: forget any earlier fumbles on this account.
    await clearRateLimit(pairKey)
    await clearRateLimit(accountKey)

    // Create session
    const sessionId = crypto.randomUUID()
    const expiresAt = new Date(
      Date.now() + SESSION_TTL_SECONDS * 1000,
    ).toISOString()

    await db
      .prepare(
        "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, datetime('now'))",
      )
      .bind(sessionId, user.id, expiresAt)
      .run()

    const response = NextResponse.json({
      success: true,
      sessionId,
      userId: user.id,
      userRole,
      profileComplete,
    })

    // Both cookies — the httpOnly session and the signed role the Edge
    // middleware reads — are written by one helper so they cannot drift apart.
    return applyAuthCookies(response, request, { sessionId, role: userRole })
  } catch (error) {
    console.error("Signin error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to sign in" },
      { status: 500 },
    )
  }
}
