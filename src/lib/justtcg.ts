import type { PokemonCardSearchResult } from "@/types"

const BASE_URL = "https://api.justtcg.com/v1/cards"

// Condition/printing preference order for picking one "representative" price
// per card — mirrors how TCGplayer's own "market price" is usually read:
// ungraded, Near Mint, the plainest available printing.
const CONDITION_PRIORITY = ["Near Mint", "Lightly Played", "Moderately Played", "Heavily Played", "Damaged"]
const PRINTING_PRIORITY = ["Normal", "Holofoil", "Reverse Holofoil", "1st Edition Holofoil"]

type JustTcgPricePoint = { p: number; t: number }

type JustTcgVariant = {
  condition: string
  printing: string
  price: number | null
  priceHistory?: JustTcgPricePoint[]
}

type JustTcgCard = {
  id: string
  name: string
  set_name?: string
  tcgplayerId?: string | null
  variants?: JustTcgVariant[]
}

function apiKey(): string | null {
  return process.env.JUSTTCG_API_KEY || null
}

// Cloudflare's edge Cache API, used so that several requests for the same
// card arriving close together (duplicate client fetches, several bidders
// viewing the same auction) share one upstream call instead of each hitting
// JustTCG's 10-req/min free-tier limit on their own.
function edgeCache(): Cache {
  return (caches as CacheStorage & { default: Cache }).default
}

function cardImage(tcgplayerId?: string | null): string {
  return tcgplayerId ? `https://tcgplayer-cdn.tcgplayer.com/product/${tcgplayerId}_200w.jpg` : ""
}

function pickRepresentativeVariant(variants: JustTcgVariant[]): JustTcgVariant | null {
  const priced = variants.filter((v) => v.price != null)
  if (priced.length === 0) return null

  for (const condition of CONDITION_PRIORITY) {
    const atCondition = priced.filter((v) => v.condition === condition)
    if (atCondition.length === 0) continue
    for (const printing of PRINTING_PRIORITY) {
      const match = atCondition.find((v) => v.printing === printing)
      if (match) return match
    }
    return atCondition[0]
  }
  return priced[0]
}

export async function searchPokemonCards(query: string): Promise<PokemonCardSearchResult[]> {
  const trimmed = query.trim()
  const key = apiKey()
  if (!trimmed || !key) return []

  const url = `${BASE_URL}?game=pokemon&q=${encodeURIComponent(trimmed)}&limit=10&orderBy=price&order=desc`
  const res = await fetch(url, { headers: { "x-api-key": key, Accept: "application/json" } })
  if (!res.ok) throw new Error(`JustTCG search failed (${res.status})`)

  const data = (await res.json()) as { data?: JustTcgCard[] }
  return (data.data ?? []).map((card) => ({
    id: card.id,
    name: card.name,
    set_name: card.set_name ?? "",
    image_small: cardImage(card.tcgplayerId),
  }))
}

export type CardPriceHistory = {
  currentPrice: number | null
  points: { date: string; price: number }[]
}

export async function getCardPriceHistory(cardId: string): Promise<CardPriceHistory | null> {
  const key = apiKey()
  if (!key) return null

  const url = `${BASE_URL}?cardId=${encodeURIComponent(cardId)}&include_price_history=true&priceHistoryDuration=1y`
  const cache = edgeCache()
  const cacheKey = new Request(url, { method: "GET" })

  let res = await cache.match(cacheKey)
  if (!res) {
    const upstream = await fetch(url, { headers: { "x-api-key": key, Accept: "application/json" } })
    if (!upstream.ok) {
      console.error(`JustTCG price history fetch failed (${upstream.status}) for ${cardId}`)
      return null
    }

    // Only successful responses are cached — a transient failure (e.g. a
    // rate-limit 429) should retry on the next request, not get stuck.
    const body = await upstream.text()
    res = new Response(body, {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=86400" },
    })
    await cache.put(cacheKey, res.clone())
  }

  const data = (await res.json()) as { data?: JustTcgCard[] }
  const card = data.data?.[0]
  if (!card?.variants?.length) return null

  const variant = pickRepresentativeVariant(card.variants)
  if (!variant) return null

  const byDate = new Map<string, number>()
  for (const point of variant.priceHistory ?? []) {
    const date = new Date(point.t * 1000).toISOString().slice(0, 10)
    byDate.set(date, point.p)
  }

  return {
    currentPrice: variant.price,
    points: Array.from(byDate, ([date, price]) => ({ date, price })).sort((a, b) => a.date.localeCompare(b.date)),
  }
}
