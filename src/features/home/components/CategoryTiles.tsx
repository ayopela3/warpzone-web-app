"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"
import { ArrowRight } from "lucide-react"

type Category = {
  id: string
  slug: string
  label: string
  emoji: string | null
  image_url: string | null
  color: string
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

  return (
    <section className="mx-auto max-w-7xl px-4 py-12 lg:px-8">
      <div className="mb-6 flex items-baseline justify-between gap-4 border-b border-border pb-4">
        <h2 className="font-display text-2xl font-semibold text-foreground">Shop by category</h2>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {loading
          ? Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-36 animate-pulse rounded border border-border bg-muted" />
            ))
          : categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/shop?category=${encodeURIComponent(cat.slug)}`}
                prefetch={false}
                className="card-interactive group flex flex-col overflow-hidden rounded border border-border bg-card"
              >
                <div className="flex h-20 items-center justify-center overflow-hidden bg-muted">
                  {cat.image_url ? (
                    <Image
                      src={cat.image_url}
                      alt=""
                      width={40}
                      height={40}
                      className="max-h-9 w-auto object-contain transition-transform duration-200 group-hover:scale-110"
                    />
                  ) : (
                    <span className="text-3xl leading-none transition-transform duration-200 group-hover:scale-110">{cat.emoji ?? "🏷️"}</span>
                  )}
                </div>
                <div className="flex flex-1 flex-col gap-2 border-t border-border p-3.5">
                  <span className="text-sm font-semibold text-foreground">{cat.label}</span>
                  <span className="mt-auto inline-flex items-center gap-1 text-xs font-semibold text-primary transition-colors group-hover:text-primary-hover">
                    Shop now <ArrowRight className="h-3 w-3" />
                  </span>
                </div>
              </Link>
            ))}
      </div>
    </section>
  )
}
