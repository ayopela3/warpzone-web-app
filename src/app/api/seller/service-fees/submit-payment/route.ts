import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

// ---------------------------------------------------------------------------
// POST /api/seller/service-fees/submit-payment
// Seller self-serve: submits a payment reference + proof against one or more
// of their own unpaid fees. Moves them to 'pending_review' for an admin to
// confirm or reject — closes the gap where fee collection otherwise depends
// entirely on an admin noticing and chasing the seller.
// Body: { feeIds: string[]; paymentReference: string; proofUrl: string }
// ---------------------------------------------------------------------------
export async function POST(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const profile = await requireSeller(request, db)

    const rateLimitResult = await rateLimit(request, `fee-submit:${profile.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 5,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const body = await request.json() as { feeIds?: unknown; paymentReference?: unknown; proofUrl?: unknown }

    const feeIds = Array.isArray(body.feeIds) ? body.feeIds.filter((id): id is string => typeof id === "string") : []
    const paymentReference = typeof body.paymentReference === "string" ? body.paymentReference.trim() : ""
    const proofUrl = typeof body.proofUrl === "string" ? body.proofUrl.trim() : ""

    if (feeIds.length === 0) {
      return NextResponse.json({ success: false, error: "Select at least one fee to submit payment for" }, { status: 400 })
    }
    if (feeIds.length > 50) {
      return NextResponse.json({ success: false, error: "Too many fees selected" }, { status: 400 })
    }
    if (!paymentReference) {
      return NextResponse.json({ success: false, error: "A payment reference (e.g. GCash ref #) is required" }, { status: 400 })
    }
    if (!proofUrl) {
      return NextResponse.json({ success: false, error: "Proof of payment is required" }, { status: 400 })
    }

    const placeholders = feeIds.map(() => "?").join(", ")
    const result = await db
      .prepare(
        `UPDATE service_fees
         SET status = 'pending_review', payment_reference = ?, payment_proof_url = ?,
             submitted_at = datetime('now'), updated_at = datetime('now')
         WHERE seller_id = ? AND status = 'unpaid' AND id IN (${placeholders})`
      )
      .bind(paymentReference, proofUrl, profile.profileId, ...feeIds)
      .run()

    if (!result.meta.changes) {
      return NextResponse.json({ success: false, error: "No matching outstanding fees found" }, { status: 404 })
    }

    return NextResponse.json({ success: true, updated: result.meta.changes })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("POST /api/seller/service-fees/submit-payment error:", error)
    return NextResponse.json({ success: false, error: "Failed to submit payment" }, { status: 500 })
  }
}
