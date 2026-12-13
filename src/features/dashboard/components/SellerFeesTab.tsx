"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog"
import { toast } from "sonner"
import {
  Loader2, CheckCircle2, AlertCircle, Info, Clock,
  Gavel, Package, ChevronDown, ChevronUp, Receipt, Lock, Upload,
} from "lucide-react"

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type FeeStatus = "unpaid" | "pending_review" | "paid"

type FeeRow = {
  id: string
  source_type: string
  source_id: string
  description: string
  gross_amount: number
  fee_rate: number
  fee_amount: number
  status: FeeStatus
  paid_at: string | null
  payment_reference: string | null
  payment_proof_url: string | null
  submitted_at: string | null
  created_at: string
}

type FeeSummary = {
  total_unpaid: number
  total_pending_review: number
  total_paid: number
  total_all: number
  unpaid_count: number
  pending_review_count: number
  paid_count: number
}

type FeeStanding = {
  totalUnpaid: number
  oldestUnpaidDays: number | null
  creditLimit: number
  overdueDays: number
  blocked: boolean
  reason: string | null
}

type FilterOption = "all" | "unpaid" | "pending_review" | "paid"

type Props = { fiatSymbol: string }

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function SellerFeesTab({ fiatSymbol }: Props) {
  const [fees,     setFees]     = useState<FeeRow[]>([])
  const [summary,  setSummary]  = useState<FeeSummary | null>(null)
  const [standing, setStanding] = useState<FeeStanding | null>(null)
  const [loading,  setLoading]  = useState(true)
  const [filter,   setFilter]   = useState<FilterOption>("all")
  const [showAll,  setShowAll]  = useState(false)

  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [payDialogOpen, setPayDialogOpen] = useState(false)
  const [paymentReference, setPaymentReference] = useState("")
  const [proofUrl, setProofUrl] = useState("")
  const [proofUploading, setProofUploading] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const fmt = (n: number) =>
    `${fiatSymbol}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const authHeader = () => ({
    Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
  })

  const fetchFees = useCallback(async (status: FilterOption = "all") => {
    setLoading(true)
    try {
      const qs = status !== "all" ? `?status=${status}` : ""
      const res = await fetch(`/api/seller/service-fees${qs}`, { headers: authHeader() })
      const data = await res.json() as {
        success: boolean; fees: FeeRow[]; summary: FeeSummary; standing: FeeStanding; error?: string
      }
      if (data.success) {
        setFees(data.fees)
        setSummary(data.summary)
        setStanding(data.standing)
      } else {
        toast.error(data.error ?? "Failed to load fees")
      }
    } catch {
      toast.error("Failed to load platform fees")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchFees(filter) }, [fetchFees, filter])

  const visibleFees = showAll ? fees : fees.slice(0, 10)
  const unpaidSelectable = fees.filter((f) => f.status === "unpaid")

  const toggleSelected = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const selectedTotal = fees
    .filter((f) => selected.has(f.id))
    .reduce((sum, f) => sum + f.fee_amount, 0)

  const handleProofUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setProofUploading(true)
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: formData })
      const data = await res.json() as { success: boolean; url?: string; error?: string }
      if (!data.success || !data.url) throw new Error(data.error ?? "Upload failed")
      setProofUrl(data.url)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload proof")
    } finally {
      setProofUploading(false)
      e.target.value = ""
    }
  }

  const handleSubmitPayment = async () => {
    if (selected.size === 0) { toast.error("Select at least one fee"); return }
    if (!paymentReference.trim()) { toast.error("Enter a payment reference (e.g. GCash ref #)"); return }
    if (!proofUrl) { toast.error("Upload proof of payment"); return }

    setSubmitting(true)
    try {
      const res = await fetch("/api/seller/service-fees/submit-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          feeIds: Array.from(selected),
          paymentReference: paymentReference.trim(),
          proofUrl,
        }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed to submit payment")
      toast.success("Payment submitted for admin review")
      setPayDialogOpen(false)
      setSelected(new Set())
      setPaymentReference("")
      setProofUrl("")
      await fetchFees(filter)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit payment")
    } finally {
      setSubmitting(false)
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

      {/* Selling lockout banner */}
      {standing?.blocked && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3.5">
          <Lock className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-bold text-destructive">Selling is temporarily locked</p>
            <p className="text-sm text-destructive mt-0.5">
              You cannot create new listings, products or auctions because {standing.reason}.
              Submit payment below to lift the lock once an admin confirms it.
            </p>
          </div>
        </div>
      )}

      {/* Summary cards */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <Card className="border-destructive/30">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Outstanding Fees</p>
            <p className="text-3xl font-black text-destructive mt-1">{fmt(summary?.total_unpaid ?? 0)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {summary?.unpaid_count ?? 0} unpaid transaction{summary?.unpaid_count !== 1 ? "s" : ""}
            </p>
          </CardContent>
        </Card>
        <Card className="border-amber-500/30">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pending Review</p>
            <p className="text-3xl font-black text-amber-400 mt-1">{fmt(summary?.total_pending_review ?? 0)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {summary?.pending_review_count ?? 0} awaiting admin confirmation
            </p>
          </CardContent>
        </Card>
        <Card className="border-green-500/30">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Already Settled</p>
            <p className="text-3xl font-black text-green-400 mt-1">{fmt(summary?.total_paid ?? 0)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {summary?.paid_count ?? 0} settled transaction{summary?.paid_count !== 1 ? "s" : ""}
            </p>
          </CardContent>
        </Card>
        <Card className="border-border">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Total Billed</p>
            <p className="text-3xl font-black text-foreground mt-1">{fmt(summary?.total_all ?? 0)}</p>
            <p className="text-xs text-muted-foreground mt-1">All-time platform fees</p>
          </CardContent>
        </Card>
      </div>

      {/* Outstanding balance banner (only when not already shown as a hard lockout above) */}
      {!standing?.blocked && (
        (summary?.total_unpaid ?? 0) > 0 ? (
          <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
            <AlertCircle className="h-4 w-4 text-destructive mt-0.5 shrink-0" />
            <p className="text-sm text-destructive">
              You have <span className="font-bold">{fmt(summary!.total_unpaid)}</span> in outstanding platform fees.
              Select them below and submit proof of payment, or wait for the admin to confirm it directly.
            </p>
          </div>
        ) : (summary?.total_pending_review ?? 0) > 0 ? (
          <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
            <Clock className="h-4 w-4 text-amber-400 mt-0.5 shrink-0" />
            <p className="text-sm text-amber-400">
              <span className="font-bold">{fmt(summary!.total_pending_review)}</span> in submitted payments is awaiting admin confirmation.
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3 rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3">
            <CheckCircle2 className="h-4 w-4 text-green-400 mt-0.5 shrink-0" />
            <p className="text-sm text-green-400">All platform fees are settled. You&apos;re up to date!</p>
          </div>
        )
      )}

      {/* Info note */}
      <div className="flex items-start gap-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3">
        <Info className="h-4 w-4 text-blue-400 mt-0.5 shrink-0" />
        <p className="text-sm text-blue-400">
          Platform fees are automatically recorded when orders are confirmed, pre-order slots are paid, or auctions are settled.
          Select unpaid fees and submit your payment reference + proof — an admin will confirm it.
        </p>
      </div>

      {/* Selection action bar */}
      {unpaidSelectable.length > 0 && (
        <div className="flex items-center justify-between rounded-lg border border-border bg-card px-4 py-2.5">
          <p className="text-sm text-muted-foreground">
            {selected.size > 0
              ? <>Selected <span className="font-bold text-foreground">{fmt(selectedTotal)}</span> ({selected.size} fee{selected.size !== 1 ? "s" : ""})</>
              : "Select outstanding fees below to submit a payment"}
          </p>
          <Button
            size="sm"
            disabled={selected.size === 0}
            onClick={() => setPayDialogOpen(true)}
            className="gap-1.5"
          >
            <Upload className="h-3.5 w-3.5" />Submit Payment
          </Button>
        </div>
      )}

      {/* Filter tabs */}
      <div className="flex items-center gap-2">
        <h3 className="font-bold text-foreground flex items-center gap-2">
          <Receipt className="h-4 w-4 text-muted-foreground" />
          Fee History
        </h3>
        <div className="ml-auto flex gap-1.5">
          {(["all", "unpaid", "pending_review", "paid"] as FilterOption[]).map((f) => (
            <Button
              key={f}
              size="sm"
              variant={filter === f ? "default" : "outline"}
              className={`h-7 text-xs capitalize ${filter === f ? "bg-primary text-white" : ""}`}
              onClick={() => { setFilter(f); setShowAll(false) }}
            >
              {f === "all" ? "All" : f === "unpaid" ? "Outstanding" : f === "pending_review" ? "Pending Review" : "Settled"}
            </Button>
          ))}
        </div>
      </div>

      {/* Fee table */}
      <div className="rounded-lg border border-border overflow-hidden bg-card">
        <div className="overflow-x-auto">
        <div className="min-w-[780px]">
        {/* Table header */}
        <div className="grid grid-cols-[auto_auto_1fr_1fr_1fr_1fr_1fr] gap-4 px-5 py-3 bg-muted border-b border-border">
          <span className="w-4" />
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider w-6" />
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Description</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Type</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Gross / Rate</span>
          <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider text-right">Fee</span>
        </div>

        {fees.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <Receipt className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
            <p className="text-sm font-medium text-muted-foreground">No fee records</p>
            <p className="text-xs text-muted-foreground mt-1">
              {filter === "unpaid" ? "No outstanding fees — you're all settled up." : "Platform fees will appear here once transactions are confirmed."}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border">
            {visibleFees.map((fee) => (
              <div
                key={fee.id}
                className="grid grid-cols-[auto_auto_1fr_1fr_1fr_1fr_1fr] gap-4 px-5 py-3.5 items-center hover:bg-muted transition-colors"
              >
                {/* Select checkbox (unpaid only) */}
                <div className="w-4 flex items-center">
                  {fee.status === "unpaid" && (
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary"
                      checked={selected.has(fee.id)}
                      onChange={() => toggleSelected(fee.id)}
                    />
                  )}
                </div>

                {/* Source icon */}
                <div className="p-1.5 rounded-md bg-muted border w-6 flex items-center justify-center">
                  {fee.source_type === "auction"
                    ? <Gavel className="h-3.5 w-3.5 text-purple-400" />
                    : <Package className="h-3.5 w-3.5 text-blue-400" />}
                </div>

                {/* Description */}
                <div className="min-w-0">
                  <p className="text-sm text-foreground truncate">{fee.description}</p>
                  {fee.status === "pending_review" && fee.payment_reference && (
                    <p className="text-xs text-amber-400 truncate">Ref: {fee.payment_reference}</p>
                  )}
                </div>

                {/* Date */}
                <span className="text-sm text-muted-foreground">
                  {new Date(fee.created_at).toLocaleDateString(undefined, {
                    year: "numeric", month: "short", day: "numeric",
                  })}
                </span>

                {/* Type */}
                <span className="text-sm text-muted-foreground capitalize">
                  {fee.source_type === "pre_order" ? "Pre-Order" : fee.source_type === "auction" ? "Auction" : "Order"}
                </span>

                {/* Gross / rate */}
                <span className="text-sm text-muted-foreground">
                  {fmt(fee.gross_amount)}{" "}
                  <span className="text-xs text-muted-foreground">@ {(fee.fee_rate * 100).toFixed(0)}%</span>
                </span>

                {/* Fee amount + badge */}
                <div className="flex flex-col items-end gap-1">
                  <span className={`text-sm font-bold ${fee.status === "paid" ? "text-green-400" : fee.status === "pending_review" ? "text-amber-400" : "text-destructive"}`}>
                    {fmt(fee.fee_amount)}
                  </span>
                  {fee.status === "paid" ? (
                    <Badge className="text-[10px] bg-green-500/10 text-green-400 border-green-500/30 h-4 px-1.5">
                      <CheckCircle2 className="h-2.5 w-2.5 mr-0.5" />Settled
                    </Badge>
                  ) : fee.status === "pending_review" ? (
                    <Badge className="text-[10px] bg-amber-500/10 text-amber-400 border-amber-500/30 h-4 px-1.5">
                      <Clock className="h-2.5 w-2.5 mr-0.5" />Pending Review
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="text-[10px] h-4 px-1.5">
                      <AlertCircle className="h-2.5 w-2.5 mr-0.5" />Outstanding
                    </Badge>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        </div>
        </div>

        {/* Show more / less toggle */}
        {fees.length > 10 && (
          <div className="border-t border-border px-5 py-3">
            <Button
              variant="ghost"
              size="sm"
              className="w-full text-muted-foreground hover:text-foreground"
              onClick={() => setShowAll((p) => !p)}
            >
              {showAll ? (
                <><ChevronUp className="h-4 w-4 mr-1" />Show less</>
              ) : (
                <><ChevronDown className="h-4 w-4 mr-1" />Show {fees.length - 10} more</>
              )}
            </Button>
          </div>
        )}
      </div>

      {/* Submit payment dialog */}
      <Dialog open={payDialogOpen} onOpenChange={setPayDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Submit Payment</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Submitting payment for <span className="font-bold">{fmt(selectedTotal)}</span> across {selected.size} fee{selected.size !== 1 ? "s" : ""}.
              This will be reviewed by an admin before it&apos;s marked settled.
            </p>
            <div className="space-y-2">
              <Label htmlFor="pay-ref">Payment Reference</Label>
              <Input
                id="pay-ref"
                placeholder="e.g. GCash reference number"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="pay-proof">Proof of Payment</Label>
              {proofUrl ? (
                <div className="flex items-center gap-3">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={proofUrl} alt="Payment proof" className="h-16 w-16 object-cover rounded-md border" />
                  <Button variant="outline" size="sm" onClick={() => setProofUrl("")}>Remove</Button>
                </div>
              ) : (
                <Label
                  htmlFor="pay-proof-upload"
                  className="flex items-center justify-center gap-2 p-4 rounded-md border-2 border-dashed border-border hover:border-primary cursor-pointer text-sm text-muted-foreground"
                >
                  {proofUploading
                    ? <><Loader2 className="h-4 w-4 animate-spin" />Uploading…</>
                    : <><Upload className="h-4 w-4" />Upload screenshot</>}
                </Label>
              )}
              <input id="pay-proof-upload" type="file" accept="image/*" className="hidden" onChange={handleProofUpload} disabled={proofUploading} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPayDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmitPayment} disabled={submitting || proofUploading}>
              {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Submit for Review
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
