import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getDb } from "@/lib/db"
import { rateLimit, getClientIP, createRateLimitResponse, recordRateLimitHit } from "@/lib/rate-limit"
import { normalizeEmail, isValidEmail } from "@/lib/email"
import { applyAuthCookies, SESSION_TTL_SECONDS } from "@/lib/session-cookies"
/**
 * Accounts created per address per hour. Counted on creation only, so a
 * mistyped email or a short password never uses one up, and shaped by what
 * it actually prevents: bulk account creation, not a family of three signing
 * up from one connection.
 */
const SIGNUP_WINDOW_MS = 60 * 60 * 1000
const SIGNUP_MAX_ACCOUNTS = 5

export async function POST(request: NextRequest) {
  try {
    const clientIP = getClientIP(request)
    const signupKey = `signup:${clientIP}`

    const rateLimitResult = await rateLimit(request, signupKey, {
      windowMs: SIGNUP_WINDOW_MS,
      maxRequests: SIGNUP_MAX_ACCOUNTS,
      consume: false,
    })

    if (!rateLimitResult.success) {
      return createRateLimitResponse(rateLimitResult)
    }

    const body = await request.json()
    const { password } = body

    // Normalize first, then validate: the canonical address is what we store
    // and what every later lookup compares against.
    const email = normalizeEmail(body.email)

    // Input validation
    if (!isValidEmail(email)) {
      return NextResponse.json({ success: false, error: "A valid email is required" }, { status: 400 })
    }
    if (!password || typeof password !== "string") {
      return NextResponse.json({ success: false, error: "Password is required" }, { status: 400 })
    }
    if (password.length < 8) {
      return NextResponse.json({ success: false, error: "Password must be at least 8 characters" }, { status: 400 })
    }
    if (password.length > 128) {
      return NextResponse.json({ success: false, error: "Password must be 128 characters or fewer" }, { status: 400 })
    }

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    // Check if user already exists
    const existingUser = await db
      .prepare("SELECT id FROM users WHERE lower(email) = ?")
      .bind(email)
      .first()

    if (existingUser) {
      return NextResponse.json({ success: false, error: "Email already registered" }, { status: 400 })
    }

    // Hash password
    const passwordHash = bcrypt.hashSync(password, 10)

    // Generate IDs
    const userId = crypto.randomUUID()
    const profileId = crypto.randomUUID()

    // Create user
    await db
      .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, datetime('now'))")
      .bind(userId, email, passwordHash)
      .run()

    // Create profile with regular-user role
    await db
      .prepare(
        `INSERT INTO profiles (id, user_id, full_name, street, city, province, country, zip_code, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      )
      .bind(profileId, userId, "", "", "", "", "", "", "regular-user")
      .run()

    await recordRateLimitHit(request, signupKey)

    /**
     * Sign the new account in here rather than making the page call
     * /api/auth/signin straight afterwards. That second call had its own
     * rate limit, so a busy address could create the account and then refuse
     * the sign-in — leaving someone holding an account they appeared not to
     * have, told only that "sign in failed".
     */
    const sessionId = crypto.randomUUID()
    const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString()

    await db
      .prepare(
        "INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES (?, ?, ?, datetime('now'))",
      )
      .bind(sessionId, userId, expiresAt)
      .run()

    const response = NextResponse.json({
      success: true,
      sessionId,
      userId,
      userRole: "regular-user",
      profileComplete: false,
    })

    return applyAuthCookies(response, request, { sessionId, role: "regular-user" })
  } catch (error) {
    console.error("Signup error:", error)
    return NextResponse.json({ success: false, error: "Failed to create account" }, { status: 500 })
  }
}
