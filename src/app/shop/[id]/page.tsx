import Link from "next/link"
import { notFound } from "next/navigation"
import { ArrowLeft } from "lucide-react"
import AddToCartButton from "./add-to-cart-button"
import ProductImageCarousel from "./product-image-carousel"
import { getCloudflareContext } from "@opennextjs/cloudflare"
import type { CloudflareEnv } from "@/types/cloudflare"

type Product = {
  id: string
  name: string
  category: string
  rarity: string
  description: string
  image_url: string
  sku: string
  quantity: number
  price: number
  approval_status: string
  condition: string
  created_at: string
  created_by: string | null
  listing_id: string | null
  listing_seller_id: string | null
  seller_name: string | null
}

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  // Condition display mapping
  const conditionLabels: Record<string, string> = {
    "NEW": "Brand new",
    "LIKE NEW": "Near mint",
    "GOOD": "Lightly played",
    "FAIR": "Moderately played",
    "POOR": "Heavily played",
    "DAMAGED": "Damaged or defects"
  }

  let db: CloudflareEnv["DB"] | null = null
  try {
    const { env } = getCloudflareContext()
    db = (env as CloudflareEnv).DB
  } catch {
    return notFound()
  }

  if (!db) {
    return notFound()
  }

  const productResult = await db
    .prepare(`
      SELECT 
        p.id,
        p.sku,
        p.name,
        p.category,
        p.rarity,
        p.description,
        p.image_url,
        COALESCE(pl.quantity, p.quantity) AS quantity,
        COALESCE(pl.price, p.price) AS price,
        p.approval_status,
        p.condition,
        p.created_at,
        p.created_by,
        pl.id as listing_id,
        pl.seller_id as listing_seller_id,
        COALESCE(seller_profile.business_name, seller_profile.full_name) as seller_name
      FROM products p
      LEFT JOIN product_listings pl ON pl.product_id = p.id AND pl.in_stock = 1
      LEFT JOIN profiles seller_profile ON seller_profile.id = COALESCE(pl.seller_id, p.created_by)
      WHERE p.id = ? AND p.approval_status = 'approved' AND p.is_active = 1
      ORDER BY pl.price ASC
      LIMIT 1
    `)
    .bind(id)
    .first()

  if (!productResult) {
    notFound()
  }

  const product = productResult as Product

  // Fetch fiat symbol from settings — gracefully degrade if table is missing
  let fiatSymbol = "$"
  try {
    const fiatResult = await db
      .prepare("SELECT value FROM settings WHERE key = 'fiat_symbol'")
      .first<{ value: string }>()
    if (fiatResult?.value) fiatSymbol = fiatResult.value
  } catch {
    // Settings table may not exist yet; fall back to "$"
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 lg:px-8">

        {/* ── Back link ── */}
        <Link
          href="/shop"
          prefetch={false}
          className="mb-8 inline-flex items-center gap-1.5 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Shop
        </Link>

        {/* ── Main grid ── */}
        <div className="grid items-start gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:gap-10">

          {/* Image panel */}
          <div className="overflow-hidden rounded border border-border bg-muted" style={{ minHeight: "420px" }}>
            <ProductImageCarousel imageUrl={product.image_url} productName={product.name} />
          </div>

          {/* Product info */}
          <div className="flex flex-col rounded border border-border bg-card p-5 lg:p-6">

            {/* Category + title */}
            <p className="text-sm text-muted-foreground">{product.category}</p>
            <h1 className="mt-1 font-display text-3xl leading-tight text-foreground lg:text-4xl">
              {product.name}
            </h1>
            {product.rarity && (
              <span className="label-meta mt-3 inline-flex w-fit items-center bg-primary px-2.5 py-1 text-primary-foreground">
                {product.rarity}
              </span>
            )}

            {(product.listing_seller_id ?? product.created_by) && product.seller_name && (
              <Link
                href={`/sellers/${product.listing_seller_id ?? product.created_by}`}
                prefetch={false}
                className="mt-3 w-fit text-sm text-muted-foreground transition-colors hover:text-foreground hover:underline"
              >
                Sold by {product.seller_name}
              </Link>
            )}

            {/* Description */}
            {product.description && (
              <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                {product.description}
              </p>
            )}

            {/* Price + CTA card */}
            <div className="mt-8 space-y-4 border-t border-border pt-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-muted-foreground">Price</p>
                  <p className="price text-4xl text-foreground">
                    {fiatSymbol}{product.price.toLocaleString()}
                  </p>
                </div>
                <span className={`label-meta inline-flex items-center rounded-full px-3 py-1 ${
                  product.quantity > 0 ? "badge-verified" : "bg-muted text-muted-foreground"
                }`}>
                  {product.quantity > 0 ? `${product.quantity} in stock` : "Out of stock"}
                </span>
              </div>
              <AddToCartButton
                productId={product.id}
                name={product.name}
                price={product.price}
                category={product.category}
                inStock={product.quantity > 0}
                quantity={product.quantity}
                listingId={product.listing_id ?? undefined}
                sellerId={product.listing_seller_id ?? undefined}
              />
            </div>

            {/* SKU / condition */}
            <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-border pt-5">
              <div>
                <dt className="text-xs text-muted-foreground">SKU</dt>
                <dd className="mt-0.5 text-sm font-semibold text-foreground">{product.sku}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Condition</dt>
                <dd className="mt-0.5 text-sm font-semibold text-foreground">{conditionLabels[product.condition] || product.condition}</dd>
              </div>
            </dl>

            {/* Trust notes — echoes the homepage trust strip */}
            <div className="mt-6 grid grid-cols-1 gap-5 border-t border-border pt-6 sm:grid-cols-2">
              <div className="border-l-2 border-primary-hover pl-4">
                <p className="font-display text-base font-semibold text-foreground">Verified condition</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Every listing is reviewed and authenticated before publishing.
                </p>
              </div>
              <div className="border-l-2 border-primary-hover pl-4">
                <p className="font-display text-base font-semibold text-foreground">Pickup at our shop</p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                  Skip shipping — collect your order in person, free.
                </p>
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}
