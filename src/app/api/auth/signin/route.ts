import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getDb } from "@/lib/db"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"
import { applyAuthCookies, SESSION_TTL_SECONDS } from "@/lib/session-cookies"
import { normalizeEmail } from "@/lib/email"
export async function POST(request: NextRequest) {
  try {
    // Rate limiting: 5 attempts per minute per IP
    const clientIP = getClientIP(request)
    const rateLimitResult = await rateLimit(request, `signin:${clientIP}`, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 5,
    })

    if (!rateLimitResult.success) {
      return createRateLimitResponse(rateLimitResult)
    }

    const body = await request.json()
    const { password } = body

    // Match the canonical form stored by signup, so case and stray whitespace
    // in the sign-in field never look like "no such account".
    const email = normalizeEmail(body.email)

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
      return NextResponse.json(
        { success: false, error: "Invalid credentials" },
        { status: 401 },
      )
    }

    // Verify password
    const isValidPassword = bcrypt.compareSync(password, user.password_hash)
    if (!isValidPassword) {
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
