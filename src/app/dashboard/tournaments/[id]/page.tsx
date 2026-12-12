"use client"
import { useEffect, useState, useCallback } from "react"
import { useParams, useRouter } from "next/navigation"
import Link from "next/link"
import {
  ArrowLeft, Loader2, CalendarDays, MapPin, Users, Trophy,
  DollarSign, AlertTriangle, CheckCircle2, XCircle,
} from "lucide-react"
import { useApp } from "@/components/shared/app-provider"
import { tournamentsApi } from "@/lib/api-client"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import type { Tournament } from "@/types"

const STATUS_COLORS: Record<string, string> = {
  active:   "bg-green-500/10 text-green-400 border-green-500/30",
  upcoming: "bg-amber-500/10 text-amber-400 border-amber-500/30",
  ended:    "bg-muted text-muted-foreground border-border",
}

type Registration = { id: string; registered_at: string }

export default function TournamentDetailPage() {
  const { isAuthenticated, fiatSymbol } = useApp()
  const router = useRouter()
  const params = useParams<{ id: string }>()

  const [tournament,   setTournament]   = useState<Tournament | null>(null)
  const [registration, setRegistration] = useState<Registration | null>(null)
  const [loading,      setLoading]      = useState(true)
  const [error,        setError]        = useState<string | null>(null)
  const [cancelling,   setCancelling]   = useState(false)
  const [cancelled,    setCancelled]    = useState(false)
  const [cancelError,  setCancelError]  = useState<string | null>(null)

  const fetchDetail = useCallback(async () => {
    if (!params.id) return
    setLoading(true)
    setError(null)
    try {
      const data = await tournamentsApi.myTournamentDetail(params.id)
      if (data.success) {
        setTournament(data.tournament)
        setRegistration(data.registration)
      } else {
        setError("Tournament registration not found.")
      }
    } catch {
      setError("Failed to load tournament details.")
    } finally {
      setLoading(false)
    }
  }, [params.id])

  useEffect(() => {
    if (!isAuthenticated) router.push("/auth/signin")
  }, [isAuthenticated, router])

  useEffect(() => {
    if (isAuthenticated) fetchDetail()
  }, [isAuthenticated, fetchDetail])

  const handleCancel = async () => {
    if (!tournament || !params.id) return
    setCancelling(true)
    setCancelError(null)
    try {
      const result = await tournamentsApi.cancelRegistration(params.id)
      if (result.success) {
        setCancelled(true)
      } else {
        setCancelError(result.error ?? "Failed to cancel registration.")
      }
    } catch {
      setCancelError("Something went wrong. Please try again.")
    } finally {
      setCancelling(false)
    }
  }

  if (!isAuthenticated) return null

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    )
  }

  if (error || !tournament || !registration) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4">
        <p className="text-muted-foreground">{error ?? "Tournament not found."}</p>
        <Link href="/dashboard/tournaments" className="text-primary text-sm hover:underline">
          ← Back to Tournaments
        </Link>
      </div>
    )
  }

  const tournamentDate = new Date(tournament.tournament_date).toLocaleDateString("en-PH", {
    weekday: "long", month: "long", day: "numeric", year: "numeric",
  })
  const registeredOn = new Date(registration.registered_at).toLocaleDateString("en-PH", {
    month: "long", day: "numeric", year: "numeric",
  })
  const canCancel = tournament.status === "upcoming" && !cancelled
  const spotsLeft = tournament.player_size - tournament.registered_players

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <div className="border-b bg-card">
        <div className="mx-auto max-w-4xl px-4 py-8 lg:px-8">
          <Link
            href="/dashboard/tournaments"
            className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground mb-4"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Tournaments
          </Link>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-2xl font-bold text-foreground">{tournament.name}</h1>
              {tournament.format && (
                <p className="text-muted-foreground mt-1 text-sm">{tournament.format}</p>
              )}
            </div>
            <Badge variant="outline" className={`shrink-0 text-sm capitalize ${STATUS_COLORS[tournament.status] ?? ""}`}>
              {tournament.status}
            </Badge>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-4 py-8 lg:px-8 space-y-6">

        {/* Cancellation success banner */}
        {cancelled && (
          <div className="rounded-lg bg-green-500/10 border border-green-500/30 px-5 py-4 flex items-center gap-3">
            <CheckCircle2 className="h-5 w-5 text-green-400 shrink-0" />
            <div>
              <p className="font-semibold text-green-400 text-sm">Registration cancelled</p>
              <p className="text-green-400 text-xs mt-0.5">Your spot has been released. You can re-register anytime while slots are available.</p>
            </div>
          </div>
        )}

        {/* Cancel error */}
        {cancelError && (
          <div className="rounded-lg bg-destructive/10 border border-destructive/30 px-5 py-4 flex items-center gap-3">
            <XCircle className="h-5 w-5 text-destructive shrink-0" />
            <p className="text-destructive text-sm">{cancelError}</p>
          </div>
        )}

        {/* Summary sentence */}
        <p className="text-sm text-muted-foreground">
          You registered for{" "}
          <span className="font-bold text-foreground">{tournament.name}</span>
          {" "}on{" "}
          <span className="font-semibold text-foreground">{registeredOn}</span>.
          {" "}The tournament is currently{" "}
          <span className="font-semibold text-foreground capitalize">{tournament.status}</span>.
        </p>

        {/* Tournament details card */}
        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="px-6 py-5 border-b border-border flex items-center gap-2">
            <Trophy className="h-5 w-5 text-green-400" />
            <h2 className="text-base font-bold text-foreground">Tournament details</h2>
          </div>

          <div className="divide-y divide-border">
            {/* Date */}
            <div className="grid grid-cols-2 px-6 py-4">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <CalendarDays className="h-3.5 w-3.5" /> Date
              </span>
              <span className="text-sm text-foreground">{tournamentDate}</span>
            </div>

            {/* Location */}
            {tournament.location && (
              <div className="grid grid-cols-2 px-6 py-4">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5" /> Location
                </span>
                <span className="text-sm text-foreground">{tournament.location}</span>
              </div>
            )}

            {/* Format */}
            {tournament.format && (
              <div className="grid grid-cols-2 px-6 py-4">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Format</span>
                <span className="text-sm text-foreground">{tournament.format}</span>
              </div>
            )}

            {/* Players */}
            <div className="grid grid-cols-2 px-6 py-4">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5" /> Players
              </span>
              <span className="text-sm text-foreground">
                {tournament.registered_players} / {tournament.player_size} registered
                {spotsLeft > 0 && (
                  <span className="text-xs text-muted-foreground ml-1">({spotsLeft} spots left)</span>
                )}
              </span>
            </div>

            {/* Registration fee */}
            {tournament.preregistration_fee > 0 && (
              <div className="grid grid-cols-2 px-6 py-4">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <DollarSign className="h-3.5 w-3.5" /> Registration Fee
                </span>
                <span className="text-sm font-semibold text-foreground">
                  {fiatSymbol}{tournament.preregistration_fee.toLocaleString("en-PH", { minimumFractionDigits: 2 })}
                </span>
              </div>
            )}

            {/* Prize pool */}
            {tournament.prize_pool && (
              <div className="grid grid-cols-2 px-6 py-4">
                <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Prize Pool</span>
                <span className="text-sm font-semibold text-green-400">🏆 {tournament.prize_pool}</span>
              </div>
            )}

            {/* Registered on */}
            <div className="grid grid-cols-2 px-6 py-4">
              <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Registered On</span>
              <span className="text-sm text-foreground">{registeredOn}</span>
            </div>
          </div>
        </div>

        {/* Description */}
        {tournament.description && (
          <Card className="bg-card">
            <CardContent className="px-6 py-5">
              <h3 className="text-sm font-bold text-foreground uppercase tracking-wider mb-2">About this Tournament</h3>
              <p className="text-sm text-muted-foreground leading-relaxed whitespace-pre-line">{tournament.description}</p>
            </CardContent>
          </Card>
        )}

        {/* Cancel registration */}
        {canCancel && (
          <Card className="bg-card border-destructive/30">
            <CardContent className="px-6 py-5">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <h3 className="text-sm font-bold text-foreground">Cancel Registration</h3>
                  <p className="text-xs text-muted-foreground mt-0.5 mb-4">
                    You can only cancel while the tournament is still upcoming. This action will free your spot for other players.
                  </p>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={handleCancel}
                    disabled={cancelling}
                    className="gap-1.5"
                  >
                    {cancelling ? (
                      <><Loader2 className="h-3.5 w-3.5 animate-spin" /> Cancelling…</>
                    ) : (
                      <><XCircle className="h-3.5 w-3.5" /> Cancel Registration</>
                    )}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Already cancelled note */}
        {cancelled && (
          <div className="text-center pt-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/tournaments">Browse More Tournaments →</Link>
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
