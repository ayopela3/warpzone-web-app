import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveSession } from "@/lib/auth"

export const runtime = "edge"

/**
 * GET /api/user/points
 * Returns the authenticated user's current point balance and last 20 transactions.
 * The point monetary value is intentionally NOT returned to the user.
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const session = await resolveSession(request, db)
    if (!session) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })
    const userId = session.userId

    const [balanceRow, history] = await Promise.all([
      db.prepare("SELECT COALESCE(SUM(points), 0) AS balance FROM points_ledger WHERE user_id = ?")
        .bind(userId)
        .first<{ balance: number }>(),
      db.prepare(`
        SELECT id, type, points, source_type, source_id, note, created_at
        FROM points_ledger
        WHERE user_id = ?
        ORDER BY created_at DESC
        LIMIT 20
      `).bind(userId).all<{
        id: string
        type: string
        points: number
        source_type: string | null
        source_id: string | null
        note: string | null
        created_at: string
      }>(),
    ])

    return NextResponse.json({
      success: true,
      balance: balanceRow?.balance ?? 0,
      history: history.results,
    })
  } catch (error) {
    console.error("GET /api/user/points error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch points" }, { status: 500 })
  }
}
