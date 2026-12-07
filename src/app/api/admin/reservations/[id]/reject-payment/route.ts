import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// POST /api/admin/reservations/[id]/reject-payment — admin rejects payment
// Body: { reason?: string }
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

    const body = await request.json().catch(() => ({}))

    // Check reservation exists
    const reservation = await db
      .prepare("SELECT id FROM pre_order_reservations WHERE id = ?")
      .bind(id)
      .first<{ id: string }>()

    if (!reservation) {
      return NextResponse.json({ success: false, error: "Reservation not found" }, { status: 404 })
    }

    // Update reservation as rejected/refunded
    await db.prepare(`
      UPDATE pre_order_reservations
      SET paid = 0, is_paid = 0, total_paid = 0, allocation_status = 'refunded'
      WHERE id = ?
    `).bind(id).run()

    return NextResponse.json({
      success: true,
      message: "Payment rejected successfully",
      reason: body.reason || null
    })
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
