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
// usage. A millisecond-scale retry doesn't help (confirmed live: 4 attempts
// a few seconds apart all 429'd), but JustTCG's own request log showed 200s
// and 429s interleaved minutes apart, so the shared bucket's load shifts on
// that timescale. Spreading retries over minutes raises the odds of landing
// in a quiet window. Still a mitigation, not a fix - the real fix is a paid
// JustTCG plan, which is exempt from this shared-bucket throttling entirely.
const MAX_ATTEMPTS = 5
const RETRY_DELAY_MS = [15_000, 30_000, 60_000, 120_000] // ~15s, 30s, 1m, 2m

// Cron Triggers have a 15-minute wall-clock limit per invocation (Cloudflare
// Workers platform limit). Retrying one card can take up to ~4 minutes, so
// cap total runtime well under that ceiling and fall back to a single
// attempt per card once the budget's spent, rather than starving later
// cards (or missing the invocation limit) as the linked-card list grows.
const MAX_RUNTIME_MS = 12 * 60 * 1000

async function fetchCardHistory(cardId, apiKey, deadline) {
  const url = `${BASE_URL}?cardId=${encodeURIComponent(cardId)}&include_price_history=true&priceHistoryDuration=1y`

  let res
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    res = await fetch(url, { headers: { "x-api-key": apiKey, Accept: "application/json" } })
    if (res.ok) break
    if (res.status !== 429 || attempt === MAX_ATTEMPTS - 1) break

    const delay = RETRY_DELAY_MS[attempt]
    if (Date.now() + delay > deadline) break // no time budget left to wait this long
    await sleep(delay)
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

  const deadline = Date.now() + MAX_RUNTIME_MS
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

    const points = await fetchCardHistory(cardId, apiKey, deadline)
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
  // Awaited directly (not via ctx.waitUntil) - Cloudflare's docs guarantee
  // the 15-minute Cron Trigger wall-clock limit covers the scheduled()
  // invocation itself, but don't confirm it also covers a waitUntil'd task.
  async scheduled(event, env, ctx) {
    await backfillAll(env)
  },

  // No HTTP surface - this worker only runs on its cron trigger. A GET makes
  // local testing easy via `wrangler dev --test-scheduled`.
  async fetch(request, env) {
    return new Response("warpzone-price-history-cron: scheduled worker, no HTTP API", { status: 404 })
  },
}
