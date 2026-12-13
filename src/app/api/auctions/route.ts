import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { authErrorResponse, requireSeller } from "@/lib/auth"
import { enforceSellingAllowed, feeErrorResponse } from "@/lib/fees"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const {
      title, description, category, condition, rarity, image_url,
      starting_price, min_bid_increment, start_time, end_time,
      pokemon_card_id, pokemon_card_name, pokemon_card_image,
    } = body

    if (!title || !category || !condition || !starting_price || !start_time || !end_time) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 })
    }

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    // requireSeller allows seller OR admin — the earlier `role !== "seller"` check
    // locked admins out of an endpoint they should be able to use.
    const profile = await requireSeller(request, db)

    const rateLimitResult = await rateLimit(request, `create-auction:${profile.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 10,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    if (profile.role !== "admin") {
      await enforceSellingAllowed(db, profile.profileId)
    }

    // Same auto-approval perk as product listings (Module 4): a verified
    // seller's auction goes live immediately, flagged for a post-hoc spot-check
    // instead of waiting in the admin queue; everyone else waits for review.
    const sellerProfile = await db
      .prepare("SELECT verification_status FROM profiles WHERE id = ?")
      .bind(profile.profileId)
      .first<{ verification_status: string }>()
    const isVerifiedSeller = sellerProfile?.verification_status === "verified"
    const autoApprove = profile.role === "admin" || isVerifiedSeller
    const approvalStatus = autoApprove ? "approved" : "pending"
    const needsReview = isVerifiedSeller && profile.role !== "admin" ? 1 : 0

    const auctionId = crypto.randomUUID()

    await db
      .prepare(
        `INSERT INTO auctions
           (id, seller_id, title, description, category, condition, rarity, image_url,
            starting_price, current_bid, min_bid_increment, start_time, end_time, status,
            approval_status, needs_review, pokemon_card_id, pokemon_card_name, pokemon_card_image)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        auctionId,
        profile.profileId,
        title,
        description ?? null,
        category,
        condition,
        rarity ?? null,
        image_url ?? null,
        starting_price,
        starting_price, // current_bid starts at starting_price
        min_bid_increment ?? 1,
        start_time,
        end_time,
        "upcoming",
        approvalStatus,
        needsReview,
        pokemon_card_id ?? null,
        pokemon_card_name ?? null,
        pokemon_card_image ?? null
      )
      .run()

    return NextResponse.json({ success: true, auctionId, approvalStatus })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    const feeResponse = feeErrorResponse(error)
    if (feeResponse) return feeResponse

    console.error("Create auction error:", error)
    return NextResponse.json({ success: false, error: "Failed to create auction" }, { status: 500 })
  }
}

export async function GET() {
  try {
    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    // Auctions are standalone — all fields live on the auctions table itself
    const auctions = await db
      .prepare(
        `SELECT
           a.id,
           a.title,
           a.description,
           a.category,
           a.condition,
           a.rarity,
           a.image_url,
           a.starting_price,
           a.current_bid,
           a.min_bid_increment,
           a.start_time,
           a.end_time,
           CASE
             WHEN datetime('now') < a.start_time THEN 'upcoming'
             WHEN datetime('now') > a.end_time   THEN 'ended'
             ELSE 'active'
           END AS status,
           pr.full_name   AS seller_name,
           pr.business_name
         FROM auctions a
         LEFT JOIN profiles pr ON a.seller_id = pr.id
         WHERE a.approval_status = 'approved'
         ORDER BY a.start_time ASC`
      )
      .all()

    return NextResponse.json({ success: true, auctions: auctions.results })
  } catch (error) {
    console.error("Get auctions error:", error)
    return NextResponse.json(
      { success: false, error: "Failed to fetch auctions" },
      { status: 500 }
    )
  }
}
