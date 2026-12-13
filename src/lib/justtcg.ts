import type { PokemonCardSearchResult } from "@/types"

const BASE_URL = "https://api.justtcg.com/v1/cards"

type JustTcgCard = {
  id: string
  name: string
  set_name?: string
  tcgplayerId?: string | null
}

function apiKey(): string | null {
  return process.env.JUSTTCG_API_KEY || null
}

function cardImage(tcgplayerId?: string | null): string {
  return tcgplayerId ? `https://tcgplayer-cdn.tcgplayer.com/product/${tcgplayerId}_200w.jpg` : ""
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

// Daily price-history backfill (fetching from JustTCG, picking a
// representative variant, writing pokemon_price_snapshots) now lives in
// workers/price-history-cron, a separate scheduled Worker — see its
// wrangler.toml for why. This file only handles the seller-facing card
// search used when linking an auction to a card.
