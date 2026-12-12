"use client"

import { useState, useEffect, useCallback } from "react"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog"
import {
  Users,
  Loader2,
  ShieldOff,
  ShieldCheck,
  Search,
  Store,
  Plus,
  Minus,
  Star,
} from "lucide-react"
import { toast } from "sonner"
import { adminApi } from "@/lib/api-client"
import type { AdminUser } from "@/types"

const ROLE_COLORS: Record<string, string> = {
  admin: "bg-purple-500/10 text-purple-400 border-purple-500/30",
  seller: "bg-blue-500/10 text-blue-400 border-blue-500/30",
  "regular-user": "bg-muted text-muted-foreground border-border",
}

const ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  seller: "Seller",
  "regular-user": "User",
}

export function UsersTab() {
  const [users, setUsers] = useState<AdminUser[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState("")
  const [actionUser, setActionUser] = useState<AdminUser | null>(null)
  const [banReason, setBanReason] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [pointsUser, setPointsUser] = useState<AdminUser | null>(null)
  const [pointsAmount, setPointsAmount] = useState("")
  const [pointsNote, setPointsNote] = useState("")
  const [pointsSubmitting, setPointsSubmitting] = useState(false)
  const [userPoints, setUserPoints] = useState<Record<string, number>>({})

  const fetchUsers = useCallback(async () => {
    setLoading(true)
    try {
      const data = await adminApi.listUsers()
      if (data.success) {
        setUsers(data.users)
        // Fetch points for all users
        await Promise.all(
          data.users.map((user) => fetchUserPoints(user.user_id))
        )
      }
    } catch {
      toast.error("Failed to load users")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchUsers()
  }, [fetchUsers])

  const filtered = users.filter((u) => {
    const q = search.toLowerCase()
    return (
      u.email.toLowerCase().includes(q) ||
      (u.full_name ?? "").toLowerCase().includes(q) ||
      (u.business_name ?? "").toLowerCase().includes(q)
    )
  })

  const openBanDialog = (user: AdminUser) => {
    setBanReason("")
    setActionUser(user)
  }

  const handleBan = async () => {
    if (!actionUser) return
    setSubmitting(true)
    try {
      const result = await adminApi.banUser(
        actionUser.user_id,
        banReason.trim() || undefined,
      )
      if (!result.success) throw new Error(result.error)
      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === actionUser.user_id
            ? { ...u, is_banned: 1, ban_reason: banReason.trim() || null }
            : u,
        ),
      )
      toast.success(
        `${actionUser.full_name ?? actionUser.email} has been banned`,
      )
      setActionUser(null)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to ban user")
    } finally {
      setSubmitting(false)
    }
  }

  const handleUnban = async (user: AdminUser) => {
    try {
      const result = await adminApi.unbanUser(user.user_id)
      if (!result.success) throw new Error(result.error)
      setUsers((prev) =>
        prev.map((u) =>
          u.user_id === user.user_id
            ? { ...u, is_banned: 0, ban_reason: null }
            : u,
        ),
      )
      toast.success(`${user.full_name ?? user.email} has been unbanned`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to unban user")
    }
  }

  const fetchUserPoints = async (userId: string) => {
    try {
      const response = await fetch(`/api/admin/users/${userId}/points`, {
        headers: { Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}` },
      })
      if (response.ok) {
        const data = await response.json()
        if (data.success) {
          setUserPoints((prev) => ({ ...prev, [userId]: data.balance }))
        }
      }
    } catch (error) {
      console.error("Failed to fetch user points:", error)
    }
  }

  const openPointsDialog = (user: AdminUser) => {
    setPointsAmount("")
    setPointsNote("")
    setPointsUser(user)
    // Fetch current points if not already cached
    if (!userPoints[user.user_id]) {
      fetchUserPoints(user.user_id)
    }
  }

  const handlePointsAdjust = async () => {
    if (!pointsUser || !pointsAmount) return
    
    const points = parseInt(pointsAmount, 10)
    if (isNaN(points) || points === 0) {
      toast.error("Please enter a valid point amount")
      return
    }

    setPointsSubmitting(true)
    try {
      const response = await fetch(`/api/admin/users/${pointsUser.user_id}/points`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
        },
        body: JSON.stringify({
          points,
          note: pointsNote.trim() || undefined,
        }),
      })
      
      const data = await response.json()
      if (!data.success) throw new Error(data.error)
      
      setUserPoints((prev) => ({ ...prev, [pointsUser.user_id]: data.newBalance }))
      toast.success(`Points ${points > 0 ? "awarded" : "deducted"} successfully`)
      setPointsUser(null)
      setPointsAmount("")
      setPointsNote("")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to adjust points")
    } finally {
      setPointsSubmitting(false)
    }
  }

  const bannedCount = users.filter((u) => u.is_banned === 1).length
  const sellerCount = users.filter((u) => u.role === "seller").length

  return (
    <div className='space-y-5'>
      {/* Header + stats */}
      <div className='flex items-center justify-between flex-wrap gap-3'>
        <div>
          <h2 className='text-xl font-bold text-foreground'>User Management</h2>
          <p className='text-sm text-muted-foreground mt-0.5'>
            {users.length} total · {sellerCount} sellers · {bannedCount} banned
          </p>
        </div>
      </div>

      {/* Search */}
      <div className='relative max-w-sm'>
        <Search className='absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground' />
        <Input
          placeholder='Search by name, email…'
          className='pl-9'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className='py-16 flex justify-center'>
          <Loader2 className='h-8 w-8 animate-spin text-primary' />
        </div>
      ) : filtered.length === 0 ? (
        <div className='rounded-lg border border-border bg-card py-16 text-center shadow-sm'>
          <Users className='h-10 w-10 text-muted-foreground mx-auto mb-3' />
          <p className='text-sm text-muted-foreground'>No users found</p>
        </div>
      ) : (
        <div className='rounded-lg border border-border overflow-hidden bg-card'>
          {/* Header */}
          <div className='grid grid-cols-[auto_1.5fr_1.5fr_0.7fr_0.6fr_auto] gap-4 px-5 py-3 bg-muted border-b border-border'>
            <span className='w-9' />
            <span className='text-xs font-semibold text-muted-foreground uppercase tracking-wider'>User</span>
            <span className='text-xs font-semibold text-muted-foreground uppercase tracking-wider'>Email</span>
            <span className='text-xs font-semibold text-muted-foreground uppercase tracking-wider'>Role</span>
            <span className='text-xs font-semibold text-muted-foreground uppercase tracking-wider'>Points</span>
            <span className='text-xs font-semibold text-muted-foreground uppercase tracking-wider'>Actions</span>
          </div>

          <div className='divide-y divide-border'>
            {filtered.map((user) => {
              const initials = (user.full_name ?? user.email)
                .split(" ")
                .map((w) => w[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()
              const isBanned = user.is_banned === 1
              const isAdmin = user.role === "admin"

              return (
                <div
                  key={user.user_id}
                  className={`grid grid-cols-[auto_1.5fr_1.5fr_0.7fr_0.6fr_auto] gap-4 px-5 py-3.5 items-center hover:bg-muted transition-colors ${isBanned ? "bg-destructive/10/40" : ""}`}
                >
                  {/* Avatar */}
                  <div
                    className={`h-9 w-9 rounded-full flex items-center justify-center shrink-0 font-bold text-sm ${
                      isBanned
                        ? "bg-destructive/10 text-destructive border border-destructive/30"
                        : "bg-primary/10 text-primary border border-primary/20"
                    }`}
                  >
                    {initials}
                  </div>

                  {/* Name + joined */}
                  <div className='min-w-0'>
                    <div className='flex items-center gap-1.5 flex-wrap'>
                      <p className='text-sm font-semibold text-foreground truncate'>{user.full_name ?? "—"}</p>
                      {isBanned && (
                        <Badge variant='outline' className='text-[10px] bg-destructive/10 text-destructive border-destructive/30'>Banned</Badge>
                      )}
                    </div>
                    {user.business_name && (
                      <p className='text-xs text-muted-foreground truncate'>{user.business_name}</p>
                    )}
                    <p className='text-[11px] text-muted-foreground'>
                      Joined {new Date(user.created_at).toLocaleDateString()}
                    </p>
                    {isBanned && user.ban_reason && (
                      <p className='text-xs text-destructive truncate'>Reason: {user.ban_reason}</p>
                    )}
                  </div>

                  {/* Email */}
                  <p className='text-sm text-muted-foreground truncate'>{user.email}</p>

                  {/* Role badge */}
                  <Badge
                    variant='outline'
                    className={`text-xs w-fit capitalize ${ROLE_COLORS[user.role ?? "regular-user"]}`}
                  >
                    {user.role === "seller" && <Store className='h-3 w-3 mr-1' />}
                    {ROLE_LABELS[user.role ?? "regular-user"]}
                  </Badge>

                  {/* Points */}
                  <div className='flex items-center gap-1'>
                    <Star className='h-3.5 w-3.5 text-amber-400 fill-amber-500' />
                    <span className='text-sm font-medium text-amber-400'>{userPoints[user.user_id] ?? 0}</span>
                  </div>

                  {/* Actions */}
                  <div className='flex items-center gap-1.5 shrink-0'>
                    {!isAdmin && (
                      <Button
                        size='sm'
                        variant='outline'
                        className='h-8 text-xs border-amber-500/30 text-amber-400 hover:bg-amber-500/10 gap-1'
                        onClick={() => openPointsDialog(user)}
                      >
                        <Star className='h-3 w-3' />
                        Points
                      </Button>
                    )}
                    {!isAdmin && (
                      isBanned ? (
                        <Button
                          size='sm'
                          variant='outline'
                          className='h-8 text-xs border-green-500/30 text-green-400 hover:bg-green-500/10 gap-1'
                          onClick={() => handleUnban(user)}
                        >
                          <ShieldCheck className='h-3 w-3' />
                          Unban
                        </Button>
                      ) : (
                        <Button
                          size='sm'
                          variant='outline'
                          className='h-8 text-xs border-destructive/30 text-destructive hover:bg-destructive/10 gap-1'
                          onClick={() => openBanDialog(user)}
                        >
                          <ShieldOff className='h-3 w-3' />
                          Ban
                        </Button>
                      )
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Ban confirmation dialog */}
      <Dialog
        open={!!actionUser}
        onOpenChange={(open) => {
          if (!open) setActionUser(null)
        }}
      >
        <DialogContent className='sm:max-w-md'>
          <DialogHeader>
            <DialogTitle className='flex items-center gap-2 text-destructive'>
              <ShieldOff className='h-5 w-5' />
              Ban User
            </DialogTitle>
          </DialogHeader>
          <div className='space-y-4 py-2'>
            <p className='text-sm text-muted-foreground'>
              Banning{" "}
              <strong>{actionUser?.full_name ?? actionUser?.email}</strong> will
              immediately invalidate all their sessions and prevent them from
              signing in.
            </p>
            <div className='space-y-1.5'>
              <Label htmlFor='ban-reason'>
                Reason <span className='text-muted-foreground'>(optional)</span>
              </Label>
              <Input
                id='ban-reason'
                placeholder='e.g. Violation of terms of service'
                value={banReason}
                onChange={(e) => setBanReason(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter className='gap-2'>
            <Button
              variant='outline'
              onClick={() => setActionUser(null)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              className='bg-destructive hover:bg-destructive/90 text-white'
              onClick={handleBan}
              disabled={submitting}
            >
              {submitting ? (
                <Loader2 className='h-4 w-4 animate-spin' />
              ) : (
                "Confirm Ban"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Points adjustment dialog */}
      <Dialog
        open={!!pointsUser}
        onOpenChange={(open) => {
          if (!open) setPointsUser(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-400">
              <Star className="h-5 w-5" />
              Adjust Points
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3">
              <p className="text-sm font-medium text-amber-400">
                {pointsUser?.full_name ?? pointsUser?.email}
              </p>
              <p className="text-xs text-amber-400 mt-0.5">
                Current balance: <span className="font-bold">{userPoints[pointsUser?.user_id ?? ""] ?? 0} pts</span>
              </p>
            </div>
            
            <div className="space-y-2">
              <Label htmlFor="points-amount">
                Points Adjustment <span className="text-muted-foreground">(positive = award, negative = deduct)</span>
              </Label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPointsAmount("-100")}
                  className="shrink-0"
                >
                  <Minus className="h-3 w-3" />
                  100
                </Button>
                <Input
                  id="points-amount"
                  type="number"
                  placeholder="Enter amount"
                  value={pointsAmount}
                  onChange={(e) => setPointsAmount(e.target.value)}
                  className="text-center"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPointsAmount("100")}
                  className="shrink-0"
                >
                  <Plus className="h-3 w-3" />
                  100
                </Button>
              </div>
            </div>
            
            <div className="space-y-1.5">
              <Label htmlFor="points-note">
                Note <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="points-note"
                placeholder="e.g. Bonus for tournament participation"
                value={pointsNote}
                onChange={(e) => setPointsNote(e.target.value)}
              />
            </div>
            
            {pointsAmount && !isNaN(parseInt(pointsAmount, 10)) && parseInt(pointsAmount, 10) !== 0 && (
              <div className="bg-muted border border-border rounded-lg p-3">
                <p className="text-sm text-muted-foreground">
                  New balance will be: 
                  <span className="font-bold text-foreground ml-1">
                    {(userPoints[pointsUser?.user_id ?? ""] ?? 0) + parseInt(pointsAmount, 10)} pts
                  </span>
                </p>
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button
              variant="outline"
              onClick={() => setPointsUser(null)}
              disabled={pointsSubmitting}
            >
              Cancel
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white"
              onClick={handlePointsAdjust}
              disabled={pointsSubmitting || !pointsAmount || isNaN(parseInt(pointsAmount, 10)) || parseInt(pointsAmount, 10) === 0}
            >
              {pointsSubmitting ? (
                <><Loader2 className="h-4 w-4 animate-spin mr-2" />Processing...</>
              ) : (
                <>Confirm Adjustment</>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
