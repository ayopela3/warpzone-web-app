import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

// ---------------------------------------------------------------------------
// GET /api/admin/verifications
// Lists seller verification applications (most recent first) with the
// seller's identity and a track-record snapshot, so the admin can do the
// manual doc review + track-record check without opening several tabs.
// Optional ?status=pending|approved|rejected filters; defaults to all.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    await requireAdmin(request, db)

    const status = request.nextUrl.searchParams.get("status")
    const validStatuses = ["pending", "approved", "rejected"]
    const whereClause = status && validStatuses.includes(status) ? "WHERE sv.status = ?" : ""

    const query = `
      SELECT
        sv.id, sv.seller_id, sv.id_document_url, sv.business_doc_url, sv.notes,
        sv.status, sv.reviewed_by, sv.review_note, sv.submitted_at, sv.reviewed_at,
        p.full_name AS seller_name, p.business_name AS seller_business,
        p.verification_status AS current_verification_status,
        u.email AS seller_email,
        (SELECT COUNT(*) FROM products WHERE created_by = sv.seller_id AND approval_status = 'approved') AS approved_products,
        (SELECT COUNT(*) FROM orders WHERE seller_id = sv.seller_id AND status IN ('confirmed', 'ready_for_pickup')) AS fulfilled_orders,
        CAST((julianday('now') - julianday(p.created_at)) AS INTEGER) AS account_age_days
      FROM seller_verifications sv
      JOIN profiles p ON p.id = sv.seller_id
      JOIN users u ON u.id = p.user_id
      ${whereClause}
      ORDER BY sv.submitted_at DESC
    `

    const rows = whereClause
      ? await db.prepare(query).bind(status).all<Record<string, unknown>>()
      : await db.prepare(query).all<Record<string, unknown>>()

    return NextResponse.json({ success: true, verifications: rows.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/admin/verifications error:", error)
    return NextResponse.json({ success: false, error: "Failed to load verification applications" }, { status: 500 })
  }
}
