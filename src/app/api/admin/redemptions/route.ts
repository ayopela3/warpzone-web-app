import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

/** GET /api/admin/redemptions — all redemption requests with user + item info */
export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    await requireAdmin(request, db)

    const { searchParams } = new URL(request.url)
    const status = searchParams.get("status")
    const where = status ? "WHERE rr.status = ?" : ""
    const params = status ? [status] : []

    const rows = await db.prepare(`
      SELECT
        rr.id,
        rr.user_id,
        rr.reward_item_id,
        rr.points_spent,
        rr.status,
        rr.note,
        rr.created_at,
        rr.updated_at,
        ri.name        AS item_name,
        ri.image_url   AS item_image_url,
        ri.points_cost AS item_points_cost,
        p.full_name    AS user_name,
        u.email        AS user_email
      FROM reward_redemptions rr
      LEFT JOIN reward_items ri ON rr.reward_item_id = ri.id
      LEFT JOIN users u         ON rr.user_id = u.id
      LEFT JOIN profiles p      ON rr.user_id = p.user_id
      ${where}
      ORDER BY rr.created_at DESC
    `).bind(...params).all()

    return NextResponse.json({ success: true, redemptions: rows.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/admin/redemptions error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch redemptions" }, { status: 500 })
  }
}
