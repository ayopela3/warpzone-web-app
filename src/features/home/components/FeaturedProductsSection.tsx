"use client"

import { useState } from "react"
import Link from "next/link"
import { Minus, Plus, ShoppingCart } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ProductImage } from "@/components/shared/product-image"
import type { Product } from "@/types"

type Props = {
  products: Product[]
  isSeller: boolean
  fiatSymbol: string
  onAddToCart: (product: Product, qty: number) => void
}

function ProductTile({
  product,
  fiatSymbol,
  onAddToCart,
}: {
  product: Product
  fiatSymbol: string
  onAddToCart: (product: Product, qty: number) => void
}) {
  const outOfStock = product.quantity === 0
  const [qty, setQty] = useState(1)

  return (
    <div className="card-interactive group flex flex-col overflow-hidden rounded border border-border bg-card">
      {/* Image */}
      <Link href={`/shop/${product.id}`} prefetch={false} className="block relative">
        <div className="flex items-center justify-center overflow-hidden bg-muted" style={{ height: "200px" }}>
          <ProductImage
            src={product.image_url}
            alt={product.name}
            className="h-full w-full object-contain p-4 transition-transform duration-200 group-hover:scale-[1.03]"
            wrapperClassName="h-full w-full"
            iconClassName="h-16 w-16"
          />
          {/* Out of stock overlay */}
          {outOfStock && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/70">
              <span className="rounded bg-card px-3 py-1 text-xs font-semibold text-foreground">Out of stock</span>
            </div>
          )}
        </div>
      </Link>

      {/* Info */}
      <div className="flex flex-1 flex-col gap-3 border-t border-border p-4">
        <div>
          <p className="text-xs text-muted-foreground">{product.category}</p>
          <Link href={`/shop/${product.id}`} prefetch={false}>
            <h3 className="mt-0.5 line-clamp-2 text-sm font-semibold leading-tight text-foreground transition-colors hover:underline">
              {product.name}
            </h3>
          </Link>
        </div>

        <div className="mt-auto space-y-2">
          <p className="price text-foreground">
            {fiatSymbol}{(product.price ?? 0).toLocaleString()}
          </p>
          <p className={`text-xs ${outOfStock ? "text-destructive" : "text-muted-foreground"}`}>
            {outOfStock ? "Out of stock" : `${product.quantity} in stock`}
          </p>

          {/* Stepper */}
          {!outOfStock && (
            <div className="flex h-9 items-center justify-between rounded border border-border px-3">
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                disabled={qty <= 1}
                aria-label="Decrease"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="text-sm font-semibold tabular-nums">{qty}</span>
              <button
                type="button"
                className="text-muted-foreground hover:text-foreground disabled:opacity-30 transition-colors"
                onClick={() => setQty((q) => Math.min(product.quantity, q + 1))}
                disabled={qty >= product.quantity}
                aria-label="Increase"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <Button
            className="h-9 w-full text-xs font-semibold"
            disabled={outOfStock}
            onClick={() => onAddToCart(product, qty)}
          >
            <ShoppingCart className="h-3.5 w-3.5 mr-1.5" />
            {outOfStock ? "Out of Stock" : "Add to Cart"}
          </Button>
        </div>
      </div>
    </div>
  )
}

// Caps the grid's column count to how many products there actually are, so a
// short result set never leaves unexplained empty columns on wide screens.
function gridColsClass(count: number) {
  if (count <= 2) return "grid-cols-2"
  if (count === 3) return "grid-cols-2 sm:grid-cols-3"
  if (count === 4) return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"
  return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5"
}

export function FeaturedProductsSection({ products, isSeller, fiatSymbol, onAddToCart }: Props) {
  if (isSeller || products.length === 0) return null

  return (
    <section className="section-rule bg-background py-14">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        {/* Header */}
        <div className="mb-8 flex items-end justify-between gap-4 border-b border-border pb-4">
          <h2 className="font-display text-2xl font-semibold text-foreground">This week&rsquo;s picks</h2>
          <Button variant="outline" asChild className="shrink-0">
            <Link href="/shop" prefetch={false}>View full catalog</Link>
          </Button>
        </div>

        {/* Grid */}
        <div className={`grid gap-4 ${gridColsClass(products.length)}`}>
          {products.map((product) => (
            <ProductTile
              key={product.id}
              product={product}
              fiatSymbol={fiatSymbol}
              onAddToCart={onAddToCart}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
