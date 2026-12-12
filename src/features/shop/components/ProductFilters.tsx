"use client"

import { useEffect, useState } from "react"
import Image from "next/image"
import { Input } from "@/components/ui/input"
import { ArrowDown, ArrowUp, ArrowUpDown, LayoutGrid, Search } from "lucide-react"
import { fallbackIconFor } from "@/components/shared/category-icon"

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

  // A fixed label (never reflows neighboring pills) plus a direction icon
  // that changes instead of growing text — visually distinct (rounded-md,
  // not the pill shape) so it reads as a sort control, not another filter.
  const SortIcon = sortBy === "price_asc" ? ArrowUp : sortBy === "price_desc" ? ArrowDown : ArrowUpDown

  const tabClass = (active: boolean) =>
    `card-interactive inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-full border px-4 text-sm font-semibold transition-colors ${
      active
        ? "border-foreground bg-foreground text-background"
        : "border-border bg-card text-foreground"
    }`

  const sortTabClass = (active: boolean) =>
    `card-interactive inline-flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-md border border-dashed px-4 text-sm font-semibold transition-colors ${
      active
        ? "border-primary text-primary"
        : "border-border text-foreground"
    }`

  return (
    <div className="mb-6 space-y-4 border-b border-border pb-6">
      {/* Search — full width, the primary control on mobile */}
      <div className="relative">
        <label htmlFor="shop-search" className="sr-only">Search products</label>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          id="shop-search"
          placeholder="Search products..."
          className="h-11 w-full rounded border-border pl-10 text-sm"
          value={search}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      {/* Filter tabs — one scrollable row: All + Sort, then every
          category. A single row (not a wrapping grid) keeps every
          tab the same height regardless of label length, and a
          right-edge fade signals there's more to scroll to. */}
      <div className="relative -mx-4 sm:mx-0">
        <div className="flex gap-2 overflow-x-auto px-4 pb-1 sm:px-0 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]">
          <button
            type="button"
            onClick={() => onCategoryChange("all")}
            aria-pressed={category === "all"}
            className={tabClass(category === "all")}
          >
            <LayoutGrid className="h-4 w-4 shrink-0 opacity-70" />
            All products
          </button>

          <button
            type="button"
            onClick={cycleSortPrice}
            aria-pressed={sortBy === "price_asc" || sortBy === "price_desc"}
            aria-label={
              sortBy === "price_asc" ? "Sorted by price, low to high" :
              sortBy === "price_desc" ? "Sorted by price, high to low" :
              "Sort by price"
            }
            className={sortTabClass(sortBy === "price_asc" || sortBy === "price_desc")}
          >
            Price
            <SortIcon className="h-4 w-4 shrink-0" />
          </button>

          <span className="my-auto h-6 w-px shrink-0 bg-border" aria-hidden="true" />

          {apiCategories.map((cat) => {
            const FallbackIcon = fallbackIconFor(cat.slug)
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onCategoryChange(cat.slug)}
                aria-pressed={category === cat.slug}
                className={tabClass(category === cat.slug)}
              >
                <span className="flex h-4 w-4 shrink-0 items-center justify-center">
                  {cat.image_url ? (
                    <Image src={cat.image_url} alt="" width={16} height={16} className="max-h-4 w-auto object-contain" />
                  ) : (
                    <FallbackIcon className="h-3.5 w-3.5" />
                  )}
                </span>
                {cat.label}
              </button>
            )
          })}
        </div>

        {/* Fade hinting the row scrolls — purely decorative */}
        <div className="pointer-events-none absolute right-0 top-0 h-11 w-10 bg-gradient-to-l from-background to-transparent sm:w-8" aria-hidden="true" />
      </div>
    </div>
  )
}
