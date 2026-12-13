"use client"

import { useState } from "react"
import Image from "next/image"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { ImageIcon, Loader2, X } from "lucide-react"
import type { Product } from "@/types"

export type EditForm = {
  name: string
  category: string
  rarity: string
  description: string
  price: string
  quantity: string
  imageUrl: string
}

type Props = {
  product: Product | null
  form: EditForm
  saving: boolean
  saveError: string
  onFormChange: (form: EditForm) => void
  onSave: () => void
  onCancel: () => void
}

const MAX_IMAGE_BYTES = 10 * 1024 * 1024

export function SellerProductEditDialog({ product, form, saving, saveError, onFormChange, onSave, onCancel }: Props) {
  const [uploading, setUploading] = useState(false)
  const [uploadError, setUploadError] = useState("")

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return

    if (file.size > MAX_IMAGE_BYTES) {
      setUploadError("Image must be 10MB or smaller")
      return
    }

    setUploadError("")
    setUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)

      const response = await fetch("/api/upload", { method: "POST", body: formData })
      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Failed to upload image")
      }

      onFormChange({ ...form, imageUrl: data.url })
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : "Failed to upload image")
    } finally {
      setUploading(false)
    }
  }

  return (
    <Dialog open={!!product} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Edit Product</DialogTitle>
        </DialogHeader>
        {product && (
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label>SKU (Read-only)</Label>
              <Input value={product.sku} disabled className="bg-muted" />
            </div>
            <div className="space-y-2">
              <Label>Product Photo</Label>
              <div className="flex items-center gap-4">
                <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-md border bg-muted">
                  {form.imageUrl ? (
                    <Image src={form.imageUrl} alt={form.name || "Product photo"} fill className="object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <ImageIcon className="h-6 w-6 text-muted-foreground" />
                    </div>
                  )}
                  {uploading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-background/70">
                      <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-2">
                  <input
                    id="edit-product-image"
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
                    onChange={handleImageUpload}
                    disabled={uploading}
                    className="hidden"
                  />
                  <Label
                    htmlFor="edit-product-image"
                    className={`inline-flex w-fit cursor-pointer items-center rounded-md border px-3 py-1.5 text-sm font-medium hover:bg-muted ${uploading ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    {form.imageUrl ? "Replace photo" : "Upload photo"}
                  </Label>
                  {form.imageUrl && (
                    <button
                      type="button"
                      onClick={() => onFormChange({ ...form, imageUrl: "" })}
                      disabled={uploading}
                      className="inline-flex w-fit items-center gap-1 text-xs text-muted-foreground hover:text-destructive disabled:opacity-50"
                    >
                      <X className="h-3 w-3" />Remove photo
                    </button>
                  )}
                  <p className="text-xs text-muted-foreground">PNG, JPG, GIF, WebP or AVIF, up to 10MB</p>
                </div>
              </div>
              {uploadError && <p className="text-sm text-destructive">{uploadError}</p>}
            </div>
            <div className="space-y-2">
              <Label>Product Name</Label>
              <Input value={form.name} onChange={(e) => onFormChange({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Category</Label>
              <Input value={form.category} onChange={(e) => onFormChange({ ...form, category: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Rarity</Label>
              <Input value={form.rarity} onChange={(e) => onFormChange({ ...form, rarity: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Price</Label>
              <Input type="number" step="0.01" value={form.price} onChange={(e) => onFormChange({ ...form, price: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Quantity</Label>
              <Input type="number" value={form.quantity} onChange={(e) => onFormChange({ ...form, quantity: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label>Description</Label>
              <textarea
                className="w-full min-h-[100px] p-3 border rounded-md text-sm"
                value={form.description}
                onChange={(e) => onFormChange({ ...form, description: e.target.value })}
              />
            </div>
            {saveError && (
              <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-md">
                <p className="text-sm text-destructive">{saveError}</p>
              </div>
            )}
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
          <Button onClick={onSave} disabled={saving}>
            {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</> : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
