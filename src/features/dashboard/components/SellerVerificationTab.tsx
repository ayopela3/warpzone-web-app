"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Badge } from "@/components/ui/badge"
import {
  ShieldCheck, ShieldAlert, Clock, Upload, Loader2, CheckCircle2,
  XCircle, Package, ShoppingBag, Calendar, AlertTriangle,
} from "lucide-react"
import { toast } from "sonner"

type VerificationStatus = "none" | "pending" | "verified" | "rejected" | "revoked"

type TrackRecord = {
  accountAgeDays: number
  approvedProducts: number
  fulfilledOrders: number
  feeLockout: boolean
}

type HistoryRow = {
  id: string
  status: string
  notes: string | null
  review_note: string | null
  submitted_at: string
  reviewed_at: string | null
}

type VerificationData = {
  verificationStatus: VerificationStatus
  verifiedAt: string | null
  history: HistoryRow[]
  trackRecord: TrackRecord
}

const sessionIdKey = "warpzone-session-id"

function authHeaders() {
  return { Authorization: `Bearer ${typeof window !== "undefined" ? localStorage.getItem(sessionIdKey) ?? "" : ""}` }
}

export function SellerVerificationTab({ onStatusChange }: { onStatusChange?: (status: VerificationStatus) => void }) {
  const [data, setData] = useState<VerificationData | null>(null)
  const [loading, setLoading] = useState(true)
  const [idDocumentUrl, setIdDocumentUrl] = useState<string | null>(null)
  const [businessDocUrl, setBusinessDocUrl] = useState<string | null>(null)
  const [notes, setNotes] = useState("")
  const [uploadingId, setUploadingId] = useState(false)
  const [uploadingBiz, setUploadingBiz] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const fetchStatus = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch("/api/seller/verification", { headers: authHeaders() })
      const json = await res.json() as { success: boolean } & Partial<VerificationData>
      if (json.success) {
        const next: VerificationData = {
          verificationStatus: json.verificationStatus ?? "none",
          verifiedAt: json.verifiedAt ?? null,
          history: json.history ?? [],
          trackRecord: json.trackRecord ?? { accountAgeDays: 0, approvedProducts: 0, fulfilledOrders: 0, feeLockout: false },
        }
        setData(next)
        onStatusChange?.(next.verificationStatus)
      }
    } catch {
      toast.error("Failed to load verification status")
    } finally {
      setLoading(false)
    }
  }, [onStatusChange])

  useEffect(() => { fetchStatus() }, [fetchStatus])

  const uploadFile = async (file: File): Promise<string> => {
    const form = new FormData()
    form.append("file", file)
    const res = await fetch("/api/upload", { method: "POST", headers: authHeaders(), body: form })
    const json = await res.json() as { success: boolean; url?: string; error?: string }
    if (!json.success || !json.url) throw new Error(json.error ?? "Upload failed")
    return json.url
  }

  const handleSubmit = async () => {
    if (!idDocumentUrl) {
      toast.error("Please upload a valid government ID first")
      return
    }
    setSubmitting(true)
    try {
      const res = await fetch("/api/seller/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ idDocumentUrl, businessDocUrl, notes: notes || undefined }),
      })
      const json = await res.json() as { success: boolean; error?: string }
      if (!json.success) throw new Error(json.error ?? "Failed to submit")
      toast.success("Verification application submitted — an admin will review it soon")
      setIdDocumentUrl(null)
      setBusinessDocUrl(null)
      setNotes("")
      await fetchStatus()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit application")
    } finally {
      setSubmitting(false)
    }
  }

  if (loading || !data) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    )
  }

  const { verificationStatus, trackRecord } = data
  const canApply = verificationStatus === "none" || verificationStatus === "rejected" || verificationStatus === "revoked"

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h2 className="text-xl font-bold text-foreground">Shop Verification</h2>
        <p className="text-sm text-muted-foreground mt-0.5">
          Verified shops skip admin approval on new product listings. Verification is granted after a manual
          document review and a look at your selling track record.
        </p>
      </div>

      {/* Status banner */}
      {verificationStatus === "verified" && (
        <div className="flex items-start gap-3 rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3">
          <ShieldCheck className="h-5 w-5 text-green-400 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-bold text-green-400">Your shop is verified</p>
            <p className="text-xs text-green-400 mt-0.5">New product listings are published immediately, without waiting for admin approval.</p>
          </div>
        </div>
      )}
      {verificationStatus === "pending" && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
          <Clock className="h-5 w-5 text-amber-400 mt-0.5 shrink-0" />
          <p className="text-sm text-amber-400">Your application is under review. This usually takes a few business days.</p>
        </div>
      )}
      {verificationStatus === "rejected" && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
          <XCircle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
          <p className="text-sm text-destructive">Your last application wasn&apos;t approved. You can review the notes below and re-apply.</p>
        </div>
      )}
      {verificationStatus === "revoked" && (
        <div className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
          <AlertTriangle className="h-5 w-5 text-destructive mt-0.5 shrink-0" />
          <p className="text-sm text-destructive">Your verified status was revoked after an outstanding platform fee breach. Settle your fees, then re-apply.</p>
        </div>
      )}

      {/* Track record snapshot */}
      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Calendar className="h-5 w-5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-lg font-bold text-foreground">{trackRecord.accountAgeDays}d</p>
              <p className="text-xs text-muted-foreground">Account age</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <Package className="h-5 w-5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-lg font-bold text-foreground">{trackRecord.approvedProducts}</p>
              <p className="text-xs text-muted-foreground">Approved products</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-3">
            <ShoppingBag className="h-5 w-5 text-muted-foreground shrink-0" />
            <div>
              <p className="text-lg font-bold text-foreground">{trackRecord.fulfilledOrders}</p>
              <p className="text-xs text-muted-foreground">Fulfilled orders</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Apply form */}
      {canApply && (
        <Card>
          <CardContent className="p-6 space-y-4">
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 text-primary" />
              <h3 className="text-sm font-bold text-foreground">Apply for verification</h3>
            </div>

            <div className="space-y-2">
              <Label>Government ID <span className="text-destructive">*</span></Label>
              <DocUpload
                uploading={uploadingId}
                url={idDocumentUrl}
                onUpload={async (file) => {
                  setUploadingId(true)
                  try { setIdDocumentUrl(await uploadFile(file)) }
                  catch { toast.error("Upload failed") }
                  finally { setUploadingId(false) }
                }}
                onRemove={() => setIdDocumentUrl(null)}
              />
            </div>

            <div className="space-y-2">
              <Label>Business document (optional)</Label>
              <DocUpload
                uploading={uploadingBiz}
                url={businessDocUrl}
                onUpload={async (file) => {
                  setUploadingBiz(true)
                  try { setBusinessDocUrl(await uploadFile(file)) }
                  catch { toast.error("Upload failed") }
                  finally { setUploadingBiz(false) }
                }}
                onRemove={() => setBusinessDocUrl(null)}
              />
              <p className="text-xs text-muted-foreground">A photo or scan (JPG/PNG) of your DTI/SEC registration or business permit — strengthens your application.</p>
            </div>

            <div className="space-y-2">
              <Label>Anything else you&apos;d like the admin to know (optional)</Label>
              <Textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. links to an existing storefront, social media, or marketplace track record"
                rows={3}
              />
            </div>

            <Button onClick={handleSubmit} disabled={submitting || !idDocumentUrl}>
              {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Submit Application
            </Button>
          </CardContent>
        </Card>
      )}

      {/* History */}
      {data.history.length > 0 && (
        <div>
          <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">Application History</h3>
          <div className="rounded-lg border border-border divide-y divide-border bg-card">
            {data.history.map((h) => (
              <div key={h.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-foreground">Submitted {new Date(h.submitted_at).toLocaleDateString()}</p>
                  {h.review_note && <p className="text-xs text-muted-foreground truncate">Note: {h.review_note}</p>}
                </div>
                <Badge className={
                  h.status === "approved" ? "bg-green-500/10 text-green-400 border-green-500/30" :
                  h.status === "rejected" ? "bg-destructive/10 text-destructive border-destructive/30" :
                  "bg-amber-500/10 text-amber-400 border-amber-500/30"
                }>
                  {h.status === "approved" && <CheckCircle2 className="h-3 w-3 mr-1" />}
                  {h.status === "rejected" && <XCircle className="h-3 w-3 mr-1" />}
                  {h.status === "pending" && <Clock className="h-3 w-3 mr-1" />}
                  {h.status}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function DocUpload({
  uploading, url, onUpload, onRemove,
}: {
  uploading: boolean
  url: string | null
  onUpload: (file: File) => void
  onRemove: () => void
}) {
  const inputId = `doc-upload-${Math.random().toString(36).slice(2)}`
  if (url) {
    return (
      <div className="flex items-center gap-3">
        <a href={url} target="_blank" rel="noopener noreferrer" className="text-sm text-blue-400 hover:underline">
          View uploaded file
        </a>
        <Button type="button" size="sm" variant="outline" onClick={onRemove}>Remove</Button>
      </div>
    )
  }
  return (
    <label
      htmlFor={inputId}
      className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-border py-6 cursor-pointer hover:border-primary hover:bg-primary/5 transition-colors text-sm text-muted-foreground"
    >
      {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
      {uploading ? "Uploading…" : "Click to upload"}
      <input
        id={inputId}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        disabled={uploading}
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onUpload(f) }}
      />
    </label>
  )
}
