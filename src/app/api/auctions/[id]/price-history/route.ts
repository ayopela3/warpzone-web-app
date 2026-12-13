import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"
import { getCurrentCardPricing } from "@/lib/pokemontcg"

// ---------------------------------------------------------------------------
// GET /api/auctions/[id]/price-history
// Public. Returns the stored daily price snapshots for the Pokemon card an
// auction is linked to, so bidders can see market value alongside the bid.
// If today has no snapshot yet, fetches the current price from pokemontcg.io
// once and stores it — this is how history accumulates, one day at a time.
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
      // Best-effort: a failure to reach pokemontcg.io just means no new
      // snapshot today — the history we already have is still returned.
      try {
        const pricing = await getCurrentCardPricing(cardId)
        if (pricing) {
          await db
            .prepare(
              `INSERT OR IGNORE INTO pokemon_price_snapshots
                 (id, pokemon_card_id, captured_on, market_price, low_price, mid_price, high_price, cardmarket_avg)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              crypto.randomUUID(),
              cardId,
              today,
              pricing.marketPrice,
              pricing.lowPrice,
              pricing.midPrice,
              pricing.highPrice,
              pricing.cardmarketAvg,
            )
            .run()
        }
      } catch (fetchError) {
        console.error("pokemontcg.io snapshot fetch failed:", fetchError)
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
