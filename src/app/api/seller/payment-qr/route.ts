import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// GET /api/seller/payment-qr — fetch current QR URL
// ---------------------------------------------------------------------------

export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const profile = await requireSeller(request, db)

    const row = await db
      .prepare("SELECT payment_qr_url FROM profiles WHERE id = ?")
      .bind(profile.profileId)
      .first<{ payment_qr_url: string | null }>()

    return NextResponse.json({ success: true, payment_qr_url: row?.payment_qr_url ?? null })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Payment QR fetch error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch QR" }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// PUT /api/seller/payment-qr — save QR URL (after uploading via /api/upload)
// ---------------------------------------------------------------------------

export async function PUT(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const profile = await requireSeller(request, db)

    const { payment_qr_url } = await request.json() as { payment_qr_url: string }

    if (!payment_qr_url) {
      return NextResponse.json({ success: false, error: "payment_qr_url is required" }, { status: 400 })
    }

    await db
      .prepare("UPDATE profiles SET payment_qr_url = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(payment_qr_url, profile.profileId)
      .run()

    return NextResponse.json({ success: true, payment_qr_url })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Payment QR update error:", error)
    return NextResponse.json({ success: false, error: "Failed to update QR" }, { status: 500 })
  }
}
