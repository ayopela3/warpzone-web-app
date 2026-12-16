"use client"

import { useCallback, useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { AlertCircle } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { useApp } from "@/components/shared/app-provider"
import { suggestEmailCorrection } from "@/lib/email"

/** Roles that already have (or are awaiting) selling rights. */
const SELLING_ROLES = new Set(["seller", "admin", "pending-seller"])

type Mode = "loading" | "upgrade" | "signup" | "already-selling"

export default function BecomeSellerPage() {
  const router = useRouter()
  const { signIn } = useApp()

  const [mode, setMode] = useState<Mode>("loading")
  const [accountEmail, setAccountEmail] = useState("")
  const [existingRole, setExistingRole] = useState("")
  const [formData, setFormData] = useState({
    email: "",
    confirmEmail: "",
    password: "",
    confirmPassword: "",
    fullName: "",
    street: "",
    city: "",
    province: "",
    country: "",
    zipCode: "",
    phoneNumber: "",
    businessName: "",
  })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [showSignInLink, setShowSignInLink] = useState(false)

  // Decide upfront whether this is an upgrade or a fresh signup. The profile
  // endpoint is the authority — localStorage can be stale.
  useEffect(() => {
    let cancelled = false

    async function detectAccount() {
      try {
        const response = await fetch("/api/user/profile")
        if (!response.ok) {
          if (!cancelled) setMode("signup")
          return
        }

        const data = await response.json()
        if (cancelled) return

        if (!data.success || !data.profile) {
          setMode("signup")
          return
        }

        const profile = data.profile
        setAccountEmail(profile.email ?? "")
        setExistingRole(profile.role ?? "")

        if (SELLING_ROLES.has(profile.role)) {
          setMode("already-selling")
          return
        }

        // Prefill from the account they already have — the application should
        // never make them retype what we hold.
        setFormData((prev) => ({
          ...prev,
          fullName: profile.full_name || "",
          street: profile.street || "",
          city: profile.city || "",
          province: profile.province || "",
          country: profile.country || "",
          zipCode: profile.zip_code || "",
          phoneNumber: profile.phone_number || "",
          businessName: profile.business_name || "",
        }))
        setMode("upgrade")
      } catch {
        if (!cancelled) setMode("signup")
      }
    }

    detectAccount()
    return () => {
      cancelled = true
    }
  }, [])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const emailSuggestion = mode === "signup" ? suggestEmailCorrection(formData.email) : null

  const applySuggestion = useCallback(() => {
    if (!emailSuggestion) return
    setFormData((prev) => ({
      ...prev,
      email: emailSuggestion,
      confirmEmail: prev.confirmEmail ? emailSuggestion : prev.confirmEmail,
    }))
  }, [emailSuggestion])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    setError("")
    setShowSignInLink(false)

    const isSignup = mode === "signup"

    if (isSignup) {
      if (formData.email.trim().toLowerCase() !== formData.confirmEmail.trim().toLowerCase()) {
        setError("Email addresses do not match")
        return
      }
      if (formData.password !== formData.confirmPassword) {
        setError("Passwords do not match")
        return
      }
      // Mirrors the API, which rejects anything shorter.
      if (formData.password.length < 8) {
        setError("Password must be at least 8 characters")
        return
      }
    }

    setLoading(true)

    try {
      const response = await fetch("/api/auth/become-seller", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Ignored by the API when signed in; sent only on the signup path.
          ...(isSignup ? { email: formData.email, password: formData.password } : {}),
          fullName: formData.fullName,
          street: formData.street,
          city: formData.city,
          province: formData.province,
          country: formData.country,
          zipCode: formData.zipCode,
          phoneNumber: formData.phoneNumber,
          businessName: formData.businessName,
        }),
      })

      const data = await response.json()

      if (data.success) {
        if (isSignup) {
          const signInResult = await signIn(formData.email, formData.password)
          if (!signInResult.success) {
            setError("Account created but sign in failed. Please try signing in.")
            setLoading(false)
            return
          }
        }
        router.push("/auth/seller-pending")
        return
      }

      setError(data.error || "Sign up failed")
      setShowSignInLink(data.code === "ACCOUNT_EXISTS")
    } catch {
      setError("Network error")
    }

    setLoading(false)
  }

  if (mode === "loading") {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="flex min-h-screen items-center justify-center px-4 py-12">
          <p className="text-sm text-muted-foreground">Loading…</p>
        </div>
      </div>
    )
  }

  if (mode === "already-selling") {
    const pending = existingRole === "pending-seller"
    return (
      <div className="min-h-screen bg-background text-foreground">
        <div className="flex min-h-screen items-center justify-center px-4 py-12">
          <Card className="w-full max-w-lg">
            <CardHeader>
              <CardTitle className="text-2xl font-black">
                {pending ? "Application under review" : "You can already sell"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">
                {pending
                  ? "We're reviewing your seller application. You'll get access as soon as an admin approves it."
                  : `${accountEmail} already has selling access — no second account needed.`}
              </p>
              <Button asChild className="w-full">
                <Link href={pending ? "/auth/seller-pending" : "/seller"}>
                  {pending ? "View status" : "Go to seller dashboard"}
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    )
  }

  const isUpgrade = mode === "upgrade"

  return (
    <div className="min-h-screen bg-background text-foreground">
      <div className="flex min-h-screen items-center justify-center px-4 py-12">
        <Card className="w-full max-w-2xl">
          <CardHeader>
            <CardTitle className="text-2xl font-black">Become a Seller</CardTitle>
            <p className="text-sm text-muted-foreground">
              {isUpgrade
                ? "Add your business details — we'll upgrade the account you already have."
                : "Create your seller account to start listing products"}
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                  {error}
                  {showSignInLink && (
                    <>
                      {" "}
                      <Link href="/auth/signin" className="underline">
                        Sign in
                      </Link>
                    </>
                  )}
                  </span>
                </div>
              )}

              {isUpgrade && (
                <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                  <span className="text-muted-foreground">Applying as </span>
                  <span className="font-bold break-all">{accountEmail}</span>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <label htmlFor="fullName" className="text-sm font-bold">
                    Full Name *
                  </label>
                  <Input
                    id="fullName"
                    name="fullName"
                    placeholder="John Doe"
                    autoComplete="name"
                    value={formData.fullName}
                    onChange={handleChange}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <label htmlFor="businessName" className="text-sm font-bold">
                    Business Name *
                  </label>
                  <Input
                    id="businessName"
                    name="businessName"
                    placeholder="Your Shop Name"
                    autoComplete="organization"
                    value={formData.businessName}
                    onChange={handleChange}
                    required
                  />
                </div>
              </div>

              {!isUpgrade && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label htmlFor="email" className="text-sm font-bold">
                      Email *
                    </label>
                    <Input
                      id="email"
                      name="email"
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      aria-describedby={emailSuggestion ? "email-suggestion" : undefined}
                      value={formData.email}
                      onChange={handleChange}
                      required
                    />
                    {emailSuggestion && (
                      <p id="email-suggestion" className="text-sm text-amber-600">
                        Did you mean{" "}
                        <button
                          type="button"
                          onClick={applySuggestion}
                          className="font-bold underline underline-offset-2"
                        >
                          {emailSuggestion}
                        </button>
                        ?
                      </p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="confirmEmail" className="text-sm font-bold">
                      Confirm Email *
                    </label>
                    <Input
                      id="confirmEmail"
                      name="confirmEmail"
                      type="email"
                      placeholder="you@example.com"
                      autoComplete="email"
                      value={formData.confirmEmail}
                      onChange={handleChange}
                      required
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <label htmlFor="phoneNumber" className="text-sm font-bold">
                  Phone Number
                </label>
                <Input
                  id="phoneNumber"
                  name="phoneNumber"
                  type="tel"
                  placeholder="+639123456789"
                  autoComplete="tel"
                  value={formData.phoneNumber}
                  onChange={handleChange}
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold">Address *</label>
                <div className="grid gap-2">
                  <Input
                    name="street"
                    placeholder="Street Address"
                    autoComplete="street-address"
                    value={formData.street}
                    onChange={handleChange}
                    required
                  />
                  <div className="grid gap-2 md:grid-cols-2">
                    <Input
                      name="city"
                      placeholder="City"
                      autoComplete="address-level2"
                      value={formData.city}
                      onChange={handleChange}
                      required
                    />
                    <Input
                      name="province"
                      placeholder="Province/State"
                      autoComplete="address-level1"
                      value={formData.province}
                      onChange={handleChange}
                      required
                    />
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <Input
                      name="country"
                      placeholder="Country"
                      autoComplete="country-name"
                      value={formData.country}
                      onChange={handleChange}
                      required
                    />
                    <Input
                      name="zipCode"
                      placeholder="ZIP Code"
                      autoComplete="postal-code"
                      value={formData.zipCode}
                      onChange={handleChange}
                      required
                    />
                  </div>
                </div>
              </div>

              {!isUpgrade && (
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2">
                    <label htmlFor="password" className="text-sm font-bold">
                      Password *
                    </label>
                    <Input
                      id="password"
                      name="password"
                      type="password"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      minLength={8}
                      value={formData.password}
                      onChange={handleChange}
                      required
                    />
                    <p className="text-xs text-muted-foreground">At least 8 characters.</p>
                  </div>

                  <div className="space-y-2">
                    <label htmlFor="confirmPassword" className="text-sm font-bold">
                      Confirm Password *
                    </label>
                    <Input
                      id="confirmPassword"
                      name="confirmPassword"
                      type="password"
                      placeholder="••••••••"
                      autoComplete="new-password"
                      minLength={8}
                      value={formData.confirmPassword}
                      onChange={handleChange}
                      required
                    />
                  </div>
                </div>
              )}

              <Button type="submit" className="w-full" disabled={loading}>
                {loading
                  ? isUpgrade
                    ? "Submitting application..."
                    : "Creating account..."
                  : isUpgrade
                    ? "Apply to sell"
                    : "Create Seller Account"}
              </Button>

              {!isUpgrade && (
                <p className="text-center text-sm text-muted-foreground">
                  Already have an account?{" "}
                  <Link href="/auth/signin" className="font-bold text-foreground underline">
                    Sign in
                  </Link>{" "}
                  — we&apos;ll upgrade it instead of making a second one.
                </p>
              )}
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
