import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveSession } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// GET /api/user/wallet — buyer's credit balance + transaction history
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const session = await resolveSession(request, db)
    if (!session) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })
    const userId = session.userId

    const wallet = await db
      .prepare("SELECT amount FROM wallet_credits WHERE user_id = ?")
      .bind(userId)
      .first<{ amount: number }>()

    const transactions = await db
      .prepare(`
        SELECT wt.*, po.title AS pre_order_title, pr.business_name AS seller_name
        FROM wallet_transactions wt
        LEFT JOIN pre_order_reservations por ON wt.source_id = por.id
        LEFT JOIN pre_orders po ON por.pre_order_id = po.id
        LEFT JOIN profiles pr ON wt.seller_id = pr.id
        WHERE wt.user_id = ?
        ORDER BY wt.created_at DESC
        LIMIT 50
      `)
      .bind(userId)
      .all<Record<string, unknown>>()

    return NextResponse.json({
      success: true,
      balance: wallet?.amount ?? 0,
      transactions: transactions.results,
    })
  } catch (error) {
    console.error("GET /api/user/wallet error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch wallet" }, { status: 500 })
  }
}
