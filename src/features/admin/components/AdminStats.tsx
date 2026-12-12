"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Users, ShoppingBag, Gavel, Clock } from "lucide-react"

type Props = {
  totalUsers: number
  totalProducts: number
  activeAuctions: number
  pendingCount: number
}

const STATS = [
  { key: "users", label: "Total Users", sub: "Registered users", icon: Users },
  { key: "products", label: "Products", sub: "Total listings", icon: ShoppingBag },
  { key: "auctions", label: "Active Auctions", sub: "Live auctions", icon: Gavel },
  { key: "pending", label: "Pending Approvals", sub: "Awaiting review", icon: Clock },
] as const

export function AdminStats({ totalUsers, totalProducts, activeAuctions, pendingCount }: Props) {
  const values: Record<(typeof STATS)[number]["key"], number> = {
    users: totalUsers,
    products: totalProducts,
    auctions: activeAuctions,
    pending: pendingCount,
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
      {STATS.map(({ key, label, sub, icon: Icon }) => {
        const isPending = key === "pending"
        const value = values[key]
        const flagged = isPending && value > 0
        return (
          <Card key={key} className={flagged ? "border-primary/40" : undefined}>
            <CardContent className="flex items-start justify-between p-6">
              <div>
                <p className="label-meta">{label}</p>
                <p className={`text-4xl font-semibold mt-2 ${flagged ? "text-primary" : "text-foreground"}`}>
                  {value}
                </p>
                <p className="text-xs text-muted-foreground mt-1">{sub}</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl">
                <Icon className="h-6 w-6 text-primary" />
              </div>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}
