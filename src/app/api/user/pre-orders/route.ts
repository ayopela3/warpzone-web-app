import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveSession } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// GET /api/user/pre-orders — buyer's own reservations with pre-order details
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const session = await resolveSession(request, db)
    if (!session) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })

    const result = await db
      .prepare(
        `SELECT
           por.id, por.pre_order_id, por.user_id, por.quantity, por.reserved_at,
           por.paid, por.allocation_status,
           po.title, po.game, po.image_url, po.price, po.release_date, po.status
         FROM pre_order_reservations por
         JOIN pre_orders po ON por.pre_order_id = po.id
         WHERE por.user_id = ?
         ORDER BY por.reserved_at DESC`
      )
      .bind(session.userId)
      .all<Record<string, unknown>>()

    return NextResponse.json({ success: true, reservations: result.results })
  } catch (error) {
    console.error("User pre-orders fetch error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch pre-orders" }, { status: 500 })
  }
}
