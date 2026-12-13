"use client"

import { useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { ProductImage } from "@/components/shared/product-image"
import { Minus, Plus } from "lucide-react"
import type { Product } from "@/types"

type Props = {
  product: Product
  fiatSymbol: string
  onAddToCart: (product: Product, qty: number) => void
}

export function ProductCard({ product, fiatSymbol, onAddToCart }: Props) {
  const outOfStock = product.quantity === 0
  const [qty, setQty] = useState(1)
  const maxQty = product.quantity
  const sellerId = product.listing_seller_id ?? product.created_by

  const decrement = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setQty((q) => Math.max(1, q - 1))
  }
  const increment = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setQty((q) => Math.min(maxQty, q + 1))
  }

  return (
    <div className="card-interactive group flex flex-col overflow-hidden rounded border border-border bg-card">

      {/* ── Image panel — aspect-matched to a trading card, so the
             product fills its frame consistently instead of floating
             mid-size in a slab of grey ── */}
      <Link href={`/shop/${product.id}`} prefetch={false} className="focus-ring block relative">
        <div className="relative aspect-[4/5] overflow-hidden bg-muted">
          <ProductImage
            src={product.image_url}
            alt={product.name}
            className="absolute inset-0 h-full w-full object-contain p-4 transition-transform duration-200 group-hover:scale-[1.03]"
            wrapperClassName="absolute inset-0 h-full w-full"
            iconClassName="h-12 w-12"
          />

          {/* Status tag — Sold and low-stock are mutually exclusive,
              so they share one corner rather than splitting across two. */}
          {outOfStock ? (
            <span className="label-meta absolute left-0 top-0 bg-background px-2.5 py-1 text-foreground">
              Sold
            </span>
          ) : product.quantity <= 5 ? (
            <span className="label-meta absolute left-0 top-0 bg-primary px-2.5 py-1 text-primary-foreground">
              {product.quantity === 1 ? "Last 1" : `Only ${product.quantity} left`}
            </span>
          ) : null}
        </div>
      </Link>

      {/* ── Content ── */}
      <div className="flex flex-1 flex-col gap-3 border-t border-border px-3 pb-3 pt-3">
        <div>
          <p className="text-xs text-muted-foreground">{product.category}</p>
          <Link href={`/shop/${product.id}`} prefetch={false}>
            <h3 className="mt-0.5 line-clamp-2 text-sm font-semibold leading-tight text-foreground transition-colors hover:underline">
              {product.name}
            </h3>
          </Link>
          {sellerId && product.seller_name && (
            <Link
              href={`/sellers/${sellerId}`}
              prefetch={false}
              onClick={(e) => e.stopPropagation()}
              className="mt-1 block truncate text-xs text-muted-foreground transition-colors hover:text-foreground hover:underline"
            >
              Sold by {product.seller_name}
            </Link>
          )}
        </div>

        {/* Price */}
        <div>
          <p className="price text-foreground">
            {fiatSymbol}{(product.price ?? 0).toLocaleString()}
          </p>
          {outOfStock ? (
            <p className="mt-1 text-xs text-destructive">Out of stock</p>
          ) : product.quantity > 5 ? (
            <p className="mt-1 text-xs text-muted-foreground">{product.quantity} in stock</p>
          ) : null}
        </div>

        {/* ── Actions — always stacked. The grid goes up to 5 columns on
               wide screens, where each card is narrower than the sm:
               viewport breakpoint that used to put the stepper and
               "Add to Cart" on one row, clipping the button label. ── */}
        <div className="mt-auto flex flex-col gap-2">
          {!outOfStock && (
            <div className="flex h-11 w-fit shrink-0 items-center overflow-hidden rounded border border-border">
              <button
                type="button"
                onClick={decrement}
                disabled={qty <= 1}
                className="flex h-full w-11 items-center justify-center border-r border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
                aria-label="Decrease quantity"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="w-7 text-center text-sm font-semibold tabular-nums text-foreground">{qty}</span>
              <button
                type="button"
                onClick={increment}
                disabled={qty >= maxQty}
                className="flex h-full w-11 items-center justify-center border-l border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
                aria-label="Increase quantity"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {outOfStock ? (
            <Button
              variant="outline"
              className="h-11 w-full cursor-not-allowed text-sm text-muted-foreground"
              disabled
            >
              Sold Out
            </Button>
          ) : (
            <Button
              className="h-11 w-full text-sm"
              onClick={(e) => {
                e.preventDefault()
                e.stopPropagation()
                onAddToCart(product, qty)
              }}
            >
              Add to Cart
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
