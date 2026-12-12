import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { authErrorResponse, requireAdmin } from "@/lib/auth"

// ---------------------------------------------------------------------------
// GET /api/admin/auctions?approvalStatus=pending
// Lists auctions for the admin moderation queue. Defaults to 'pending' (the
// ones an unverified seller's auction waits in); pass ?approvalStatus=all
// for the full list, used for the needs_review spot-check of auto-approved
// verified-seller auctions.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    await requireAdmin(request, db)

    const approvalStatus = request.nextUrl.searchParams.get("approvalStatus") ?? "pending"
    const validStatuses = ["pending", "approved", "rejected"]
    const whereClause = validStatuses.includes(approvalStatus) ? "WHERE a.approval_status = ?" : ""

    const query = `
      SELECT
        a.id, a.title, a.description, a.category, a.condition, a.rarity, a.image_url,
        a.starting_price, a.min_bid_increment, a.start_time, a.end_time,
        a.approval_status, a.needs_review, a.created_at,
        pr.full_name AS seller_name, pr.business_name AS seller_business
      FROM auctions a
      LEFT JOIN profiles pr ON a.seller_id = pr.id
      ${whereClause}
      ORDER BY a.created_at DESC
    `

    const rows = whereClause
      ? await db.prepare(query).bind(approvalStatus).all<Record<string, unknown>>()
      : await db.prepare(query).all<Record<string, unknown>>()

    return NextResponse.json({ success: true, auctions: rows.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/admin/auctions error:", error)
    return NextResponse.json({ success: false, error: "Failed to load auctions" }, { status: 500 })
  }
}
