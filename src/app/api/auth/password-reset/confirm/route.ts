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
import { consumeAuthToken, hashToken, retireAuthTokens } from "@/lib/auth-tokens"
import { applyAuthCookies, SESSION_TTL_SECONDS } from "@/lib/session-cookies"
import { normalizeEmail } from "@/lib/email"

/**
 * Failures only, in sign-in's three buckets. The "account" here is the token
 * presented, since nothing else identifies anyone before it is redeemed. A
 * token is 256 random bits, so guessing one is not the threat; the per-IP
 * bucket is what stops a client hammering the endpoint.
 */
const PAIR_WINDOW_MS = 15 * 60 * 1000
const PAIR_MAX_FAILURES = 5
const TOKEN_WINDOW_MS = 60 * 60 * 1000
const TOKEN_MAX_FAILURES = 10
const IP_WINDOW_MS = 5 * 60 * 1000
const IP_MAX_FAILURES = 20

const MIN_PASSWORD = 8
const MAX_PASSWORD = 128

/** One answer for malformed, unknown, expired and already-used links. */
const INVALID_LINK = {
  success: false,
  error: "This reset link is invalid or has expired. Request a new one.",
}

// ---------------------------------------------------------------------------
// POST /api/auth/password-reset/confirm
// Body: { token, password }
// Redeems a reset link once: sets the new password, ends every session the
// account had, and signs this browser in with a fresh one.
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  try {
    let body: { token?: unknown; password?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 })
    }

    const token = typeof body.token === "string" ? body.token.trim().slice(0, 256) : ""
    const password = typeof body.password === "string" ? body.password : ""

    if (!token) return NextResponse.json(INVALID_LINK, { status: 400 })

    // Checked before the token is touched, so a too-short password never
    // burns the link.
    if (password.length < MIN_PASSWORD) {
      return NextResponse.json(
        { success: false, error: `Password must be at least ${MIN_PASSWORD} characters` },
        { status: 400 },
      )
    }
    if (password.length > MAX_PASSWORD) {
      return NextResponse.json(
        { success: false, error: `Password must be ${MAX_PASSWORD} characters or fewer` },
        { status: 400 },
      )
    }

    const clientIP = getClientIP(request)
    const tokenKey = (await hashToken(token)).slice(0, 32)
    const pairKey = `reset-confirm:${tokenKey}:${clientIP}`
    const accountKey = `reset-confirm-token:${tokenKey}`
    const ipKey = `reset-confirm-ip:${clientIP}`

    const pairLimit = await rateLimit(request, pairKey, {
      windowMs: PAIR_WINDOW_MS,
      maxRequests: PAIR_MAX_FAILURES,
      consume: false,
    })
    if (!pairLimit.success) return createRateLimitResponse(pairLimit)

    const accountLimit = await rateLimit(request, accountKey, {
      windowMs: TOKEN_WINDOW_MS,
      maxRequests: TOKEN_MAX_FAILURES,
      consume: false,
    })
    if (!accountLimit.success) return createRateLimitResponse(accountLimit)

    const ipLimit = await rateLimit(request, ipKey, {
      windowMs: IP_WINDOW_MS,
      maxRequests: IP_MAX_FAILURES,
      consume: false,
    })
    if (!ipLimit.success) return createRateLimitResponse(ipLimit)

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    const consumed = await consumeAuthToken(db, token, "password_reset")
    if (!consumed) {
      await recordRateLimitHit(request, pairKey)
      await recordRateLimitHit(request, accountKey)
      await recordRateLimitHit(request, ipKey)
      return NextResponse.json(INVALID_LINK, { status: 400 })
    }

    const user = await db
      .prepare(
        `SELECT u.id, u.email, p.role, p.is_banned, p.full_name
         FROM users u LEFT JOIN profiles p ON p.user_id = u.id
         WHERE u.id = ?`,
      )
      .bind(consumed.userId)
      .first<{
        id: string
        email: string
        role: string | null
        is_banned: number | null
        full_name: string | null
      }>()

    // The user was deleted after the link was sent. FK cascade normally
    // removes the token with them, so this is belt and braces.
    if (!user) return NextResponse.json(INVALID_LINK, { status: 400 })

    const passwordHash = bcrypt.hashSync(password, 10)
    const banned = user.is_banned === 1
    const userRole = user.role || "regular-user"
    const sessionId = crypto.randomUUID()
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString()

    // One batch, one transaction: the password changes and every existing
    // session ends together. Whoever held the old password — or a stolen
    // session cookie — is out the moment this succeeds.
    const statements = [
      db.prepare("UPDATE users SET password_hash = ? WHERE id = ?").bind(passwordHash, user.id),
      db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(user.id),
    ]
    if (!banned) {
      statements.push(
        db
          .prepare(
            "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, datetime('now'))",
          )
          .bind(sessionId, user.id, expiresAt),
      )
    }
    await db.batch(statements)

    // Any other reset links still sitting in the inbox are now pointless.
    await retireAuthTokens(db, user.id, "password_reset")

    // Proving control of the mailbox is at least as good as a correct
    // password: forget earlier failed sign-ins on this account.
    const email = normalizeEmail(user.email)
    await clearRateLimit(`signin:${email}:${clientIP}`)
    await clearRateLimit(`signin-acct:${email}`)
    await clearRateLimit(pairKey)
    await clearRateLimit(accountKey)

    if (banned) {
      // The password still changes — the owner proved they hold the mailbox —
      // but a suspended account gets no session, exactly as at sign-in.
      return NextResponse.json({ success: true, signedIn: false })
    }

    const response = NextResponse.json({
      success: true,
      signedIn: true,
      userId: user.id,
      userRole,
      profileComplete: !!user.full_name?.trim(),
    })
    return applyAuthCookies(response, request, { sessionId, role: userRole })
  } catch (error) {
    console.error("POST /api/auth/password-reset/confirm error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to reset password" },
      { status: 500 },
    )
  }
}
