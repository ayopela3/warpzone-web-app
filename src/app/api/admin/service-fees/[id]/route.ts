import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"
// ─────────────────────────────────────────────────────────────────────────────
// PATCH /api/admin/service-fees/[id]
// Marks a specific fee as paid (or bulk if id = seller_id), or reviews a
// seller-submitted payment (status 'pending_review').
// Body: { action: 'mark_paid' }
//     | { action: 'mark_paid_all_for_seller', seller_id: string }
//     | { action: 'confirm_payment' }   — pending_review -> paid
//     | { action: 'reject_payment' }    — pending_review -> unpaid (clears proof)
// ─────────────────────────────────────────────────────────────────────────────
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    await requireAdmin(request, db)

    const body = await request.json() as { action: string; seller_id?: string }

    if (body.action === "mark_paid_all_for_seller" && body.seller_id) {
      // Mark ALL unpaid or pending-review fees for a seller as paid
      await db.prepare(`
        UPDATE service_fees
        SET status = 'paid', paid_at = datetime('now'), updated_at = datetime('now')
        WHERE seller_id = ? AND status IN ('unpaid', 'pending_review')
      `).bind(body.seller_id).run()
    } else if (body.action === "mark_paid") {
      // Mark a single fee, regardless of its current unpaid/pending_review status
      await db.prepare(`
        UPDATE service_fees
        SET status = 'paid', paid_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ? AND status IN ('unpaid', 'pending_review')
      `).bind(id).run()
    } else if (body.action === "confirm_payment") {
      // Admin reviewed and accepts a seller's self-submitted payment proof
      const result = await db.prepare(`
        UPDATE service_fees
        SET status = 'paid', paid_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ? AND status = 'pending_review'
      `).bind(id).run()
      if (!result.meta.changes) {
        return NextResponse.json({ success: false, error: "Fee is not pending review" }, { status: 409 })
      }
    } else if (body.action === "reject_payment") {
      // Admin rejects the submitted proof — back to unpaid, proof cleared
      const result = await db.prepare(`
        UPDATE service_fees
        SET status = 'unpaid', payment_reference = NULL, payment_proof_url = NULL,
            submitted_at = NULL, updated_at = datetime('now')
        WHERE id = ? AND status = 'pending_review'
      `).bind(id).run()
      if (!result.meta.changes) {
        return NextResponse.json({ success: false, error: "Fee is not pending review" }, { status: 409 })
      }
    } else {
      return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 })
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/admin/service-fees/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to update fee" }, { status: 500 })
  }
}
