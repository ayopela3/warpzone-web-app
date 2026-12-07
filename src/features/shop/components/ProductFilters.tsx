"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { Input } from "@/components/ui/input"
import { ArrowUpDown, LayoutGrid, Search } from "lucide-react"

type ApiCategory = {
  id: string
  slug: string
  label: string
  emoji?: string | null
  image_url?: string | null
}

export type SortOption = "relevance" | "newest" | "price_asc" | "price_desc"

type Props = {
  search: string
  category: string
  sortBy: SortOption
  activeFiltersCount: number
  onSearchChange: (v: string) => void
  onCategoryChange: (v: string) => void
  onSortChange: (v: SortOption) => void
  onClear: () => void
}

export function ProductFilters({ search, category, sortBy, onSearchChange, onCategoryChange, onSortChange }: Props) {
  const [apiCategories, setApiCategories] = useState<ApiCategory[]>([])

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d: { success: boolean; categories: ApiCategory[] }) => {
        if (d.success) setApiCategories(d.categories)
      })
      .catch(console.error)
  }, [])

  const cycleSortPrice = () => {
    if (sortBy === "price_asc") onSortChange("price_desc")
    else onSortChange("price_asc")
  }

  const priceLabel =
    sortBy === "price_asc"  ? "Price: Low → High" :
    sortBy === "price_desc" ? "Price: High → Low" :
    "Price"

  const cellClass = (active: boolean) =>
    `card-interactive flex items-center gap-2.5 rounded border px-3 py-3 text-left transition-colors ${
      active
        ? "border-foreground bg-foreground text-background"
        : "border-border bg-card text-foreground"
    }`

  return (
    <div className="mb-6 space-y-3 border-b border-border pb-6">
      {/* Search — full width, the primary control on mobile */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          placeholder="Search products..."
          className="h-11 w-full rounded border-border pl-10 text-sm"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      {/* Bento filter grid — All + Sort anchor the first row, category
          tiles auto-flow into the remaining cells. */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <button
          type="button"
          onClick={() => onCategoryChange("all")}
          aria-pressed={category === "all"}
          className={cellClass(category === "all")}
        >
          <LayoutGrid className="h-4 w-4 shrink-0 opacity-70" />
          <span className="text-sm font-semibold">All products</span>
        </button>

        <button
          type="button"
          onClick={cycleSortPrice}
          aria-pressed={sortBy === "price_asc" || sortBy === "price_desc"}
          className={cellClass(sortBy === "price_asc" || sortBy === "price_desc")}
        >
          <ArrowUpDown className="h-4 w-4 shrink-0 opacity-70" />
          <span className="truncate text-sm font-semibold">{priceLabel}</span>
        </button>

        {apiCategories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => onCategoryChange(cat.slug)}
            aria-pressed={category === cat.slug}
            className={cellClass(category === cat.slug)}
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center">
              {cat.image_url ? (
                <Image src={cat.image_url} alt="" width={20} height={20} className="max-h-5 w-auto object-contain" />
              ) : (
                <span className="text-base leading-none">{cat.emoji ?? "🏷️"}</span>
              )}
            </span>
            <span className="truncate text-sm font-semibold">{cat.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
