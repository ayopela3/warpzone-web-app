import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

// ---------------------------------------------------------------------------
// DELETE /api/pre-orders/bulk-delete — admin-only hard delete of many
// pre-orders (and their reservations) in a single request.
// Body: { ids: string[] }
// ---------------------------------------------------------------------------

const MAX_IDS_PER_REQUEST = 200

export async function DELETE(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    await requireAdmin(request, db)

    const body = await request.json() as { ids?: unknown }
    const ids = Array.isArray(body.ids)
      ? body.ids.filter((v): v is string => typeof v === "string" && v.length > 0)
      : []

    if (ids.length === 0) {
      return NextResponse.json({ success: false, error: "No pre-order ids provided" }, { status: 400 })
    }
    if (ids.length > MAX_IDS_PER_REQUEST) {
      return NextResponse.json(
        { success: false, error: `Cannot delete more than ${MAX_IDS_PER_REQUEST} pre-orders at once` },
        { status: 400 },
      )
    }

    const placeholders = ids.map(() => "?").join(", ")

    // Delete reservations first (in case PRAGMA foreign_keys is off)
    await db
      .prepare(`DELETE FROM pre_order_reservations WHERE pre_order_id IN (${placeholders})`)
      .bind(...ids)
      .run()

    const result = await db
      .prepare(`DELETE FROM pre_orders WHERE id IN (${placeholders})`)
      .bind(...ids)
      .run()

    return NextResponse.json({ success: true, deleted: result.meta?.changes ?? 0 })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Pre-order bulk delete error:", error)
    return NextResponse.json({ success: false, error: "Failed to delete pre-orders" }, { status: 500 })
  }
}
