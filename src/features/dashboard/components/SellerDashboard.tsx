"use client"

import { useState, useCallback, useEffect } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Package, Gavel, ShoppingBag, DollarSign,
  Plus, CheckCircle2, XCircle, Hourglass, Loader2, Edit2, X, Info, ShieldCheck,
} from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import Image from "next/image"
import { toast } from "sonner"
import { productsApi } from "@/lib/api-client"
import { useDynamicCategories } from "@/hooks/useDynamicCategories"
import { SellerProductEditDialog } from "./SellerProductEditDialog"
import { SellerOrdersTab } from "./SellerOrdersTab"
import { SellerPreOrdersTab } from "./SellerPreOrdersTab"
import { SellerRefundsTab } from "./SellerRefundsTab"
import { SellerFeesTab } from "./SellerFeesTab"
import { SellerPromoCodesTab } from "./SellerPromoCodesTab"
import { SellerVerificationTab } from "./SellerVerificationTab"
import type { EditForm } from "./SellerProductEditDialog"
import type { Product, Auction } from "@/types"

const CONDITION_OPTIONS = [
  { value: "NEW", label: "Brand New" },
  { value: "LIKE NEW", label: "Near Mint" },
  { value: "GOOD", label: "Lightly Played" },
  { value: "FAIR", label: "Moderately Played" },
  { value: "POOR", label: "Heavily Played" },
  { value: "DAMAGED", label: "Damaged" },
]

type AuctionEditForm = {
  title: string
  description: string
  category: string
  condition: string
  rarity: string
  starting_price: string
  min_bid_increment: string
  start_time: string
  end_time: string
}
type FeeRates = { auctionFeeRate: number; preOrderFeeRate: number }

type SellerStats = {
  pendingOrders: number
  revenue: number
  preOrderReservations: number
}

type Props = { userId: string | null; fiatSymbol: string }

