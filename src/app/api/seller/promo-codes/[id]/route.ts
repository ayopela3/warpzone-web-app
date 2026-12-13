import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"
import type { PromoDiscountType } from "@/types"

type UpdatePromoBody = {
  description?: string | null
  discount_type?: PromoDiscountType
  discount_value?: number
  max_discount_amount?: number | null
  min_order_amount?: number
  usage_limit?: number | null
  per_user_limit?: number
  starts_at?: string | null
  expires_at?: string | null
  is_active?: boolean
}

// ---------------------------------------------------------------------------
// PATCH /api/seller/promo-codes/[id]
// Body: any subset of the promo code's editable fields (e.g. { is_active: false }
// to pause a code, or updated discount/limit/date fields).
// Owner (or admin) only. The code text itself and used_count are immutable —
// create a new code instead of renaming one that may already be in use.
// ---------------------------------------------------------------------------
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const seller = await requireSeller(request, db)

    const existing = await db
      .prepare("SELECT id, seller_id, discount_type FROM promo_codes WHERE id = ?")
      .bind(id)
      .first<{ id: string; seller_id: string; discount_type: PromoDiscountType }>()

    if (!existing) {
      return NextResponse.json({ success: false, error: "Promo code not found" }, { status: 404 })
    }
    if (existing.seller_id !== seller.profileId && seller.role !== "admin") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
    }

    const body = await request.json() as UpdatePromoBody
    const effectiveDiscountType = body.discount_type ?? existing.discount_type

    const updates: string[] = []
    const values: (string | number | null)[] = []

    if (body.description !== undefined) {
      const description = body.description?.trim() || null
      if (description && description.length > 300) {
        return NextResponse.json({ success: false, error: "Description is too long" }, { status: 400 })
      }
      updates.push("description = ?")
      values.push(description)
    }

    if (body.discount_type !== undefined) {
      if (body.discount_type !== "percentage" && body.discount_type !== "fixed") {
        return NextResponse.json({ success: false, error: "discount_type must be 'percentage' or 'fixed'" }, { status: 400 })
      }
      updates.push("discount_type = ?")
      values.push(body.discount_type)
    }

    if (body.discount_value !== undefined) {
      const discountValue = Number(body.discount_value)
      if (!Number.isFinite(discountValue) || discountValue <= 0) {
        return NextResponse.json({ success: false, error: "discount_value must be a positive number" }, { status: 400 })
      }
      if (effectiveDiscountType === "percentage" && discountValue > 100) {
        return NextResponse.json({ success: false, error: "Percentage discount cannot exceed 100" }, { status: 400 })
      }
      updates.push("discount_value = ?")
      values.push(discountValue)
    }

    if (body.max_discount_amount !== undefined) {
      if (body.max_discount_amount === null) {
        updates.push("max_discount_amount = ?")
        values.push(null)
      } else {
        const maxDiscountAmount = Number(body.max_discount_amount)
        if (!Number.isFinite(maxDiscountAmount) || maxDiscountAmount < 0) {
          return NextResponse.json({ success: false, error: "max_discount_amount must be a non-negative number" }, { status: 400 })
        }
        updates.push("max_discount_amount = ?")
        values.push(maxDiscountAmount)
      }
    }

    if (body.min_order_amount !== undefined) {
      const minOrderAmount = Number(body.min_order_amount)
      if (!Number.isFinite(minOrderAmount) || minOrderAmount < 0) {
        return NextResponse.json({ success: false, error: "min_order_amount must be a non-negative number" }, { status: 400 })
      }
      updates.push("min_order_amount = ?")
      values.push(minOrderAmount)
    }

    if (body.usage_limit !== undefined) {
      if (body.usage_limit === null) {
        updates.push("usage_limit = ?")
        values.push(null)
      } else {
        const usageLimit = Number(body.usage_limit)
        if (!Number.isInteger(usageLimit) || usageLimit <= 0) {
          return NextResponse.json({ success: false, error: "usage_limit must be a positive whole number" }, { status: 400 })
        }
        updates.push("usage_limit = ?")
        values.push(usageLimit)
      }
    }

    if (body.per_user_limit !== undefined) {
      const perUserLimit = Number(body.per_user_limit)
      if (!Number.isInteger(perUserLimit) || perUserLimit < 0) {
        return NextResponse.json({ success: false, error: "per_user_limit must be a non-negative whole number" }, { status: 400 })
      }
      updates.push("per_user_limit = ?")
      values.push(perUserLimit)
    }

    if (body.starts_at !== undefined) {
      if (body.starts_at === null) {
        updates.push("starts_at = ?")
        values.push(null)
      } else {
        const startsAt = new Date(body.starts_at)
        if (Number.isNaN(startsAt.getTime())) {
          return NextResponse.json({ success: false, error: "Invalid starts_at date" }, { status: 400 })
        }
        updates.push("starts_at = ?")
        values.push(startsAt.toISOString())
      }
    }

    if (body.expires_at !== undefined) {
      if (body.expires_at === null) {
        updates.push("expires_at = ?")
        values.push(null)
      } else {
        const expiresAt = new Date(body.expires_at)
        if (Number.isNaN(expiresAt.getTime())) {
          return NextResponse.json({ success: false, error: "Invalid expires_at date" }, { status: 400 })
        }
        updates.push("expires_at = ?")
        values.push(expiresAt.toISOString())
      }
    }

    if (body.is_active !== undefined) {
      updates.push("is_active = ?")
      values.push(body.is_active ? 1 : 0)
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: "No fields to update" }, { status: 400 })
    }

    updates.push("updated_at = datetime('now')")
    values.push(id)

    await db
      .prepare(`UPDATE promo_codes SET ${updates.join(", ")} WHERE id = ?`)
      .bind(...values)
      .run()

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/seller/promo-codes/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to update promo code" }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/seller/promo-codes/[id]
// Owner (or admin) only. Past redemptions (promo_code_redemptions) are kept
// for order history even after the code itself is deleted — orders.promo_code_id
// is set to NULL via ON DELETE SET NULL, but discount_amount stays on the order.
// ---------------------------------------------------------------------------
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const seller = await requireSeller(request, db)

    const existing = await db
      .prepare("SELECT id, seller_id FROM promo_codes WHERE id = ?")
      .bind(id)
      .first<{ id: string; seller_id: string }>()

    if (!existing) {
      return NextResponse.json({ success: false, error: "Promo code not found" }, { status: 404 })
    }
    if (existing.seller_id !== seller.profileId && seller.role !== "admin") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
    }

    await db.prepare("DELETE FROM promo_codes WHERE id = ?").bind(id).run()

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("DELETE /api/seller/promo-codes/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to delete promo code" }, { status: 500 })
  }
}
