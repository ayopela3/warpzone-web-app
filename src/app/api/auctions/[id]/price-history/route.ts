import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"
import { getCardPriceHistory } from "@/lib/justtcg"

// ---------------------------------------------------------------------------
// GET /api/auctions/[id]/price-history
// Public. Returns the stored daily price snapshots for the Pokemon card an
// auction is linked to, so bidders can see market value alongside the bid.
// If today has no snapshot yet, fetches up to a year of real history from
// JustTCG once and backfills it — later views that same day are served
// entirely from our own table, since JustTCG's free tier caps at 100
// calls/day shared across the whole app.
// ---------------------------------------------------------------------------
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const rateLimitResult = await rateLimit(request, `price-history:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 30,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const auction = await db
      .prepare("SELECT pokemon_card_id FROM auctions WHERE id = ?")
      .bind(id)
      .first<{ pokemon_card_id: string | null }>()

    if (!auction) {
      return NextResponse.json({ success: false, error: "Auction not found" }, { status: 404 })
    }
    if (!auction.pokemon_card_id) {
      return NextResponse.json({ success: true, linked: false, snapshots: [] })
    }

    const cardId = auction.pokemon_card_id
    const today = new Date().toISOString().slice(0, 10)

    const todaySnapshot = await db
      .prepare("SELECT id FROM pokemon_price_snapshots WHERE pokemon_card_id = ? AND captured_on = ?")
      .bind(cardId, today)
      .first<{ id: string }>()

    if (!todaySnapshot) {
      // Best-effort: a failure to reach JustTCG just means no new data this
      // call — whatever history we already have is still returned below.
      try {
        const history = await getCardPriceHistory(cardId)
        if (history) {
          const points = new Map(history.points.map((p) => [p.date, p.price]))
          if (history.currentPrice != null) points.set(today, history.currentPrice)

          const inserts = Array.from(points, ([date, price]) =>
            db
              .prepare(
                `INSERT OR IGNORE INTO pokemon_price_snapshots
                   (id, pokemon_card_id, captured_on, market_price)
                 VALUES (?, ?, ?, ?)`
              )
              .bind(crypto.randomUUID(), cardId, date, price)
          )
          if (inserts.length > 0) await db.batch(inserts)
        }
      } catch (fetchError) {
        console.error("JustTCG price history fetch failed:", fetchError)
      }
    }

    const snapshots = await db
      .prepare(
        `SELECT captured_on, market_price, low_price, mid_price, high_price, cardmarket_avg
         FROM pokemon_price_snapshots
         WHERE pokemon_card_id = ?
         ORDER BY captured_on ASC`
      )
      .bind(cardId)
      .all()

    return NextResponse.json({ success: true, linked: true, snapshots: snapshots.results })
  } catch (error) {
    console.error("Auction price history error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch price history" }, { status: 500 })
  }
}
