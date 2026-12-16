import { NextRequest, NextResponse } from "next/server"
import bcrypt from "bcryptjs"
import { getDb } from "@/lib/db"
import { resolveUser } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"
import { normalizeEmail, isValidEmail } from "@/lib/email"

/**
 * POST /api/auth/become-seller
 *
 * Two paths, chosen by whether the caller is signed in:
 *
 *   signed in  → UPGRADE the existing account to pending-seller. No new row.
 *   signed out → create a new pending-seller account.
 *
 * The upgrade path exists because the previous version always inserted a new
 * user, so any customer who clicked "Sell with us" ended up with two accounts
 * on two emails and no way to merge them.
 */

/** Profile fields the seller application cannot be submitted without. */
const REQUIRED_FIELDS = [
  ["fullName", "Full name"],
  ["street", "Street address"],
  ["city", "City"],
  ["province", "Province/State"],
  ["country", "Country"],
  ["zipCode", "ZIP code"],
  ["businessName", "Business name"],
] as const

/** Upper bounds, so a malformed client cannot push unbounded text into D1. */
const MAX_FIELD_LENGTH = 200

interface SellerApplication {
  fullName: string
  street: string
  city: string
  province: string
  country: string
  zipCode: string
  businessName: string
  phoneNumber: string
}

type ApplicationResult =
  | { ok: true; application: SellerApplication }
  | { ok: false; error: string }

function readApplication(body: Record<string, unknown>): ApplicationResult {
  const values: Record<string, string> = {}

  for (const [field, label] of REQUIRED_FIELDS) {
    const raw = body[field]
    const value = typeof raw === "string" ? raw.trim() : ""

    if (!value) return { ok: false, error: `${label} is required` }
    if (value.length > MAX_FIELD_LENGTH) {
      return { ok: false, error: `${label} must be ${MAX_FIELD_LENGTH} characters or fewer` }
    }
    values[field] = value
  }

  const phoneRaw = body.phoneNumber
  const phoneNumber = typeof phoneRaw === "string" ? phoneRaw.trim() : ""
  if (phoneNumber.length > MAX_FIELD_LENGTH) {
    return { ok: false, error: `Phone number must be ${MAX_FIELD_LENGTH} characters or fewer` }
  }

  return {
    ok: true,
    application: {
      fullName: values.fullName,
      street: values.street,
      city: values.city,
      province: values.province,
      country: values.country,
      zipCode: values.zipCode,
      businessName: values.businessName,
      phoneNumber,
    },
  }
}

export async function POST(request: NextRequest) {
  try {
    // Rate limiting: 3 applications per minute per IP. Matches /api/auth/signup —
    // without it this endpoint is unauthenticated account creation.
    const clientIP = getClientIP(request)
    const rateLimitResult = await rateLimit(request, `become-seller:${clientIP}`, {
      windowMs: 60 * 1000,
      maxRequests: 3,
    })

    if (!rateLimitResult.success) {
      return createRateLimitResponse(rateLimitResult)
    }

    const body = (await request.json()) as Record<string, unknown>

    const parsed = readApplication(body)
    if (!parsed.ok) {
      return NextResponse.json({ success: false, error: parsed.error }, { status: 400 })
    }
    const application = parsed.application

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    const session = await resolveUser(request, db)

    // ---------------------------------------------------------------------
    // Signed in → upgrade this account in place.
    // The submitted email is ignored on purpose: a session must never be able
    // to move itself onto another address.
    // ---------------------------------------------------------------------
    if (session) {
      if (session.isBanned) {
        return NextResponse.json(
          { success: false, error: "Your account is suspended and cannot apply to sell." },
          { status: 403 }
        )
      }

      if (session.role === "seller" || session.role === "admin") {
        return NextResponse.json(
          { success: false, code: "ALREADY_SELLER", error: "This account can already sell." },
          { status: 400 }
        )
      }

      if (session.role === "pending-seller") {
        return NextResponse.json(
          {
            success: false,
            code: "APPLICATION_PENDING",
            error: "Your seller application is already awaiting review.",
          },
          { status: 400 }
        )
      }

      await db
        .prepare(
          `UPDATE profiles
              SET full_name    = ?,
                  street       = ?,
                  city         = ?,
                  province     = ?,
                  country      = ?,
                  zip_code     = ?,
                  phone_number = COALESCE(NULLIF(?, ''), phone_number),
                  business_name = ?,
                  role         = 'pending-seller',
                  updated_at   = datetime('now')
            WHERE user_id = ?`
        )
        .bind(
          application.fullName,
          application.street,
          application.city,
          application.province,
          application.country,
          application.zipCode,
          application.phoneNumber,
          application.businessName,
          session.userId
        )
        .run()

      return NextResponse.json({ success: true, upgraded: true })
    }

    // ---------------------------------------------------------------------
    // Signed out → create a new pending-seller account.
    // ---------------------------------------------------------------------
    const email = normalizeEmail(body.email)
    const password = body.password

    if (!isValidEmail(email)) {
      return NextResponse.json({ success: false, error: "A valid email is required" }, { status: 400 })
    }
    if (!password || typeof password !== "string") {
      return NextResponse.json({ success: false, error: "Password is required" }, { status: 400 })
    }
    if (password.length < 8) {
      return NextResponse.json(
        { success: false, error: "Password must be at least 8 characters" },
        { status: 400 }
      )
    }
    if (password.length > 128) {
      return NextResponse.json(
        { success: false, error: "Password must be 128 characters or fewer" },
        { status: 400 }
      )
    }

    const existingUser = await db
      .prepare("SELECT id FROM users WHERE lower(email) = ?")
      .bind(email)
      .first()

    // Point them at the upgrade instead of letting them make a second account
    // on a different address — the exact trap that produced duplicate users.
    if (existingUser) {
      return NextResponse.json(
        {
          success: false,
          code: "ACCOUNT_EXISTS",
          error:
            "That email already has an account. Sign in first, then apply to sell — we'll upgrade the account you already have.",
        },
        { status: 409 }
      )
    }

    const passwordHash = bcrypt.hashSync(password, 10)
    const userId = crypto.randomUUID()
    const profileId = crypto.randomUUID()

    await db
      .prepare("INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, datetime('now'))")
      .bind(userId, email, passwordHash)
      .run()

    // pending-seller — an admin must approve before full seller access.
    await db
      .prepare(
        `INSERT INTO profiles (id, user_id, full_name, street, city, province, country, zip_code, phone_number, role, business_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
      )
      .bind(
        profileId,
        userId,
        application.fullName,
        application.street,
        application.city,
        application.province,
        application.country,
        application.zipCode,
        application.phoneNumber || null,
        "pending-seller",
        application.businessName
      )
      .run()

    return NextResponse.json({ success: true, upgraded: false })
  } catch (error) {
    // Two requests racing on the same address: the UNIQUE index decides, and
    // the loser gets the same guidance as a plain duplicate rather than a 500.
    if (error instanceof Error && /UNIQUE constraint failed: users\.email/i.test(error.message)) {
      return NextResponse.json(
        {
          success: false,
          code: "ACCOUNT_EXISTS",
          error:
            "That email already has an account. Sign in first, then apply to sell — we'll upgrade the account you already have.",
        },
        { status: 409 }
      )
    }

    console.error("Seller signup error:", error)
    return NextResponse.json({ success: false, error: "Failed to create account" }, { status: 500 })
  }
}
