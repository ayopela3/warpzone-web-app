import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// PATCH /api/admin/reservations/[id]/allocation-status — admin updates allocation status
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    await requireAdmin(request, db)

    const { allocation_status } = await request.json()

    // Validate allocation status
    const validStatuses = ["pending", "allocated", "shortlisted", "refunded"]
    if (!allocation_status || !validStatuses.includes(allocation_status)) {
      return NextResponse.json({ success: false, error: "Invalid allocation status" }, { status: 400 })
    }

    // Check if reservation exists
    const reservation = await db
      .prepare("SELECT id FROM pre_order_reservations WHERE id = ?")
      .bind(id)
      .first<{ id: string }>()

    if (!reservation) {
      return NextResponse.json({ success: false, error: "Reservation not found" }, { status: 404 })
    }

    // Update allocation status
    const result = await db.prepare(`
      UPDATE pre_order_reservations
      SET allocation_status = ?
      WHERE id = ?
    `).bind(allocation_status, id).run()

    if (result.meta.changes === 0) {
      return NextResponse.json({ success: false, error: "No rows updated" }, { status: 400 })
    }

    return NextResponse.json({ success: true, message: "Allocation status updated successfully" })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Allocation status update error:", error)
    return NextResponse.json({ success: false, error: "Failed to update allocation status" }, { status: 500 })
  }
}
