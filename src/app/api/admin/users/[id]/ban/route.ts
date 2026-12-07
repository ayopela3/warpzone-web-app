import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"

export const runtime = "edge"

// ---------------------------------------------------------------------------
// PATCH /api/admin/users/[id]/ban
// Body: { banned: boolean; reason?: string }
// [id] is the user_id (from users table)
// ---------------------------------------------------------------------------

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: userId } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    await requireAdmin(request, db)

    const body = await request.json() as { banned: boolean; reason?: string }

    /** Prevent admin from banning themselves */
    const targetProfile = await db
      .prepare("SELECT id, role FROM profiles WHERE user_id = ?")
      .bind(userId)
      .first<{ id: string; role: string }>()

    if (!targetProfile) {
      return NextResponse.json({ success: false, error: "User not found" }, { status: 404 })
    }
    if (targetProfile.role === "admin") {
      return NextResponse.json({ success: false, error: "Cannot ban another admin" }, { status: 400 })
    }

    await db
      .prepare(
        `UPDATE profiles
         SET is_banned = ?, ban_reason = ?, updated_at = datetime('now')
         WHERE user_id = ?`
      )
      .bind(body.banned ? 1 : 0, body.banned ? (body.reason ?? null) : null, userId)
      .run()

    /** Invalidate all sessions for the banned user so they are logged out immediately */
    if (body.banned) {
      await db
        .prepare("DELETE FROM sessions WHERE user_id = ?")
        .bind(userId)
        .run()
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Ban user error:", error)
    return NextResponse.json({ success: false, error: "Failed to update ban status" }, { status: 500 })
  }
}
