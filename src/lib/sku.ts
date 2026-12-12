import { getDb } from "./db"

type DB = NonNullable<Awaited<ReturnType<typeof getDb>>>

function codeFromText(text: string, length: number): string {
  const cleaned = text.toUpperCase().replace(/[^A-Z0-9]/g, "")
  if (!cleaned) return "X".repeat(length)
  if (cleaned.length >= length) return cleaned.slice(0, length)
  return cleaned.padEnd(length, "X")
}

function randomSuffix(length: number): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789" // no 0/O/1/I ambiguity
  let out = ""
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  for (let i = 0; i < length; i++) out += alphabet[bytes[i] % alphabet.length]
  return out
}

/**
 * Builds a canonical SKU like "PKM-OBF-7K2PQR": a category code, a set code
 * (or "GEN" with none), and a random suffix. Sellers never type this — it
 * replaces the old free-text SKU field, which was the main source of
 * duplicate/garbage catalog entries.
 */
export async function generateSku(
  db: DB,
  { category, setName }: { category: string; setName?: string | null }
): Promise<string> {
  const categoryCode = codeFromText(category, 3)
  const setCode = setName && setName.trim() ? codeFromText(setName, 3) : "GEN"

  for (let attempt = 0; attempt < 5; attempt++) {
    const suffixLength = attempt < 2 ? 6 : 8 // widen on repeated collisions
    const candidate = `${categoryCode}-${setCode}-${randomSuffix(suffixLength)}`
    const existing = await db.prepare("SELECT id FROM products WHERE sku = ?").bind(candidate).first()
    if (!existing) return candidate
  }

  throw new Error("Failed to generate a unique SKU, please try again")
}
