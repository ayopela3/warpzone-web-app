"use client"

import { use, useEffect, useState } from "react"
import Link from "next/link"
import { ArrowLeft, ShieldCheck, Store, ShoppingBag } from "lucide-react"
import { toast } from "sonner"
import { useApp } from "@/components/shared/app-provider"
import { ProductCard } from "@/features/shop/components/ProductCard"
import type { Product } from "@/types"

type SellerInfo = {
  id: string
  name: string
  verified: boolean
  memberSince: string
  accountAgeDays: number
  approvedProducts: number
  fulfilledOrders: number
}

function gridColsClass(count: number) {
  if (count <= 2) return "grid-cols-2"
  if (count === 3) return "grid-cols-2 sm:grid-cols-3"
  if (count === 4) return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
  return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
}

export default function SellerStorefrontPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { addToCart, cartItems, fiatSymbol } = useApp()
  const [seller, setSeller] = useState<SellerInfo | null>(null)
  const [listings, setListings] = useState<Product[]>([])
  const [loading, setLoading] = useState(true)
  const [notFound, setNotFound] = useState(false)

  useEffect(() => {
    setLoading(true)
    fetch(`/api/sellers/${id}`)
      .then((r) => r.json())
      .then((d: { success: boolean; seller?: SellerInfo; listings?: Product[] }) => {
        if (d.success && d.seller) {
          setSeller(d.seller)
          setListings(d.listings ?? [])
        } else {
          setNotFound(true)
        }
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoading(false))
  }, [id])

  if (notFound) {
    return (
      <div className="min-h-screen bg-background">
        <div className="mx-auto max-w-3xl px-4 py-16 text-center lg:px-8">
          <Store className="mx-auto mb-4 h-12 w-12 text-muted-foreground/45" />
          <h1 className="font-display text-xl text-foreground">Shop not found</h1>
          <p className="mt-1 text-sm text-muted-foreground">This seller doesn&apos;t exist or has no public storefront.</p>
          <Link href="/shop" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-foreground hover:underline">
            <ArrowLeft className="h-4 w-4" />
            Back to Shop
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* ── Storefront header ── */}
      <div className="border-b border-border bg-muted">
        <div className="mx-auto max-w-7xl px-4 pt-6 pb-5 lg:px-8 lg:pt-8 lg:pb-6">
          <Link
            href="/shop"
            prefetch={false}
            className="mb-4 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Shop
          </Link>

          {loading ? (
            <div className="space-y-2">
              <div className="h-7 w-48 animate-pulse rounded bg-background/60" />
              <div className="h-4 w-64 animate-pulse rounded bg-background/60" />
            </div>
          ) : seller ? (
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded border border-border bg-card">
                  <Store className="h-6 w-6 text-muted-foreground" />
                </span>
                <div>
                  <div className="flex items-center gap-2">
                    <h1 className="font-display text-2xl text-foreground sm:text-3xl">{seller.name}</h1>
                    {seller.verified && (
                      <span className="label-meta badge-verified inline-flex items-center gap-1 rounded-full px-2.5 py-1">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {seller.accountAgeDays >= 30
                      ? `Selling since ${new Date(seller.memberSince).toLocaleDateString(undefined, { month: "long", year: "numeric" })}`
                      : "New seller"}
                  </p>
                </div>
              </div>

              <dl className="flex gap-6">
                <div className="text-right">
                  <dt className="text-xs text-muted-foreground">Listings</dt>
                  <dd className="font-display text-xl text-foreground">{listings.length}</dd>
                </div>
                <div className="text-right">
                  <dt className="text-xs text-muted-foreground">Orders fulfilled</dt>
                  <dd className="font-display text-xl text-foreground">{seller.fulfilledOrders}</dd>
                </div>
              </dl>
            </div>
          ) : null}
        </div>
      </div>

      {/* ── Listings grid ── */}
      <div className="mx-auto max-w-7xl px-4 py-6 lg:px-8">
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
        ) : listings.length === 0 ? (
          <div className="py-16 text-center">
            <ShoppingBag className="mx-auto mb-4 h-12 w-12 text-muted-foreground/45" />
            <h2 className="font-display text-lg text-foreground">No active listings</h2>
            <p className="mt-1 text-sm text-muted-foreground">This seller doesn&apos;t have anything in stock right now.</p>
          </div>
        ) : (
          <>
            <h2 className="sr-only">Listings</h2>
            <div className={`grid gap-4 ${gridColsClass(listings.length)}`}>
              {listings.map((product) => (
                <ProductCard
                  key={product.listing_id ?? product.id}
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
