import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

// ---------------------------------------------------------------------------
// GET /api/auctions/[id]/price-history
// Public. Returns the stored daily price snapshots for the Pokemon card an
// auction is linked to, so bidders can see market value alongside the bid.
// Read-only: a separate cron worker (workers/price-history-cron) backfills
// today's snapshot for every linked card once a day. This route used to
// also fetch live from JustTCG on a cache miss, but JustTCG appears to
// rate-limit by source IP and Cloudflare Workers' shared egress IPs can get
// throttled by unrelated tenants' traffic — moving the fetch off the
// request path means a bad JustTCG day delays today's chart update instead
// of breaking a page load.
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
