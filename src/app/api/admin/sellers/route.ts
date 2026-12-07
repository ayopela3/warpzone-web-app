import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

/**
 * GET /api/admin/sellers
 * Returns all pending-seller applications.
 */
export async function GET(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    await requireAdmin(request, db)

    const sellers = await db
      .prepare(`
        SELECT
          u.id          AS user_id,
          u.email,
          u.created_at,
          p.full_name,
          p.business_name,
          p.phone_number,
          p.city,
          p.province,
          p.role
        FROM users u
        JOIN profiles p ON p.user_id = u.id
        WHERE p.role IN ('pending-seller', 'seller')
        ORDER BY u.created_at DESC
      `)
      .all<Record<string, unknown>>()

    return NextResponse.json({ success: true, sellers: sellers.results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Admin sellers list error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch sellers" }, { status: 500 })
  }
}

/**
 * PATCH /api/admin/sellers
 * Body: { userId: string, action: "approve" | "reject" }
 * Approve sets role → "seller", reject sets role → "regular-user".
 */
export async function PATCH(request: NextRequest) {
  try {
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    await requireAdmin(request, db)

    const { userId, action } = await request.json() as { userId: string; action: "approve" | "reject" }

    if (!userId || !["approve", "reject"].includes(action)) {
      return NextResponse.json({ success: false, error: "Invalid payload" }, { status: 400 })
    }

    const newRole = action === "approve" ? "seller" : "regular-user"

    await db
      .prepare("UPDATE profiles SET role = ?, updated_at = datetime('now') WHERE user_id = ?")
      .bind(newRole, userId)
      .run()

    return NextResponse.json({ success: true, role: newRole })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Admin seller approval error:", error)
    return NextResponse.json({ success: false, error: "Failed to update seller status" }, { status: 500 })
  }
}
