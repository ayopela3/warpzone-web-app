import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// GET /api/seller/refunds — list pending + settled refund requests for seller
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const profile = await requireSeller(request, db)

    const { searchParams } = new URL(request.url)
    const showSettled = searchParams.get("settled") === "true"

    const typeFilter = showSettled ? "wt.type IN ('refund_request', 'refunded')" : "wt.type = 'refund_request'"

    const rows = await db
      .prepare(`
        SELECT
          wt.id,
          wt.user_id,
          wt.type,
          wt.amount,
          wt.source_id   AS reservation_id,
          wt.note,
          wt.created_at,
          p.full_name    AS buyer_name,
          u.email        AS buyer_email,
          po.title       AS pre_order_title
        FROM wallet_transactions wt
        LEFT JOIN users u ON wt.user_id = u.id
        LEFT JOIN profiles p ON p.user_id = u.id
        LEFT JOIN pre_order_reservations por ON wt.source_id = por.id
        LEFT JOIN pre_orders po ON por.pre_order_id = po.id
        WHERE wt.seller_id = ? AND ${typeFilter}
        ORDER BY wt.created_at DESC
      `)
      .bind(profile.profileId)
      .all<Record<string, unknown>>()

    return NextResponse.json({ success: true, refunds: rows.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/seller/refunds error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch refunds" }, { status: 500 })
  }
}
