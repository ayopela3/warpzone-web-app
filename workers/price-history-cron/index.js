// Daily cron worker: backfills today's Pokemon card price snapshot for every
// auction linked to a JustTCG card. Kept as a separate Worker (not part of
// the main Next.js app) so these calls to JustTCG happen on a schedule,
// never inline with a user's page load - see wrangler.toml for why.

const BASE_URL = "https://api.justtcg.com/v1/cards"
const JUSTTCG_PER_MINUTE_LIMIT = 10
const DELAY_MS = Math.ceil(60_000 / JUSTTCG_PER_MINUTE_LIMIT) + 500 // stay under the free-tier cap with margin

const CONDITION_PRIORITY = ["Near Mint", "Lightly Played", "Moderately Played", "Heavily Played", "Damaged"]
const PRINTING_PRIORITY = ["Normal", "Holofoil", "Reverse Holofoil", "1st Edition Holofoil"]

function pickRepresentativeVariant(variants) {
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// JustTCG's 429s come back tagged ip_daily_limit, shared across whatever
// Cloudflare Workers traffic lands on the same egress IP/range - not our own
// usage. A short retry occasionally catches the quota mid-refill (observed
// in JustTCG's own request log), but it's a cheap mitigation, not a fix: a
// few ms of backoff won't escape a same-day IP-level cap. The real fix is on
// JustTCG's side (an API-key-only limit) or a paid plan without it.
const MAX_ATTEMPTS = 4
const RETRY_DELAY_MS = [500, 1000, 2000]

async function fetchCardHistory(cardId, apiKey) {
  const url = `${BASE_URL}?cardId=${encodeURIComponent(cardId)}&include_price_history=true&priceHistoryDuration=1y`

  let res
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    res = await fetch(url, { headers: { "x-api-key": apiKey, Accept: "application/json" } })
    if (res.ok) break
    if (res.status !== 429 || attempt === MAX_ATTEMPTS - 1) break
    await sleep(RETRY_DELAY_MS[attempt])
  }

  if (!res.ok) {
    console.error(`JustTCG fetch failed (${res.status}) for ${cardId} after retries`)
    return null
  }

  const data = await res.json()
  const card = data.data?.[0]
  if (!card?.variants?.length) return null

  const variant = pickRepresentativeVariant(card.variants)
  if (!variant) return null

  const byDate = new Map()
  for (const point of variant.priceHistory ?? []) {
    const date = new Date(point.t * 1000).toISOString().slice(0, 10)
    byDate.set(date, point.p)
  }
  if (variant.price != null) {
    byDate.set(new Date().toISOString().slice(0, 10), variant.price)
  }

  return Array.from(byDate, ([date, price]) => ({ date, price }))
}

async function backfillAll(env) {
  const apiKey = env.JUSTTCG_API_KEY
  if (!apiKey) {
    console.error("JUSTTCG_API_KEY not configured on this worker")
    return
  }

  const today = new Date().toISOString().slice(0, 10)

  const linked = await env.DB.prepare(
    "SELECT DISTINCT pokemon_card_id FROM auctions WHERE pokemon_card_id IS NOT NULL"
  ).all()
  const cardIds = (linked.results ?? []).map((r) => r.pokemon_card_id).filter(Boolean)

  console.log(`Price history cron: ${cardIds.length} linked card(s) to check`)

  let fetched = 0
  let skipped = 0
  let failed = 0

  for (const cardId of cardIds) {
    const existing = await env.DB.prepare(
      "SELECT id FROM pokemon_price_snapshots WHERE pokemon_card_id = ? AND captured_on = ?"
    )
      .bind(cardId, today)
      .first()

    if (existing) {
      skipped++
      continue
    }

    const points = await fetchCardHistory(cardId, apiKey)
    if (!points) {
      failed++
      await sleep(DELAY_MS)
      continue
    }

    const inserts = points.map(({ date, price }) =>
      env.DB.prepare(
        `INSERT OR IGNORE INTO pokemon_price_snapshots (id, pokemon_card_id, captured_on, market_price)
         VALUES (?, ?, ?, ?)`
      ).bind(crypto.randomUUID(), cardId, date, price)
    )
    if (inserts.length > 0) await env.DB.batch(inserts)
    fetched++

    await sleep(DELAY_MS)
  }

  console.log(`Price history cron done: ${fetched} fetched, ${skipped} already had today, ${failed} failed`)
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(backfillAll(env))
  },

  // No HTTP surface - this worker only runs on its cron trigger. A GET makes
  // local testing easy via `wrangler dev --test-scheduled`.
  async fetch(request, env) {
    return new Response("warpzone-price-history-cron: scheduled worker, no HTTP API", { status: 404 })
  },
}
