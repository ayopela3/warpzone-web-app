import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveSession } from "@/lib/auth"

export const runtime = "edge"

/**
 * GET /api/user/redemptions
 * Returns all redemption requests for the authenticated user.
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const session = await resolveSession(request, db)
    if (!session) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })
    const userId = session.userId

    const rows = await db.prepare(`
      SELECT
        rr.id,
        rr.reward_item_id,
        rr.points_spent,
        rr.status,
        rr.note,
        rr.created_at,
        ri.name      AS item_name,
        ri.image_url AS item_image_url
      FROM reward_redemptions rr
      LEFT JOIN reward_items ri ON rr.reward_item_id = ri.id
      WHERE rr.user_id = ?
      ORDER BY rr.created_at DESC
    `).bind(userId).all()

    return NextResponse.json({ success: true, redemptions: rows.results })
  } catch (error) {
    console.error("GET /api/user/redemptions error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch redemptions" }, { status: 500 })
  }
}
