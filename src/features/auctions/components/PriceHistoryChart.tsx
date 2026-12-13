"use client"

import { useMemo, useState } from "react"
import type { PokemonPriceSnapshot } from "@/types"

type Props = {
  snapshots: PokemonPriceSnapshot[]
  fiatSymbol: string
}

type RangeKey = "1M" | "3M" | "6M" | "1Y"
const RANGES: { key: RangeKey; label: string; days: number }[] = [
  { key: "1M", label: "1M", days: 30 },
  { key: "3M", label: "3M", days: 90 },
  { key: "6M", label: "6M", days: 180 },
  { key: "1Y", label: "1Y", days: 365 },
]

const WIDTH = 640
const HEIGHT = 220
const PAD_X = 8
const PAD_TOP = 16
const PAD_BOTTOM = 28

export function PriceHistoryChart({ snapshots, fiatSymbol }: Props) {
  const [range, setRange] = useState<RangeKey>("3M")
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const points = useMemo(() => {
    const cutoffDays = RANGES.find((r) => r.key === range)?.days ?? 90
    const cutoff = Date.now() - cutoffDays * 24 * 60 * 60 * 1000
    return snapshots
      .filter((s) => s.market_price != null && new Date(s.captured_on).getTime() >= cutoff)
      .map((s) => ({ date: s.captured_on, price: s.market_price as number }))
  }, [snapshots, range])

  if (points.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card p-4">
        <p className="text-sm font-semibold text-foreground">Market Price Reference</p>
        <p className="mt-2 text-sm text-muted-foreground">
          No price data yet for this card in the selected range — a snapshot is captured daily, so a chart builds up over the next few days.
        </p>
      </div>
    )
  }

  const prices = points.map((p) => p.price)
  const minPrice = Math.min(...prices)
  const maxPrice = Math.max(...prices)
  const priceSpan = maxPrice - minPrice || 1
  const plotWidth = WIDTH - PAD_X * 2
  const plotHeight = HEIGHT - PAD_TOP - PAD_BOTTOM

  const coords = points.map((p, i) => {
    const x = points.length === 1 ? PAD_X + plotWidth / 2 : PAD_X + (i / (points.length - 1)) * plotWidth
    const y = PAD_TOP + plotHeight - ((p.price - minPrice) / priceSpan) * plotHeight
    return { x, y, ...p }
  })

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ")
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${PAD_TOP + plotHeight} L ${coords[0].x.toFixed(1)} ${PAD_TOP + plotHeight} Z`

  const hovered = hoverIndex != null ? coords[hoverIndex] : null
  const latest = coords[coords.length - 1]

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <p className="text-sm font-semibold text-foreground">Market Price Reference</p>
          <p className="text-xs text-muted-foreground">Ungraded · TCGplayer via pokemontcg.io</p>
        </div>
        <div className="flex gap-1 rounded-md border border-border p-0.5">
          {RANGES.map((r) => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className={`px-2 py-1 text-xs rounded ${
                range === r.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex items-baseline gap-2">
        <span className="price text-2xl text-foreground">{fiatSymbol}{latest.price.toLocaleString()}</span>
        <span className="text-xs text-muted-foreground">as of {new Date(latest.date).toLocaleDateString()}</span>
      </div>

      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-2 w-full"
        onMouseLeave={() => setHoverIndex(null)}
      >
        {/* Recessive baseline */}
        <line x1={PAD_X} y1={PAD_TOP + plotHeight} x2={WIDTH - PAD_X} y2={PAD_TOP + plotHeight} stroke="var(--border)" strokeWidth={1} />

        <path d={areaPath} fill="var(--primary)" opacity={0.08} stroke="none" />
        <path d={linePath} fill="none" stroke="var(--primary)" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

        {hovered && (
          <>
            <line x1={hovered.x} y1={PAD_TOP} x2={hovered.x} y2={PAD_TOP + plotHeight} stroke="var(--border)" strokeWidth={1} />
            <circle cx={hovered.x} cy={hovered.y} r={4} fill="var(--primary)" stroke="var(--card)" strokeWidth={2} />
          </>
        )}

        {/* Invisible hover hit targets, one per point, wider than the mark */}
        {coords.map((c, i) => (
          <rect
            key={c.date}
            x={Math.max(PAD_X, c.x - plotWidth / Math.max(points.length, 1) / 2)}
            y={PAD_TOP}
            width={plotWidth / Math.max(points.length, 1)}
            height={plotHeight}
            fill="transparent"
            onMouseEnter={() => setHoverIndex(i)}
          />
        ))}
      </svg>

      {hovered && (
        <p className="text-xs text-muted-foreground">
          {new Date(hovered.date).toLocaleDateString()}: <span className="text-foreground font-medium">{fiatSymbol}{hovered.price.toLocaleString()}</span>
        </p>
      )}
    </div>
  )
}
