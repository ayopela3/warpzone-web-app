import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { authErrorResponse, requireAdmin } from "@/lib/auth"

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    await requireAdmin(request, db)

    const { approvalStatus } = await request.json()
    const { id } = await params

    if (!approvalStatus || !["approved", "rejected"].includes(approvalStatus)) {
      return NextResponse.json({ success: false, error: "Invalid approval status" }, { status: 400 })
    }

    await db
      .prepare("UPDATE auctions SET approval_status = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(approvalStatus, id)
      .run()

    return NextResponse.json({ success: true, approvalStatus })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse

    console.error("Auction approval error:", error)
    return NextResponse.json({ success: false, error: "Failed to update auction approval status" }, { status: 500 })
  }
}
