import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

// ---------------------------------------------------------------------------
// PATCH /api/admin/verifications/[id]
// Body: { action: "approve" | "reject"; reviewNote?: string }
// Approve → profiles.verification_status = 'verified' (skips admin approval
// on future listings/products, wired up in Module 4). Reject → 'rejected',
// seller may re-apply. Only acts on a still-pending application (guards
// against a double-click settling the same row twice).
// ---------------------------------------------------------------------------
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const admin = await requireAdmin(request, db)
    const { id } = await params

    const body = await request.json() as { action?: unknown; reviewNote?: unknown }
    const action = body.action
    if (action !== "approve" && action !== "reject") {
      return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 })
    }
    const reviewNote = typeof body.reviewNote === "string" && body.reviewNote.trim() ? body.reviewNote.trim().slice(0, 1000) : null

    const verification = await db
      .prepare("SELECT seller_id, status FROM seller_verifications WHERE id = ?")
      .bind(id)
      .first<{ seller_id: string; status: string }>()

    if (!verification) {
      return NextResponse.json({ success: false, error: "Verification application not found" }, { status: 404 })
    }
    if (verification.status !== "pending") {
      return NextResponse.json({ success: false, error: "This application has already been reviewed" }, { status: 409 })
    }

    const newStatus = action === "approve" ? "approved" : "rejected"
    const result = await db
      .prepare(
        `UPDATE seller_verifications
         SET status = ?, reviewed_by = ?, review_note = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ? AND status = 'pending'`
      )
      .bind(newStatus, admin.profileId, reviewNote, id)
      .run()

    if (!result.meta.changes) {
      return NextResponse.json({ success: false, error: "This application has already been reviewed" }, { status: 409 })
    }

    if (action === "approve") {
      await db
        .prepare("UPDATE profiles SET verification_status = 'verified', verified_at = datetime('now'), updated_at = datetime('now') WHERE id = ?")
        .bind(verification.seller_id)
        .run()
    } else {
      await db
        .prepare("UPDATE profiles SET verification_status = 'rejected', updated_at = datetime('now') WHERE id = ?")
        .bind(verification.seller_id)
        .run()
    }

    return NextResponse.json({ success: true, status: newStatus })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/admin/verifications/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to review verification application" }, { status: 500 })
  }
}
