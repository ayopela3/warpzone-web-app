"use client"

import { useCallback, useEffect, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import {
  Loader2, Plus, Ticket, Trash2, Info, CheckCircle2, Clock, Ban,
} from "lucide-react"
import { promoCodesApi } from "@/lib/api-client"
import type { PromoCode, PromoDiscountType } from "@/types"

type Props = { fiatSymbol: string }

type FormState = {
  code: string
  description: string
  discount_type: PromoDiscountType
  discount_value: string
  max_discount_amount: string
  min_order_amount: string
  usage_limit: string
  per_user_limit: string
  starts_at: string
  expires_at: string
}

const EMPTY_FORM: FormState = {
  code: "",
  description: "",
  discount_type: "percentage",
  discount_value: "",
  max_discount_amount: "",
  min_order_amount: "",
  usage_limit: "",
  per_user_limit: "1",
  starts_at: "",
  expires_at: "",
}

/** Status derived from a promo code's active flag, date window, and usage limit. */
function statusOf(promo: PromoCode): "active" | "paused" | "expired" | "scheduled" | "exhausted" {
  if (!promo.is_active) return "paused"
  const now = Date.now()
  if (promo.expires_at && new Date(promo.expires_at).getTime() < now) return "expired"
  if (promo.starts_at && new Date(promo.starts_at).getTime() > now) return "scheduled"
  if (promo.usage_limit != null && promo.used_count >= promo.usage_limit) return "exhausted"
  return "active"
}

export function SellerPromoCodesTab({ fiatSymbol }: Props) {
  const [codes, setCodes] = useState<PromoCode[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [saving, setSaving] = useState(false)
  const [togglingId, setTogglingId] = useState<string | null>(null)
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const fmt = (n: number) => `${fiatSymbol}${n.toLocaleString(undefined, { maximumFractionDigits: 2 })}`

  const fetchCodes = useCallback(async () => {
    setLoading(true)
    try {
      const data = await promoCodesApi.list()
      if (data.success) setCodes(data.promoCodes)
      else toast.error(data.error ?? "Failed to load promo codes")
    } catch {
      toast.error("Failed to load promo codes")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchCodes() }, [fetchCodes])

  const openCreate = () => {
    setForm(EMPTY_FORM)
    setDialogOpen(true)
  }

  const handleCreate = async () => {
    const discountValue = parseFloat(form.discount_value)
    if (!form.code.trim()) { toast.error("Enter a code"); return }
    if (!Number.isFinite(discountValue) || discountValue <= 0) { toast.error("Enter a valid discount value"); return }
    if (form.discount_type === "percentage" && discountValue > 100) { toast.error("Percentage discount cannot exceed 100"); return }

    setSaving(true)
    try {
      const result = await promoCodesApi.create({
        code: form.code.trim().toUpperCase(),
        description: form.description.trim() || null,
        discount_type: form.discount_type,
        discount_value: discountValue,
        max_discount_amount: form.max_discount_amount ? parseFloat(form.max_discount_amount) : null,
        min_order_amount: form.min_order_amount ? parseFloat(form.min_order_amount) : 0,
        usage_limit: form.usage_limit ? parseInt(form.usage_limit, 10) : null,
        per_user_limit: form.per_user_limit ? parseInt(form.per_user_limit, 10) : 1,
        starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
        expires_at: form.expires_at ? new Date(form.expires_at).toISOString() : null,
      })
      if (!result.success) throw new Error(result.error ?? "Failed to create promo code")
      toast.success(`Promo code ${form.code.trim().toUpperCase()} created`)
      setDialogOpen(false)
      await fetchCodes()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create promo code")
    } finally {
      setSaving(false)
    }
  }

  const handleToggleActive = async (promo: PromoCode) => {
    setTogglingId(promo.id)
    try {
      const result = await promoCodesApi.update(promo.id, { is_active: !promo.is_active })
      if (!result.success) throw new Error(result.error ?? "Failed to update promo code")
      setCodes((prev) => prev.map((c) => c.id === promo.id ? { ...c, is_active: promo.is_active ? 0 : 1 } : c))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update promo code")
    } finally {
      setTogglingId(null)
    }
  }

  const handleDelete = async (promo: PromoCode) => {
    if (!confirm(`Delete promo code ${promo.code}? This cannot be undone.`)) return
    setDeletingId(promo.id)
    try {
      const result = await promoCodesApi.remove(promo.id)
      if (!result.success) throw new Error(result.error ?? "Failed to delete promo code")
      setCodes((prev) => prev.filter((c) => c.id !== promo.id))
      toast.success("Promo code deleted")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete promo code")
    } finally {
      setDeletingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex justify-center py-16">
        <Loader2 className="h-7 w-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
        <Info className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
        <p className="text-sm text-blue-400">
          Promo codes are specific to your store — a buyer must enter the code at checkout while paying <em>you</em>.
          If another seller lists the same product, your code has no effect on their order.
        </p>
      </div>

      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-foreground">Your Promo Codes</h2>
        <Button className="bg-primary hover:bg-primary/90 text-white" onClick={openCreate}>
          <Plus className="mr-2 h-4 w-4" />New Promo Code
        </Button>
      </div>

      {codes.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-12 text-center">
          <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto flex items-center justify-center">
            <Ticket className="h-8 w-8 text-muted-foreground" />
          </div>
          <h3 className="mt-6 text-xl font-semibold text-foreground">No promo codes yet</h3>
          <p className="mt-2 text-muted-foreground">Create a code to offer buyers a discount at checkout.</p>
          <Button className="mt-6 bg-primary hover:bg-primary/90 text-white" onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" />Create Your First Promo Code
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border border-border overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <div className="min-w-[820px]">
              <div className="grid grid-cols-[1fr_1fr_1fr_1fr_1fr_auto_auto] gap-4 px-5 py-3 bg-muted border-b border-border">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Code</span>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Discount</span>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Usage</span>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Per Buyer</span>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Window</span>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</span>
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</span>
              </div>
              <div className="divide-y divide-border">
                {codes.map((promo) => {
                  const status = statusOf(promo)
                  return (
                    <div key={promo.id} className="grid grid-cols-[1fr_1fr_1fr_1fr_1fr_auto_auto] gap-4 px-5 py-3.5 items-center hover:bg-muted transition-colors">
                      <div className="min-w-0">
                        <p className="font-mono text-sm font-bold text-foreground truncate">{promo.code}</p>
                        {promo.description && <p className="text-xs text-muted-foreground truncate">{promo.description}</p>}
                      </div>
                      <span className="text-sm text-foreground">
                        {promo.discount_type === "percentage" ? `${promo.discount_value}%` : fmt(promo.discount_value)}
                        {promo.max_discount_amount != null && promo.discount_type === "percentage" && (
                          <span className="block text-xs text-muted-foreground">up to {fmt(promo.max_discount_amount)}</span>
                        )}
                        {promo.min_order_amount > 0 && (
                          <span className="block text-xs text-muted-foreground">min. order {fmt(promo.min_order_amount)}</span>
                        )}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {promo.used_count} / {promo.usage_limit ?? "∞"}
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {promo.per_user_limit === 0 ? "Unlimited" : `${promo.per_user_limit}×`}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {promo.starts_at && <span className="block">From {new Date(promo.starts_at).toLocaleDateString()}</span>}
                        {promo.expires_at && <span className="block">Until {new Date(promo.expires_at).toLocaleDateString()}</span>}
                        {!promo.starts_at && !promo.expires_at && "No limit"}
                      </span>
                      <div>
                        {status === "active" && (
                          <Badge variant="outline" className="bg-green-500/10 text-green-400 border-green-500/30 text-xs flex items-center gap-1 w-fit"><CheckCircle2 className="h-3 w-3" />Active</Badge>
                        )}
                        {status === "paused" && (
                          <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-xs flex items-center gap-1 w-fit"><Ban className="h-3 w-3" />Paused</Badge>
                        )}
                        {status === "scheduled" && (
                          <Badge variant="outline" className="bg-blue-500/10 text-blue-400 border-blue-500/30 text-xs flex items-center gap-1 w-fit"><Clock className="h-3 w-3" />Scheduled</Badge>
                        )}
                        {(status === "expired" || status === "exhausted") && (
                          <Badge variant="outline" className="bg-amber-500/10 text-amber-400 border-amber-500/30 text-xs flex items-center gap-1 w-fit">
                            <Clock className="h-3 w-3" />{status === "expired" ? "Expired" : "Used up"}
                          </Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {togglingId === promo.id
                          ? <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                          : <Switch checked={!!promo.is_active} onCheckedChange={() => handleToggleActive(promo)} />}
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 w-8 p-0 text-destructive hover:text-destructive"
                          disabled={deletingId === promo.id}
                          onClick={() => handleDelete(promo)}
                        >
                          {deletingId === promo.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Create dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New Promo Code</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label htmlFor="promo-code">Code *</Label>
              <Input
                id="promo-code"
                placeholder="e.g. WELCOME10"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                className="font-mono"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="promo-desc">Description <span className="text-muted-foreground font-normal">(optional, shown to you only)</span></Label>
              <Textarea
                id="promo-desc"
                rows={2}
                placeholder="e.g. Launch week discount"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="promo-type">Discount Type *</Label>
                <Select value={form.discount_type} onValueChange={(v: PromoDiscountType) => setForm({ ...form, discount_type: v })}>
                  <SelectTrigger id="promo-type"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage off</SelectItem>
                    <SelectItem value="fixed">Fixed amount off</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="promo-value">
                  {form.discount_type === "percentage" ? "Percent Off *" : `Amount Off (${fiatSymbol}) *`}
                </Label>
                <Input
                  id="promo-value"
                  type="number"
                  step="0.01"
                  min="0"
                  max={form.discount_type === "percentage" ? "100" : undefined}
                  value={form.discount_value}
                  onChange={(e) => setForm({ ...form, discount_value: e.target.value })}
                />
              </div>
            </div>
            {form.discount_type === "percentage" && (
              <div className="space-y-1">
                <Label htmlFor="promo-max">Max Discount ({fiatSymbol}) <span className="text-muted-foreground font-normal">(optional cap)</span></Label>
                <Input
                  id="promo-max"
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="No cap"
                  value={form.max_discount_amount}
                  onChange={(e) => setForm({ ...form, max_discount_amount: e.target.value })}
                />
              </div>
            )}
            <div className="space-y-1">
              <Label htmlFor="promo-min">Minimum Order ({fiatSymbol}) <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Input
                id="promo-min"
                type="number"
                step="0.01"
                min="0"
                placeholder="No minimum"
                value={form.min_order_amount}
                onChange={(e) => setForm({ ...form, min_order_amount: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="promo-usage">Total Uses <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  id="promo-usage"
                  type="number"
                  min="1"
                  placeholder="Unlimited"
                  value={form.usage_limit}
                  onChange={(e) => setForm({ ...form, usage_limit: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="promo-per-user">Uses Per Buyer</Label>
                <Input
                  id="promo-per-user"
                  type="number"
                  min="0"
                  placeholder="1 (0 = unlimited)"
                  value={form.per_user_limit}
                  onChange={(e) => setForm({ ...form, per_user_limit: e.target.value })}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="promo-start">Starts <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  id="promo-start"
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="promo-end">Expires <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input
                  id="promo-end"
                  type="datetime-local"
                  value={form.expires_at}
                  onChange={(e) => setForm({ ...form, expires_at: e.target.value })}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={saving}>Cancel</Button>
            <Button onClick={handleCreate} disabled={saving} className="bg-primary hover:bg-primary/90">
              {saving ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" />Creating…</> : "Create Promo Code"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
