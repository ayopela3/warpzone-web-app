import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import {
  rateLimit,
  getClientIP,
  createRateLimitResponse,
  recordRateLimitHit,
} from "@/lib/rate-limit"
import { consumeAuthToken, hashToken, retireAuthTokens } from "@/lib/auth-tokens"
import { composeMail, sendMailInBackground } from "@/lib/mailer"

/** Same support address the sign-in page has always shown. */
const SUPPORT_EMAIL = "warpzone_ph@proton.me"

/** Failures only, in sign-in's three buckets — see password-reset/confirm. */
const PAIR_WINDOW_MS = 15 * 60 * 1000
const PAIR_MAX_FAILURES = 5
const TOKEN_WINDOW_MS = 60 * 60 * 1000
const TOKEN_MAX_FAILURES = 10
const IP_WINDOW_MS = 5 * 60 * 1000
const IP_MAX_FAILURES = 20

/**
 * One answer for malformed, unknown, expired and used links — and for a link
 * whose address was claimed by another account after it was sent.
 */
const INVALID_LINK = {
  success: false,
  error: "This confirmation link is invalid or has expired. Request a new one from your account settings.",
}

// ---------------------------------------------------------------------------
// POST /api/auth/email-change/confirm
// Body: { token }
// Redeems an email-change link once and moves the account to the new address.
// No session needed: opening the link proves control of the new mailbox, and
// the request that minted it already required the current password.
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  try {
    let body: { token?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 })
    }

    const token = typeof body.token === "string" ? body.token.trim().slice(0, 256) : ""
    if (!token) return NextResponse.json(INVALID_LINK, { status: 400 })

    const clientIP = getClientIP(request)
    const tokenKey = (await hashToken(token)).slice(0, 32)
    const pairKey = `email-confirm:${tokenKey}:${clientIP}`
    const accountKey = `email-confirm-token:${tokenKey}`
    const ipKey = `email-confirm-ip:${clientIP}`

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

    const recordFailure = async () => {
      await recordRateLimitHit(request, pairKey)
      await recordRateLimitHit(request, accountKey)
      await recordRateLimitHit(request, ipKey)
    }

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    const consumed = await consumeAuthToken(db, token, "email_change")
    if (!consumed || !consumed.newEmail) {
      await recordFailure()
      return NextResponse.json(INVALID_LINK, { status: 400 })
    }
    const newEmail = consumed.newEmail

    const before = await db
      .prepare("SELECT email FROM users WHERE id = ?")
      .bind(consumed.userId)
      .first<{ email: string }>()
    if (!before) return NextResponse.json(INVALID_LINK, { status: 400 })

    // The address may have been registered by someone else since the link
    // went out. The guard and `idx_users_email_lower` both refuse that; the
    // guard makes it a 0-row update instead of an exception.
    let changed = 0
    try {
      const result = await db
        .prepare(
          `UPDATE users SET email = ?
           WHERE id = ?
             AND NOT EXISTS (SELECT 1 FROM users WHERE lower(email) = ? AND id != ?)`,
        )
        .bind(newEmail, consumed.userId, newEmail, consumed.userId)
        .run()
      changed = result.meta.changes
    } catch (error) {
      console.error("POST /api/auth/email-change/confirm update refused:", error)
    }
    if (changed === 0) return NextResponse.json(INVALID_LINK, { status: 400 })

    // Reset links already mailed to the old address must stop working, and
    // so must any other change link still outstanding.
    await retireAuthTokens(db, consumed.userId, "password_reset")
    await retireAuthTokens(db, consumed.userId, "email_change")

    // Tell the old address. If the change was not its owner's doing, this is
    // how they find out.
    sendMailInBackground(
      composeMail({
        to: before.email,
        subject: "Your Warpzone email was changed",
        intro: `The email address on your Warpzone account was just changed to ${newEmail}. You'll sign in with that address from now on.`,
        footnote:
          `If you didn't make this change, email us at ${SUPPORT_EMAIL} straight away so we can secure your account.`,
      }),
    )

    return NextResponse.json({ success: true, email: newEmail })
  } catch (error) {
    console.error("POST /api/auth/email-change/confirm error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to confirm email change" },
      { status: 500 },
    )
  }
}
