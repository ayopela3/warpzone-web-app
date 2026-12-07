import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { resolveSession } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

export const runtime = "edge"

interface Tournament {
  registered_players: number
  player_size: number
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    // Registering is always for the authenticated caller — a client-supplied
    // userId must never be trusted (it would let anyone register someone else).
    const session = await resolveSession(request, db)
    if (!session) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })
    const userId = session.userId

    // Rate limiting: 5 registration attempts per minute per user
    const rateLimitResult = await rateLimit(request, `tournament-register:${userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 5,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    // Check if tournament exists
    const tournament = await db
      .prepare("SELECT registered_players, player_size FROM tournaments WHERE id = ?")
      .bind(id)
      .first() as Tournament | null

    if (!tournament) {
      return NextResponse.json({ success: false, error: "Tournament not found" }, { status: 404 })
    }

    // Check if user is already registered
    const existingRegistration = await db
      .prepare("SELECT * FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?")
      .bind(id, userId)
      .first()

    if (existingRegistration) {
      return NextResponse.json({ success: false, error: "Already registered for this tournament" }, { status: 400 })
    }

    // Atomic INSERT guarded by a same-statement recheck of capacity.
    // Reading registered_players above and inserting afterward would let two
    // concurrent requests both pass the capacity check and both insert,
    // overselling the tournament — the WHERE clause re-derives the live
    // registered count at INSERT time so only one of two racing requests lands.
    const registrationId = crypto.randomUUID()
    const insertResult = await db
      .prepare(
        `INSERT INTO tournament_registrations (id, tournament_id, user_id, registered_at, created_at)
         SELECT ?, ?, ?, datetime('now'), datetime('now')
         WHERE (SELECT COUNT(*) FROM tournament_registrations WHERE tournament_id = ?) <
               (SELECT player_size FROM tournaments WHERE id = ?)`
      )
      .bind(registrationId, id, userId, id, id)
      .run()

    if (!insertResult.meta.changes) {
      return NextResponse.json({ success: false, error: "Tournament is full" }, { status: 409 })
    }

    // Update tournament registered count
    await db
      .prepare("UPDATE tournaments SET registered_players = registered_players + 1 WHERE id = ?")
      .bind(id)
      .run()

    return NextResponse.json({ success: true, registrationId })
  } catch (error) {
    console.error("Tournament registration error:", error)
    return NextResponse.json({ success: false, error: "Failed to register for tournament" }, { status: 500 })
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/tournaments/[id]/register — cancel a user's registration
// ---------------------------------------------------------------------------

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params
    const db = await getDb()
    if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

    const session = await resolveSession(request, db)
    if (!session) return NextResponse.json({ success: false, error: "Not authenticated" }, { status: 401 })

    // Only allow cancellation for upcoming tournaments
    const tournament = await db
      .prepare("SELECT id, status FROM tournaments WHERE id = ?")
      .bind(id)
      .first<{ id: string; status: string }>()

    if (!tournament) {
      return NextResponse.json({ success: false, error: "Tournament not found" }, { status: 404 })
    }

    if (tournament.status !== "upcoming") {
      return NextResponse.json(
        { success: false, error: "Cannot cancel registration for a tournament that is already active or ended" },
        { status: 400 }
      )
    }

    const existing = await db
      .prepare("SELECT id FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?")
      .bind(id, session.userId)
      .first<{ id: string }>()

    if (!existing) {
      return NextResponse.json({ success: false, error: "No registration found" }, { status: 404 })
    }

    await db
      .prepare("DELETE FROM tournament_registrations WHERE tournament_id = ? AND user_id = ?")
      .bind(id, session.userId)
      .run()

    await db
      .prepare("UPDATE tournaments SET registered_players = MAX(0, registered_players - 1) WHERE id = ?")
      .bind(id)
      .run()

    return NextResponse.json({ success: true })
  } catch (error) {
    console.error("Tournament cancel registration error:", error)
    return NextResponse.json({ success: false, error: "Failed to cancel registration" }, { status: 500 })
  }
}
