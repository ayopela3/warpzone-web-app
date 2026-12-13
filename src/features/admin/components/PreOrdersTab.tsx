"use client"

import { useState, useEffect, useCallback } from "react"
import { useDynamicCategories } from "@/hooks/useDynamicCategories"
import Image from "next/image"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Textarea } from "@/components/ui/textarea"
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Package, Plus, Loader2, CheckCircle2, XCircle, LockKeyhole,
  Unlock, ChevronDown, ChevronUp, Upload, Users, Calendar, Pencil, Trash2, Download,
  CheckCheck, Clock, MoreHorizontal,
} from "lucide-react"
import { toast } from "sonner"
import { preOrdersApi } from "@/lib/api-client"
import type { PreOrder } from "@/types"
import { ImportPreOrdersDialog } from "./ImportPreOrdersDialog"

const INITIAL_FORM = {
  title: "",
  description: "",
  game: "",
  full_price: "",
  downpayment_pct: "",
  cutoff_date: "",
  release_date: "",
  max_slots: "",
  image_url: "",
}

type Props = { fiatSymbol: string }

export function PreOrdersTab({ fiatSymbol }: Props) {
  const { categories: dynamicCategories } = useDynamicCategories()
  const [preOrders, setPreOrders]   = useState<PreOrder[]>([])
  const [loading, setLoading]       = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm]             = useState(INITIAL_FORM)
  const [saving, setSaving]         = useState(false)
  const [actionId, setActionId]     = useState<string | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [uploading, setUploading]   = useState(false)

  /** Bulk-delete selection (inventory cleanup) */
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [bulkDeleting, setBulkDeleting] = useState(false)

  /** Reservation details cache: pre_order_id -> reservations */
  const [reservationMap, setReservationMap] = useState<Record<string, {
    id: string
    user_id: string
    quantity: number
    reserved_at: string
    paid: number
    is_paid: number
    total_paid: number
    unit_price: number
    unit_full_price: number
    downpayment_paid: number
    downpayment_amount: number
    remaining_balance: number
    allocation_status: string
    buyer_name: string
    buyer_email: string
  }[]>>({})
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null)

  const [showImport, setShowImport] = useState(false)

  /** Inline edit state */
  const [editingId, setEditingId]       = useState<string | null>(null)
  const [editForm, setEditForm]         = useState(INITIAL_FORM)
  const [editSaving, setEditSaving]     = useState(false)
  const [editUploading, setEditUploading] = useState(false)

  const fetchAll = useCallback(async () => {
    setLoading(true)
    try {
      const data = await preOrdersApi.listAll()
      if (data.success) setPreOrders(data.preOrders)
    } catch {
      toast.error("Failed to load pre-orders")
    } finally {
      setLoading(false)
    }
  }, [])

  const fetchReservationDetails = async (preOrderId: string) => {
    setLoadingDetailId(preOrderId)
    try {
      const response = await fetch(`/api/pre-orders/${preOrderId}/reservations`)
      const data = await response.json()
      if (data.success) {
        setReservationMap(prev => ({ ...prev, [preOrderId]: data.reservations }))
      } else {
        toast.error("Failed to load reservation details")
      }
    } catch {
      toast.error("Failed to load reservation details")
    } finally {
      setLoadingDetailId(null)
    }
  }

  const toggleExpand = async (po: PreOrder) => {
    if (expandedId === po.id) {
      setExpandedId(null)
      return
    }
    setExpandedId(po.id)
    if (!reservationMap[po.id]) {
      await fetchReservationDetails(po.id)
    }
  }

  const handleApprovePayment = async (reservationId: string, preOrderId: string) => {
    try {
      const response = await fetch(`/api/admin/reservations/${reservationId}/approve-payment`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
          'Content-Type': 'application/json'
        }
      })
      const data = await response.json()
      if (data.success) {
        toast.success("Payment approved successfully")
        await fetchReservationDetails(preOrderId)
      } else {
        toast.error(data.error || "Failed to approve payment")
      }
    } catch {
      toast.error("Failed to approve payment")
    }
  }

  const handleRejectPayment = async (reservationId: string, preOrderId: string) => {
    try {
      const response = await fetch(`/api/admin/reservations/${reservationId}/reject-payment`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
          'Content-Type': 'application/json'
        }
      })
      const data = await response.json()
      if (data.success) {
        toast.success("Payment rejected and refunded")
        await fetchReservationDetails(preOrderId)
      } else {
        toast.error(data.error || "Failed to reject payment")
      }
    } catch {
      toast.error("Failed to reject payment")
    }
  }

  const handleUpdateAllocationStatus = async (reservationId: string, preOrderId: string, newStatus: string) => {
    try {
      const response = await fetch(`/api/admin/reservations/${reservationId}/allocation-status`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ allocation_status: newStatus })
      })
      const data = await response.json()
      if (data.success) {
        toast.success("Allocation status updated successfully")
        await fetchReservationDetails(preOrderId)
      } else {
        toast.error(data.error || "Failed to update allocation status")
      }
    } catch {
      toast.error("Failed to update allocation status")
    }
  }

  useEffect(() => { fetchAll() }, [fetchAll])

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: fd })
      const data = await res.json() as { success: boolean; url?: string; error?: string }
      if (!data.success || !data.url) throw new Error(data.error ?? "Upload failed")
      setForm((f) => ({ ...f, image_url: data.url! }))
      toast.success("Image uploaded")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setUploading(false)
      e.target.value = ""
    }
  }

  const handleCreate = async () => {
    if (!form.title.trim() || !form.release_date) {
      toast.error("Title and release date are required")
      return
    }
    setSaving(true)
    try {
      const result = await preOrdersApi.create({
        title:           form.title.trim(),
        description:     form.description || undefined,
        game:            form.game,
        image_url:       form.image_url || undefined,
        full_price:      parseFloat(form.full_price) || 0,
        downpayment_pct: form.downpayment_pct ? parseFloat(form.downpayment_pct) : null,
        cutoff_date:     form.cutoff_date || null,
        release_date:    form.release_date,
        max_slots:       form.max_slots ? parseInt(form.max_slots, 10) : undefined,
      })
      if (!result.success) throw new Error(result.error ?? "Failed to create")
      toast.success("Pre-order created")
      setForm(INITIAL_FORM)
      setShowCreate(false)
      fetchAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create pre-order")
    } finally {
      setSaving(false)
    }
  }

  const handleApprove = async (id: string) => {
    setActionId(id)
    try {
      await preOrdersApi.update(id, { approval_status: "approved" })
      toast.success("Pre-order approved")
      setPreOrders((prev) => prev.map((p) => p.id === id ? { ...p, approval_status: "approved" } : p))
    } catch {
      toast.error("Failed to approve")
    } finally {
      setActionId(null)
    }
  }

  const handleReject = async (id: string) => {
    setActionId(id)
    try {
      await preOrdersApi.update(id, { approval_status: "rejected" })
      toast.success("Pre-order rejected")
      setPreOrders((prev) => prev.map((p) => p.id === id ? { ...p, approval_status: "rejected" } : p))
    } catch {
      toast.error("Failed to reject")
    } finally {
      setActionId(null)
    }
  }

  /** Start editing a pre-order — populate form with current values */
  const handleStartEdit = (po: PreOrder) => {
    setEditingId(po.id)
    setEditForm({
      title: po.title,
      description: po.description ?? "",
      game: po.game,
      full_price: String(po.full_price ?? po.price ?? ""),
      downpayment_pct: po.downpayment_pct ? String(po.downpayment_pct * 100) : "",
      cutoff_date: po.cutoff_date ? po.cutoff_date.split("T")[0] : "",
      release_date: po.release_date ? po.release_date.split("T")[0] : "",
      max_slots: po.max_slots ? String(po.max_slots) : "",
      image_url: po.image_url ?? "",
    })
  }

  /** Save edits via PUT /api/pre-orders/[id] */
  const handleSaveEdit = async (id: string) => {
    if (!editForm.title.trim() || !editForm.release_date) {
      toast.error("Title and release date are required")
      return
    }
    const fullPrice = parseFloat(editForm.full_price)
    if (!fullPrice || fullPrice <= 0) {
      toast.error("Full price is required and must be greater than 0")
      return
    }
    setEditSaving(true)
    try {
      const result = await preOrdersApi.update(id, {
        title:           editForm.title.trim(),
        description:     editForm.description || "",
        game:            editForm.game,
        image_url:       editForm.image_url || undefined,
        full_price:      fullPrice,
        downpayment_pct: editForm.downpayment_pct ? parseFloat(editForm.downpayment_pct) : null,
        cutoff_date:     editForm.cutoff_date || null,
        release_date:    editForm.release_date,
        max_slots:       editForm.max_slots ? parseInt(editForm.max_slots, 10) : undefined,
      })
      if (!result.success) throw new Error(result.error ?? "Failed to save")
      toast.success("Pre-order updated")
      setEditingId(null)
      fetchAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update pre-order")
    } finally {
      setEditSaving(false)
    }
  }

  /** Image upload for edit form */
  const handleEditImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setEditUploading(true)
    try {
      const fd = new FormData()
      fd.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: fd })
      const data = (await res.json()) as { success: boolean; url?: string; error?: string }
      if (!data.success || !data.url) throw new Error(data.error ?? "Upload failed")
      setEditForm((f) => ({ ...f, image_url: data.url! }))
      toast.success("Image uploaded")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setEditUploading(false)
      e.target.value = ""
    }
  }

  /** Admin: permanently delete a pre-order after confirmation */
  const handleDelete = async (po: PreOrder) => {
    const reservations = po.reservation_count ?? 0
    const warning = reservations > 0
      ? `This pre-order has ${reservations} reservation${reservations === 1 ? '' : 's'}. Deleting it will also remove all reservations.\n\n`
      : ''
    const confirmed = window.confirm(
      `${warning}Are you sure you want to permanently delete "${po.title}"? This cannot be undone.`
    )
    if (!confirmed) return

    setActionId(po.id)
    try {
      const result = await preOrdersApi.delete(po.id)
      if (!result.success) throw new Error(result.error ?? 'Failed to delete')
      toast.success('Pre-order deleted')
      setPreOrders((prev) => prev.filter((p) => p.id !== po.id))
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete pre-order')
    } finally {
      setActionId(null)
    }
  }

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const toggleSelectAll = (ids: string[]) => {
    setSelectedIds((prev) =>
      ids.every((id) => prev.has(id)) ? new Set() : new Set(ids)
    )
  }

  /** Admin: delete every selected pre-order in one request, with one confirmation */
  const handleBulkDelete = async () => {
    const ids = Array.from(selectedIds)
    if (ids.length === 0) return

    const totalReservations = preOrders
      .filter((p) => selectedIds.has(p.id))
      .reduce((sum, p) => sum + (p.reservation_count ?? 0), 0)
    const warning = totalReservations > 0
      ? `They have ${totalReservations} reservation${totalReservations === 1 ? '' : 's'} in total, which will also be removed.\n\n`
      : ''
    const confirmed = window.confirm(
      `${warning}Permanently delete ${ids.length} pre-order${ids.length === 1 ? '' : 's'}? This cannot be undone.`
    )
    if (!confirmed) return

    setBulkDeleting(true)
    try {
      const result = await preOrdersApi.bulkDelete(ids)
      if (!result.success) throw new Error(result.error ?? 'Failed to delete')
      toast.success(`${ids.length} pre-order${ids.length === 1 ? '' : 's'} deleted`)
      setPreOrders((prev) => prev.filter((p) => !selectedIds.has(p.id)))
      setSelectedIds(new Set())
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to delete pre-orders')
    } finally {
      setBulkDeleting(false)
    }
  }

  const handleToggleStatus = async (po: PreOrder) => {
    const newStatus = po.status === "active" ? "closed" : "active"
    setActionId(po.id)
    try {
      await preOrdersApi.update(po.id, { status: newStatus })
      toast.success(`Pre-order ${newStatus === "active" ? "reopened" : "closed"}`)
      setPreOrders((prev) => prev.map((p) => p.id === po.id ? { ...p, status: newStatus } : p))
    } catch {
      toast.error("Failed to update status")
    } finally {
      setActionId(null)
    }
  }

  const pending  = preOrders.filter((p) => p.approval_status === "pending")
  const approved = preOrders.filter((p) => p.approval_status !== "pending")

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-foreground">Pre-Orders</h2>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setShowImport(true)}
          >
            <Download className="mr-2 h-4 w-4" />
            Import from Distributor
          </Button>
          <Button
            onClick={() => setShowCreate(!showCreate)}
            className="bg-primary hover:bg-primary/90 text-white"
          >
            <Plus className="mr-2 h-4 w-4" />
            {showCreate ? "Cancel" : "Create Pre-Order"}
          </Button>
        </div>
      </div>

      <ImportPreOrdersDialog
        open={showImport}
        onClose={() => setShowImport(false)}
        fiatSymbol={fiatSymbol}
        onImported={fetchAll}
      />

      {/* Create form */}
      {showCreate && (
        <Card className="bg-card border-primary/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg text-primary">New Store-Wide Pre-Order</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="po-title">Title *</Label>
                <Input id="po-title" placeholder="e.g. Scarlet & Violet Booster Box" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-game">Game *</Label>
                <Select value={form.game} onValueChange={(v) => setForm({ ...form, game: v })}>
                  <SelectTrigger id="po-game"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {dynamicCategories.map((cat) => <SelectItem key={cat.id} value={cat.label}>{cat.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-price">Price ({fiatSymbol}) *</Label>
                <Input id="po-price" type="number" min="0" placeholder="0" value={form.full_price} onChange={(e) => setForm({ ...form, full_price: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-date">Release Date *</Label>
                <Input id="po-date" type="date" value={form.release_date} onChange={(e) => setForm({ ...form, release_date: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-dp">Downpayment % <span className="text-muted-foreground font-normal">(blank = full payment)</span></Label>
                <Input
                  id="po-dp"
                  type="number"
                  min="1"
                  max="100"
                  placeholder="e.g. 30"
                  value={form.downpayment_pct}
                  onChange={(e) => setForm({ ...form, downpayment_pct: e.target.value })}
                />
                {form.downpayment_pct && parseFloat(form.downpayment_pct) > 0 && form.full_price && (
                  <p className="text-xs text-muted-foreground">
                    Buyer pays {fiatSymbol}{(parseFloat(form.full_price) * parseFloat(form.downpayment_pct) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} upfront
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-cutoff">Reservation Cutoff Date <span className="text-muted-foreground font-normal">(optional)</span></Label>
                <Input id="po-cutoff" type="date" value={form.cutoff_date} onChange={(e) => setForm({ ...form, cutoff_date: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-slots">Max Slots (blank = unlimited)</Label>
                <Input id="po-slots" type="number" min="1" placeholder="Unlimited" value={form.max_slots} onChange={(e) => setForm({ ...form, max_slots: e.target.value })} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="po-image">Product Image</Label>
                <div className="flex items-center gap-2">
                  <Label
                    htmlFor="po-image-file"
                    className="flex items-center gap-2 cursor-pointer px-3 py-2 border rounded-md text-sm text-muted-foreground hover:border-primary hover:text-primary transition"
                  >
                    {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                    {uploading ? "Uploading…" : "Upload"}
                  </Label>
                  <input id="po-image-file" type="file" accept="image/*" className="hidden" onChange={handleImageUpload} disabled={uploading} />
                  {form.image_url && <span className="text-xs text-green-400 flex items-center gap-1"><CheckCircle2 className="h-3 w-3" />Uploaded</span>}
                </div>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="po-desc">Description</Label>
              <Textarea id="po-desc" placeholder="Optional description..." rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="resize-none" />
            </div>
            <div className="flex justify-end">
              <Button onClick={handleCreate} disabled={saving} className="bg-primary hover:bg-primary/90 text-white">
                {saving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Creating…</> : "Create Pre-Order"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Pending approvals */}
      {pending.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-semibold text-amber-400 flex items-center gap-2">
            <span className="h-2 w-2 rounded-full bg-amber-500/100 animate-pulse inline-block" />
            Pending Approval ({pending.length})
          </h3>
          {pending.map((po) => (
            <Card key={po.id} className="bg-amber-500/10 border-amber-500/30 shadow-sm">
              <CardContent className="p-4 flex items-center gap-4">
                <div className="relative h-14 w-14 shrink-0 rounded-lg bg-card border border-amber-500/30 overflow-hidden flex items-center justify-center">
                  {po.image_url
                    ? <Image src={po.image_url} alt={po.title} fill className="object-contain" />
                    : <Package className="h-6 w-6 text-amber-400" />}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground truncate">{po.title}</p>
                  <p className="text-xs text-muted-foreground">{po.game} · {fiatSymbol}{po.price.toLocaleString()} · Releases {new Date(po.release_date).toLocaleDateString()}</p>
                  {(po.seller_business ?? po.seller_name) && (
                    <p className="text-xs text-muted-foreground">Submitted by: {po.seller_business ?? po.seller_name}</p>
                  )}
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button
                    size="sm"
                    className="bg-green-500 hover:bg-green-500/90 text-white"
                    onClick={() => handleApprove(po.id)}
                    disabled={actionId === po.id}
                  >
                    {actionId === po.id ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle2 className="h-3 w-3" />}
                    <span className="ml-1 hidden sm:inline">Approve</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-destructive/30 text-destructive hover:bg-destructive/10"
                    onClick={() => handleReject(po.id)}
                    disabled={actionId === po.id}
                  >
                    <XCircle className="h-3 w-3" />
                    <span className="ml-1 hidden sm:inline">Reject</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* All pre-orders list */}
      {loading ? (
        <Card className="bg-card">
          <CardContent className="p-12 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mx-auto" />
          </CardContent>
        </Card>
      ) : approved.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="p-12 text-center">
            <Package className="h-10 w-10 text-muted-foreground mx-auto mb-4" />
            <p className="text-muted-foreground">No pre-orders yet. Create the first one above.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <label className="flex items-center gap-2 cursor-pointer select-none">
              <input
                type="checkbox"
                className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
                checked={approved.length > 0 && approved.every((p) => selectedIds.has(p.id))}
                onChange={() => toggleSelectAll(approved.map((p) => p.id))}
                aria-label="Select all pre-orders"
              />
              <h3 className="font-semibold text-foreground">
                All Pre-Orders ({approved.length})
              </h3>
            </label>
            {selectedIds.size > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleBulkDelete}
                disabled={bulkDeleting}
                className="text-destructive border-destructive/30 hover:bg-destructive/10"
              >
                {bulkDeleting
                  ? <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                  : <Trash2 className="h-3 w-3 mr-1" />}
                Delete Selected ({selectedIds.size})
              </Button>
            )}
          </div>
          {approved.map((po) => {
            const isExpanded = expandedId === po.id
            return (
              <Card
                key={po.id}
                className={`bg-card hover:shadow-md transition-shadow ${selectedIds.has(po.id) ? "ring-1 ring-destructive/40" : ""}`}
              >
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    <input
                      type="checkbox"
                      className="h-4 w-4 shrink-0 rounded border-border accent-primary cursor-pointer"
                      checked={selectedIds.has(po.id)}
                      onChange={() => toggleSelected(po.id)}
                      aria-label={`Select ${po.title}`}
                    />
                    <div className="relative h-12 w-12 shrink-0 rounded-lg bg-muted overflow-hidden flex items-center justify-center">
                      {po.image_url
                        ? <Image src={po.image_url} alt={po.title} fill className="object-contain" />
                        : <Package className="h-6 w-6 text-muted-foreground" />}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-semibold text-foreground truncate">{po.title}</p>
                        <Badge variant="outline" className="text-xs">{po.game}</Badge>
                        {po.status === "active"
                          ? <Badge className="bg-green-500 text-white text-xs">Active</Badge>
                          : <Badge variant="secondary" className="text-xs">Closed</Badge>}
                        {po.approval_status === "rejected" && (
                          <Badge variant="outline" className="text-xs text-destructive border-destructive/30">Rejected</Badge>
                        )}
                      </div>
                      <div className="flex items-center gap-4 text-xs text-muted-foreground mt-0.5">
                        <span>{fiatSymbol}{po.price.toLocaleString()}</span>
                        <span className="flex items-center gap-1"><Calendar className="h-3 w-3" />{new Date(po.release_date).toLocaleDateString()}</span>
                        <span className="flex items-center gap-1"><Users className="h-3 w-3" />{po.reservation_count ?? 0} reserved{po.max_slots ? ` / ${po.max_slots}` : ""}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => editingId === po.id ? setEditingId(null) : handleStartEdit(po)}
                      >
                        <Pencil className="h-3 w-3 mr-1" />
                        {editingId === po.id ? "Cancel" : "Edit"}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleToggleStatus(po)}
                        disabled={actionId === po.id}
                        className={po.status === "active" ? "text-amber-400 border-amber-500/30" : "text-green-400 border-green-500/30"}
                      >
                        {actionId === po.id
                          ? <Loader2 className="h-3 w-3 animate-spin" />
                          : po.status === "active"
                            ? <><LockKeyhole className="h-3 w-3 mr-1" />Close</>
                            : <><Unlock className="h-3 w-3 mr-1" />Reopen</>}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleDelete(po)}
                        disabled={actionId === po.id}
                        className="text-destructive border-destructive/30 hover:bg-destructive/10"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                      <button
                        type="button"
                        onClick={() => toggleExpand(po)}
                        className="p-1 rounded hover:bg-muted text-muted-foreground"
                      >
                        {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Inline edit form */}
                  {editingId === po.id && (
                    <div className="border-t border-border bg-amber-500/10 px-4 py-4 space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-title-${po.id}`}>Title *</Label>
                          <Input
                            id={`adm-edit-title-${po.id}`}
                            value={editForm.title}
                            onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-game-${po.id}`}>Game / Category *</Label>
                          <Select value={editForm.game} onValueChange={(v) => setEditForm({ ...editForm, game: v })}>
                            <SelectTrigger id={`adm-edit-game-${po.id}`}><SelectValue placeholder="Select game" /></SelectTrigger>
                            <SelectContent>
                              {dynamicCategories.map((cat) => (
                                <SelectItem key={cat.id} value={cat.label}>{cat.label}</SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-price-${po.id}`}>Full Price ({fiatSymbol}) *</Label>
                          <Input
                            id={`adm-edit-price-${po.id}`}
                            type="number"
                            min="0"
                            value={editForm.full_price}
                            onChange={(e) => setEditForm({ ...editForm, full_price: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-date-${po.id}`}>Release Date *</Label>
                          <Input
                            id={`adm-edit-date-${po.id}`}
                            type="date"
                            value={editForm.release_date}
                            onChange={(e) => setEditForm({ ...editForm, release_date: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-dp-${po.id}`}>Downpayment % <span className="text-muted-foreground font-normal">(blank = full payment)</span></Label>
                          <Input
                            id={`adm-edit-dp-${po.id}`}
                            type="number"
                            min="1"
                            max="100"
                            placeholder="e.g. 30"
                            value={editForm.downpayment_pct}
                            onChange={(e) => setEditForm({ ...editForm, downpayment_pct: e.target.value })}
                          />
                          {editForm.downpayment_pct && parseFloat(editForm.downpayment_pct) > 0 && editForm.full_price && (
                            <p className="text-xs text-muted-foreground">
                              Buyer pays {fiatSymbol}{(parseFloat(editForm.full_price) * parseFloat(editForm.downpayment_pct) / 100).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} upfront
                            </p>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-cutoff-${po.id}`}>Reservation Cutoff Date <span className="text-muted-foreground font-normal">(optional)</span></Label>
                          <Input
                            id={`adm-edit-cutoff-${po.id}`}
                            type="date"
                            value={editForm.cutoff_date}
                            onChange={(e) => setEditForm({ ...editForm, cutoff_date: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`adm-edit-slots-${po.id}`}>Max Slots (blank = unlimited)</Label>
                          <Input
                            id={`adm-edit-slots-${po.id}`}
                            type="number"
                            min="1"
                            placeholder="Unlimited"
                            value={editForm.max_slots}
                            onChange={(e) => setEditForm({ ...editForm, max_slots: e.target.value })}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label>Product Image</Label>
                          <div className="flex items-center gap-2">
                            <Label
                              htmlFor={`adm-edit-img-${po.id}`}
                              className="flex items-center gap-2 cursor-pointer px-3 py-2 border rounded-md text-sm text-muted-foreground hover:border-primary hover:text-primary transition"
                            >
                              {editUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                              {editUploading ? "Uploading…" : "Upload"}
                            </Label>
                            <input
                              id={`adm-edit-img-${po.id}`}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={handleEditImageUpload}
                              disabled={editUploading}
                            />
                            {editForm.image_url && (
                              <span className="text-xs text-green-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />Uploaded
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor={`adm-edit-desc-${po.id}`}>Description</Label>
                        <Textarea
                          id={`adm-edit-desc-${po.id}`}
                          placeholder="Optional description..."
                          rows={3}
                          value={editForm.description}
                          onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                          className="resize-none"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <Button variant="outline" size="sm" onClick={() => setEditingId(null)}>
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => handleSaveEdit(po.id)}
                          disabled={editSaving}
                          className="bg-primary hover:bg-primary/90 text-primary-foreground"
                        >
                          {editSaving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving…</> : "Save Changes"}
                        </Button>
                      </div>
                    </div>
                  )}

                  {isExpanded && editingId !== po.id && (
                    <div className='border-t border-border rounded-b-2xl overflow-hidden'>
                      {/* Description */}
                      {po.description && (
                        <div className="px-4 py-3 text-sm text-muted-foreground">
                          {po.description}
                        </div>
                      )}
                      
                      {/* Colored stat cards */}
                      <div className='grid grid-cols-3 gap-3 p-4 bg-muted/30'>
                        <div className='bg-primary/10 border border-primary/20 rounded-xl px-4 py-3 flex items-center gap-3'>
                          <div className='p-2 bg-primary/20 rounded-lg shrink-0'>
                            <Users className='h-4 w-4 text-primary' />
                          </div>
                          <div>
                            <p className='text-[10px] font-semibold text-primary/70 uppercase tracking-wide'>
                              Total Qty
                            </p>
                            <p className='text-xl font-black text-primary leading-none mt-0.5'>
                              {reservationMap[po.id]?.reduce((s, r) => s + r.quantity, 0) || 0}
                            </p>
                          </div>
                        </div>
                        <div className='bg-blue-500/10 border border-blue-500/30 rounded-xl px-4 py-3 flex items-center gap-3'>
                          <div className='p-2 bg-blue-500/10 rounded-lg shrink-0'>
                            <CheckCheck className='h-4 w-4 text-blue-400' />
                          </div>
                          <div>
                            <p className='text-[10px] font-semibold text-blue-400 uppercase tracking-wide'>
                              Paid
                            </p>
                            <p className='text-xl font-black text-blue-400 leading-none mt-0.5'>
                              {reservationMap[po.id]?.filter((r) => r.paid === 1).length || 0}
                              <span className='text-sm font-medium text-blue-400'>
                                {' '}
                                / {reservationMap[po.id]?.length || 0}
                              </span>
                            </p>
                          </div>
                        </div>
                        <div className='bg-green-500/10 border border-green-500/30 rounded-xl px-4 py-3 flex items-center gap-3'>
                          <div className='p-2 bg-green-500/10 rounded-lg shrink-0'>
                            <Clock className='h-4 w-4 text-green-400' />
                          </div>
                          <div>
                            <p className='text-[10px] font-semibold text-green-400 uppercase tracking-wide'>
                              Collected
                            </p>
                            <p className='text-lg font-black text-green-400 leading-none mt-0.5 truncate'>
                              {fiatSymbol}
                              {reservationMap[po.id]
                                ?.filter((r) => r.paid === 1)
                                .reduce((s, r) => s + r.total_paid, 0)
                                .toLocaleString() || 0}
                            </p>
                          </div>
                        </div>
                      </div>

                      {/* Reservation list header */}
                      <div className='px-5 py-3 bg-card border-t border-border flex items-center justify-between'>
                        <p className='text-xs font-bold text-foreground uppercase tracking-wider'>
                          Reservations
                        </p>
                        <span className='text-xs text-muted-foreground'>
                          {reservationMap[po.id]?.length || 0} total
                        </span>
                      </div>

                      {/* Reservation rows */}
                      {loadingDetailId === po.id ? (
                        <div className='py-10 flex justify-center bg-card'>
                          <Loader2 className='h-5 w-5 animate-spin text-primary' />
                        </div>
                      ) : !reservationMap[po.id] || reservationMap[po.id].length === 0 ? (
                        <div className='py-10 text-center bg-card'>
                          <div className='h-12 w-12 rounded-full bg-muted flex items-center justify-center mx-auto mb-3'>
                            <Users className='h-6 w-6 text-muted-foreground' />
                          </div>
                          <p className='text-sm font-medium text-muted-foreground'>
                            No reservations yet
                          </p>
                          <p className='text-xs text-muted-foreground/60 mt-1'>
                            Customers who reserve this pre-order will appear here
                          </p>
                        </div>
                      ) : (
                        <div className='divide-y divide-border bg-card'>
                          {reservationMap[po.id].map((r, idx) => {
                            const displayName =
                              r.buyer_name ??
                              r.buyer_email ??
                              "Anonymous"
                            const displayEmail =
                              r.buyer_email ?? ""
                            const initials = displayName
                              .split(" ")
                              .map((w: string) => w[0])
                              .join("")
                              .slice(0, 2)
                              .toUpperCase()
                            return (
                              <div
                                key={r.id}
                                className='flex items-center gap-4 px-5 py-3.5'
                              >
                                {/* Avatar */}
                                <div className='h-9 w-9 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0'>
                                  <span className='text-xs font-bold text-primary'>
                                    {initials}
                                  </span>
                                </div>
                                {/* Buyer info */}
                                <div className='flex-1 min-w-0'>
                                  <div className='flex items-center gap-2'>
                                    <p className='text-sm font-semibold text-foreground truncate'>
                                      {displayName}
                                    </p>
                                    <span className='text-xs text-muted-foreground shrink-0'>
                                      #{idx + 1}
                                    </span>
                                  </div>
                                  {displayEmail &&
                                    displayEmail !== displayName && (
                                      <p className='text-xs text-muted-foreground truncate'>
                                        {displayEmail}
                                      </p>
                                    )}
                                  <p className='text-xs text-muted-foreground mt-0.5'>
                                    <span className='font-semibold text-foreground'>
                                      {r.quantity}×
                                    </span>{" "}
                                    <span className='text-primary font-medium'>
                                      {fiatSymbol}
                                      {(r.quantity * (r.unit_price || po.price)).toLocaleString()}
                                    </span>
                                    {" · "}
                                    {new Date(
                                      r.reserved_at,
                                    ).toLocaleDateString()}
                                  </p>
                                </div>
                                {/* Status + action */}
                                <div className='flex items-center gap-2 shrink-0 flex-wrap justify-end'>
                                  {/* Single combined status badge */}
                                  <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold border ${
                                      r.allocation_status === 'refunded'
                                        ? 'bg-muted text-muted-foreground border-border'
                                        : r.allocation_status === 'shortlisted'
                                          ? 'bg-destructive/10 text-destructive border-destructive/30'
                                          : r.paid === 1
                                            ? 'bg-green-500/10 text-green-400 border-green-500/30'
                                            : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                                    }`}
                                  >
                                    {r.allocation_status === 'refunded' ? (
                                      <>
                                        <LockKeyhole className='h-3 w-3' />
                                        Refunded
                                      </>
                                    ) : r.allocation_status === 'shortlisted' ? (
                                      <>
                                        <XCircle className='h-3 w-3' />
                                        Cut
                                      </>
                                    ) : r.paid === 1 ? (
                                      <>
                                        <CheckCircle2 className='h-3 w-3' />
                                        Paid & Allocated
                                      </>
                                    ) : (
                                      <>
                                        <Clock className='h-3 w-3' />
                                        Pending Payment
                                      </>
                                    )}
                                  </span>
                                  {/* Actions dropdown */}
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                      <Button size='sm' variant='ghost' className='h-7 w-7 p-0'>
                                        <MoreHorizontal className='h-4 w-4' />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align='end'>
                                      {r.paid === 0 && r.allocation_status !== 'refunded' && r.allocation_status !== 'shortlisted' && (
                                        <DropdownMenuItem onClick={() => handleApprovePayment(r.id, po.id)}>
                                          <CheckCircle2 className='h-4 w-4 mr-2 text-green-400' />
                                          Approve Payment
                                        </DropdownMenuItem>
                                      )}
                                      {r.paid === 1 && (
                                        <DropdownMenuItem onClick={() => handleRejectPayment(r.id, po.id)}>
                                          <XCircle className='h-4 w-4 mr-2 text-destructive' />
                                          Reject & Refund
                                        </DropdownMenuItem>
                                      )}
                                      {r.allocation_status !== 'shortlisted' && (
                                        <DropdownMenuItem onClick={() => handleUpdateAllocationStatus(r.id, po.id, 'shortlisted')}>
                                          <XCircle className='h-4 w-4 mr-2 text-primary' />
                                          Mark as Cut
                                        </DropdownMenuItem>
                                      )}
                                      {r.allocation_status !== 'refunded' && (
                                        <DropdownMenuItem onClick={() => handleUpdateAllocationStatus(r.id, po.id, 'refunded')}>
                                          <LockKeyhole className='h-4 w-4 mr-2 text-muted-foreground' />
                                          Mark as Refunded
                                        </DropdownMenuItem>
                                      )}
                                      {r.allocation_status !== 'allocated' && r.paid === 1 && (
                                        <DropdownMenuItem onClick={() => handleUpdateAllocationStatus(r.id, po.id, 'allocated')}>
                                          <CheckCircle2 className='h-4 w-4 mr-2 text-blue-400' />
                                          Mark as Allocated
                                        </DropdownMenuItem>
                                      )}
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
