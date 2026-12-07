import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// PATCH /api/admin/orders/[id]/status - update order status
// Body: { status: OrderStatus, notes?: string }
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    
    // Validate ID format
    if (!id || id.length < 10) {
      return NextResponse.json({ success: false, error: "Invalid order ID" }, { status: 400 })
    }

    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    await requireAdmin(request, db)

    let body
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ success: false, error: "Invalid request body" }, { status: 400 })
    }

    const { status } = body

    // Validate status
    const validStatuses = [
      "pending_payment",
      "payment_submitted", 
      "confirming_payment",
      "confirmed",
      "processing",
      "ready_for_pickup",
      "shortlisted",
      "out_of_stock",
      "cancelled"
    ]

    if (!status || !validStatuses.includes(status)) {
      return NextResponse.json({ success: false, error: "Invalid status" }, { status: 400 })
    }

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

    // Update order status and sync payment_status
    let paymentStatus = "pending"
    if (status === "confirmed") {
      paymentStatus = "approved"
    } else if (status === "cancelled") {
      paymentStatus = "rejected"
    } else if (status === "confirming_payment") {
      paymentStatus = "pending"
    }

    const result = await db.prepare(`
      UPDATE orders 
      SET status = ?,
          payment_status = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).bind(status, paymentStatus, id).run()

    if (result.meta.changes === 0) {
      return NextResponse.json({ success: false, error: "No rows updated" }, { status: 400 })
    }

    return NextResponse.json({
      success: true,
      message: "Order status updated successfully",
      order_id: id,
      old_status: order.status,
      new_status: status
    })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Order status update error:", error)
    return NextResponse.json({
      success: false,
      error: "Failed to update order status",
    }, { status: 500 })
  }
}
