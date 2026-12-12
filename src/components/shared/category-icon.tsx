import { Box, Gift, Wrench, Tag } from "lucide-react"

// A consistent icon set stands in for a category with no photo/logo yet —
// never emoji, which reads as a different visual system from the licensed
// logo tiles next to it and doesn't reliably match its label at a glance.
const FALLBACK_ICON_MATCHES: { match: string; Icon: typeof Tag }[] = [
  { match: "seal", Icon: Box },
  { match: "plush", Icon: Gift },
  { match: "accessor", Icon: Wrench },
]

export function fallbackIconFor(slug: string) {
  const hit = FALLBACK_ICON_MATCHES.find(({ match }) => slug.toLowerCase().includes(match))
  return hit?.Icon ?? Tag
}
