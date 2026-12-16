"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AlertCircle, Eye, EyeOff } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useApp } from "@/components/shared/app-provider"
import { accountRecoveryApi } from "@/lib/api-client"
import { safeNextPath } from "@/lib/safe-redirect"

const MIN_PASSWORD = 8

function ResetPasswordForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { refreshSession } = useApp()

  // Read once. The token is a credential, so it is taken out of the address
  // bar straight away — it should not sit in history or leave in a Referer.
  const [token] = useState(() => searchParams.get("token") ?? "")
  const next = safeNextPath(searchParams.get("next"))

  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(
    token ? "" : "This reset link is incomplete. Request a new one below.",
  )
  const [suspended, setSuspended] = useState(false)

  useEffect(() => {
    if (!searchParams.has("token")) return
    const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`
    window.history.replaceState(null, "", `/auth/reset-password${query}`)
  }, [searchParams, next])

  const forgotHref = next === "/" ? "/auth/forgot-password" : `/auth/forgot-password?next=${encodeURIComponent(next)}`

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError("")

    if (password.length < MIN_PASSWORD) {
      setError(`Password must be at least ${MIN_PASSWORD} characters.`)
      return
    }
    if (password !== confirm) {
      setError("The two passwords don't match.")
      return
    }

    setLoading(true)
    try {
      const result = await accountRecoveryApi.confirmPasswordReset(token, password)

      if (result.success) {
        if (result.signedIn === false) {
          setSuspended(true)
          setLoading(false)
          return
        }
        // The server set the new session cookie; let the app pick it up.
        await refreshSession()
        if (result.profileComplete === false) {
          const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`
          router.push(`/auth/complete-profile${query}`)
        } else {
          router.push(next)
        }
        return
      }

      setError(
        result.retryAfter
          ? `Too many attempts. Try again in ${result.retryAfter} second${result.retryAfter === 1 ? "" : "s"}.`
          : result.error || "Couldn't reset your password",
      )
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.")
    }
    setLoading(false)
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen items-center justify-center px-4 py-12">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-2xl font-black">Choose a new password</CardTitle>
          </CardHeader>
          <CardContent>
            {suspended ? (
              <div className="space-y-4">
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Your password was changed, but this account is suspended, so you can&apos;t sign in yet.</span>
                </div>
                <p className="text-center text-sm text-muted-foreground">
                  <Link href="/" prefetch={false} className="font-bold text-foreground underline">
                    Back to the shop
                  </Link>
                </p>
              </div>
            ) : (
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

                <div className="space-y-2">
                  <label htmlFor="password" className="text-sm font-bold">
                    New password
                  </label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="new-password"
                      autoFocus
                      placeholder={`At least ${MIN_PASSWORD} characters`}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      minLength={MIN_PASSWORD}
                      disabled={!token}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label htmlFor="confirm-password" className="text-sm font-bold">
                    Confirm new password
                  </label>
                  <Input
                    id="confirm-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Type it again"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                    required
                    disabled={!token}
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading || !token}>
                  {loading ? "Saving..." : "Set new password"}
                </Button>

                <p className="text-center text-xs text-muted-foreground">
                  This signs you out on every other device.
                </p>

                <p className="text-center text-sm text-muted-foreground">
                  Link expired?{" "}
                  <Link href={forgotHref} prefetch={false} className="font-bold text-foreground underline">
                    Send a new one
                  </Link>
                </p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <ResetPasswordForm />
    </Suspense>
  )
}
