"use client"

import { useCallback, useEffect, useState } from "react"
import Image from "next/image"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Check, X, Gavel, Loader2, ShieldCheck } from "lucide-react"

type AuctionEntry = {
  id: string
  title: string
  category: string
  condition: string
  rarity: string | null
  image_url: string | null
  starting_price: number
  min_bid_increment: number
  start_time: string
  end_time: string
  approval_status: "pending" | "approved" | "rejected"
  needs_review: number
  created_at: string
  seller_name: string | null
  seller_business: string | null
}

const sessionIdKey = "warpzone-session-id"

function authHeaders() {
  return { Authorization: `Bearer ${typeof window !== "undefined" ? localStorage.getItem(sessionIdKey) ?? "" : ""}` }
}

/**
 * Pending-approval queue for auctions, mirroring ApprovalsTab's product
 * review flow. Unverified sellers' auctions land here; verified sellers'
 * auctions skip straight to 'approved' with needs_review set, so this also
 * offers a "Needs Review" filter for the post-hoc spot-check.
 */
export function AuctionApprovalsTab() {
  const [auctions, setAuctions] = useState<AuctionEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState<"pending" | "needs_review" | "all">("pending")
  const [actioning, setActioning] = useState<string | null>(null)

  const fetchAuctions = useCallback(async () => {
    setLoading(true)
    try {
      const approvalStatus = filter === "needs_review" ? "all" : filter
      const res = await fetch(`/api/admin/auctions?approvalStatus=${approvalStatus}`, { headers: authHeaders() })
      const data = await res.json() as { success: boolean; auctions?: AuctionEntry[] }
      if (data.success) setAuctions(data.auctions ?? [])
    } finally {
      setLoading(false)
    }
  }, [filter])

  useEffect(() => { fetchAuctions() }, [fetchAuctions])

  const handleApprove = async (id: string, approvalStatus: "approved" | "rejected") => {
    setActioning(id)
    try {
      const res = await fetch(`/api/admin/auctions/${id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ approvalStatus }),
      })
      const data = await res.json() as { success: boolean }
      if (data.success) await fetchAuctions()
    } finally {
      setActioning(null)
    }
  }

  const visible = filter === "needs_review" ? auctions.filter((a) => a.needs_review === 1) : auctions

  return (
    <Card className="bg-card">
      <CardContent className="p-6 space-y-4">
        <div className="flex items-center justify-end">
          <div className="flex gap-2">
            <Button variant={filter === "pending" ? "default" : "outline"} size="sm" onClick={() => setFilter("pending")}>Pending</Button>
            <Button variant={filter === "needs_review" ? "default" : "outline"} size="sm" onClick={() => setFilter("needs_review")}>Needs Review</Button>
            <Button variant={filter === "all" ? "default" : "outline"} size="sm" onClick={() => setFilter("all")}>All</Button>
          </div>
        </div>

        {loading ? (
          <div className="p-12 text-center">
            <Loader2 className="h-8 w-8 text-muted-foreground mx-auto animate-spin" />
          </div>
        ) : visible.length === 0 ? (
          <div className="p-12 text-center">
            <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto flex items-center justify-center">
              <Gavel className="h-8 w-8 text-muted-foreground" />
            </div>
            <h3 className="mt-6 text-lg font-semibold text-foreground">
              {filter === "needs_review" ? "Nothing flagged for review" : "No auctions here"}
            </h3>
          </div>
        ) : (
          <div className="space-y-3">
            {visible.map((a) => {
              const isActioning = actioning === a.id
              return (
                <div key={a.id} className="flex items-center gap-4 rounded-lg border border-border p-4">
                  <div className="relative w-14 h-14 shrink-0 rounded-md overflow-hidden bg-amber-500/10 flex items-center justify-center">
                    {a.image_url ? <Image src={a.image_url} alt={a.title} fill className="object-contain" /> : <Gavel className="h-6 w-6 text-amber-400" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-foreground truncate">{a.title}</p>
                      {a.needs_review === 1 && a.approval_status === "approved" && (
                        <Badge className="bg-primary/10 text-primary border-primary/20 text-[10px] gap-1 shrink-0">
                          <ShieldCheck className="h-3 w-3" />Auto-approved
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {a.seller_business ?? a.seller_name ?? "Unknown seller"} &middot; {a.category} &middot; starts {new Date(a.start_time).toLocaleDateString()}
                    </p>
                  </div>
                  {a.approval_status === "pending" ? (
                    <div className="flex gap-2 shrink-0">
                      <Button size="sm" className="bg-green-500 hover:bg-green-500/90 text-white" disabled={isActioning} onClick={() => handleApprove(a.id, "approved")}>
                        {isActioning ? <Loader2 className="h-3 w-3 animate-spin" /> : <><Check className="mr-1 h-3 w-3" />Approve</>}
                      </Button>
                      <Button size="sm" variant="outline" className="border-destructive/30 text-destructive hover:bg-destructive/10" disabled={isActioning} onClick={() => handleApprove(a.id, "rejected")}>
                        <X className="mr-1 h-3 w-3" />Reject
                      </Button>
                    </div>
                  ) : (
                    <Badge
                      variant="outline"
                      className={`shrink-0 ${a.approval_status === "approved" ? "bg-green-500/10 text-green-400 border-green-500/30" : "bg-destructive/10 text-destructive border-destructive/30"}`}
                    >
                      {a.approval_status}
                    </Badge>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
