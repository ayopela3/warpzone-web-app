import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// PATCH /api/admin/cashouts/[id]
// Body: { action: 'settle'; admin_note?: string }
// Marks the cashout request as settled.
// ---------------------------------------------------------------------------
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const admin = await requireAdmin(request, db)

    const body = await request.json() as { action?: string; admin_note?: string }

    if (body.action !== "settle") {
      return NextResponse.json({ success: false, error: "Invalid action" }, { status: 400 })
    }

    const existing = await db
      .prepare("SELECT id, status FROM cashout_requests WHERE id = ?")
      .bind(id)
      .first<{ id: string; status: string }>()

    if (!existing) return NextResponse.json({ success: false, error: "Not found" }, { status: 404 })
    if (existing.status === "settled") {
      return NextResponse.json({ success: false, error: "Already settled" }, { status: 409 })
    }

    await db
      .prepare(`
        UPDATE cashout_requests
        SET status = 'settled',
            settled_at = datetime('now'),
            settled_by = ?,
            admin_note = ?,
            updated_at = datetime('now')
        WHERE id = ?
      `)
      .bind(admin.profileId, body.admin_note?.trim() ?? null, id)
      .run()

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/admin/cashouts/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to settle cashout" }, { status: 500 })
  }
}
