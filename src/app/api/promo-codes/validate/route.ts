import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAuth, authErrorResponse } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

type ValidateBody = {
  code?: string
  seller_id?: string
  subtotal?: number
}

type PromoRow = {
  id: string
  code: string
  discount_type: "percentage" | "fixed"
  discount_value: number
  max_discount_amount: number | null
  min_order_amount: number
  usage_limit: number | null
  used_count: number
  per_user_limit: number
  starts_at: string | null
  expires_at: string | null
}

/** Compute the discount for a subtotal, capped so it never exceeds the subtotal itself. */
function computeDiscount(promo: PromoRow, subtotal: number): number {
  const raw = promo.discount_type === "percentage"
    ? subtotal * (promo.discount_value / 100)
    : promo.discount_value
  const capped = promo.max_discount_amount != null ? Math.min(raw, promo.max_discount_amount) : raw
  return Math.min(Math.max(capped, 0), subtotal)
}

// ---------------------------------------------------------------------------
// POST /api/promo-codes/validate
// Body: { code, seller_id, subtotal }
// Buyer-facing preview: checks a code is valid for this seller/subtotal/user
// without redeeming it. The authoritative, race-safe redemption happens when
// the order is actually created (see src/app/api/orders/route.ts).
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const session = await requireAuth(request, db)

    const rateLimitResult = await rateLimit(request, `promo-validate:${session.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 20,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const body = await request.json() as ValidateBody
    const code = body.code?.trim().toUpperCase() ?? ""
    const sellerId = body.seller_id ?? ""
    const subtotal = Number(body.subtotal)

    if (!code || !sellerId) {
      return NextResponse.json({ success: false, error: "code and seller_id are required" }, { status: 400 })
    }
    if (!Number.isFinite(subtotal) || subtotal <= 0) {
      return NextResponse.json({ success: false, error: "Invalid subtotal" }, { status: 400 })
    }

    const promo = await db
      .prepare(
        `SELECT id, code, discount_type, discount_value, max_discount_amount,
                min_order_amount, usage_limit, used_count, per_user_limit, starts_at, expires_at
         FROM promo_codes
         WHERE seller_id = ? AND code = ? AND is_active = 1`
      )
      .bind(sellerId, code)
      .first<PromoRow>()

    if (!promo) {
      return NextResponse.json({ success: false, error: "Invalid promo code" }, { status: 404 })
    }

    const now = new Date()
    if (promo.starts_at && new Date(promo.starts_at) > now) {
      return NextResponse.json({ success: false, error: "This promo code is not active yet" }, { status: 400 })
    }
    if (promo.expires_at && new Date(promo.expires_at) < now) {
      return NextResponse.json({ success: false, error: "This promo code has expired" }, { status: 400 })
    }
    if (promo.usage_limit != null && promo.used_count >= promo.usage_limit) {
      return NextResponse.json({ success: false, error: "This promo code has reached its usage limit" }, { status: 400 })
    }
    if (subtotal < promo.min_order_amount) {
      return NextResponse.json(
        { success: false, error: `Minimum order of ${promo.min_order_amount} required for this code` },
        { status: 400 }
      )
    }

    if (promo.per_user_limit > 0) {
      const redeemed = await db
        .prepare("SELECT COUNT(*) as count FROM promo_code_redemptions WHERE promo_code_id = ? AND user_id = ?")
        .bind(promo.id, session.userId)
        .first<{ count: number }>()
      if ((redeemed?.count ?? 0) >= promo.per_user_limit) {
        return NextResponse.json({ success: false, error: "You've already used this promo code" }, { status: 400 })
      }
    }

    const discountAmount = computeDiscount(promo, subtotal)

    return NextResponse.json({
      success: true,
      promoCode: {
        id: promo.id,
        code: promo.code,
        discount_type: promo.discount_type,
        discount_value: promo.discount_value,
      },
      discountAmount,
      finalTotal: subtotal - discountAmount,
    })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("POST /api/promo-codes/validate error:", error)
    return NextResponse.json({ success: false, error: "Failed to validate promo code" }, { status: 500 })
  }
}
