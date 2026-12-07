import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// PATCH /api/seller/refunds/[txId] — seller marks a refund as settled
// ---------------------------------------------------------------------------
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ txId: string }> }
) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const { txId } = await params
    const profile = await requireSeller(request, db)

    // Verify this refund request belongs to this seller
    const tx = await db
      .prepare("SELECT id, user_id, amount, type, seller_id, source_id FROM wallet_transactions WHERE id = ?")
      .bind(txId)
      .first<{ id: string; user_id: string; amount: number; type: string; seller_id: string | null; source_id: string | null }>()

    if (!tx) return NextResponse.json({ success: false, error: "Refund request not found" }, { status: 404 })
    if (tx.seller_id !== profile.profileId && profile.role !== "admin") {
      return NextResponse.json({ success: false, error: "Forbidden" }, { status: 403 })
    }
    if (tx.type !== "refund_request") {
      return NextResponse.json({ success: false, error: "Not a pending refund request" }, { status: 400 })
    }

    // Mark the request as refunded
    await db.prepare("UPDATE wallet_transactions SET type = 'refunded' WHERE id = ?").bind(txId).run()

    // Deduct from buyer's wallet credit (credit consumed by cash refund)
    await db.prepare(`
      UPDATE wallet_credits
      SET amount = MAX(0, amount - ?), updated_at = datetime('now')
      WHERE user_id = ?
    `).bind(tx.amount, tx.user_id).run()

    // Log the debit
    await db.prepare(`
      INSERT INTO wallet_transactions (id, user_id, type, amount, source_type, source_id, seller_id, note)
      VALUES (?, ?, 'debit', ?, 'pre_order_refund', ?, ?, ?)
    `).bind(
      crypto.randomUUID(),
      tx.user_id,
      tx.amount,
      tx.source_id,
      profile.profileId,
      "Cash refund settled by seller",
    ).run()

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/seller/refunds/[txId] error:", error)
    return NextResponse.json({ success: false, error: "Failed to settle refund" }, { status: 500 })
  }
}
