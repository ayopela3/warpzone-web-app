import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"
import type { PromoDiscountType } from "@/types"

const CODE_PATTERN = /^[A-Z0-9_-]{3,30}$/

type CreatePromoBody = {
  code?: string
  description?: string | null
  discount_type?: PromoDiscountType
  discount_value?: number
  max_discount_amount?: number | null
  min_order_amount?: number
  usage_limit?: number | null
  per_user_limit?: number
  starts_at?: string | null
  expires_at?: string | null
}

// ---------------------------------------------------------------------------
// GET /api/seller/promo-codes
// Lists the authenticated seller's own promo codes.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const seller = await requireSeller(request, db)

    const codes = await db
      .prepare(
        `SELECT id, seller_id, code, description, discount_type, discount_value,
                max_discount_amount, min_order_amount, usage_limit, used_count,
                per_user_limit, starts_at, expires_at, is_active, created_at, updated_at
         FROM promo_codes
         WHERE seller_id = ?
         ORDER BY created_at DESC`
      )
      .bind(seller.profileId)
      .all()

    return NextResponse.json({ success: true, promoCodes: codes.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/seller/promo-codes error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch promo codes" }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// POST /api/seller/promo-codes
// Body: { code, description?, discount_type, discount_value, max_discount_amount?,
//         min_order_amount?, usage_limit?, per_user_limit?, starts_at?, expires_at? }
// Creates a new store-specific promo code for the authenticated seller.
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const seller = await requireSeller(request, db)

    const rateLimitResult = await rateLimit(request, `promo-create:${seller.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 10,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const body = await request.json() as CreatePromoBody

    const code = body.code?.trim().toUpperCase() ?? ""
    if (!CODE_PATTERN.test(code)) {
      return NextResponse.json(
        { success: false, error: "Code must be 3-30 characters: letters, numbers, dashes or underscores" },
        { status: 400 }
      )
    }

    const discountType = body.discount_type
    if (discountType !== "percentage" && discountType !== "fixed") {
      return NextResponse.json({ success: false, error: "discount_type must be 'percentage' or 'fixed'" }, { status: 400 })
    }

    const discountValue = Number(body.discount_value)
    if (!Number.isFinite(discountValue) || discountValue <= 0) {
      return NextResponse.json({ success: false, error: "discount_value must be a positive number" }, { status: 400 })
    }
    if (discountType === "percentage" && discountValue > 100) {
      return NextResponse.json({ success: false, error: "Percentage discount cannot exceed 100" }, { status: 400 })
    }

    let maxDiscountAmount: number | null = null
    if (body.max_discount_amount !== undefined && body.max_discount_amount !== null) {
      maxDiscountAmount = Number(body.max_discount_amount)
      if (!Number.isFinite(maxDiscountAmount) || maxDiscountAmount < 0) {
        return NextResponse.json({ success: false, error: "max_discount_amount must be a non-negative number" }, { status: 400 })
      }
    }

    const minOrderAmount = body.min_order_amount !== undefined ? Number(body.min_order_amount) : 0
    if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
      return NextResponse.json({ success: false, error: "min_order_amount must be a non-negative number" }, { status: 400 })
    }

    let usageLimit: number | null = null
    if (body.usage_limit !== undefined && body.usage_limit !== null) {
      usageLimit = Number(body.usage_limit)
      if (!Number.isInteger(usageLimit) || usageLimit <= 0) {
        return NextResponse.json({ success: false, error: "usage_limit must be a positive whole number" }, { status: 400 })
      }
    }

    const perUserLimit = body.per_user_limit !== undefined ? Number(body.per_user_limit) : 1
    if (!Number.isInteger(perUserLimit) || perUserLimit < 0) {
      return NextResponse.json({ success: false, error: "per_user_limit must be a non-negative whole number" }, { status: 400 })
    }

    const startsAt = body.starts_at ? new Date(body.starts_at) : null
    if (body.starts_at && Number.isNaN(startsAt?.getTime())) {
      return NextResponse.json({ success: false, error: "Invalid starts_at date" }, { status: 400 })
    }
    const expiresAt = body.expires_at ? new Date(body.expires_at) : null
    if (body.expires_at && Number.isNaN(expiresAt?.getTime())) {
      return NextResponse.json({ success: false, error: "Invalid expires_at date" }, { status: 400 })
    }
    if (startsAt && expiresAt && startsAt >= expiresAt) {
      return NextResponse.json({ success: false, error: "starts_at must be before expires_at" }, { status: 400 })
    }

    const description = body.description?.trim() || null
    if (description && description.length > 300) {
      return NextResponse.json({ success: false, error: "Description is too long" }, { status: 400 })
    }

    const id = crypto.randomUUID()
    try {
      await db
        .prepare(
          `INSERT INTO promo_codes
             (id, seller_id, code, description, discount_type, discount_value,
              max_discount_amount, min_order_amount, usage_limit, per_user_limit,
              starts_at, expires_at, is_active, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, datetime('now'), datetime('now'))`
        )
        .bind(
          id,
          seller.profileId,
          code,
          description,
          discountType,
          discountValue,
          maxDiscountAmount,
          minOrderAmount,
          usageLimit,
          perUserLimit,
          startsAt ? startsAt.toISOString() : null,
          expiresAt ? expiresAt.toISOString() : null
        )
        .run()
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e)
      if (/UNIQUE/i.test(message)) {
        return NextResponse.json({ success: false, error: "You already have a promo code with this code" }, { status: 409 })
      }
      throw e
    }

    return NextResponse.json({ success: true, id })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("POST /api/seller/promo-codes error:", error)
    return NextResponse.json({ success: false, error: "Failed to create promo code" }, { status: 500 })
  }
}
