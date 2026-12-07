import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

/** PATCH /api/reward-items/[id] — admin: update reward item */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    await requireAdmin(request, db)

    const body = await request.json() as {
      name?: string
      description?: string
      image_url?: string
      points_cost?: number
      stock?: number | null
      is_active?: boolean
      sort_order?: number
    }

    const sets: string[] = ["updated_at = datetime('now')"]
    const binds: (string | number | null)[] = []

    if (body.name !== undefined)        { sets.push("name = ?");        binds.push(body.name) }
    if (body.description !== undefined) { sets.push("description = ?"); binds.push(body.description ?? null) }
    if (body.image_url !== undefined)   { sets.push("image_url = ?");   binds.push(body.image_url ?? null) }
    if (body.points_cost !== undefined) { sets.push("points_cost = ?"); binds.push(body.points_cost) }
    if (body.stock !== undefined)       { sets.push("stock = ?");       binds.push(body.stock ?? null) }
    if (body.is_active !== undefined)   { sets.push("is_active = ?");   binds.push(body.is_active ? 1 : 0) }
    if (body.sort_order !== undefined)  { sets.push("sort_order = ?");  binds.push(body.sort_order) }

    binds.push(id)
    await db.prepare(`UPDATE reward_items SET ${sets.join(", ")} WHERE id = ?`).bind(...binds).run()

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/reward-items/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to update reward item" }, { status: 500 })
  }
}

/** DELETE /api/reward-items/[id] — admin only */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    await requireAdmin(request, db)

    await db.prepare("DELETE FROM reward_items WHERE id = ?").bind(id).run()
    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("DELETE /api/reward-items/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to delete reward item" }, { status: 500 })
  }
}
