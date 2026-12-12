"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { fallbackIconFor } from "@/components/shared/category-icon"

type Category = {
  id: string
  slug: string
  label: string
  emoji: string | null
  image_url: string | null
  color: string
}

function CategoryTile({ cat, size }: { cat: Category; size: "primary" | "secondary" }) {
  const FallbackIcon = fallbackIconFor(cat.slug)
  const imageBoxClass = size === "primary" ? "h-24" : "h-16"
  const iconSizeClass = size === "primary" ? "h-7 w-7" : "h-5 w-5"

  return (
    <Link
      href={`/shop?category=${encodeURIComponent(cat.slug)}`}
      prefetch={false}
      className="card-interactive group flex flex-col overflow-hidden rounded border border-border bg-card"
    >
      <div className={`flex items-center justify-center overflow-hidden bg-muted ${imageBoxClass}`}>
        {cat.image_url ? (
          <Image
            src={cat.image_url}
            alt=""
            width={40}
            height={40}
            className="max-h-9 w-auto object-contain transition-transform duration-200 group-hover:scale-110"
          />
        ) : (
          <FallbackIcon className={`${iconSizeClass} text-muted-foreground transition-transform duration-200 group-hover:scale-110`} />
        )}
      </div>
      <div className="flex flex-1 flex-col gap-2 border-t border-border p-3.5">
        <span className={size === "primary" ? "text-sm font-semibold text-foreground" : "text-xs font-semibold text-foreground"}>
          {cat.label}
        </span>
        {size === "primary" && (
          <span className="mt-auto text-xs font-semibold text-primary transition-colors group-hover:text-primary-hover">
            Shop now
          </span>
        )}
      </div>
    </Link>
  )
}

export function CategoryTiles() {
  const [categories, setCategories] = useState<Category[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d: { success: boolean; categories: Category[] }) => {
        if (d.success) setCategories(d.categories)
      })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  // Categories with a real logo/photo are the established lines (Pokémon,
  // MTG, Yu-Gi-Oh); the rest are a long tail with no dedicated art yet.
  // Splitting them into a primary row and a smaller secondary row gives the
  // grid a hierarchy instead of presenting 7 same-weight choices at once.
  const primary = categories.filter((c) => c.image_url)
  const secondary = categories.filter((c) => !c.image_url)

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
      <div className="mb-6 flex items-baseline justify-between gap-4 border-b border-border pb-4">
        <h2 className="font-display text-2xl font-semibold text-foreground">Shop by category</h2>
      </div>
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="h-36 animate-pulse rounded border border-border bg-muted" />
          ))}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          {primary.length > 0 && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              {primary.map((cat) => (
                <CategoryTile key={cat.id} cat={cat} size="primary" />
              ))}
            </div>
          )}
          {secondary.length > 0 && (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {secondary.map((cat) => (
                <CategoryTile key={cat.id} cat={cat} size="secondary" />
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
