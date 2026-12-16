import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import {
  rateLimit,
  getClientIP,
  createRateLimitResponse,
  recordRateLimitHit,
} from "@/lib/rate-limit"
import { isValidEmail, normalizeEmail } from "@/lib/email"
import { issueAuthToken } from "@/lib/auth-tokens"
import { appUrl, composeMail, sendMailInBackground } from "@/lib/mailer"
import { safeNextPath } from "@/lib/safe-redirect"

/**
 * Same three buckets as sign-in — per address+IP, per address, per IP — and,
 * as there, checked with `consume: false` and spent only by a request that
 * counts.
 *
 * What counts differs from sign-in. There is no "wrong password" here: every
 * well-formed request might send an email, so every well-formed request is
 * recorded, account or no account. Recording only unknown addresses would
 * leave a real mailbox open to being flooded, and would make the 429 arrive
 * at a different point for real and unknown addresses — enumeration by rate
 * limit. Malformed requests (400) spend nothing.
 */
const PAIR_WINDOW_MS = 15 * 60 * 1000
const PAIR_MAX = 3
const ACCOUNT_WINDOW_MS = 60 * 60 * 1000
const ACCOUNT_MAX = 6
const IP_WINDOW_MS = 15 * 60 * 1000
const IP_MAX = 20

/** The one answer, whether or not the address has an account. */
const ACCEPTED = {
  success: true,
  message: "If an account exists for that address, we've sent a link to reset its password. It expires in one hour.",
}

// ---------------------------------------------------------------------------
// POST /api/auth/password-reset/request
// Body: { email, next? }
// Emails a one-hour, single-use reset link if the address has an account.
// Answers identically either way.
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  try {
    let body: { email?: unknown; next?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 })
    }

    const email = normalizeEmail(body.email)
    if (!isValidEmail(email)) {
      return NextResponse.json(
        { success: false, error: "Enter a valid email address" },
        { status: 400 },
      )
    }
    const next = safeNextPath(body.next)

    const clientIP = getClientIP(request)
    const pairKey = `reset-req:${email}:${clientIP}`
    const accountKey = `reset-req-acct:${email}`
    const ipKey = `reset-req-ip:${clientIP}`

    const pairLimit = await rateLimit(request, pairKey, {
      windowMs: PAIR_WINDOW_MS,
      maxRequests: PAIR_MAX,
      consume: false,
    })
    if (!pairLimit.success) return createRateLimitResponse(pairLimit)

    const accountLimit = await rateLimit(request, accountKey, {
      windowMs: ACCOUNT_WINDOW_MS,
      maxRequests: ACCOUNT_MAX,
      consume: false,
    })
    if (!accountLimit.success) return createRateLimitResponse(accountLimit)

    const ipLimit = await rateLimit(request, ipKey, {
      windowMs: IP_WINDOW_MS,
      maxRequests: IP_MAX,
      consume: false,
    })
    if (!ipLimit.success) return createRateLimitResponse(ipLimit)

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    await recordRateLimitHit(request, pairKey)
    await recordRateLimitHit(request, accountKey)
    await recordRateLimitHit(request, ipKey)

    const user = await db
      .prepare("SELECT id, email FROM users WHERE lower(email) = ?")
      .bind(email)
      .first<{ id: string; email: string }>()

    if (user) {
      const token = await issueAuthToken(db, { userId: user.id, purpose: "password_reset" })
      const link = new URL("/auth/reset-password", appUrl(request.url))
      link.searchParams.set("token", token)
      if (next !== "/") link.searchParams.set("next", next)

      sendMailInBackground(
        composeMail({
          to: user.email,
          subject: "Reset your Warpzone password",
          intro:
            "Someone asked to reset the password for your Warpzone account. If it was you, use the button below to choose a new one. The link works once and expires in one hour.",
          action: { label: "Choose a new password", url: link.toString() },
          footnote:
            "If you didn't ask for this, ignore this email — your password stays as it is and no one can use this link without access to your inbox.",
        }),
      )
    }

    return NextResponse.json(ACCEPTED)
  } catch (error) {
    console.error("POST /api/auth/password-reset/request error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to request a password reset" },
      { status: 500 },
    )
  }
}
