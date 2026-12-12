import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"

// Public storefront data only — never the seller's fee standing, revenue, or
// verification documents, which stay behind the seller's own authenticated
// routes.
export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params

    const db = await getDb()
    if (!db) {
      return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })
    }

    const profile = await db
      .prepare(
        `SELECT id, business_name, full_name, verification_status, created_at
         FROM profiles WHERE id = ? AND role IN ('seller', 'admin')`
      )
      .bind(id)
      .first<{
        id: string
        business_name: string | null
        full_name: string
        verification_status: string
        created_at: string
      }>()

    if (!profile) {
      return NextResponse.json({ success: false, error: "Seller not found" }, { status: 404 })
    }

    const [approvedProducts, fulfilledOrders, listings] = await Promise.all([
      db
        .prepare("SELECT COUNT(*) AS n FROM products WHERE created_by = ? AND approval_status = 'approved'")
        .bind(id)
        .first<{ n: number }>(),
      db
        .prepare("SELECT COUNT(*) AS n FROM orders WHERE seller_id = ? AND status IN ('confirmed', 'ready_for_pickup')")
        .bind(id)
        .first<{ n: number }>(),
      db
        .prepare(
          `SELECT p.id, p.sku, p.name, p.category, p.rarity, p.image_url, p.condition,
                  p.price, p.quantity, p.created_at, p.approval_status, p.is_active,
                  NULL AS listing_id, p.created_by AS listing_seller_id
           FROM products p
           WHERE p.created_by = ? AND p.approval_status = 'approved' AND p.is_active = 1
             AND NOT EXISTS (SELECT 1 FROM product_listings pl WHERE pl.product_id = p.id)

           UNION ALL

           SELECT p.id, p.sku, p.name, p.category, p.rarity, p.image_url, p.condition,
                  pl.price, pl.quantity, p.created_at, p.approval_status, p.is_active,
                  pl.id AS listing_id, pl.seller_id AS listing_seller_id
           FROM product_listings pl
           JOIN products p ON p.id = pl.product_id
           WHERE pl.seller_id = ? AND pl.in_stock = 1 AND pl.quantity > 0
             AND p.approval_status = 'approved' AND p.is_active = 1

           ORDER BY created_at DESC`
        )
        .bind(id, id)
        .all(),
    ])

    const accountAgeDays = Math.floor((Date.now() - new Date(profile.created_at).getTime()) / (24 * 60 * 60 * 1000))

    return NextResponse.json({
      success: true,
      seller: {
        id: profile.id,
        name: profile.business_name?.trim() || profile.full_name,
        verified: profile.verification_status === "verified",
        memberSince: profile.created_at,
        accountAgeDays,
        approvedProducts: approvedProducts?.n ?? 0,
        fulfilledOrders: fulfilledOrders?.n ?? 0,
      },
      listings: listings.results,
    })
  } catch (error) {
    console.error("Seller storefront fetch error:", error)
    return NextResponse.json({ success: false, error: "Failed to fetch seller" }, { status: 500 })
  }
}
