import type { PokemonCardSearchResult } from "@/types"

// Thin client for the free, public pokemontcg.io API (no key required at our
// volume). There is no historical-price endpoint here or anywhere else we
// could find for Collectr-style charts — this only returns the current
// TCGplayer/CardMarket snapshot, which the caller is expected to persist
// daily (see pokemon_price_snapshots) to build up real history over time.
const BASE_URL = "https://api.pokemontcg.io/v2"

type PokemonTcgPrices = {
  low?: number | null
  mid?: number | null
  high?: number | null
  market?: number | null
}

type PokemonTcgCard = {
  id: string
  name: string
  set?: { name?: string }
  images?: { small?: string; large?: string }
  tcgplayer?: { prices?: Record<string, PokemonTcgPrices> }
  cardmarket?: { prices?: { averageSellPrice?: number | null } }
}

export type CurrentCardPricing = {
  marketPrice: number | null
  lowPrice: number | null
  midPrice: number | null
  highPrice: number | null
  cardmarketAvg: number | null
}

/** Picks the first populated price variant (normal, holofoil, etc.) — a card only ever has one priced variant that matters for a given print. */
function pickPrices(card: PokemonTcgCard): CurrentCardPricing {
  const variants = card.tcgplayer?.prices ?? {}
  const variant = Object.values(variants).find((v) => v && (v.market != null || v.mid != null))
  return {
    marketPrice: variant?.market ?? null,
    lowPrice: variant?.low ?? null,
    midPrice: variant?.mid ?? null,
    highPrice: variant?.high ?? null,
    cardmarketAvg: card.cardmarket?.prices?.averageSellPrice ?? null,
  }
}

/** Searches cards by (partial) name — used by sellers to link an auction to a specific print. */
export async function searchPokemonCards(query: string): Promise<PokemonCardSearchResult[]> {
  const trimmed = query.trim()
  if (!trimmed) return []

  const url = `${BASE_URL}/cards?q=${encodeURIComponent(`name:"${trimmed}*"`)}&pageSize=10&orderBy=-set.releaseDate`
  const res = await fetch(url, { headers: { Accept: "application/json" } })
  if (!res.ok) throw new Error(`pokemontcg.io search failed (${res.status})`)

  const data = (await res.json()) as { data?: PokemonTcgCard[] }
  return (data.data ?? []).map((card) => ({
    id: card.id,
    name: card.name,
    set_name: card.set?.name ?? "",
    image_small: card.images?.small ?? "",
  }))
}

/** Fetches current market pricing for a specific card id. */
export async function getCurrentCardPricing(cardId: string): Promise<CurrentCardPricing | null> {
  const res = await fetch(`${BASE_URL}/cards/${encodeURIComponent(cardId)}`, {
    headers: { Accept: "application/json" },
  })
  if (!res.ok) return null

  const data = (await res.json()) as { data?: PokemonTcgCard }
  if (!data.data) return null
  return pickPrices(data.data)
}
