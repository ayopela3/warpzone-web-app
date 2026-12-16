"use client"

import { Suspense, useState, useEffect } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useApp } from "@/components/shared/app-provider"
import { safeNextPath } from "@/lib/safe-redirect"
import { AlertCircle } from "lucide-react"

const PH_PROVINCES: Record<string, string[]> = {
  "Metro Manila": ["Caloocan", "Las Piñas", "Makati", "Malabon", "Mandaluyong", "Manila", "Marikina", "Muntinlupa", "Navotas", "Parañaque", "Pasay", "Pasig", "Pateros", "Quezon City", "San Juan", "Taguig", "Valenzuela"],
  "Cebu": ["Cebu City", "Lapu-Lapu", "Mandaue", "Talisay", "Danao", "Naga", "Carcar", "Minglanilla", "Consolacion", "Liloan"],
  "Davao del Sur": ["Davao City", "Digos", "Magsaysay", "Malalag", "Matanao", "Padada", "Santa Cruz", "Sulop"],
  "Laguna": ["Calamba", "San Pedro", "Santa Rosa", "Biñan", "Cabuyao", "Los Baños", "Bay", "Calauan", "Bay", "Alaminos"],
  "Cavite": ["Bacoor", "Imus", "Dasmariñas", "General Trias", "Trece Martires", "Tagaytay", "Carmona", "Silang", "Kawit"],
  "Rizal": ["Antipolo", "Cainta", "Taytay", "Angono", "Binangonan", "Rodriguez", "San Mateo", "Teresa"],
  "Bulacan": ["Malolos", "Meycauayan", "San Jose del Monte", "Santa Maria", "Baliuag", "Plaridel", "Pulilan", "Obando"],
  "Pampanga": ["Angeles", "San Fernando", "Mabalacat", "Apalit", "Arayat", "Mexico", "Guagua", "Floridablanca"],
  "Batangas": ["Batangas City", "Lipa", "Tanauan", "Santo Tomas", "Nasugbu", "Calaca", "Bauan", "Lemery"],
  "Iloilo": ["Iloilo City", "Passi", "Oton", "Pototan", "Dumangas", "Santa Barbara", "Cabatuan", "Pavia"],
}

function CompleteProfileForm() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { isAuthenticated, authResolved } = useApp()

  // Carried from sign-in, so finishing the profile returns you to whatever
  // you were in the middle of rather than dumping you on the homepage.
  const next = safeNextPath(searchParams.get("next"))

  const [firstName, setFirstName]     = useState("")
  const [lastName, setLastName]       = useState("")
  const [phone, setPhone]             = useState("")
  const [street, setStreet]           = useState("")
  const [city, setCity]               = useState("")
  const [province, setProvince]       = useState("")
  const [country, setCountry]         = useState("Philippines")
  const [zipCode, setZipCode]         = useState("")
  const [loading, setLoading]         = useState(false)
  const [error, setError]             = useState("")

  /** Redirect unauthenticated visitors away */
  useEffect(() => {
    // Wait for the session answer: redirecting on the optimistic first paint
    // would bounce a signed-in user who arrived with a cold cache.
    if (authResolved && !isAuthenticated) router.replace("/auth/signin")
  }, [authResolved, isAuthenticated, router])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")

    if (!firstName.trim() || !lastName.trim()) {
      setError("First and last name are required.")
      return
    }

    setLoading(true)

    try {
      const res = await fetch("/api/user/profile", {
        method: "PUT",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          full_name: `${firstName.trim()} ${lastName.trim()}`,
          phone_number: phone.trim() || null,
          street: street.trim(),
          city: city.trim(),
          province: province.trim(),
          country: country.trim(),
          zip_code: zipCode.trim(),
        }),
      })

      const data = await res.json()

      if (data.success) {
        router.replace(next)
      } else {
        setError(data.error || "Failed to save profile. Please try again.")
      }
    } catch {
      setError("Network error. Please try again.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-12 text-foreground">
      <Card className="w-full max-w-lg">
        <CardHeader className="space-y-1 pb-4">
          <p className="label-meta text-foreground">Almost there</p>
          <CardTitle className="text-2xl font-black">Complete your profile</CardTitle>
          <p className="text-sm text-muted-foreground">
            Tell us a bit about yourself so we can personalise your experience.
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
                <span>{error}</span>
              </div>
            )}

            {/* First + Last name */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="firstName" className="text-sm font-bold">
                  First name <span className="text-red-500">*</span>
                </label>
                <Input
                  id="firstName"
                  placeholder="Juan"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="lastName" className="text-sm font-bold">
                  Last name <span className="text-red-500">*</span>
                </label>
                <Input
                  id="lastName"
                  placeholder="Dela Cruz"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                />
              </div>
            </div>

            {/* Phone */}
            <div className="space-y-1.5">
              <label htmlFor="phone" className="text-sm font-bold">
                Phone number
              </label>
              <Input
                id="phone"
                type="tel"
                placeholder="+63 9XX XXX XXXX"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <hr className="border-border" />
            <p className="label-meta text-muted-foreground">Shipping address</p>

            {/* Street */}
            <div className="space-y-1.5">
              <label htmlFor="street" className="text-sm font-bold">Street address</label>
              <Input
                id="street"
                placeholder="123 Rizal St, Barangay Uno"
                value={street}
                onChange={(e) => setStreet(e.target.value)}
              />
            </div>

            {/* Province + City dropdowns */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="province" className="text-sm font-bold">Province</label>
                <Select value={province} onValueChange={(val) => { setProvince(val); setCity("") }}>
                  <SelectTrigger id="province">
                    <SelectValue placeholder="Select province" />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.keys(PH_PROVINCES).map((p) => (
                      <SelectItem key={p} value={p}>{p}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label htmlFor="city" className="text-sm font-bold">City / Municipality</label>
                <Select value={city} onValueChange={setCity} disabled={!province}>
                  <SelectTrigger id="city">
                    <SelectValue placeholder={province ? "Select city" : "Choose province first"} />
                  </SelectTrigger>
                  <SelectContent>
                    {province && PH_PROVINCES[province]?.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Country + ZIP */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="country" className="text-sm font-bold">Country</label>
                <Input
                  id="country"
                  placeholder="Philippines"
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="zipCode" className="text-sm font-bold">ZIP code</label>
                <Input
                  id="zipCode"
                  placeholder="1100"
                  value={zipCode}
                  onChange={(e) => setZipCode(e.target.value)}
                />
              </div>
            </div>

            <Button type="submit" className="w-full mt-2" disabled={loading}>
              {loading ? "Saving..." : "Save and continue →"}
            </Button>

            <button
              type="button"
              onClick={() => router.replace("/")}
              className="w-full text-center text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Skip for now
            </button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}

export default function CompleteProfilePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <CompleteProfileForm />
    </Suspense>
  )
}
