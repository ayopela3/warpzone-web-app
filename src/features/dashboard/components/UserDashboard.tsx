"use client"

import { useState, useEffect } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Package, Gavel, Trophy, DollarSign, ArrowRight, Loader2, MapPin, Star, Eye } from "lucide-react"
import { UserOrdersTab } from "./UserOrdersTab"
import { UserPreOrdersTab } from "./UserPreOrdersTab"
import { UserRewardsTab } from "./UserRewardsTab"

type Stats = {
  totalOrders: number
  activeBids: number
  tournaments: number
  totalSpent: number
}

type UserAuction = {
  id: string
  title: string
  category: string
  condition: string
  image_url: string | null
  starting_price: number
  current_bid: number
  status: string
  start_time: string
  end_time: string
  joined_at: string
}

type UserTournament = {
  id: string
  name: string
  description: string
  tournament_date: string
  location: string | null
  format: string | null
  prize_pool: string | null
  status: string
  player_size: number
  registered_players: number
  preregistration_fee: number
  registered_at: string
}

type Props = { fiatSymbol: string }

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
})

const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-500/10 text-green-400 border-green-500/30",
  upcoming: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  ended: "bg-muted text-muted-foreground border-border",
}

export function UserDashboard({ fiatSymbol }: Props) {
  const [stats, setStats] = useState<Stats>({ totalOrders: 0, activeBids: 0, tournaments: 0, totalSpent: 0 })
  const [statsLoading, setStatsLoading] = useState(true)
  const [auctions, setAuctions] = useState<UserAuction[]>([])
  const [auctionsLoading, setAuctionsLoading] = useState(true)
  const [tournaments, setTournaments] = useState<UserTournament[]>([])
  const [tournamentsLoading, setTournamentsLoading] = useState(true)
  const [pointsBalance, setPointsBalance] = useState(0)

  const fetchPoints = () => {
    fetch("/api/user/points", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d: { success: boolean; balance: number }) => { if (d.success) setPointsBalance(d.balance) })
      .catch(console.error)
  }

  useEffect(() => {
    fetch("/api/user/stats", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => { if (d.success) setStats(d.stats) })
      .catch(console.error)
      .finally(() => setStatsLoading(false))

    fetch("/api/user/auctions", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => { if (d.success) setAuctions(d.auctions ?? []) })
      .catch(console.error)
      .finally(() => setAuctionsLoading(false))

    fetch("/api/user/tournaments", { headers: authHeaders() })
      .then((r) => r.json())
      .then((d) => { if (d.success) setTournaments(d.tournaments ?? []) })
      .catch(console.error)
      .finally(() => setTournamentsLoading(false))

    fetchPoints()
  }, [])

  const statVal = (n: number) => statsLoading ? "—" : n.toLocaleString()

  return (
    <div className="min-h-screen bg-background">
      <div className="border-b bg-card">
        <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
          <h1 className="text-3xl font-bold text-foreground">Dashboard</h1>
          <p className="text-muted-foreground mt-1">Welcome back! Here is your overview.</p>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 lg:px-8">
        {/* Stats row */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4 mb-8">
          <Card>
            <CardContent className="p-6 flex items-start justify-between">
              <div>
                <p className="label-meta">Total Orders</p>
                <p className="text-4xl font-semibold mt-2 text-foreground">{statVal(stats.totalOrders)}</p>
                <p className="text-xs text-muted-foreground mt-1">All time</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl"><Package className="h-6 w-6 text-primary" /></div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-start justify-between">
              <div>
                <p className="label-meta">Active Bids</p>
                <p className="text-4xl font-semibold mt-2 text-foreground">{statVal(stats.activeBids)}</p>
                <p className="text-xs text-muted-foreground mt-1">Currently bidding</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl"><Gavel className="h-6 w-6 text-primary" /></div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-start justify-between">
              <div>
                <p className="label-meta">Tournaments</p>
                <p className="text-4xl font-semibold mt-2 text-foreground">{statVal(stats.tournaments)}</p>
                <p className="text-xs text-muted-foreground mt-1">Registered</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl"><Trophy className="h-6 w-6 text-primary" /></div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-start justify-between">
              <div>
                <p className="label-meta">Total Spent</p>
                <p className="text-4xl font-semibold mt-2 text-foreground">
                  {statsLoading ? "—" : `${fiatSymbol}${stats.totalSpent.toLocaleString()}`}
                </p>
                <p className="text-xs text-muted-foreground mt-1">Lifetime</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl"><DollarSign className="h-6 w-6 text-primary" /></div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-6 flex items-start justify-between">
              <div>
                <p className="label-meta">Loyalty Points</p>
                <p className="text-4xl font-semibold mt-2 text-foreground">{pointsBalance.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground mt-1">Redeem for rewards</p>
              </div>
              <div className="p-3 bg-primary/10 rounded-xl"><Star className="h-6 w-6 text-primary fill-primary" /></div>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="orders" className="space-y-6">
          <TabsList className="grid w-full max-w-3xl grid-cols-5 bg-card p-1">
            <TabsTrigger value="orders" className="data-[state=active]:bg-primary data-[state=active]:text-white">Orders</TabsTrigger>
            <TabsTrigger value="pre-orders" className="data-[state=active]:bg-primary data-[state=active]:text-white">Pre-Orders</TabsTrigger>
            <TabsTrigger value="auctions" className="data-[state=active]:bg-primary data-[state=active]:text-white">Auctions</TabsTrigger>
            <TabsTrigger value="tournaments" className="data-[state=active]:bg-primary data-[state=active]:text-white">Tournaments</TabsTrigger>
            <TabsTrigger value="rewards" className="data-[state=active]:bg-primary data-[state=active]:text-white">Rewards</TabsTrigger>
          </TabsList>

          {/* Orders tab */}
          <TabsContent value="orders" className="space-y-4">
            <h2 className="text-xl font-bold text-foreground">My Orders</h2>
            <UserOrdersTab fiatSymbol={fiatSymbol} />
          </TabsContent>

          {/* Pre-Orders tab */}
          <TabsContent value="pre-orders" className="space-y-4">
            <h2 className="text-xl font-bold text-foreground">My Pre-Orders</h2>
            <UserPreOrdersTab fiatSymbol={fiatSymbol} />
          </TabsContent>

          {/* Auctions tab */}
          <TabsContent value="auctions" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">Active Bids</h2>
              <Link href="/dashboard/auctions" prefetch={false}>
                <Button variant="outline" size="sm" className="border-2">View All <ArrowRight className="ml-2 h-4 w-4" /></Button>
              </Link>
            </div>
            {auctionsLoading ? (
              <Card className="bg-card">
                <CardContent className="p-12 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mx-auto" />
                </CardContent>
              </Card>
            ) : auctions.length === 0 ? (
              <Card className="bg-card">
                <CardContent className="p-12 text-center">
                  <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto flex items-center justify-center">
                    <Gavel className="h-8 w-8 text-muted-foreground" />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-foreground">No active bids</h3>
                  <p className="mt-2 text-muted-foreground">Join auctions to see your active bids here</p>
                  <Button asChild className="mt-6 bg-primary hover:bg-primary/90 text-white">
                    <Link href="/auctions" prefetch={false}>Browse Auctions</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="rounded-lg border border-border overflow-hidden bg-card">
                <div className="grid grid-cols-[2fr_1.5fr_1.2fr_1.5fr_auto] gap-4 px-5 py-3 bg-muted border-b border-border">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Auction</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">End Date</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Current Bid</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</span>
                </div>
                <div className="divide-y divide-border">
                  {auctions.slice(0, 5).map((auction) => (
                    <div
                      key={auction.id}
                      className="grid grid-cols-[2fr_1.5fr_1.2fr_1.5fr_auto] gap-4 px-5 py-4 items-center hover:bg-muted transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-primary truncate">{auction.title}</p>
                        <span className="text-xs text-muted-foreground capitalize">{auction.category} · {auction.condition}</span>
                      </div>
                      <span className="text-sm text-foreground">
                        {new Date(auction.end_time).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" })}
                      </span>
                      <div>
                        <Badge variant="outline" className={`text-xs w-fit ${STATUS_COLORS[auction.status] ?? ""}`}>
                          {auction.status === "active" ? "Live" : auction.status === "upcoming" ? "Upcoming" : "Ended"}
                        </Badge>
                      </div>
                      <span className="text-sm font-semibold text-foreground">
                        {fiatSymbol}{(auction.current_bid || auction.starting_price).toLocaleString("en-PH", { minimumFractionDigits: 2 })}
                      </span>
                      <Button asChild variant="outline" size="sm" className="border-border text-foreground hover:bg-muted gap-1.5">
                        <Link href={`/auctions`}>
                          View <Eye className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>

          {/* Tournaments tab */}
          <TabsContent value="tournaments" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-foreground">Registered Tournaments</h2>
              <Link href="/dashboard/tournaments" prefetch={false}>
                <Button variant="outline" size="sm" className="border-2">View All <ArrowRight className="ml-2 h-4 w-4" /></Button>
              </Link>
            </div>
            {tournamentsLoading ? (
              <Card className="bg-card">
                <CardContent className="p-12 text-center">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground mx-auto" />
                </CardContent>
              </Card>
            ) : tournaments.length === 0 ? (
              <Card className="bg-card">
                <CardContent className="p-12 text-center">
                  <div className="p-4 bg-muted rounded-full w-16 h-16 mx-auto flex items-center justify-center">
                    <Trophy className="h-8 w-8 text-muted-foreground" />
                  </div>
                  <h3 className="mt-6 text-xl font-semibold text-foreground">No tournaments yet</h3>
                  <p className="mt-2 text-muted-foreground">Register for tournaments to see them here</p>
                  <Button asChild className="mt-6 bg-primary hover:bg-primary/90 text-white">
                    <Link href="/tournaments" prefetch={false}>Browse Tournaments</Link>
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <div className="rounded-lg border border-border overflow-hidden bg-card">
                <div className="grid grid-cols-[2fr_1.5fr_1.2fr_1.2fr_auto] gap-4 px-5 py-3 bg-muted border-b border-border">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Tournament</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Date</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Status</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Fee</span>
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</span>
                </div>
                <div className="divide-y divide-border">
                  {tournaments.slice(0, 5).map((t) => (
                    <div
                      key={t.id}
                      className="grid grid-cols-[2fr_1.5fr_1.2fr_1.2fr_auto] gap-4 px-5 py-4 items-center hover:bg-muted transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-primary truncate">{t.name}</p>
                        {t.location && <span className="text-xs text-muted-foreground flex items-center gap-1"><MapPin className="h-3 w-3" />{t.location}</span>}
                      </div>
                      <span className="text-sm text-foreground">
                        {new Date(t.tournament_date).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric" })}
                      </span>
                      <div>
                        <Badge variant="outline" className={`text-xs w-fit capitalize ${STATUS_COLORS[t.status] ?? ""}`}>
                          {t.status}
                        </Badge>
                      </div>
                      <span className="text-sm font-semibold text-foreground">
                        {t.preregistration_fee > 0
                          ? `${fiatSymbol}${t.preregistration_fee.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`
                          : <span className="text-muted-foreground font-normal">Free</span>}
                      </span>
                      <Button asChild variant="outline" size="sm" className="border-border text-foreground hover:bg-muted gap-1.5">
                        <Link href={`/dashboard/tournaments/${t.id}`} prefetch={false}>
                          View <Eye className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </TabsContent>
          {/* Rewards tab */}
          <TabsContent value="rewards" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-foreground">Rewards</h2>
                <p className="text-sm text-muted-foreground mt-0.5">
                  You have <span className="font-bold text-amber-400">{pointsBalance.toLocaleString()} pts</span> — earn 1 pt for every ₱100 spent.
                </p>
              </div>
            </div>
            <UserRewardsTab balance={pointsBalance} onBalanceChange={fetchPoints} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  )
}
