import { getDb } from "./db"

type DB = NonNullable<Awaited<ReturnType<typeof getDb>>>

type CandidateProduct = {
  id: string
  sku: string
  name: string
  category: string
  set_name: string | null
  rarity: string | null
  approval_status: string
}

export type DuplicateCheckResult = {
  exactMatch: CandidateProduct | null
  similarMatches: CandidateProduct[]
}

/** lowercase, strip punctuation, collapse whitespace — for comparison, never stored. */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

function tokenize(normalized: string): Set<string> {
  return new Set(normalized.split(" ").filter((t) => t.length > 1))
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const token of a) if (b.has(token)) intersection++
  const union = a.size + b.size - intersection
  return union === 0 ? 0 : intersection / union
}

/**
 * Looks for existing catalog products that likely describe the same item,
 * so a seller submitting a new product gets steered toward the existing
 * entry (Amazon-style) instead of forking the catalog. Replaces the old
 * plain `LIKE` search, which missed anything with different punctuation,
 * word order, or spacing.
 *
 * - exactMatch: same category + same normalized name (+ same set, when both
 *   give one) — the caller should block creation and point at this product.
 * - similarMatches: same category with meaningful word overlap but not an
 *   exact match — not blocked, but worth an admin spot-check.
 */
export async function findDuplicateProducts(
  db: DB,
  { name, category, setName }: { name: string; category: string; setName?: string | null }
): Promise<DuplicateCheckResult> {
  const normalizedName = normalize(name)
  const nameTokens = tokenize(normalizedName)
  const normalizedSet = setName && setName.trim() ? normalize(setName) : null

  const candidates = await db
    .prepare(
      `SELECT id, sku, name, category, set_name, rarity, approval_status
       FROM products
       WHERE lower(category) = lower(?) AND approval_status != 'rejected'
       LIMIT 200`
    )
    .bind(category)
    .all<CandidateProduct>()

  let exactMatch: CandidateProduct | null = null
  const similarMatches: { product: CandidateProduct; score: number }[] = []

  for (const candidate of candidates.results) {
    const candidateNormalizedName = normalize(candidate.name)
    const candidateNormalizedSet = candidate.set_name ? normalize(candidate.set_name) : null
    const setsMatch = normalizedSet === null && candidateNormalizedSet === null
      ? true
      : normalizedSet === candidateNormalizedSet

    if (candidateNormalizedName === normalizedName && setsMatch) {
      exactMatch = candidate
      continue
    }

    const score = jaccardSimilarity(nameTokens, tokenize(candidateNormalizedName))
    if (score >= 0.5) {
      similarMatches.push({ product: candidate, score })
    }
  }

  similarMatches.sort((a, b) => b.score - a.score)

  return {
    exactMatch,
    similarMatches: similarMatches.slice(0, 5).map((m) => m.product),
  }
}
