import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { authErrorResponse, requireSeller } from "@/lib/auth"
/**
 * GET /api/seller/auctions
 * Returns all auctions created by the authenticated seller.
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    const profile = await requireSeller(request, db)

    const result = await db
      .prepare(
        `SELECT
           id, title, description, category, condition, rarity, image_url,
           starting_price, current_bid, min_bid_increment,
           start_time, end_time, created_at, approval_status,
           CASE
             WHEN datetime('now') < start_time THEN 'upcoming'
             WHEN datetime('now') > end_time   THEN 'ended'
             ELSE 'active'
           END AS status
         FROM auctions
         WHERE seller_id = ?
         ORDER BY created_at DESC`
      )
      .bind(profile.profileId)
      .all()

    return NextResponse.json({ success: true, auctions: result.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Seller auctions fetch error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch auctions" }, { status: 500 })
  }
}
