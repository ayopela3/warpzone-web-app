"use client"

import { useCallback, useEffect, useState } from "react"
import { CheckCircle, XCircle, Loader2, Store, RefreshCw, ShieldCheck, Clock, ExternalLink, Package, ShoppingBag, Calendar, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"

type SellerEntry = {
  user_id: string
  email: string
  created_at: string
  full_name: string
  business_name: string | null
  phone_number: string | null
  city: string | null
  province: string | null
  role: string
}

const sessionIdKey = "warpzone-session-id"

export function SellersTab() {
  const [sellers, setSellers] = useState<SellerEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [actioning, setActioning] = useState<string | null>(null)

  const fetchSellers = useCallback(async () => {
    setLoading(true)
    try {
      const sessionId = typeof window !== "undefined" ? window.localStorage.getItem(sessionIdKey) : null
      const res = await fetch("/api/admin/sellers", {
        headers: { Authorization: `Bearer ${sessionId}` },
      })
      const data = await res.json()
      if (data.success) setSellers(data.sellers)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchSellers() }, [fetchSellers])

  const handleAction = async (userId: string, action: "approve" | "reject") => {
    setActioning(userId)
    try {
      const sessionId = typeof window !== "undefined" ? window.localStorage.getItem(sessionIdKey) : null
      const res = await fetch("/api/admin/sellers", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${sessionId}`,
        },
        body: JSON.stringify({ userId, action }),
      })
      const data = await res.json()
      if (data.success) {
        setSellers((prev) =>
          prev.map((s) => s.user_id === userId ? { ...s, role: data.role } : s)
        )
      }
    } finally {
      setActioning(null)
    }
  }

  const pending  = sellers.filter((s) => s.role === "pending-seller")
  const approved = sellers.filter((s) => s.role === "seller")

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-black text-foreground">Seller Applications</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            {pending.length} pending &middot; {approved.length} approved
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchSellers}>
          <RefreshCw className="h-4 w-4 mr-1.5" /> Refresh
        </Button>
      </div>

      {/* Pending table */}
      {pending.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Pending approval</h3>
          <SellerTable sellers={pending} actioning={actioning} onAction={handleAction} />
        </div>
      )}

      {pending.length === 0 && (
        <div className="rounded-xl border border-border bg-muted py-10 text-center">
          <CheckCircle className="h-8 w-8 text-green-400 mx-auto mb-2" />
          <p className="text-sm font-bold text-muted-foreground">No pending applications</p>
        </div>
      )}

      {/* Approved table */}
      {approved.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Approved sellers</h3>
          <SellerTable sellers={approved} actioning={actioning} onAction={handleAction} />
        </div>
      )}

      <div className="pt-4 border-t border-border">
        <VerificationsSection />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Shop verification review queue — distinct from the pending-seller approval
// above. A seller is already approved to sell; verification is the extra
// doc-review + track-record check that lets them skip admin approval on new
// product listings (Module 4 wires that perk up).
// ---------------------------------------------------------------------------

type VerificationEntry = {
  id: string
  seller_id: string
  id_document_url: string
  business_doc_url: string | null
  notes: string | null
  status: "pending" | "approved" | "rejected"
  review_note: string | null
  submitted_at: string
  reviewed_at: string | null
  seller_name: string
  seller_business: string | null
  seller_email: string
  current_verification_status: string
  approved_products: number
  fulfilled_orders: number
  account_age_days: number
}

function VerificationsSection() {
  const [verifications, setVerifications] = useState<VerificationEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [actioning, setActioning] = useState<string | null>(null)
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})

  const fetchVerifications = useCallback(async () => {
    setLoading(true)
    try {
      const sessionId = typeof window !== "undefined" ? window.localStorage.getItem(sessionIdKey) : null
      const res = await fetch("/api/admin/verifications", {
        headers: { Authorization: `Bearer ${sessionId}` },
      })
      const data = await res.json() as { success: boolean; verifications?: VerificationEntry[] }
      if (data.success) setVerifications(data.verifications ?? [])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { fetchVerifications() }, [fetchVerifications])

  const handleReview = async (id: string, action: "approve" | "reject") => {
    setActioning(id)
    try {
      const sessionId = typeof window !== "undefined" ? window.localStorage.getItem(sessionIdKey) : null
      const res = await fetch(`/api/admin/verifications/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sessionId}` },
        body: JSON.stringify({ action, reviewNote: reviewNotes[id]?.trim() || undefined }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed")
      await fetchVerifications()
    } catch {
      // surfaced via the row staying in place; no toast dependency in this component
    } finally {
      setActioning(null)
    }
  }

  const pending = verifications.filter((v) => v.status === "pending")
  const visible = showAll ? verifications : pending

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-black text-foreground flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />Shop Verification Requests
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            {pending.length} pending review &middot; approved shops skip admin approval on new listings
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show Pending Only" : "Show All"}
        </Button>
      </div>

      {visible.length === 0 ? (
        <div className="rounded-xl border border-border bg-muted py-10 text-center">
          <CheckCircle className="h-8 w-8 text-green-400 mx-auto mb-2" />
          <p className="text-sm font-bold text-muted-foreground">No pending verification requests</p>
        </div>
      ) : (
        <div className="space-y-3">
          {visible.map((v) => {
            const isActioning = actioning === v.id
            return (
              <div key={v.id} className="rounded-lg border border-border bg-card p-5 space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-foreground">{v.seller_business ?? v.seller_name}</p>
                    <p className="text-xs text-muted-foreground">{v.seller_name} &middot; {v.seller_email}</p>
                  </div>
                  <StatusBadge status={v.status} />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <TrackRecordStat icon={Calendar} label="Account age" value={`${v.account_age_days}d`} />
                  <TrackRecordStat icon={Package} label="Approved products" value={String(v.approved_products)} />
                  <TrackRecordStat icon={ShoppingBag} label="Fulfilled orders" value={String(v.fulfilled_orders)} />
                </div>

                <div className="flex flex-wrap items-center gap-3 text-sm">
                  <a href={v.id_document_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-400 hover:underline">
                    View ID <ExternalLink className="h-3 w-3" />
                  </a>
                  {v.business_doc_url && (
                    <a href={v.business_doc_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-blue-400 hover:underline">
                      View business doc <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>

                {v.notes && <p className="text-sm text-muted-foreground bg-muted rounded-md px-3 py-2">&ldquo;{v.notes}&rdquo;</p>}

                {v.current_verification_status === "revoked" && (
                  <div className="flex items-center gap-2 text-xs text-destructive bg-destructive/10 border border-destructive/30 rounded-md px-3 py-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    This shop&apos;s prior verification was revoked for an unpaid-fee breach.
                  </div>
                )}

                {v.status === "pending" ? (
                  <div className="space-y-2">
                    <Textarea
                      placeholder="Optional review note (shown to the seller)"
                      value={reviewNotes[v.id] ?? ""}
                      onChange={(e) => setReviewNotes((prev) => ({ ...prev, [v.id]: e.target.value }))}
                      rows={2}
                      className="text-sm"
                    />
                    <div className="flex items-center gap-2">
                      <Button size="sm" className="gap-1" disabled={isActioning} onClick={() => handleReview(v.id, "approve")}>
                        {isActioning ? <Loader2 className="h-3 w-3 animate-spin" /> : <><CheckCircle className="h-3 w-3" />Approve</>}
                      </Button>
                      <Button size="sm" variant="outline" className="text-destructive border-destructive/30 hover:bg-destructive/10 gap-1" disabled={isActioning} onClick={() => handleReview(v.id, "reject")}>
                        <XCircle className="h-3 w-3" />Reject
                      </Button>
                    </div>
                  </div>
                ) : (
                  v.review_note && <p className="text-xs text-muted-foreground">Review note: {v.review_note}</p>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}

function TrackRecordStat({ icon: Icon, label, value }: { icon: typeof Calendar; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2">
      <Icon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
      <div>
        <p className="text-sm font-bold text-foreground leading-none">{value}</p>
        <p className="text-[10px] text-muted-foreground leading-none mt-0.5">{label}</p>
      </div>
    </div>
  )
}

function StatusBadge({ status }: { status: "pending" | "approved" | "rejected" }) {
  if (status === "approved") {
    return (
      <span className="text-xs font-bold rounded-full px-2.5 py-1 w-fit bg-green-500/10 text-green-400 border border-green-500/30 inline-flex items-center gap-1 shrink-0">
        <CheckCircle className="h-3 w-3" />Approved
      </span>
    )
  }
  if (status === "rejected") {
    return (
      <span className="text-xs font-bold rounded-full px-2.5 py-1 w-fit bg-destructive/10 text-destructive border border-destructive/30 inline-flex items-center gap-1 shrink-0">
        <XCircle className="h-3 w-3" />Rejected
      </span>
    )
  }
  return (
    <span className="text-xs font-bold rounded-full px-2.5 py-1 w-fit bg-amber-500/10 text-amber-400 border border-amber-500/30 inline-flex items-center gap-1 shrink-0">
      <Clock className="h-3 w-3" />Pending
    </span>
  )
}

function SellerTable({
  sellers,
  actioning,
  onAction,
}: {
  sellers: SellerEntry[]
  actioning: string | null
  onAction: (userId: string, action: "approve" | "reject") => void
}) {
  return (
    <div className="rounded-lg border border-border overflow-hidden bg-card">
      {/* Header */}
      <div className="grid grid-cols-[auto_2fr_1.5fr_1fr_1fr_auto] gap-4 px-5 py-3 bg-muted border-b border-border">
        <span className="w-9" />
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Seller</span>
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Email</span>
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Location</span>
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</span>
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</span>
      </div>

      <div className="divide-y divide-border">
        {sellers.map((s) => {
          const isPending = s.role === "pending-seller"
          const isActioning = actioning === s.user_id
          return (
            <div key={s.user_id} className="grid grid-cols-[auto_2fr_1.5fr_1fr_1fr_auto] gap-4 px-5 py-3.5 items-center hover:bg-muted transition-colors">
              {/* Icon */}
              <div className="h-9 w-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Store className="h-4 w-4 text-primary" />
              </div>
              {/* Name + business */}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground truncate">{s.full_name}</p>
                {s.business_name && <p className="text-xs text-muted-foreground truncate">{s.business_name}</p>}
              </div>
              {/* Email */}
              <p className="text-sm text-muted-foreground truncate">{s.email}</p>
              {/* Location */}
              <p className="text-sm text-muted-foreground truncate">
                {[s.city, s.province].filter(Boolean).join(", ") || "—"}
              </p>
              {/* Status badge */}
              <span className={`text-xs font-bold rounded-full px-2.5 py-1 w-fit ${
                isPending
                  ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                  : "bg-green-500/10 text-green-400 border border-green-500/30"
              }`}>
                {isPending ? "Pending" : "Approved"}
              </span>
              {/* Actions */}
              <div className="flex items-center gap-1.5 shrink-0">
                {isPending && (
                  <Button
                    size="sm"
                    className="h-8 text-xs gap-1"
                    onClick={() => onAction(s.user_id, "approve")}
                    disabled={isActioning}
                  >
                    {isActioning ? <Loader2 className="h-3 w-3 animate-spin" /> : <><CheckCircle className="h-3 w-3" />Approve</>}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-xs text-destructive border-destructive/30 hover:bg-destructive/10 gap-1"
                  onClick={() => onAction(s.user_id, "reject")}
                  disabled={isActioning}
                >
                  <XCircle className="h-3 w-3" />{isPending ? "Reject" : "Revoke"}
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
