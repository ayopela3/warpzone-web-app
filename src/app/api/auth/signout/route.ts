import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { clearAuthCookies, readSessionId } from "@/lib/session-cookies"
export async function POST(request: NextRequest) {
  try {
    const sessionId = readSessionId(request)

    if (sessionId) {
      const db = await getDb()
      if (db) {
        await db
          .prepare("DELETE FROM sessions WHERE id = ?")
          .bind(sessionId)
          .run()
      }
    }

    const response = NextResponse.json({ success: true })
    return clearAuthCookies(response, request)
  } catch (error) {
    console.error("Signout error:", error)
    return NextResponse.json({ success: false, error: "Failed to sign out" }, { status: 500 })
  }
}
