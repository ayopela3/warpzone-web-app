"use client"

import { useRef, useState } from "react"
import { useDynamicCategories } from "@/hooks/useDynamicCategories"
import { useRouter } from "next/navigation"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ArrowLeft, Gavel, ImagePlus, Loader2, Search, X } from "lucide-react"
import { toast } from "sonner"
import { useApp } from "@/components/shared/app-provider"
import { auctionsApi, pokemonCardsApi } from "@/lib/api-client"
import type { PokemonCardSearchResult } from "@/types"

const CONDITION_OPTIONS = [
  { value: "NEW", label: "Brand New" },
  { value: "LIKE NEW", label: "Near Mint" },
  { value: "GOOD", label: "Lightly Played" },
  { value: "FAIR", label: "Moderately Played" },
  { value: "POOR", label: "Heavily Played" },
  { value: "DAMAGED", label: "Damaged" },
]

export default function NewAuctionPage() {
  const router = useRouter()
  const { isAuthenticated, userRole } = useApp()
  const { categories: dynamicCategories } = useDynamicCategories()
  const [loading, setLoading] = useState(false)

  const [formData, setFormData] = useState({
    title: "",
    description: "",
    category: "",
    condition: "NEW",
    rarity: "",
    starting_price: "",
    min_bid_increment: "1",
    start_time: "",
    end_time: "",
  })

  // Image upload state
  const [imageFiles, setImageFiles] = useState<File[]>([])
  const [imagePreviews, setImagePreviews] = useState<string[]>([])
  const [imageUrls, setImageUrls] = useState<string[]>([])
  const [uploadingImages, setUploadingImages] = useState(false)

  // Pokemon card link (optional — drives the market price-reference chart)
  const [cardQuery, setCardQuery] = useState("")
  const [cardResults, setCardResults] = useState<PokemonCardSearchResult[]>([])
  const [cardSearching, setCardSearching] = useState(false)
  const [linkedCard, setLinkedCard] = useState<PokemonCardSearchResult | null>(null)
  const isPokemonCategory = formData.category.toLowerCase().includes("pok")
  const cardSearchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleCardSearch = (value: string) => {
    setCardQuery(value)
    if (cardSearchTimeout.current) clearTimeout(cardSearchTimeout.current)
    if (value.trim().length < 2) {
      setCardResults([])
      return
    }
    cardSearchTimeout.current = setTimeout(() => {
      setCardSearching(true)
      pokemonCardsApi
        .search(value)
        .then((data) => setCardResults(data.success ? data.results ?? [] : []))
        .catch(() => setCardResults([]))
        .finally(() => setCardSearching(false))
    }, 350)
  }

  if (!isAuthenticated || userRole !== "seller") return null

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files) return
    const newFiles = Array.from(files)
    if (imageFiles.length + newFiles.length > 3) {
      toast.error("You can upload up to 3 images")
      return
    }
    setUploadingImages(true)
    try {
      const results = await Promise.all(
        newFiles.map(async (file) => {
          const fd = new FormData()
          fd.append("file", file)
          const res = await fetch("/api/upload", { method: "POST", body: fd })
          const data = await res.json()
          if (!res.ok || !data.success) throw new Error(data.error || "Upload failed")
          return { file, url: data.url as string, preview: URL.createObjectURL(file) }
        })
      )
      setImageFiles((prev) => [...prev, ...results.map((r) => r.file)])
      setImagePreviews((prev) => [...prev, ...results.map((r) => r.preview)])
      setImageUrls((prev) => [...prev, ...results.map((r) => r.url)])
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload image")
    } finally {
      setUploadingImages(false)
    }
  }

  const handleRemoveImage = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index))
    setImagePreviews((prev) => prev.filter((_, i) => i !== index))
    setImageUrls((prev) => prev.filter((_, i) => i !== index))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.category) { toast.error("Please select a category"); return }
    setLoading(true)
    try {
      const data = await auctionsApi.create({
        title: formData.title,
        description: formData.description,
        category: formData.category,
        condition: formData.condition,
        rarity: formData.rarity || null,
        image_url: imageUrls[0] ?? null,
        starting_price: parseFloat(formData.starting_price),
        min_bid_increment: parseFloat(formData.min_bid_increment),
        start_time: new Date(formData.start_time).toISOString(),
        end_time: new Date(formData.end_time).toISOString(),
        pokemon_card_id: linkedCard?.id,
        pokemon_card_name: linkedCard?.name,
        pokemon_card_image: linkedCard?.image_small,
      })
      if (data.success) {
        toast.success("Auction created successfully!")
        router.push("/dashboard")
      } else {
        toast.error(data.error || "Failed to create auction")
      }
    } catch {
      toast.error("Failed to create auction")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-card">
        <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
          <Link href="/dashboard" className="inline-flex items-center text-sm text-muted-foreground hover:text-foreground mb-4">
            <ArrowLeft className="mr-2 h-4 w-4" />
            Back to Dashboard
          </Link>
          <h1 className="text-3xl font-bold text-foreground">Create Auction</h1>
          <p className="text-muted-foreground mt-1">List any item for auction — independent of your shop listings</p>
        </div>
      </div>

      <div className="mx-auto max-w-3xl px-4 py-8 lg:px-8">
        <Card className="bg-card">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gavel className="h-5 w-5" />
              Auction Details
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">

              {/* ── Title ───────────────────────────────────────────── */}
              <div className="space-y-2">
                <Label htmlFor="title">Auction Title *</Label>
                <Input
                  id="title"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="e.g., 1st Edition Charizard Holographic"
                  required
                />
              </div>

              {/* ── Category + Condition ─────────────────────────────── */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="category">Category *</Label>
                  <Select value={formData.category} onValueChange={(v) => setFormData({ ...formData, category: v })}>
                    <SelectTrigger id="category">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {dynamicCategories.map((cat) => (
                        <SelectItem key={cat.id} value={cat.label}>{cat.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="condition">Condition *</Label>
                  <Select value={formData.condition} onValueChange={(v) => setFormData({ ...formData, condition: v })}>
                    <SelectTrigger id="condition">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONDITION_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* ── Rarity ──────────────────────────────────────────── */}
              <div className="space-y-2">
                <Label htmlFor="rarity">Rarity <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  id="rarity"
                  value={formData.rarity}
                  onChange={(e) => setFormData({ ...formData, rarity: e.target.value })}
                  placeholder="e.g., Ultra Rare, Secret Rare, Limited Edition"
                />
              </div>

              {/* ── Pokemon card link (price reference chart) ──────────── */}
              {isPokemonCategory && (
                <div className="space-y-2">
                  <Label htmlFor="card-link">
                    Link Pokémon Card <span className="text-muted-foreground font-normal">(optional — shows a market price chart to bidders)</span>
                  </Label>
                  {linkedCard ? (
                    <div className="flex items-center gap-3 rounded-lg border border-border p-2">
                      {linkedCard.image_small && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={linkedCard.image_small} alt={linkedCard.name} className="h-14 w-auto rounded" />
                      )}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{linkedCard.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{linkedCard.set_name}</p>
                      </div>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setLinkedCard(null)}>
                        <X className="h-4 w-4" />
                      </Button>
                    </div>
                  ) : (
                    <div className="relative">
                      <div className="relative">
                        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                          id="card-link"
                          className="pl-10"
                          placeholder="Search by card name, e.g. Charizard ex"
                          value={cardQuery}
                          onChange={(e) => handleCardSearch(e.target.value)}
                        />
                      </div>
                      {cardSearching && (
                        <p className="mt-1 text-xs text-muted-foreground">Searching…</p>
                      )}
                      {cardResults.length > 0 && (
                        <div className="mt-1 max-h-64 overflow-y-auto rounded-lg border border-border divide-y divide-border">
                          {cardResults.map((card) => (
                            <button
                              key={card.id}
                              type="button"
                              onClick={() => {
                                setLinkedCard(card)
                                setCardResults([])
                                setCardQuery("")
                              }}
                              className="flex w-full items-center gap-3 p-2 text-left hover:bg-muted"
                            >
                              {card.image_small && (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={card.image_small} alt={card.name} className="h-10 w-auto rounded" />
                              )}
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-foreground truncate">{card.name}</p>
                                <p className="text-xs text-muted-foreground truncate">{card.set_name}</p>
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* ── Description ──────────────────────────────────────── */}
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  placeholder="Describe the item — what it is, its condition, why it's valuable…"
                  rows={4}
                />
              </div>

              {/* ── Images ───────────────────────────────────────────── */}
              <div className="space-y-2">
                <Label>Item Images <span className="text-muted-foreground font-normal">(up to 3)</span></Label>
                <div className="border-2 border-dashed rounded-lg p-5 text-center">
                  <input
                    id="auction-image"
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageUpload}
                    disabled={imageFiles.length >= 3 || uploadingImages}
                    className="hidden"
                  />
                  <label
                    htmlFor="auction-image"
                    className={`cursor-pointer flex flex-col items-center gap-2 ${imageFiles.length >= 3 || uploadingImages ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    {uploadingImages
                      ? <><Loader2 className="h-8 w-8 text-muted-foreground animate-spin" /><span className="text-sm text-muted-foreground">Uploading…</span></>
                      : <><ImagePlus className="h-8 w-8 text-muted-foreground" /><span className="text-sm text-muted-foreground">{imageFiles.length >= 3 ? "Max 3 images reached" : "Click to upload or drag and drop"}</span></>
                    }
                    <span className="text-xs text-muted-foreground">PNG, JPG, GIF up to 10MB · {imageFiles.length}/3 uploaded</span>
                  </label>
                </div>
                {imagePreviews.length > 0 && (
                  <div className="flex gap-2 mt-2">
                    {imagePreviews.map((preview, i) => (
                      <div key={i} className="relative group">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={preview} alt={`Preview ${i + 1}`} className="h-20 w-20 object-cover rounded-md border" />
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(i)}
                          className="absolute -top-1 -right-1 bg-destructive text-white rounded-full p-0.5 opacity-0 group-hover:opacity-100 transition-opacity"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* ── Pricing ──────────────────────────────────────────── */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="starting_price">Starting Bid *</Label>
                  <Input
                    id="starting_price"
                    type="number"
                    step="0.01"
                    min="0"
                    value={formData.starting_price}
                    onChange={(e) => setFormData({ ...formData, starting_price: e.target.value })}
                    placeholder="0.00"
                    required
                  />
                  {formData.starting_price && parseFloat(formData.starting_price) > 0 && (() => {
                    const price = parseFloat(formData.starting_price)
                    const fee = Math.round(price * 0.10 * 100) / 100
                    const payout = Math.round((price - fee) * 100) / 100
                    return (
                      <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs space-y-1">
                        <p className="text-amber-400 font-medium mb-1">If auction settles at starting bid:</p>
                        <div className="flex justify-between text-muted-foreground">
                          <span>Winning bid</span>
                          <span className="font-semibold text-foreground">{price.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between text-destructive">
                          <span>Platform fee (10%)</span>
                          <span className="font-semibold">− {fee.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between border-t border-amber-500/30 pt-1 text-green-400">
                          <span className="font-semibold">You receive</span>
                          <span className="font-bold">{payout.toLocaleString()}</span>
                        </div>
                      </div>
                    )
                  })()}
                </div>
                <div className="space-y-2">
                  <Label htmlFor="min_bid_increment">Min Bid Increment *</Label>
                  <Input
                    id="min_bid_increment"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={formData.min_bid_increment}
                    onChange={(e) => setFormData({ ...formData, min_bid_increment: e.target.value })}
                    placeholder="1.00"
                    required
                  />
                </div>
              </div>

              {/* ── Timing ───────────────────────────────────────────── */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="start_time">Start Time *</Label>
                  <Input
                    id="start_time"
                    type="datetime-local"
                    value={formData.start_time}
                    onChange={(e) => setFormData({ ...formData, start_time: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="end_time">End Time *</Label>
                  <Input
                    id="end_time"
                    type="datetime-local"
                    value={formData.end_time}
                    onChange={(e) => setFormData({ ...formData, end_time: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="flex gap-4 pt-4 border-t">
                <Button type="submit" disabled={loading} className="bg-primary hover:bg-primary/90">
                  {loading ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Creating…</> : "Create Auction"}
                </Button>
                <Button type="button" variant="outline" asChild>
                  <Link href="/dashboard">Cancel</Link>
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
