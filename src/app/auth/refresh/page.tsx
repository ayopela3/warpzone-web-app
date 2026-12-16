"use client"

import { Suspense, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Loader2 } from "lucide-react"
import { useApp } from "@/components/shared/app-provider"
import { safeNextPath } from "@/lib/safe-redirect"

/**
 * Silent role refresh.
 *
 * The Edge middleware sends a request here when the browser holds a session
 * but no usable `wz_role` cookie — because the role changed, or the cookie
 * was signed under a different secret. Asking `/api/auth/session` re-issues
 * the cookie from the database, and the user carries on to where they were
 * going. Without this hop, rotating the signing secret would sign everybody
 * out, and a newly approved seller could not reach their dashboard until
 * they signed out and back in.
 */
function RefreshInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { refreshSession } = useApp()

  useEffect(() => {
    const next = safeNextPath(searchParams.get("next"))

    let cancelled = false
    void (async () => {
      const result = await refreshSession({ hop: true })
      if (cancelled) return

      if (result.authenticated) {
        router.replace(next)
      } else {
        router.replace(`/auth/signin?next=${encodeURIComponent(next)}`)
      }
    })()

    return () => {
      cancelled = true
    }
  }, [refreshSession, router, searchParams])

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <p role="status">Checking your session…</p>
      </div>
    </div>
  )
}

export default function RefreshSessionPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-foreground">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        </div>
      }
    >
      <RefreshInner />
    </Suspense>
  )
}
