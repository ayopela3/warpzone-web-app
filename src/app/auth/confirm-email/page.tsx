"use client"

import { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AlertCircle, MailCheck } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { useApp } from "@/components/shared/app-provider"
import { accountRecoveryApi } from "@/lib/api-client"

/**
 * Landing page for an email-change link.
 *
 * It waits for a click instead of confirming on load: mail providers and
 * link scanners open URLs in incoming mail, and a page that redeemed the
 * token on load would let a scanner spend it before the person ever saw it.
 */
function ConfirmEmailForm() {
  const searchParams = useSearchParams()
  const { isAuthenticated } = useApp()

  const [token] = useState(() => searchParams.get("token") ?? "")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(
    token ? "" : "This confirmation link is incomplete. Request a new one from your account settings.",
  )
  const [confirmedEmail, setConfirmedEmail] = useState("")

  // The token is a credential: keep it out of history and Referer headers.
  useEffect(() => {
    if (searchParams.has("token")) window.history.replaceState(null, "", "/auth/confirm-email")
  }, [searchParams])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError("")

    try {
      const result = await accountRecoveryApi.confirmEmailChange(token)
      if (result.success) {
        setConfirmedEmail(result.email ?? "")
      } else {
        setError(
          result.retryAfter
            ? `Too many attempts. Try again in ${result.retryAfter} second${result.retryAfter === 1 ? "" : "s"}.`
            : result.error || "Couldn't confirm the new address",
        )
      }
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
            <CardTitle className="text-2xl font-black">Confirm your new email</CardTitle>
          </CardHeader>
          <CardContent>
            {confirmedEmail ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground"
                >
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Done. You&apos;ll sign in with <span className="font-bold">{confirmedEmail}</span> from now on.
                  </span>
                </div>
                <p className="text-center text-sm text-muted-foreground">
                  <Link
                    href={isAuthenticated ? "/dashboard/settings" : "/auth/signin"}
                    prefetch={false}
                    className="font-bold text-foreground underline"
                  >
                    {isAuthenticated ? "Back to account settings" : "Sign in"}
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

                <p className="text-sm text-muted-foreground">
                  Confirm to move your Warpzone account to this address. You&apos;ll use it to sign in from now on.
                </p>

                <Button type="submit" className="w-full" disabled={loading || !token} autoFocus>
                  {loading ? "Confirming..." : "Confirm new email"}
                </Button>

                <p className="text-center text-sm text-muted-foreground">
                  Didn&apos;t ask for this? Close this page and nothing changes.
                </p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default function ConfirmEmailPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <ConfirmEmailForm />
    </Suspense>
  )
}
