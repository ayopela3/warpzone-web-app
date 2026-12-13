import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireSeller, authErrorResponse } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"
import { searchPokemonCards } from "@/lib/justtcg"

// ---------------------------------------------------------------------------
// GET /api/pokemon-cards/search?q=charizard
// Seller/admin-only lookup against JustTCG, used when creating or editing an
// auction to link it to a specific print for the price chart. Rate-limited
// tighter than usual since JustTCG's own free-tier cap is 10 req/min total.
// ---------------------------------------------------------------------------
export async function GET(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const user = await requireSeller(request, db)

    const rateLimitResult = await rateLimit(request, `pokemon-card-search:${user.userId}:${getClientIP(request)}`, {
      windowMs: 60 * 1000,
      maxRequests: 8,
    })
    if (!rateLimitResult.success) return createRateLimitResponse(rateLimitResult)

    const query = new URL(request.url).searchParams.get("q")?.trim() ?? ""
    if (query.length < 2) {
      return NextResponse.json({ success: false, error: "Search query must be at least 2 characters" }, { status: 400 })
    }

    const results = await searchPokemonCards(query)
    return NextResponse.json({ success: true, results })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("Pokemon card search error:", error)
    return NextResponse.json({ success: false, error: "Failed to search cards" }, { status: 500 })
  }
}
