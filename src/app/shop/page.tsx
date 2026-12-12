"use client"

import { useState, useMemo, useEffect, Suspense } from "react"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import Image from "next/image"
import { ShoppingBag } from "lucide-react"
import { toast } from "sonner"
import { useApp } from "@/components/shared/app-provider"
import { ProductCard } from "@/features/shop/components/ProductCard"
import { ProductFilters } from "@/features/shop/components/ProductFilters"
import { fallbackIconFor } from "@/components/shared/category-icon"
import { productsApi } from "@/lib/api-client"
import type { Product } from "@/types"
import type { SortOption } from "@/features/shop/components/ProductFilters"

type ApiCategory = { id: string; slug: string; label: string; image_url?: string | null }

// Caps the grid's column count to how many results there actually are, so a
// sparse result set never leaves a single card pinned in a mostly-empty track.
function gridColsClass(count: number) {
  if (count <= 2) return "grid-cols-2"
  if (count === 3) return "grid-cols-2 sm:grid-cols-3"
  if (count === 4) return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
  return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
}

function ShopPageInner() {
  const { addToCart, cartItems, fiatSymbol } = useApp()
  const searchParams = useSearchParams()
  const [search, setSearch] = useState(searchParams.get("search") ?? "")
  const [category, setCategory] = useState(searchParams.get("category") ?? "all")
  const [sortBy, setSortBy] = useState<SortOption>("relevance")
  const [products, setProducts] = useState<Product[]>([])
  // Starts true: the fetch effect only flips it after mount, so a false
  // initial value briefly rendered the empty-results state on first paint,
  // before any data had a chance to arrive (most visible on a slow mobile load).
  const [loading, setLoading] = useState(true)
  const [apiCategories, setApiCategories] = useState<ApiCategory[]>([])

  /** Case-insensitive slug → category lookup (category slugs aren't consistently
      cased at the data layer, so a conventionally-typed URL must still resolve). */
  const categoryBySlug = useMemo(() => {
    const map = new Map(apiCategories.map((c) => [c.slug.toLowerCase(), c]))
    return (slug: string) => map.get(slug.toLowerCase())
  }, [apiCategories])

  const categoryLabel = (slug: string) => categoryBySlug(slug)?.label ?? slug
  const categoryIcon = (slug: string) => fallbackIconFor(slug)

  /** An active category slug that matches nothing once categories have loaded
      is unknown — fall back to "All Products" instead of showing a raw slug
      and a silently-empty grid that looks broken. */
  const categoryIsUnknown = category !== "all" && apiCategories.length > 0 && !categoryBySlug(category)

  useEffect(() => {
    if (categoryIsUnknown) setCategory("all")
  }, [categoryIsUnknown])

  useEffect(() => {
    fetch("/api/categories")
      .then((r) => r.json())
      .then((d: { success: boolean; categories: ApiCategory[] }) => { if (d.success) setApiCategories(d.categories) })
      .catch(console.error)
  }, [])

  /** React to external URL changes (e.g. navbar search while on /shop) */
  useEffect(() => {
    const newSearch = searchParams.get("search") ?? ""
    const newCategory = searchParams.get("category") ?? "all"
    setSearch(newSearch)
    setCategory(newCategory)
  }, [searchParams])

  /** Sync search + category to URL without triggering navigation */
  useEffect(() => {
    const url = new URL(window.location.href)
    if (search.trim()) url.searchParams.set("search", search.trim())
    else url.searchParams.delete("search")
    if (category !== "all") url.searchParams.set("category", category)
    else url.searchParams.delete("category")
    window.history.replaceState({}, "", url.toString())
  }, [search, category])

  useEffect(() => {
    setLoading(true)
    productsApi.list()
      .then((d) => { if (d.success) setProducts(d.products) })
      .catch(console.error)
      .finally(() => setLoading(false))
  }, [])

  const filtered = useMemo(() => {
    let result = [...products]
    if (search.trim()) {
      const q = search.toLowerCase()
      result = result.filter((p) => p.name.toLowerCase().includes(q) || p.category.toLowerCase().includes(q))
    }
    if (category !== "all") {
      const label = (categoryBySlug(category)?.label ?? category).toLowerCase()
      const slugLower = category.toLowerCase()
      result = result.filter((p) => p.category.toLowerCase() === label || p.category.toLowerCase() === slugLower)
    }
    if (sortBy === "newest")     result.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    if (sortBy === "price_asc")  result.sort((a, b) => a.price - b.price)
    if (sortBy === "price_desc") result.sort((a, b) => b.price - a.price)
    return result
  }, [search, category, sortBy, products, categoryBySlug])

  const activeFiltersCount = [category !== "all", search.trim() !== ""].filter(Boolean).length
  const clearFilters = () => { setSearch(""); setCategory("all"); setSortBy("relevance") }

  const activeCategory = category === "all" ? "All Products" : (categoryLabel(category) || "All Products")

  return (
    <div className="min-h-screen bg-background">
      {/* ── Page header — a flat panel, not a photographic hero: the token
          system elsewhere on the site deliberately avoids this kind of
          banner treatment, and a licensed logo crop doesn't hold up blown
          up full-bleed across every category. ── */}
      <div className="border-b border-border bg-muted">
        <div className="mx-auto max-w-7xl px-4 pt-6 pb-5 lg:px-8 lg:pt-8 lg:pb-6">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {category !== "all" && (
                <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-card">
                  {categoryBySlug(category)?.image_url ? (
                    <Image src={categoryBySlug(category)!.image_url!} alt="" width={28} height={28} className="max-h-6 w-auto object-contain" />
                  ) : (
                    (() => { const Icon = categoryIcon(category); return <Icon className="h-5 w-5 text-muted-foreground" /> })()
                  )}
                </span>
              )}
              <div className="min-w-0">
                <p className="label-meta mb-1 text-muted-foreground">
                  {category === "all" ? "All Categories" : categoryLabel(category)}
                </p>
                <h1 className="font-display text-3xl text-foreground sm:text-4xl">
                  {activeCategory}
                </h1>
              </div>
            </div>
            <p className="label-meta mt-1 shrink-0 text-muted-foreground">
              {filtered.length} product{filtered.length !== 1 ? "s" : ""}
            </p>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8">
        <ProductFilters
          search={search}
          category={category}
          sortBy={sortBy}
          activeFiltersCount={activeFiltersCount}
          onSearchChange={setSearch}
          onCategoryChange={setCategory}
          onSortChange={setSortBy}
          onClear={clearFilters}
        />

        {loading ? (
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="flex flex-col overflow-hidden rounded border border-border bg-card">
                <div className="aspect-[4/5] animate-pulse bg-muted" />
                <div className="flex flex-col gap-3 border-t border-border px-3 pb-3 pt-3">
                  <div className="space-y-1.5">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
                    <div className="h-4 w-4/5 animate-pulse rounded bg-muted" />
                  </div>
                  <div className="h-5 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-10 w-full animate-pulse rounded bg-muted" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16">
            <ShoppingBag className="mx-auto mb-4 h-12 w-12 text-muted-foreground/45" />
            <h2 className="font-display text-lg text-foreground">No products found</h2>
            {search.trim() ? (
              <>
                <p className="mx-auto mt-2 max-w-xs text-sm text-muted-foreground">
                  <span className="font-semibold text-foreground">&ldquo;{search.trim()}&rdquo;</span> is not found in the Warp.
                  Would you like to request this product?
                </p>
                <a
                  href="https://www.facebook.com/warpzonePH/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-5 inline-flex items-center gap-2 rounded border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground transition-colors hover:border-foreground"
                >
                  {/* Facebook mark kept in its own brand color — an identity mark, not UI chrome */}
                  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="#1877F2" className="h-4 w-4">
                    <path d="M24 12.073C24 5.404 18.627 0 12 0S0 5.404 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.235 2.686.235v2.97h-1.513c-1.491 0-1.956.93-1.956 1.883v2.271h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073z" />
                  </svg>
                  Message us on Facebook
                </a>
                {activeFiltersCount > 0 && (
                  <div className="mt-3">
                    <Button variant="outline" size="sm" onClick={clearFilters}>Clear Filters</Button>
                  </div>
                )}
              </>
            ) : (
              <>
                <p className="mt-1 text-sm text-muted-foreground">
                  {activeFiltersCount > 0 ? "Try adjusting your filters" : "Check back later for new listings"}
                </p>
                {activeFiltersCount > 0 && (
                  <Button variant="outline" className="mt-4" onClick={clearFilters}>Clear Filters</Button>
                )}
              </>
            )}
          </div>
        ) : (
          <>
            <h2 className="sr-only">Products</h2>
            <div className={`grid gap-4 ${gridColsClass(filtered.length)}`}>
              {filtered.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  fiatSymbol={fiatSymbol}
                  onAddToCart={(p, qty) => {
                    const alreadyInCart = cartItems.find((item) => item.id === p.id)?.quantity ?? 0
                    const willAdd = Math.max(0, Math.min(qty, p.quantity - alreadyInCart))
                    addToCart({ id: p.id, name: p.name, price: p.price, category: p.category, listing_id: p.listing_id ?? undefined, seller_id: p.listing_seller_id ?? p.created_by ?? undefined, maxQuantity: p.quantity }, qty, p.quantity)
                    if (willAdd === 0) toast.error(`${p.name} — max stock already in cart`)
                    else if (willAdd < qty) toast.success(`${p.name} ×${willAdd} added to cart (only ${p.quantity} in stock)`)
                    else toast.success(`${p.name} ×${qty} added to cart`)
                  }}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function ShopPage() {
  return (
    <Suspense>
      <ShopPageInner />
    </Suspense>
  )
}
