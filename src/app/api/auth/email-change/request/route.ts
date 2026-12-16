import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getDb } from "@/lib/db"
import { requireAuth, authErrorResponse } from "@/lib/auth"
import {
  rateLimit,
  getClientIP,
  createRateLimitResponse,
  recordRateLimitHit,
} from "@/lib/rate-limit"
import { isValidEmail, normalizeEmail } from "@/lib/email"
import { issueAuthToken } from "@/lib/auth-tokens"
import { appUrl, composeMail, sendMailInBackground } from "@/lib/mailer"

/**
 * Sign-in's three buckets, keyed on the signed-in account rather than an
 * address typed into a form. Checked with `consume: false`; spent by a wrong
 * current password (the failure sign-in counts) and by every accepted request
 * too, because each one may send mail to an arbitrary address — so the same
 * session cannot be used to flood someone's inbox.
 */
const PAIR_WINDOW_MS = 15 * 60 * 1000
const PAIR_MAX = 5
const ACCOUNT_WINDOW_MS = 60 * 60 * 1000
const ACCOUNT_MAX = 10
const IP_WINDOW_MS = 15 * 60 * 1000
const IP_MAX = 20

/**
 * The one answer for an accepted request, whether the new address is free
 * (link sent) or already belongs to another account (nothing sent).
 */
const ACCEPTED = {
  success: true,
  message:
    "Check the new address for a confirmation link. Your email won't change until you open it — it expires in one hour.",
}

// ---------------------------------------------------------------------------
// POST /api/auth/email-change/request
// Body: { newEmail, currentPassword }
// Signed-in user asks to move their account to a new address. Mails a
// single-use confirmation link to that address; nothing changes until it is
// opened.
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const db = await getDb()
  if (!db) {
    return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
  }

  try {
    const session = await requireAuth(request, db)

    let body: { newEmail?: unknown; currentPassword?: unknown }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: "Invalid request" }, { status: 400 })
    }

    const newEmail = normalizeEmail(body.newEmail)
    const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : ""

    if (!isValidEmail(newEmail)) {
      return NextResponse.json(
        { success: false, error: "Enter a valid email address" },
        { status: 400 },
      )
    }
    if (!currentPassword) {
      return NextResponse.json(
        { success: false, error: "Enter your current password" },
        { status: 400 },
      )
    }

    const clientIP = getClientIP(request)
    const pairKey = `email-change:${session.userId}:${clientIP}`
    const accountKey = `email-change-acct:${session.userId}`
    const ipKey = `email-change-ip:${clientIP}`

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

    const recordHit = async () => {
      await recordRateLimitHit(request, pairKey)
      await recordRateLimitHit(request, accountKey)
      await recordRateLimitHit(request, ipKey)
    }

    const user = await db
      .prepare("SELECT id, email, password_hash FROM users WHERE id = ?")
      .bind(session.userId)
      .first<{ id: string; email: string; password_hash: string }>()
    if (!user) {
      return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })
    }

    // A session alone is not enough to move the account: a borrowed laptop
    // or a stolen cookie must not be able to take the login identity with it.
    if (!bcrypt.compareSync(currentPassword, user.password_hash)) {
      await recordHit()
      return NextResponse.json(
        { success: false, error: "Current password is incorrect" },
        { status: 400 },
      )
    }

    if (newEmail === normalizeEmail(user.email)) {
      return NextResponse.json(
        { success: false, error: "That's already your email address" },
        { status: 400 },
      )
    }

    await recordHit()

    // Taken by someone else? Say exactly what we say when it is free, and
    // send nothing — otherwise this form is an account-lookup tool.
    const taken = await db
      .prepare("SELECT 1 AS found FROM users WHERE lower(email) = ? AND id != ?")
      .bind(newEmail, user.id)
      .first<{ found: number }>()

    if (!taken) {
      const token = await issueAuthToken(db, {
        userId: user.id,
        purpose: "email_change",
        newEmail,
      })
      const link = new URL("/auth/confirm-email", appUrl(request.url))
      link.searchParams.set("token", token)

      sendMailInBackground(
        composeMail({
          to: newEmail,
          subject: "Confirm your new Warpzone email",
          intro:
            "Someone asked to use this address for their Warpzone account. If it was you, confirm below and you'll sign in with this address from now on. The link works once and expires in one hour.",
          action: { label: "Confirm this address", url: link.toString() },
          footnote: "If you didn't ask for this, ignore this email and nothing will change.",
        }),
      )
    }

    return NextResponse.json(ACCEPTED)
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("POST /api/auth/email-change/request error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to request an email change" },
      { status: 500 },
    )
  }
}
