import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// POST /api/admin/payments/[id]/reject - reject a specific payment
// Body: { reason: string, notes?: string }
// ---------------------------------------------------------------------------

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    await requireAdmin(request, db)

    const { reason } = await request.json()
    
    if (!reason || reason.trim() === "") {
      return NextResponse.json({ success: false, error: "Rejection reason is required" }, { status: 400 })
    }

    try {
      // Get current order (simplified query without joins)
      const order = await db
        .prepare(`
          SELECT status, user_id, seller_id
          FROM orders
          WHERE id = ?
        `)
        .bind(id)
        .first<{ status: string; user_id: string; seller_id: string }>()

      if (!order) {
        return NextResponse.json({ success: false, error: "Order not found" }, { status: 404 })
      }

      // Update order status and payment status
      const result = await db.prepare(`
        UPDATE orders 
        SET status = 'cancelled',
            payment_status = 'rejected',
            payment_rejected_at = datetime('now'),
            updated_at = datetime('now')
        WHERE id = ?
      `).bind(id).run()

      if (result.meta.changes === 0) {
        return NextResponse.json({ success: false, error: "No rows updated" }, { status: 400 })
      }

      // Check if this order has pre-order items and update corresponding reservations
      const preOrderItems = await db.prepare(`
        SELECT oi.pre_order_id, o.user_id
        FROM order_items oi
        JOIN orders o ON o.id = oi.order_id
        WHERE oi.order_id = ? AND oi.pre_order_id IS NOT NULL
      `).bind(id).all<{ pre_order_id: string; user_id: string }>()

      for (const item of preOrderItems.results) {
        await db.prepare(`
          UPDATE pre_order_reservations
          SET allocation_status = 'refunded', updated_at = datetime('now')
          WHERE pre_order_id = ? AND user_id = ?
        `).bind(item.pre_order_id, item.user_id).run()
      }

      return NextResponse.json({
        success: true,
        message: "Payment rejected successfully",
        order_id: id,
        status: "cancelled",
        rejection_reason: reason.trim()
      })
    } catch (error) {
      console.error("Payment rejection error:", error)
      return NextResponse.json({
        success: false,
        error: "Failed to reject payment",
      }, { status: 500 })
    }
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Payment rejection error:", error)
    return NextResponse.json({
      success: false,
      error: "Failed to reject payment",
    }, { status: 500 })
  }
}
