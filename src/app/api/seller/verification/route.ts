import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"
import { getSellerFeeStanding } from "@/lib/fees"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

// ---------------------------------------------------------------------------
// GET /api/seller/verification
// Returns the seller's current verification status plus a track-record
// snapshot (account age, approved products, fulfilled orders, fee standing)
// so they can see where they stand before applying — and so the admin
// review queue can show the same context without a human re-deriving it.
//
// POST /api/seller/verification
// Body: { idDocumentUrl: string; businessDocUrl?: string; notes?: string }
// Submits a new verification application. Rejected sellers may re-apply;
// a seller with an application already pending review may not submit again.
// ---------------------------------------------------------------------------

async function getTrackRecord(db: NonNullable<Awaited<ReturnType<typeof getDb>>>, sellerId: string) {
  const [profile, products, orders, standing] = await Promise.all([
    db.prepare("SELECT created_at FROM profiles WHERE id = ?").bind(sellerId).first<{ created_at: string }>(),
    db.prepare("SELECT COUNT(*) AS n FROM products WHERE created_by = ? AND approval_status = 'approved'").bind(sellerId).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM orders WHERE seller_id = ? AND status IN ('confirmed', 'ready_for_pickup')").bind(sellerId).first<{ n: number }>(),
    getSellerFeeStanding(db, sellerId),
  ])

  const accountAgeDays = profile?.created_at
    ? Math.floor((Date.now() - new Date(profile.created_at).getTime()) / (24 * 60 * 60 * 1000))
    : 0

  return {
    accountAgeDays,
    approvedProducts: products?.n ?? 0,
    fulfilledOrders: orders?.n ?? 0,
    feeLockout: standing.blocked,
  }
}

export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const profile = await requireSeller(request, db)

    // Computed first and awaited on its own: getTrackRecord may revoke a breached
    // seller's verification mid-request, and the profile read just below must see
    // that write, not race it — otherwise a stale 'verified' status slips out.
    const trackRecord = await getTrackRecord(db, profile.profileId)

    const [profileRow, history] = await Promise.all([
      db.prepare("SELECT verification_status, verified_at FROM profiles WHERE id = ?").bind(profile.profileId).first<{ verification_status: string; verified_at: string | null }>(),
      db
        .prepare("SELECT * FROM seller_verifications WHERE seller_id = ? ORDER BY submitted_at DESC")
        .bind(profile.profileId)
        .all<Record<string, unknown>>(),
    ])

    return NextResponse.json({
      success: true,
      verificationStatus: profileRow?.verification_status ?? "none",
      verifiedAt: profileRow?.verified_at ?? null,
      history: history.results,
      trackRecord,
    })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("GET /api/seller/verification error:", error)
    return NextResponse.json({ success: false, error: "Failed to load verification status" }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const profile = await requireSeller(request, db)

    const rateLimitResult = await rateLimit(request, `seller-verify:${profile.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 3,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const existing = await db
      .prepare("SELECT verification_status FROM profiles WHERE id = ?")
      .bind(profile.profileId)
      .first<{ verification_status: string }>()

    if (existing?.verification_status === "pending") {
      return NextResponse.json({ success: false, error: "You already have a verification application under review" }, { status: 409 })
    }
    if (existing?.verification_status === "verified") {
      return NextResponse.json({ success: false, error: "Your shop is already verified" }, { status: 409 })
    }

    const body = await request.json() as { idDocumentUrl?: unknown; businessDocUrl?: unknown; notes?: unknown }
    const idDocumentUrl = typeof body.idDocumentUrl === "string" ? body.idDocumentUrl.trim() : ""
    const businessDocUrl = typeof body.businessDocUrl === "string" && body.businessDocUrl.trim() ? body.businessDocUrl.trim() : null
    const notes = typeof body.notes === "string" && body.notes.trim() ? body.notes.trim().slice(0, 1000) : null

    if (!idDocumentUrl) {
      return NextResponse.json({ success: false, error: "A valid government ID is required" }, { status: 400 })
    }

    const id = crypto.randomUUID()
    await db
      .prepare(
        `INSERT INTO seller_verifications (id, seller_id, id_document_url, business_doc_url, notes, status)
         VALUES (?, ?, ?, ?, ?, 'pending')`
      )
      .bind(id, profile.profileId, idDocumentUrl, businessDocUrl, notes)
      .run()

    await db
      .prepare("UPDATE profiles SET verification_status = 'pending', updated_at = datetime('now') WHERE id = ?")
      .bind(profile.profileId)
      .run()

    return NextResponse.json({ success: true, id })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("POST /api/seller/verification error:", error)
    return NextResponse.json({ success: false, error: "Failed to submit verification application" }, { status: 500 })
  }
}
