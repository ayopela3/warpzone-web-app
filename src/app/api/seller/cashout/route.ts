import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

export const runtime = "edge"

type EarningsRow = { net_earnings: number; pending_cashout: number }
type CashoutRow = {
  id: string
  amount: number
  notes: string | null
  status: string
  settled_at: string | null
  admin_note: string | null
  created_at: string
}

// ---------------------------------------------------------------------------
// GET /api/seller/cashout
// Returns the seller's available net earnings (collected minus already-requested)
// and their cashout request history.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const profile = await requireSeller(request, db)

    // Net earnings = sum of (gross_amount - fee_amount) from ALL service_fees for this seller
    // Available for cashout = net_earnings minus the sum of pending cashout requests
    const earnings = await db
      .prepare(`
        SELECT
          COALESCE(SUM(gross_amount - fee_amount), 0) AS net_earnings,
          COALESCE((
            SELECT SUM(amount) FROM cashout_requests
            WHERE seller_id = ? AND status = 'pending'
          ), 0) AS pending_cashout
        FROM service_fees
        WHERE seller_id = ?
      `)
      .bind(profile.profileId, profile.profileId)
      .first<EarningsRow>()

    const totalSettled = await db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM cashout_requests WHERE seller_id = ? AND status = 'settled'")
      .bind(profile.profileId)
      .first<{ total: number }>()

    const history = await db
      .prepare("SELECT id, amount, notes, status, settled_at, admin_note, created_at FROM cashout_requests WHERE seller_id = ? ORDER BY created_at DESC")
      .bind(profile.profileId)
      .all<CashoutRow>()

    const netEarnings   = earnings?.net_earnings ?? 0
    const pendingAmount = earnings?.pending_cashout ?? 0
    const settledAmount = totalSettled?.total ?? 0
    // Available = total net earned minus already settled cashouts minus in-flight pending requests
    const available = Math.max(0, Math.round((netEarnings - settledAmount - pendingAmount) * 100) / 100)

    return NextResponse.json({
      success: true,
      netEarnings:    Math.round(netEarnings * 100) / 100,
      settledAmount,
      pendingAmount,
      available,
      history: history.results,
    })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/seller/cashout error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch cashout data" }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// POST /api/seller/cashout
// Seller submits a cashout request for their available balance.
// Body: { amount: number; notes?: string }
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const profile = await requireSeller(request, db)

    // Rate limiting: 5 cashout requests per minute per user
    const rateLimitResult = await rateLimit(request, `cashout:${profile.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 5,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const body = await request.json() as { amount?: number; notes?: string }
    const amount = typeof body.amount === "number" ? body.amount : parseFloat(String(body.amount ?? "0"))

    if (isNaN(amount) || amount <= 0) {
      return NextResponse.json({ success: false, error: "Amount must be greater than 0" }, { status: 400 })
    }

    // Re-check available balance server-side to prevent over-requesting
    const earnings = await db
      .prepare(`
        SELECT
          COALESCE(SUM(gross_amount - fee_amount), 0) AS net_earnings,
          COALESCE((
            SELECT SUM(amount) FROM cashout_requests
            WHERE seller_id = ? AND status = 'pending'
          ), 0) AS pending_cashout
        FROM service_fees
        WHERE seller_id = ?
      `)
      .bind(profile.profileId, profile.profileId)
      .first<EarningsRow>()

    const totalSettled = await db
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM cashout_requests WHERE seller_id = ? AND status = 'settled'")
      .bind(profile.profileId)
      .first<{ total: number }>()

    const available = Math.max(0,
      Math.round(((earnings?.net_earnings ?? 0) - (totalSettled?.total ?? 0) - (earnings?.pending_cashout ?? 0)) * 100) / 100
    )

    if (amount > available + 0.01) {
      return NextResponse.json({
        success: false,
        error: `Requested amount exceeds available balance of ${available.toFixed(2)}`,
      }, { status: 400 })
    }

    // Atomic INSERT guarded by a same-statement recomputation of available balance.
    // The pre-check above is only a fast-path for the common case — without this guard,
    // two concurrent requests could both pass that check (reading the same pending_cashout
    // sum) and both insert, letting a seller queue pending cashouts beyond their real
    // balance. The WHERE clause re-derives "available" at INSERT time so only one of two
    // racing requests can land; if it inserts 0 rows, the balance was taken in between.
    const id = crypto.randomUUID()
    const insertResult = await db
      .prepare(`
        INSERT INTO cashout_requests (id, seller_id, amount, notes, status, created_at, updated_at)
        SELECT ?, ?, ?, ?, 'pending', datetime('now'), datetime('now')
        WHERE ? <= (
          COALESCE((SELECT SUM(gross_amount - fee_amount) FROM service_fees WHERE seller_id = ?), 0)
          - COALESCE((SELECT SUM(amount) FROM cashout_requests WHERE seller_id = ? AND status = 'settled'), 0)
          - COALESCE((SELECT SUM(amount) FROM cashout_requests WHERE seller_id = ? AND status = 'pending'), 0)
          + 0.01
        )
      `)
      .bind(id, profile.profileId, amount, body.notes?.trim() ?? null, amount, profile.profileId, profile.profileId, profile.profileId)
      .run()

    if (!insertResult.meta.changes) {
      return NextResponse.json({
        success: false,
        error: "Requested amount exceeds available balance",
      }, { status: 409 })
    }

    return NextResponse.json({ success: true, id })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("POST /api/seller/cashout error:", error)
    return NextResponse.json({ success: false, error: "Failed to create cashout request" }, { status: 500 })
  }
}
