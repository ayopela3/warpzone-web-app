import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveUser } from "@/lib/auth"
import { rateLimit, createRateLimitResponse } from "@/lib/rate-limit"
/**
 * POST /api/auctions/:id/bid
 * Places a bid on an active auction.
 * Body: { amount: number }
 * Rules:
 * - Auction must be currently active (start_time <= now <= end_time)
 * - Amount must be >= current_bid + min_bid_increment
 * - User must be authenticated
 * - Seller cannot bid on their own auction
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: auctionId } = await params

    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const user = await resolveUser(request, db)
    if (!user) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })
    if (user.isBanned) {
      return NextResponse.json({ success: false, error: "Your account has been suspended" }, { status: 403 })
    }

    // Rate limiting: 10 bids per minute per user per auction
    const rateLimitResult = await rateLimit(request, `bid:${auctionId}:${user.userId}`, {
      windowMs: 60 * 1000, // 1 minute
      maxRequests: 10,
    })

    if (!rateLimitResult.success) {
      return createRateLimitResponse(rateLimitResult)
    }

    const body = await request.json()
    const { amount } = body

    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      return NextResponse.json({ success: false, error: "Invalid bid amount" }, { status: 400 })
    }

    const bidAmount = Number(amount)

    // Fetch auction with computed real-time status and end_time for snipe check
    const auction = await db
      .prepare(
        `SELECT id, seller_id, current_bid, min_bid_increment, starting_price, end_time, approval_status,
           CASE
             WHEN datetime('now') < start_time THEN 'upcoming'
             WHEN datetime('now') > end_time   THEN 'ended'
             ELSE 'active'
           END AS computed_status
         FROM auctions WHERE id = ?`
      )
      .bind(auctionId)
      .first<{
        id: string
        seller_id: string
        current_bid: number
        min_bid_increment: number
        starting_price: number
        end_time: string
        approval_status: string
        computed_status: string
      }>()

    if (!auction || auction.approval_status !== "approved") {
      return NextResponse.json({ success: false, error: "Auction not found" }, { status: 404 })
    }

    if (auction.computed_status === "upcoming") {
      return NextResponse.json({ success: false, error: "Auction has not started yet" }, { status: 400 })
    }

    if (auction.computed_status === "ended") {
      return NextResponse.json({ success: false, error: "Auction has ended" }, { status: 400 })
    }

    // Prevent seller from bidding on own auction
    if (user.profileId === auction.seller_id) {
      return NextResponse.json({ success: false, error: "You cannot bid on your own auction" }, { status: 400 })
    }

    // Validate bid amount: must be at least current_bid + min_bid_increment
    const minRequired = (auction.current_bid || auction.starting_price) + auction.min_bid_increment
    if (bidAmount < minRequired) {
      return NextResponse.json({
        success: false,
        error: `Bid must be at least ${minRequired.toLocaleString()} (current + increment of ${auction.min_bid_increment.toLocaleString()})`,
      }, { status: 400 })
    }

    const bidId = crypto.randomUUID()

    // Snipe protection timing — computed before the atomic update
    const SNIPE_WINDOW_MS = 60 * 60 * 1000       // 60 minutes
    const SNIPE_EXTENSION_MIN = 30                // extend by 30 minutes
    const now = Date.now()
    const endMs = new Date(auction.end_time).getTime()
    const timeLeft = endMs - now
    let newEndTime = auction.end_time
    let extended = false

    if (timeLeft > 0 && timeLeft <= SNIPE_WINDOW_MS) {
      newEndTime = new Date(endMs + SNIPE_EXTENSION_MIN * 60 * 1000).toISOString()
      extended = true
    }

    // Atomic update: only succeeds if current_bid has not changed since we read it.
    // This prevents a race where two concurrent bids both pass the minRequired check
    // but only the first UPDATE wins — the second sees 0 rows_written and is rejected.
    const prevBid = auction.current_bid || auction.starting_price
    const updateResult = await db
      .prepare(
        extended
          ? "UPDATE auctions SET current_bid = ?, end_time = ?, updated_at = datetime('now') WHERE id = ? AND (current_bid = ? OR (current_bid IS NULL AND starting_price = ?))"
          : "UPDATE auctions SET current_bid = ?, updated_at = datetime('now') WHERE id = ? AND (current_bid = ? OR (current_bid IS NULL AND starting_price = ?))"
      )
      .bind(
        ...(extended
          ? [bidAmount, newEndTime, auctionId, prevBid, prevBid]
          : [bidAmount, auctionId, prevBid, prevBid])
      )
      .run()

    if (!updateResult.meta.changes || updateResult.meta.changes === 0) {
      return NextResponse.json({
        success: false,
        error: "A higher bid was placed while yours was processing. Please refresh and try again.",
      }, { status: 409 })
    }

    // Record the bid only after the auction row is secured
    await db
      .prepare("INSERT INTO auction_bids (id, auction_id, user_id, bid_amount) VALUES (?, ?, ?, ?)")
      .bind(bidId, auctionId, user.userId, bidAmount)
      .run()

    // Auto-register as participant if not already
    const participantId = crypto.randomUUID()
    await db
      .prepare(
        "INSERT OR IGNORE INTO auction_participants (id, auction_id, user_id) VALUES (?, ?, ?)"
      )
      .bind(participantId, auctionId, user.userId)
      .run()

    return NextResponse.json({
      success: true,
      bidId,
      newAmount: bidAmount,
      extended,
      newEndTime,
    })
  } catch (error) {
    console.error("Place bid error:", error)
    return NextResponse.json({ success: false, error: "Failed to place bid" }, { status: 500 })
  }
}