export function SellerDashboard({ userId, fiatSymbol }: Props) {
  const [products, setProducts] = useState<Product[]>([])
  const [loading, setLoading] = useState(false)
  const [auctions, setAuctions] = useState<Auction[]>([])
  const [auctionsLoading, setAuctionsLoading] = useState(false)
  const { categories: dynamicCategories } = useDynamicCategories()
  const [editingAuction, setEditingAuction] = useState<Auction | null>(null)
  const [auctionEditForm, setAuctionEditForm] = useState<AuctionEditForm>({
    title: "", description: "", category: "", condition: "NEW", rarity: "",
    starting_price: "", min_bid_increment: "1", start_time: "", end_time: "",
  })
  const [savingAuction, setSavingAuction] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [editForm, setEditForm] = useState<EditForm>({ name: "", category: "", rarity: "", description: "", price: "", quantity: "", imageUrl: "" })
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")
  const [feeRates, setFeeRates] = useState<FeeRates>({ auctionFeeRate: 0.10, preOrderFeeRate: 0.05 })
  const [sellerProfile, setSellerProfile] = useState<{ payment_qr_url: string | null; full_name: string; business_name: string | null } | null>(null)
  const [sellerStats, setSellerStats] = useState<SellerStats>({ pendingOrders: 0, revenue: 0, preOrderReservations: 0 })
  const [isVerified, setIsVerified] = useState(false)

  const fetchProducts = useCallback(async () => {
    const id = localStorage.getItem("warpzone-user-id") || userId
    if (!id) return
    setLoading(true)
    try {
      const data = await productsApi.list({ sellerId: id, showAll: true })
      if (data.success) setProducts(data.products)
    } catch (error) {
      console.error("Failed to fetch products:", error)
    } finally {
      setLoading(false)
    }
  }, [userId])

  const fetchAuctions = useCallback(async () => {
    setAuctionsLoading(true)
    try {
      const res = await fetch("/api/seller/auctions", {
        headers: { Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}` },
      })
      const data = await res.json()
      if (data.success) setAuctions(data.auctions ?? [])
    } catch (error) {
      console.error("Failed to fetch seller auctions:", error)
    } finally {
      setAuctionsLoading(false)
    }
  }, [])

  useEffect(() => { fetchProducts() }, [fetchProducts])
  useEffect(() => { fetchAuctions() }, [fetchAuctions])
  useEffect(() => {
    const sessionId = localStorage.getItem("warpzone-session-id")
    if (!sessionId) return
    fetch("/api/seller/stats", { headers: { Authorization: `Bearer ${sessionId}` } })
      .then((r) => r.json())
      .then((d: { success: boolean; stats?: SellerStats }) => {
        if (d.success && d.stats) setSellerStats(d.stats)
      })
      .catch(() => {})
  }, [])
  useEffect(() => {
    fetch("/api/settings/fees")
      .then((r) => r.json())
      .then((d: { success: boolean; auctionFeeRate?: number; preOrderFeeRate?: number }) => {
        if (d.success) {
          setFeeRates({
            auctionFeeRate: d.auctionFeeRate ?? 0.10,
            preOrderFeeRate: d.preOrderFeeRate ?? 0.05,
          })
        }
      })
      .catch(() => {})
  }, [])

  // Fetch seller profile to check QR
  useEffect(() => {
    const sessionId = localStorage.getItem("warpzone-session-id")
    if (!sessionId) return
    fetch("/api/seller/payment-qr", { headers: { Authorization: `Bearer ${sessionId}` } })
      .then((r) => r.json())
      .then((d: { success: boolean; payment_qr_url?: string | null; full_name?: string; business_name?: string | null }) => {
        if (d.success) {
          setSellerProfile({
            payment_qr_url: d.payment_qr_url ?? null,
            full_name: d.full_name ?? "",
            business_name: d.business_name ?? null,
          })
        }
      })
      .catch(() => {})
  }, [])

  // Fetch verification status for the header badge (independent of the Verification tab mounting)
  useEffect(() => {
    const sessionId = localStorage.getItem("warpzone-session-id")
    if (!sessionId) return
    fetch("/api/seller/verification", { headers: { Authorization: `Bearer ${sessionId}` } })
      .then((r) => r.json())
      .then((d: { success: boolean; verificationStatus?: string }) => {
        if (d.success) setIsVerified(d.verificationStatus === "verified")
      })
      .catch(() => {})
  }, [])

  const openAuctionEdit = (auction: Auction) => {
    setEditingAuction(auction)
    // Convert ISO times to datetime-local format (YYYY-MM-DDTHH:mm)
    const toLocal = (iso: string) => {
      const d = new Date(iso)
      const pad = (n: number) => String(n).padStart(2, "0")
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
    }
    setAuctionEditForm({
      title: auction.title,
      description: auction.description ?? "",
      category: auction.category,
      condition: auction.condition,
      rarity: auction.rarity ?? "",
      starting_price: auction.starting_price.toString(),
      min_bid_increment: auction.min_bid_increment.toString(),
      start_time: toLocal(auction.start_time),
      end_time: toLocal(auction.end_time),
    })
  }

  const handleAuctionSave = async () => {
    if (!editingAuction) return
    setSavingAuction(true)
    try {
      const res = await fetch(`/api/seller/auctions/${editingAuction.id}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
        },
        body: JSON.stringify({
          title: auctionEditForm.title,
          description: auctionEditForm.description,
          category: auctionEditForm.category,
          condition: auctionEditForm.condition,
          rarity: auctionEditForm.rarity || null,
          image_url: editingAuction.image_url,
          starting_price: parseFloat(auctionEditForm.starting_price),
          min_bid_increment: parseFloat(auctionEditForm.min_bid_increment),
          start_time: new Date(auctionEditForm.start_time).toISOString(),
          end_time: new Date(auctionEditForm.end_time).toISOString(),
        }),
      })
      const data = await res.json()
      if (!data.success) throw new Error(data.error ?? "Failed to update auction")
      toast.success("Auction updated successfully")
      setEditingAuction(null)
      fetchAuctions()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update auction")
    } finally {
      setSavingAuction(false)
    }
  }

  const openEdit = (product: Product) => {
    setEditingProduct(product)
    setEditForm({
      name: product.name,
      category: product.category,
      rarity: product.rarity ?? "",
      description: product.description ?? "",
      price: product.price.toString(),
      quantity: product.quantity.toString(),
      imageUrl: product.image_url ?? "",
    })
    setSaveError("")
  }

  const handleSave = async () => {
    if (!editingProduct) return
    setSaving(true)
    setSaveError("")
    try {
      const id = localStorage.getItem("warpzone-user-id") || userId
      const result = await productsApi.update(editingProduct.id, {
        name: editForm.name, category: editForm.category, rarity: editForm.rarity,
        description: editForm.description,
        price: parseFloat(editForm.price) || 0,
        quantity: parseInt(editForm.quantity) || 0,
        imageUrl: editForm.imageUrl,
        sellerId: id ?? undefined,
      })
      if (!result.success) throw new Error(result.error ?? "Failed to update product")
      setEditingProduct(null)
      fetchProducts()
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : "Failed to update product")
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setEditingProduct(null)
    setSaveError("")
  }

  return (
    <>
      <div className="min-h-screen bg-background">
        <div className="border-b bg-card">
          <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8 flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-3xl font-bold text-foreground">Seller Dashboard</h1>
                {isVerified && (
                  <Badge className="bg-primary/10 text-primary border-primary/20 gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" />Verified
                  </Badge>
                )}
              </div>
              <p className="text-muted-foreground mt-1">Manage your products, auctions, and orders</p>
            </div>
            <Button
              className="bg-primary hover:bg-primary/90 text-white"
              onClick={() => {
                if (!sellerProfile?.payment_qr_url) {
                  toast.error("Please set up your payment QR code in Profile Settings before creating listings.")
                  return
                }
                window.location.href = "/seller/listings/new"
              }}
            >
              <Plus className="mr-2 h-4 w-4" />New Listing
            </Button>
          </div>
        </div>

        <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
            <Card>
              <CardContent className="p-6 flex items-start justify-between">
                <div>
                  <p className="label-meta">Products</p>
                  <p className="text-4xl font-semibold mt-2 text-foreground">{products.length}</p>
                  <p className="text-xs text-muted-foreground mt-1">Total listings</p>
                </div>
                <div className="p-3 bg-primary/10 rounded-xl"><Package className="h-6 w-6 text-primary" /></div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6 flex items-start justify-between">
                <div>
                  <p className="label-meta">Orders</p>
                  <p className="text-4xl font-semibold mt-2 text-foreground">{sellerStats.pendingOrders}</p>
                  <p className="text-xs text-muted-foreground mt-1">Pending fulfillment</p>
                </div>
                <div className="p-3 bg-primary/10 rounded-xl"><ShoppingBag className="h-6 w-6 text-primary" /></div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6 flex items-start justify-between">
                <div>
                  <p className="label-meta">Revenue</p>
                  <p className="text-4xl font-semibold mt-2 text-foreground">{fiatSymbol}{sellerStats.revenue.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground mt-1">Confirmed + ready orders</p>
                </div>
                <div className="p-3 bg-primary/10 rounded-xl"><DollarSign className="h-6 w-6 text-primary" /></div>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-6 flex items-start justify-between">
                <div>
                  <p className="label-meta">Active Auctions</p>
                  <p className="text-4xl font-semibold mt-2 text-foreground">
                    {auctions.filter((a) => a.status === "active").length}
                  </p>
                  <p className="text-xs text-muted-foreground mt-1">Currently live</p>
                </div>
                <div className="p-3 bg-primary/10 rounded-xl"><Gavel className="h-6 w-6 text-primary" /></div>
              </CardContent>
            </Card>
          </div>

          <Tabs defaultValue="products" className="space-y-6">
            <div className="max-w-5xl overflow-x-auto">
              <TabsList className="flex w-max min-w-full md:grid md:grid-cols-8 bg-card p-1">
                <TabsTrigger value="products" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Products</TabsTrigger>
                <TabsTrigger value="auctions" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Auctions</TabsTrigger>
                <TabsTrigger value="pre-orders" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Pre-Orders</TabsTrigger>
                <TabsTrigger value="orders" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Orders</TabsTrigger>
                <TabsTrigger value="promo-codes" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Promo Codes</TabsTrigger>
                <TabsTrigger value="refunds" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Refunds</TabsTrigger>
                <TabsTrigger value="fees" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Fees</TabsTrigger>
                <TabsTrigger value="verification" className="shrink-0 data-[state=active]:bg-primary data-[state=active]:text-white">Verification</TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="products" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-foreground">Your Products</h2>
              </div>
              {loading ? (
                <div className="rounded-lg border border-border bg-card p-12 text-center">
                  <Loader2 className="h-8 w-8 text-muted-foreground mx-auto mb-4 animate-spin" />
                  <p className="text-muted-foreground">Loading products...</p>
                </div>
              ) : products.length === 0 ? (
                <div className="rounded-lg border border-border bg-card p-12 text-center">
                  <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto flex items-center justify-center">
                    <Package className="h-8 w-8 text-muted-foreground" />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-foreground">No listings yet</h3>
                  <p className="mt-2 text-muted-foreground">Add your first listing to start selling on Warpzone</p>
                  <Button
                    className="mt-6 bg-primary hover:bg-primary/90 text-white"
                    onClick={() => {
                      if (!sellerProfile?.payment_qr_url) {
                        toast.error("Please set up your payment QR code in Profile Settings before creating listings.")
                        return
                      }
                      window.location.href = "/seller/listings/new"
                    }}
                  >
                    <Plus className="mr-2 h-4 w-4" />New Listing
                  </Button>
                </div>
              ) : (
                <div className="rounded-lg border border-border overflow-hidden bg-card">
                  <div className="overflow-x-auto">
                    <div className="min-w-[700px]">
                      <div className="grid grid-cols-[auto_2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 bg-muted border-b border-border">
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider w-10" />
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Product</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Category</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Price</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Edit</span>
                      </div>
                      <div className="divide-y divide-border">
                        {products.map((product) => (
                          <div
                            key={product.id}
                            className={`grid grid-cols-[auto_2fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3.5 items-center hover:bg-muted transition-colors ${product.approval_status === "pending" ? "opacity-70" : ""}`}
                          >
                            <div className="relative w-10 h-10 shrink-0 rounded-md overflow-hidden bg-muted flex items-center justify-center">
                              {product.image_url
                                ? <Image src={product.image_url} alt={product.name} fill className="object-contain" />
                                : <Package className="h-5 w-5 text-muted-foreground" />}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-foreground truncate">{product.name}</p>
                              <p className="text-xs text-muted-foreground">SKU: {product.sku}</p>
                            </div>
                            <span className="text-sm text-muted-foreground capitalize">{product.category}{product.rarity ? ` · ${product.rarity}` : ""}</span>
                            <span className="text-sm font-semibold text-foreground">{fiatSymbol}{product.price.toLocaleString()}</span>
                            <div>
                              {product.approval_status === "pending" && <Badge variant="outline" className="bg-amber-500/10 text-amber-400 border-amber-500/30 text-xs flex items-center gap-1"><Hourglass className="h-3 w-3" />Pending</Badge>}
                              {product.approval_status === "approved" && <Badge variant="outline" className="bg-green-500/10 text-green-400 border-green-500/30 text-xs flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />Approved</Badge>}
                              {product.approval_status === "rejected" && <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/30 text-xs flex items-center gap-1"><XCircle className="h-3 w-3" />Rejected</Badge>}
                            </div>
                            <Button size="sm" variant="outline" className="h-8 w-8 p-0" onClick={() => openEdit(product)}>
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="auctions" className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
                <Info className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
                <p className="text-sm text-blue-400">
                  A <span className="font-semibold">{(feeRates.auctionFeeRate * 100).toFixed(0)}% platform fee</span> is deducted from the final winning bid. The buyer pays your full asking price — you receive <span className="font-semibold">{(100 - feeRates.auctionFeeRate * 100).toFixed(0)}%</span>. Fees are recorded when the auction is settled by admin.
                  {!isVerified && " New auctions wait for a quick admin approval before going live; verified shops skip this step."}
                </p>
              </div>
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-foreground">Your Auctions</h2>
                <Button asChild className="bg-primary hover:bg-primary/90 text-white">
                  <Link href="/seller/auctions/new" prefetch={false}><Plus className="mr-2 h-4 w-4" />Create Auction</Link>
                </Button>
              </div>
              {auctionsLoading ? (
                <div className="rounded-lg border border-border bg-card p-12 text-center">
                  <Loader2 className="h-8 w-8 text-muted-foreground mx-auto mb-4 animate-spin" />
                  <p className="text-muted-foreground">Loading auctions...</p>
                </div>
              ) : auctions.length === 0 ? (
                <div className="rounded-lg border border-border bg-card p-12 text-center">
                  <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto flex items-center justify-center">
                    <Gavel className="h-8 w-8 text-muted-foreground" />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-foreground">No auctions yet</h3>
                  <p className="mt-2 text-muted-foreground">Create your first auction to start bidding wars on your products</p>
                  <Button asChild className="mt-6 bg-primary hover:bg-primary/90 text-white">
                    <Link href="/seller/auctions/new" prefetch={false}><Plus className="mr-2 h-4 w-4" />Create Your First Auction</Link>
                  </Button>
                </div>
              ) : (
                <div className="rounded-lg border border-border overflow-hidden bg-card">
                  <div className="overflow-x-auto">
                    <div className="min-w-[780px]">
                      <div className="grid grid-cols-[auto_2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3 bg-muted border-b border-border">
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider w-10" />
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Auction</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Category</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Starting Bid</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Current Bid</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Ends</span>
                        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</span>
                      </div>
                      <div className="divide-y divide-border">
                        {auctions.map((auction) => (
                          <div
                            key={auction.id}
                            className="grid grid-cols-[auto_2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3.5 items-center hover:bg-muted transition-colors"
                          >
                            <Link href={`/auctions/${auction.id}`} prefetch={false} className="relative w-10 h-10 shrink-0 rounded-md overflow-hidden bg-amber-500/10 flex items-center justify-center">
                              {auction.image_url
                                ? <Image src={auction.image_url} alt={auction.title} fill className="object-contain" />
                                : <Gavel className="h-5 w-5 text-amber-400" />}
                            </Link>
                            <div className="min-w-0">
                              <Link href={`/auctions/${auction.id}`} prefetch={false} className="text-sm font-semibold text-foreground hover:text-primary transition-colors truncate block">{auction.title}</Link>
                              <span className="text-xs text-muted-foreground capitalize">{auction.condition}</span>
                            </div>
                            <span className="text-sm text-muted-foreground capitalize">{auction.category}</span>
                            <span className="text-sm font-semibold text-foreground">{fiatSymbol}{(auction.starting_price ?? 0).toLocaleString()}</span>
                            <span className="text-sm font-bold text-primary">{fiatSymbol}{(auction.current_bid ?? auction.starting_price ?? 0).toLocaleString()}</span>
                            <span className="text-sm text-muted-foreground">{new Date(auction.end_time).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })}</span>
                            <div className="flex items-center gap-1.5">
                              {auction.approval_status === "pending" && (
                                <Badge variant="outline" className="bg-amber-500/10 text-amber-400 border-amber-500/30 text-xs flex items-center gap-1"><Hourglass className="h-3 w-3" />Pending</Badge>
                              )}
                              {auction.approval_status === "rejected" && (
                                <Badge variant="outline" className="bg-destructive/10 text-destructive border-destructive/30 text-xs flex items-center gap-1"><XCircle className="h-3 w-3" />Rejected</Badge>
                              )}
                              {(!auction.approval_status || auction.approval_status === "approved") && (
                                <Badge variant={auction.status === "active" ? "default" : "secondary"} className="text-xs">
                                  {auction.status === "active" ? "Live" : auction.status === "upcoming" ? "Upcoming" : "Ended"}
                                </Badge>
                              )}
                              {auction.status === "upcoming" && auction.approval_status !== "pending" && (
                                <Button size="sm" variant="outline" className="h-8 w-8 p-0" onClick={() => openAuctionEdit(auction)}>
                                  <Edit2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </TabsContent>

            <TabsContent value="pre-orders" className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
                <Info className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
                <p className="text-sm text-blue-400">
                  A <span className="font-semibold">{(feeRates.preOrderFeeRate * 100).toFixed(0)}% platform fee</span> is deducted per paid reservation. The buyer pays your full listed price — you receive <span className="font-semibold">{(100 - feeRates.preOrderFeeRate * 100).toFixed(0)}%</span>. Fees are recorded when you mark a buyer&apos;s slot as paid.
                </p>
              </div>
              <SellerPreOrdersTab fiatSymbol={fiatSymbol} />
            </TabsContent>

            <TabsContent value="orders" className="space-y-4">
              <h2 className="text-xl font-bold text-foreground">Incoming Orders</h2>
              <SellerOrdersTab fiatSymbol={fiatSymbol} />
            </TabsContent>

            <TabsContent value="promo-codes" className="space-y-4">
              <SellerPromoCodesTab fiatSymbol={fiatSymbol} />
            </TabsContent>

            <TabsContent value="refunds" className="space-y-4">
              <SellerRefundsTab fiatSymbol={fiatSymbol} />
            </TabsContent>

            <TabsContent value="fees" className="space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-bold text-foreground">Platform Fees</h2>
              </div>
              <SellerFeesTab fiatSymbol={fiatSymbol} />
            </TabsContent>

            <TabsContent value="verification" className="space-y-4">
              <SellerVerificationTab onStatusChange={(status) => setIsVerified(status === "verified")} />
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <SellerProductEditDialog
        product={editingProduct}
        form={editForm}
        saving={saving}
        saveError={saveError}
        onFormChange={setEditForm}
        onSave={handleSave}
        onCancel={handleCancel}
      />

      {/* Auction Edit Dialog */}
      <Dialog open={!!editingAuction} onOpenChange={(open) => { if (!open) setEditingAuction(null) }}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Auction</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="ea-title">Title *</Label>
              <Input id="ea-title" value={auctionEditForm.title} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, title: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ea-category">Category *</Label>
                <Select value={auctionEditForm.category} onValueChange={(v) => setAuctionEditForm({ ...auctionEditForm, category: v })}>
                  <SelectTrigger id="ea-category"><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>{dynamicCategories.map((cat) => <SelectItem key={cat.id} value={cat.label}>{cat.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ea-condition">Condition *</Label>
                <Select value={auctionEditForm.condition} onValueChange={(v) => setAuctionEditForm({ ...auctionEditForm, condition: v })}>
                  <SelectTrigger id="ea-condition"><SelectValue /></SelectTrigger>
                  <SelectContent>{CONDITION_OPTIONS.map((o) => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="ea-rarity">Rarity <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input id="ea-rarity" value={auctionEditForm.rarity} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, rarity: e.target.value })} placeholder="e.g., Ultra Rare" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="ea-desc">Description</Label>
              <Textarea id="ea-desc" rows={3} value={auctionEditForm.description} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, description: e.target.value })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ea-price">Starting Bid *</Label>
                <Input id="ea-price" type="number" step="0.01" min="0" value={auctionEditForm.starting_price} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, starting_price: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ea-increment">Min Increment *</Label>
                <Input id="ea-increment" type="number" step="0.01" min="0.01" value={auctionEditForm.min_bid_increment} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, min_bid_increment: e.target.value })} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ea-start">Start Time *</Label>
                <Input id="ea-start" type="datetime-local" value={auctionEditForm.start_time} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, start_time: e.target.value })} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ea-end">End Time *</Label>
                <Input id="ea-end" type="datetime-local" value={auctionEditForm.end_time} onChange={(e) => setAuctionEditForm({ ...auctionEditForm, end_time: e.target.value })} />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingAuction(null)} disabled={savingAuction}>
              <X className="h-4 w-4 mr-1" />Cancel
            </Button>
            <Button onClick={handleAuctionSave} disabled={savingAuction} className="bg-primary hover:bg-primary/90">
              {savingAuction ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" />Saving…</> : "Save Changes"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
