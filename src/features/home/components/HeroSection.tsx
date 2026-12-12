"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { Trophy, Gavel, Pause, Play } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ProductImage } from "@/components/shared/product-image"
import { GalaxyBackground } from "./GalaxyBackground"
import type { Product } from "@/types"

type Props = {
  isSeller: boolean
  featuredProducts: Product[]
  activeFeaturedIndex: number
  fiatSymbol: string
  onDotClick: (index: number) => void
}

const DRAG_THRESHOLD = 40
const AUTO_ADVANCE_MS = 4500

export function HeroSection({ isSeller, featuredProducts, activeFeaturedIndex, fiatSymbol, onDotClick }: Props) {
  const active = featuredProducts[activeFeaturedIndex]
  const total  = featuredProducts.length

  const dragStartX = useRef<number | null>(null)
  const [dragDelta, setDragDelta] = useState(0)
  const [dragging, setDragging]   = useState(false)
  const [hovering, setHovering]   = useState(false)
  const [focused, setFocused]     = useState(false)
  const [reducedMotion, setReducedMotion] = useState(false)
  const [autoPlay, setAutoPlay]   = useState(true)

  const goTo = (index: number) => { if (total === 0) return; onDotClick((index + total) % total) }

  const handleCarouselKeyDown = (e: React.KeyboardEvent) => {
    if (total < 2) return
    if (e.key === "ArrowRight") { e.preventDefault(); goTo(activeFeaturedIndex + 1) }
    else if (e.key === "ArrowLeft") { e.preventDefault(); goTo(activeFeaturedIndex - 1) }
  }

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)")
    setReducedMotion(mq.matches)
    setAutoPlay(!mq.matches)
    const onChange = () => setReducedMotion(mq.matches)
    mq.addEventListener("change", onChange)
    return () => mq.removeEventListener("change", onChange)
  }, [])

  useEffect(() => {
    if (!autoPlay || reducedMotion || dragging || hovering || focused || total < 2) return
    const id = setInterval(() => onDotClick((activeFeaturedIndex + 1) % total), AUTO_ADVANCE_MS)
    return () => clearInterval(id)
  }, [autoPlay, reducedMotion, dragging, hovering, focused, total, activeFeaturedIndex, onDotClick])

  const handlePointerDown = (e: React.PointerEvent) => {
    dragStartX.current = e.clientX
    setDragging(true)
    setDragDelta(0)
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragging || dragStartX.current === null) return
    setDragDelta(e.clientX - dragStartX.current)
  }

  const handlePointerUp = () => {
    if (dragStartX.current !== null) {
      if (dragDelta < -DRAG_THRESHOLD)     goTo(activeFeaturedIndex + 1)
      else if (dragDelta > DRAG_THRESHOLD) goTo(activeFeaturedIndex - 1)
    }
    dragStartX.current = null
    setDragging(false)
    setDragDelta(0)
  }

  return (
    <section
      className="relative overflow-hidden border-b border-border bg-background text-foreground"
    >
      <GalaxyBackground className="pointer-events-none absolute inset-0" />
      <div
        className="pointer-events-none absolute inset-0"
        style={{ background: "linear-gradient(90deg, var(--background) 0%, var(--background) 18%, transparent 55%)" }}
      />
      <div className="relative z-10 mx-auto max-w-7xl px-4 lg:px-8">
        <div className={`grid items-center gap-10 py-14 ${!isSeller && total > 0 ? "lg:grid-cols-[1.35fr_400px] lg:py-16" : ""}`}>

          {/* ── Left: copy ── */}
          <div className="flex flex-col justify-center">
            <h1
              className="enter-up max-w-xl font-display text-5xl font-semibold leading-[1.02] text-foreground lg:text-[3.75rem]"
              style={{ "--enter-delay": "0ms" } as React.CSSProperties}
            >
              {isSeller ? (
                <>Your shop, run from one clean dashboard.</>
              ) : (
                <>Every card checked before it reaches you.</>
              )}
            </h1>

            <p
              className="enter-up mt-6 max-w-md text-base leading-relaxed text-muted-foreground"
              style={{ "--enter-delay": "90ms" } as React.CSSProperties}
            >
              {isSeller
                ? "Upload listings, manage pre-orders, and track your sales — all in one place."
                : "Singles, sealed product, live auctions, and local tournaments — all handled by people who collect too."}
            </p>

            <div
              className="enter-up mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center"
              style={{ "--enter-delay": "160ms" } as React.CSSProperties}
            >
              {isSeller ? (
                <Button size="lg" asChild>
                  <Link href="/dashboard" prefetch={false}>Go to dashboard</Link>
                </Button>
              ) : (
                <>
                  <Button size="lg" asChild>
                    <Link href="/shop" prefetch={false}>Shop the catalog</Link>
                  </Button>
                  <Button size="lg" variant="outline" asChild>
                    <Link href="/auctions" prefetch={false}><Gavel className="h-4 w-4" /> Live auctions</Link>
                  </Button>
                  <Button size="lg" variant="outline" asChild>
                    <Link href="/tournaments" prefetch={false}><Trophy className="h-4 w-4" /> Tournaments</Link>
                  </Button>
                </>
              )}
            </div>

            {!isSeller && (
              <dl
                className="enter-up mt-10 flex max-w-md gap-8 border-t border-border pt-6"
                style={{ "--enter-delay": "230ms" } as React.CSSProperties}
              >
                <div>
                  <dt className="text-xs text-muted-foreground">Every listing</dt>
                  <dd className="font-display text-xl font-semibold text-foreground">Condition-checked</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Pickup</dt>
                  <dd className="font-display text-xl font-semibold text-foreground">In-store, free</dd>
                </div>
              </dl>
            )}
          </div>

          {/* ── Right: draggable featured product carousel ── */}
          {!isSeller && total > 0 && (
            <div
              className="enter-up relative flex flex-col select-none"
              style={{ "--enter-delay": "120ms" } as React.CSSProperties}
              onMouseEnter={() => setHovering(true)}
              onMouseLeave={() => setHovering(false)}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              onKeyDown={handleCarouselKeyDown}
            >

              {/* Card */}
              <div className="overflow-hidden rounded-lg border border-border bg-card">

                {/* Image area */}
                <div
                  style={{ height: "280px" }}
                  className="relative flex cursor-grab items-center justify-center overflow-hidden bg-muted active:cursor-grabbing"
                  onPointerDown={total > 1 ? handlePointerDown : undefined}
                  onPointerMove={total > 1 ? handlePointerMove : undefined}
                  onPointerUp={total > 1 ? handlePointerUp : undefined}
                  onPointerCancel={total > 1 ? handlePointerUp : undefined}
                >
                  <ProductImage
                    key={active?.id}
                    src={active?.image_url}
                    alt={active?.name ?? ""}
                    draggable={false}
                    style={{
                      transform: `scale(0.9) translateX(${dragging ? dragDelta * 0.15 : 0}px)`,
                      transition: dragging ? "none" : "transform 0.35s cubic-bezier(.4,0,.2,1)",
                    }}
                    className="pointer-events-none h-full w-full object-contain"
                    wrapperClassName="h-full w-full"
                    iconClassName="h-20 w-20"
                  />

                  {/* Category tag — pinned like a shelf tag, not a pill */}
                  <span className="absolute left-0 top-3 bg-background px-3 py-1 text-xs font-semibold text-foreground">
                    {active?.category}
                  </span>
                </div>

                {/* Product info */}
                <div className="border-t border-border bg-card px-5 py-4">
                  <p className="text-xs font-semibold text-primary-hover">This week&rsquo;s find</p>
                  <h2 className="mt-1 line-clamp-2 font-display text-lg font-semibold leading-tight text-foreground">{active?.name}</h2>
                  <p className="price mt-2 text-2xl text-foreground">
                    {fiatSymbol}{(active?.price ?? 0).toLocaleString()}
                  </p>
                  <Link
                    href={`/shop/${active?.id ?? ""}`}
                    prefetch={false}
                    className="bg-primary-gradient mt-3 flex w-full items-center justify-center rounded border border-primary py-2.5 text-sm font-semibold text-primary-foreground"
                  >
                    View this card
                  </Link>
                </div>
              </div>

              {/* Dot indicators + play/pause */}
              {total > 1 && (
                <div className="mt-4 flex items-center justify-center gap-3">
                  <div className="flex gap-1.5">
                    {featuredProducts.map((p, i) => (
                      <button
                        key={p.id}
                        type="button"
                        aria-label={`Show ${p.name || `product ${i + 1}`}`}
                        onClick={() => onDotClick(i)}
                        style={{
                          height: "6px",
                          borderRadius: "9999px",
                          transition: "all 0.3s",
                          width: activeFeaturedIndex === i ? "24px" : "6px",
                          background: activeFeaturedIndex === i ? "var(--primary)" : "var(--border)",
                          border: "none",
                          cursor: "pointer",
                          padding: 0,
                        }}
                      />
                    ))}
                  </div>
                  {!reducedMotion && (
                    <button
                      type="button"
                      onClick={() => setAutoPlay((p) => !p)}
                      aria-label={autoPlay ? "Pause automatic slideshow" : "Play automatic slideshow"}
                      className="flex h-6 w-6 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
                    >
                      {autoPlay ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

        </div>
      </div>
    </section>
  )
}

type CtaSectionProps = { isSeller: boolean }

export function CtaSection({ isSeller }: CtaSectionProps) {
  if (isSeller) return null
  return (
    <section className="mx-auto grid max-w-7xl gap-4 px-4 py-16 lg:grid-cols-2 lg:px-8">
      <div className="surface-panel p-6">
        <span className="label-meta inline-flex w-fit rounded-full border border-primary bg-primary px-3 py-1 text-primary-foreground">Live now</span>
        <h2 className="mt-4 flex items-center gap-2 text-2xl font-semibold">
          <Gavel className="h-6 w-6 text-primary" />
          Auction block
        </h2>
        <p className="mb-6 mt-2 text-muted-foreground">Bid on graded slabs, sealed boxes, and hard-to-find singles.</p>
        <Button asChild><Link href="/auctions" prefetch={false}>Browse auctions</Link></Button>
      </div>
      <div className="surface-panel p-6">
        <span className="label-meta inline-flex w-fit rounded-full border border-primary bg-primary px-3 py-1 text-primary-foreground">Events</span>
        <h2 className="mt-4 flex items-center gap-2 text-2xl font-semibold">
          <Trophy className="h-6 w-6 text-primary" />
          Upcoming tournaments
        </h2>
        <p className="mb-6 mt-2 text-muted-foreground">Join our community events and tournaments.</p>
        <Button variant="outline" asChild><Link href="/tournaments" prefetch={false}>See event calendar</Link></Button>
      </div>
    </section>
  )
}
