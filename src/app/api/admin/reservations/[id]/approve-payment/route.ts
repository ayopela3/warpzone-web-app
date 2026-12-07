import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// POST /api/admin/reservations/[id]/approve-payment — admin approves payment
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

    // Get reservation details
    const reservation = await db
      .prepare(`
        SELECT pre_order_id, quantity, unit_price, downpayment_amount
        FROM pre_order_reservations 
        WHERE id = ?
      `)
      .bind(id)
      .first<{ pre_order_id: string; quantity: number; unit_price: number; downpayment_amount: number | null }>()

    if (!reservation) {
      return NextResponse.json({ success: false, error: "Reservation not found" }, { status: 404 })
    }

    // Calculate payment amount
    const totalAmount = reservation.quantity * reservation.unit_price

    // Update reservation as paid and set allocation status
    await db.prepare(`
      UPDATE pre_order_reservations
      SET paid = 1, is_paid = 1, total_paid = ?, allocation_status = 'allocated'
      WHERE id = ?
    `).bind(totalAmount, id).run()

    return NextResponse.json({ success: true, message: "Payment approved successfully" })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Payment approval error:", error)
    return NextResponse.json({
      success: false,
      error: "Failed to approve payment",
    }, { status: 500 })
  }
}
