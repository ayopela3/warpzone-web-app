"use client"

import { Suspense, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { AlertCircle, MailCheck } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { accountRecoveryApi } from "@/lib/api-client"
import { safeNextPath } from "@/lib/safe-redirect"

const SUPPORT_EMAIL = "warpzone_ph@proton.me"

function ForgotPasswordForm() {
  const searchParams = useSearchParams()
  const [email, setEmail] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [sent, setSent] = useState("")

  // Carried through the emailed link, so a reset mid-checkout ends up back in
  // checkout. Validated here and again by the API.
  const next = safeNextPath(searchParams.get("next"))
  const signInHref = next === "/" ? "/auth/signin" : `/auth/signin?next=${encodeURIComponent(next)}`

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setLoading(true)
    setError("")

    try {
      const result = await accountRecoveryApi.requestPasswordReset(email, next === "/" ? undefined : next)
      if (result.success) {
        setSent(result.message ?? "If an account exists for that address, we've sent a reset link.")
      } else {
        setError(
          result.retryAfter
            ? `Too many attempts. Try again in ${result.retryAfter} second${result.retryAfter === 1 ? "" : "s"}.`
            : result.error || "Couldn't send a reset link",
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
            <CardTitle className="text-2xl font-black">Reset your password</CardTitle>
          </CardHeader>
          <CardContent>
            {sent ? (
              <div className="space-y-4">
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3 text-sm text-foreground"
                >
                  <MailCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{sent}</span>
                </div>
                <p className="text-sm text-muted-foreground">
                  Nothing arrived after a few minutes? Check spam, or{" "}
                  <button
                    type="button"
                    onClick={() => setSent("")}
                    className="font-bold text-foreground underline"
                  >
                    try again
                  </button>
                  .
                </p>
                <p className="text-center text-sm text-muted-foreground">
                  <Link href={signInHref} prefetch={false} className="font-bold text-foreground underline">
                    Back to sign in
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
                  Enter the email you sign in with and we&apos;ll send you a link to choose a new password.
                </p>

                <div className="space-y-2">
                  <label htmlFor="email" className="text-sm font-bold">
                    Email
                  </label>
                  <Input
                    id="email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    autoFocus
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                  />
                </div>

                <Button type="submit" className="w-full" disabled={loading || !email.trim()}>
                  {loading ? "Sending..." : "Send reset link"}
                </Button>

                <p className="text-center text-sm text-muted-foreground">
                  Remembered it?{" "}
                  <Link href={signInHref} prefetch={false} className="font-bold text-foreground underline">
                    Sign in
                  </Link>
                </p>

                <p className="text-center text-xs text-muted-foreground">
                  No longer have access to that inbox?{" "}
                  <a href={`mailto:${SUPPORT_EMAIL}`} className="underline hover:text-foreground">
                    Email us
                  </a>
                  .
                </p>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <ForgotPasswordForm />
    </Suspense>
  )
}
