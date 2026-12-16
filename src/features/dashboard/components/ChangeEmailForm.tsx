"use client"

import { useState } from "react"
import { AlertCircle, MailCheck } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { accountRecoveryApi } from "@/lib/api-client"

/**
 * "Change email" inside Account Info on the settings page.
 *
 * Asks for the current password, then mails a confirmation link to the new
 * address. Nothing changes until that link is opened, so a typo here costs
 * nothing — the old address keeps working.
 */
export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const [open, setOpen] = useState(false)
  const [newEmail, setNewEmail] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [sent, setSent] = useState("")

  const reset = () => {
    setNewEmail("")
    setPassword("")
    setError("")
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError("")

    if (newEmail.trim().toLowerCase() === currentEmail.trim().toLowerCase()) {
      setError("That's already your email address.")
      return
    }

    setLoading(true)
    try {
      const result = await accountRecoveryApi.requestEmailChange(newEmail, password)
      if (result.success) {
        setSent(result.message ?? "Check the new address for a confirmation link.")
        reset()
        setOpen(false)
      } else {
        setError(
          result.retryAfter
            ? `Too many attempts. Try again in ${result.retryAfter} second${result.retryAfter === 1 ? "" : "s"}.`
            : result.error || "Couldn't start the email change",
        )
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    }
    setLoading(false)
  }

  if (!open) {
    return (
      <div className="space-y-3">
        {sent && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground"
          >
            <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{sent}</span>
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            setSent("")
            setOpen(true)
          }}
        >
          Change email
        </Button>
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-1">
        <Label htmlFor="new_email">New email address</Label>
        <Input
          id="new_email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          placeholder="you@example.com"
          value={newEmail}
          onChange={(e) => setNewEmail(e.target.value)}
          required
        />
      </div>

      <div className="space-y-1">
        <Label htmlFor="email_change_password">Current password</Label>
        <Input
          id="email_change_password"
          type="password"
          autoComplete="current-password"
          placeholder="To confirm it's you"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
      </div>

      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={loading || !newEmail.trim() || !password}>
          {loading ? "Sending..." : "Send confirmation link"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            reset()
            setOpen(false)
          }}
          disabled={loading}
        >
          Cancel
        </Button>
      </div>
    </form>
  )
}
