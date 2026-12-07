"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import Image from "next/image"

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
        <h2 className="font-display text-2xl font-semibold text-foreground">Browse by game</h2>
      </div>
      <div className="flex flex-wrap gap-x-8 gap-y-5">
        {loading
          ? Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-8 w-24 animate-pulse rounded bg-muted" />
            ))
          : categories.map((cat) => (
              <Link
                key={cat.id}
                href={`/shop?category=${encodeURIComponent(cat.slug)}`}
                prefetch={false}
                className="group flex items-center gap-2.5"
              >
                <div className="flex h-7 w-7 shrink-0 items-center justify-center">
                  {cat.image_url ? (
                    <Image
                      src={cat.image_url}
                      alt=""
                      width={28}
                      height={28}
                      className="max-h-7 w-auto object-contain"
                    />
                  ) : (
                    <span className="text-xl leading-none">{cat.emoji ?? "🏷️"}</span>
                  )}
                </div>
                <span className="border-b border-transparent pb-0.5 text-sm font-semibold text-foreground transition-colors group-hover:border-primary-hover group-hover:text-primary-hover">
                  {cat.label}
                </span>
              </Link>
            ))}
      </div>
    </section>
  )
}
