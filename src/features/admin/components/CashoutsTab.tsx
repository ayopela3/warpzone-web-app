"use client"

import { useCallback, useEffect, useState } from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { toast } from "sonner"
import { Textarea } from "@/components/ui/textarea"
import {
  Loader2, CheckCircle2, Clock, DollarSign, AlertCircle, ArrowDownToLine,
} from "lucide-react"

type CashoutRow = {
  id: string
  seller_id: string
  seller_name: string
  seller_business: string | null
  amount: number
  notes: string | null
  status: string
  settled_at: string | null
  admin_note: string | null
  created_at: string
}

type SellerBalance = {
  seller_id: string
  seller_name: string
  seller_business: string | null
  available: number
}

type Props = { fiatSymbol: string }

export function CashoutsTab({ fiatSymbol }: Props) {
  const [cashouts, setCashouts]     = useState<CashoutRow[]>([])
  const [loading, setLoading]       = useState(true)
  const [showAll, setShowAll]       = useState(false)
  const [settlingId, setSettlingId] = useState<string | null>(null)
  const [adminNotes, setAdminNotes] = useState<Record<string, string>>({})
  const [pendingTotal, setPendingTotal] = useState(0)
  const [pendingCount, setPendingCount] = useState(0)
  const [sellerBalances, setSellerBalances] = useState<SellerBalance[]>([])
  const [issuingId, setIssuingId] = useState<string | null>(null)
  const [issueAmounts, setIssueAmounts] = useState<Record<string, string>>({})
  const [issueNotes, setIssueNotes] = useState<Record<string, string>>({})

  const fmt = (n: number) =>
    `${fiatSymbol}${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  const authHeader = () => ({
    Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
  })

  const fetchCashouts = useCallback(async () => {
    setLoading(true)
    try {
      const res = await fetch(`/api/admin/cashouts?status=${showAll ? "all" : "pending"}`, {
        headers: authHeader(),
      })
      const data = await res.json() as {
        success: boolean
        cashouts: CashoutRow[]
        pendingTotal: number
        pendingCount: number
      }
      if (data.success) {
        setCashouts(data.cashouts)
        setPendingTotal(data.pendingTotal)
        setPendingCount(data.pendingCount)
        setSellerBalances((data as { success: boolean; cashouts: CashoutRow[]; pendingTotal: number; pendingCount: number; sellerBalances?: SellerBalance[] }).sellerBalances ?? [])
      }
    } catch {
      toast.error("Failed to load cashout requests")
    } finally {
      setLoading(false)
    }
  }, [showAll])

  useEffect(() => { fetchCashouts() }, [fetchCashouts])

  const handleIssuePayout = async (seller: SellerBalance) => {
    const raw = issueAmounts[seller.seller_id]
    const amount = raw ? parseFloat(raw) : seller.available
    if (isNaN(amount) || amount <= 0) {
      toast.error("Enter a valid amount")
      return
    }
    if (amount > seller.available + 0.01) {
      toast.error(`Amount exceeds available balance of ${fmt(seller.available)}`)
      return
    }
    setIssuingId(seller.seller_id)
    try {
      const res = await fetch("/api/admin/cashouts", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          seller_id: seller.seller_id,
          amount,
          admin_note: issueNotes[seller.seller_id]?.trim() || undefined,
        }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed")
      toast.success(`Payout of ${fmt(amount)} issued to ${seller.seller_business ?? seller.seller_name}`)
      setIssueAmounts((prev) => ({ ...prev, [seller.seller_id]: "" }))
      setIssueNotes((prev) => ({ ...prev, [seller.seller_id]: "" }))
      await fetchCashouts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to issue payout")
    } finally {
      setIssuingId(null)
    }
  }

  const handleSettle = async (cashout: CashoutRow) => {
    setSettlingId(cashout.id)
    try {
      const res = await fetch(`/api/admin/cashouts/${cashout.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", ...authHeader() },
        body: JSON.stringify({
          action: "settle",
          admin_note: adminNotes[cashout.id]?.trim() || undefined,
        }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed")
      toast.success(`Cashout of ${fmt(cashout.amount)} settled for ${cashout.seller_business ?? cashout.seller_name}`)
      await fetchCashouts()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to settle cashout")
    } finally {
      setSettlingId(null)
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-xl font-black text-foreground">Seller Payouts</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Issue payouts to sellers with available earnings. History is shown below.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setShowAll((v) => !v)}>
          {showAll ? "Show Pending" : "Show All History"}
        </Button>
      </div>

      {/* Sellers with available balance — issue payout */}
      {sellerBalances.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-bold text-foreground">Sellers Awaiting Payout</h3>
          {sellerBalances.map((seller) => (
            <Card key={seller.seller_id} className="border-blue-500/30">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-bold text-foreground">{seller.seller_business ?? seller.seller_name}</p>
                    {seller.seller_business && <p className="text-xs text-muted-foreground">{seller.seller_name}</p>}
                    <p className="text-2xl font-black text-blue-400 mt-0.5">{fmt(seller.available)}</p>
                    <p className="text-xs text-muted-foreground">Available to pay out</p>
                  </div>
                </div>
                <div className="flex flex-col gap-2 pt-2 border-t">
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="1"
                      step="0.01"
                      placeholder={seller.available.toFixed(2)}
                      value={issueAmounts[seller.seller_id] ?? ""}
                      onChange={(e) => setIssueAmounts((prev) => ({ ...prev, [seller.seller_id]: e.target.value }))}
                      className="h-8 text-sm border rounded px-2 w-36 focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs"
                      onClick={() => setIssueAmounts((prev) => ({ ...prev, [seller.seller_id]: seller.available.toFixed(2) }))}
                    >Full</Button>
                  </div>
                  <Textarea
                    rows={1}
                    placeholder="Transfer note (e.g. GCash ref #12345)"
                    value={issueNotes[seller.seller_id] ?? ""}
                    onChange={(e) => setIssueNotes((prev) => ({ ...prev, [seller.seller_id]: e.target.value }))}
                    className="text-sm resize-none"
                  />
                  <Button
                    size="sm"
                    className="self-start bg-primary hover:bg-primary/90 gap-1.5"
                    disabled={issuingId === seller.seller_id}
                    onClick={() => handleIssuePayout(seller)}
                  >
                    {issuingId === seller.seller_id
                      ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      : <ArrowDownToLine className="h-3.5 w-3.5" />}
                    Issue Payout
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {sellerBalances.length === 0 && !loading && (
        <div className="flex items-center gap-3 rounded-xl border border-green-500/30 bg-green-500/10 px-4 py-3">
          <CheckCircle2 className="h-4 w-4 text-green-400 shrink-0" />
          <p className="text-sm text-green-400">All seller balances are settled. No payouts pending.</p>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Card className="border-destructive/30">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Pending Transfers</p>
            <p className="text-3xl font-black text-destructive mt-1">{fmt(pendingTotal)}</p>
            <p className="text-xs text-muted-foreground mt-1">Across {pendingCount} request(s)</p>
          </CardContent>
        </Card>
        <Card className="border-green-500/30">
          <CardContent className="p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Action Required</p>
            <p className="text-3xl font-black text-green-400 mt-1">{pendingCount}</p>
            <p className="text-xs text-muted-foreground mt-1">Awaiting your transfer</p>
          </CardContent>
        </Card>
      </div>

      <h3 className="font-bold text-foreground pt-2">Payout History</h3>
      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-7 w-7 animate-spin text-primary" />
        </div>
      ) : cashouts.length === 0 ? (
        <Card>
          <CardContent className="p-12 text-center">
            <CheckCircle2 className="h-10 w-10 text-green-400 mx-auto mb-3" />
            <p className="font-semibold text-foreground">No pending cashout requests</p>
            <p className="text-sm text-muted-foreground mt-1">All seller payouts are settled.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {cashouts.map((cashout) => (
            <Card
              key={cashout.id}
              className={cashout.status === "settled" ? "border-green-500/30" : "border-destructive/30"}
            >
              <CardContent className="p-4 space-y-3">
                {/* Seller + amount row */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-bold text-foreground">
                        {cashout.seller_business ?? cashout.seller_name}
                      </p>
                      {cashout.seller_business && (
                        <p className="text-xs text-muted-foreground">({cashout.seller_name})</p>
                      )}
                      {cashout.status === "pending" ? (
                        <Badge className="text-xs bg-amber-500/10 text-amber-400 border-amber-500/30">
                          <Clock className="h-3 w-3 mr-1" />Pending
                        </Badge>
                      ) : (
                        <Badge className="text-xs bg-green-500/10 text-green-400 border-green-500/30">
                          <CheckCircle2 className="h-3 w-3 mr-1" />Settled
                        </Badge>
                      )}
                    </div>
                    <p className="text-2xl font-black text-foreground mt-1">{fmt(cashout.amount)}</p>
                    {cashout.notes && (
                      <div className="flex items-start gap-1.5 mt-1">
                        <AlertCircle className="h-3.5 w-3.5 text-blue-400 mt-0.5 shrink-0" />
                        <p className="text-sm text-blue-400 font-medium">{cashout.notes}</p>
                      </div>
                    )}
                    <p className="text-xs text-muted-foreground mt-1">
                      Requested {new Date(cashout.created_at).toLocaleString()}
                      {cashout.settled_at && ` · Settled ${new Date(cashout.settled_at).toLocaleString()}`}
                    </p>
                    {cashout.admin_note && (
                      <p className="text-xs text-muted-foreground italic mt-0.5">Note: {cashout.admin_note}</p>
                    )}
                  </div>
                </div>

                {/* Settle controls */}
                {cashout.status === "pending" && (
                  <div className="flex items-center gap-2 pt-1 border-t">
                    <Input
                      placeholder="Optional note (e.g. GCash ref #)"
                      value={adminNotes[cashout.id] ?? ""}
                      onChange={(e) =>
                        setAdminNotes((prev) => ({ ...prev, [cashout.id]: e.target.value }))
                      }
                      className="h-8 text-sm"
                    />
                    <Button
                      size="sm"
                      className="shrink-0 bg-green-500 hover:bg-green-500/90 text-white gap-1.5"
                      disabled={settlingId === cashout.id}
                      onClick={() => handleSettle(cashout)}
                    >
                      {settlingId === cashout.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <DollarSign className="h-3.5 w-3.5" />}
                      Mark Settled
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
