"use client"

import { useEffect, useState } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Loader2, CheckCircle2, Info, QrCode, Upload, Trash2 } from "lucide-react"
import { settingsApi } from "@/lib/api-client"

type Props = {
  fiatSymbol: string
  onSaved: (symbol: string) => void
}

export function SettingsTab({ fiatSymbol, onSaved }: Props) {
  const [value, setValue] = useState(fiatSymbol)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState("")
  const [saved, setSaved] = useState(false)

  // Platform payment QR state
  const [platformQrUrl, setPlatformQrUrl]   = useState<string | null>(null)
  const [qrUploading, setQrUploading]       = useState(false)
  const [qrSaving, setQrSaving]             = useState(false)
  const [qrSaved, setQrSaved]               = useState(false)
  const [qrError, setQrError]               = useState("")

  // Fee rate state — stored as percentage strings for UX (e.g. "10" = 10%)
  const [auctionFeeInput, setAuctionFeeInput]     = useState("")
  const [preOrderFeeInput, setPreOrderFeeInput]   = useState("")
  const [salesFeeInput, setSalesFeeInput]         = useState("")
  const [creditLimitInput, setCreditLimitInput]   = useState("")
  const [overdueDaysInput, setOverdueDaysInput]   = useState("")
  const [feeLoading, setFeeLoading]               = useState(true)
  const [feeSaving, setFeeSaving]                 = useState(false)
  const [feeError, setFeeError]                   = useState("")
  const [feeSaved, setFeeSaved]                   = useState(false)

  // Points earn rate state
  const [pointsRateInput, setPointsRateInput]   = useState("")
  const [pointsLoading, setPointsLoading]       = useState(true)
  const [pointsSaving, setPointsSaving]         = useState(false)
  const [pointsError, setPointsError]           = useState("")
  const [pointsSaved, setPointsSaved]           = useState(false)

  useEffect(() => { setValue(fiatSymbol) }, [fiatSymbol])

  useEffect(() => {
    fetch("/api/settings/payment-qr")
      .then((r) => r.json())
      .then((d: { success: boolean; payment_qr_url?: string | null }) => {
        if (d.success) setPlatformQrUrl(d.payment_qr_url ?? null)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    fetch("/api/settings/fees")
      .then((r) => r.json())
      .then((d: {
        success: boolean
        auctionFeeRate?: number
        preOrderFeeRate?: number
        salesFeeRate?: number
        feeCreditLimit?: number
        feeOverdueDays?: number
      }) => {
        if (d.success) {
          setAuctionFeeInput(String(((d.auctionFeeRate ?? 0.10) * 100).toFixed(2)))
          setPreOrderFeeInput(String(((d.preOrderFeeRate ?? 0.05) * 100).toFixed(2)))
          setSalesFeeInput(String(((d.salesFeeRate ?? 0.05) * 100).toFixed(2)))
          setCreditLimitInput(String(d.feeCreditLimit ?? 2000))
          setOverdueDaysInput(String(d.feeOverdueDays ?? 30))
        }
      })
      .catch(() => {
        setAuctionFeeInput("10"); setPreOrderFeeInput("5"); setSalesFeeInput("5")
        setCreditLimitInput("2000"); setOverdueDaysInput("30")
      })
      .finally(() => setFeeLoading(false))
  }, [])

  useEffect(() => {
    fetch("/api/settings/points")
      .then((r) => r.json())
      .then((d: { success: boolean; pointsPerCurrencyUnit?: number }) => {
        if (d.success) setPointsRateInput(String(d.pointsPerCurrencyUnit ?? 1))
      })
      .catch(() => setPointsRateInput("1"))
      .finally(() => setPointsLoading(false))
  }, [])

  const handleSave = async () => {
    setSaving(true)
    setError("")
    setSaved(false)
    try {
      const data = await settingsApi.setFiat(value)
      if (!data.success) throw new Error("Failed to save")
      onSaved(data.fiatSymbol)
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save fiat symbol")
    } finally {
      setSaving(false)
    }
  }

  const handleQrUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setQrUploading(true)
    setQrError("")
    try {
      const formData = new FormData()
      formData.append("file", file)
      const res = await fetch("/api/upload", { method: "POST", body: formData })
      const data = await res.json() as { success: boolean; url?: string; error?: string }
      if (!data.success || !data.url) throw new Error(data.error ?? "Upload failed")
      setPlatformQrUrl(data.url)
    } catch (err) {
      setQrError(err instanceof Error ? err.message : "Upload failed")
    } finally {
      setQrUploading(false)
      e.target.value = ""
    }
  }

  const handleQrSave = async () => {
    setQrSaving(true)
    setQrError("")
    setQrSaved(false)
    try {
      const res = await fetch("/api/settings/payment-qr", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
        },
        body: JSON.stringify({ payment_qr_url: platformQrUrl ?? "" }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed to save")
      setQrSaved(true)
      setTimeout(() => setQrSaved(false), 3000)
    } catch (err) {
      setQrError(err instanceof Error ? err.message : "Failed to save QR")
    } finally {
      setQrSaving(false)
    }
  }

  const handleQrRemove = async () => {
    setPlatformQrUrl(null)
    setQrSaving(true)
    try {
      await fetch("/api/settings/payment-qr", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
        },
        body: JSON.stringify({ payment_qr_url: "" }),
      })
    } finally {
      setQrSaving(false)
    }
  }

  const handleSavePoints = async () => {
    const rate = parseFloat(pointsRateInput)
    if (isNaN(rate) || rate < 0) {
      setPointsError("Points rate must be a non-negative number")
      return
    }

    setPointsSaving(true)
    setPointsError("")
    setPointsSaved(false)
    try {
      const res = await fetch("/api/settings/points", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
        },
        body: JSON.stringify({ pointsPerCurrencyUnit: rate }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed to save")
      setPointsSaved(true)
      setTimeout(() => setPointsSaved(false), 3000)
    } catch (err) {
      setPointsError(err instanceof Error ? err.message : "Failed to save points rate")
    } finally {
      setPointsSaving(false)
    }
  }

  const handleSaveFees = async () => {
    const auctionRate   = parseFloat(auctionFeeInput)
    const preOrderRate  = parseFloat(preOrderFeeInput)
    const salesRate     = parseFloat(salesFeeInput)
    const creditLimit   = parseFloat(creditLimitInput)
    const overdueDays   = parseFloat(overdueDaysInput)

    if (isNaN(auctionRate) || auctionRate < 0 || auctionRate > 100) {
      setFeeError("Auction fee must be between 0 and 100")
      return
    }
    if (isNaN(preOrderRate) || preOrderRate < 0 || preOrderRate > 100) {
      setFeeError("Pre-order fee must be between 0 and 100")
      return
    }
    if (isNaN(salesRate) || salesRate < 0 || salesRate > 100) {
      setFeeError("Sales fee must be between 0 and 100")
      return
    }
    if (isNaN(creditLimit) || creditLimit < 0) {
      setFeeError("Fee credit limit must be a non-negative number")
      return
    }
    if (isNaN(overdueDays) || overdueDays < 1) {
      setFeeError("Overdue window must be at least 1 day")
      return
    }

    setFeeSaving(true)
    setFeeError("")
    setFeeSaved(false)
    try {
      const res = await fetch("/api/settings/fees", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("warpzone-session-id") ?? ""}`,
        },
        body: JSON.stringify({
          auctionFeeRate:   auctionRate / 100,
          preOrderFeeRate:  preOrderRate / 100,
          salesFeeRate:     salesRate / 100,
          feeCreditLimit:   creditLimit,
          feeOverdueDays:   overdueDays,
        }),
      })
      const data = await res.json() as { success: boolean; error?: string }
      if (!data.success) throw new Error(data.error ?? "Failed to save")
      setFeeSaved(true)
      setTimeout(() => setFeeSaved(false), 3000)
    } catch (err) {
      setFeeError(err instanceof Error ? err.message : "Failed to save fee rates")
    } finally {
      setFeeSaving(false)
    }
  }

  return (
    <div className="flex flex-wrap gap-6 items-start">
      {/* Currency Symbol */}
      <Card className="bg-card w-80">
        <CardHeader>
          <CardTitle>App Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="fiatSymbol">Currency Symbol</Label>
            <p className="text-sm text-muted-foreground">This symbol will prefix all prices across the app.</p>
            <div className="flex gap-3">
              <Input
                id="fiatSymbol"
                value={value}
                maxLength={5}
                onChange={(e) => setValue(e.target.value)}
                className="max-w-[120px] text-lg font-bold"
              />
              <Button onClick={handleSave} disabled={saving || !value.trim()}>
                {saving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Save
              </Button>
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            {saved && (
              <div className="flex items-center gap-2 text-green-400 text-sm">
                <CheckCircle2 className="h-4 w-4" />Saved successfully
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Points Earn Rate */}
      <Card className="bg-card w-80">
        <CardHeader>
          <CardTitle>Points Settings</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="pointsRate">Points Earned per {fiatSymbol}1 Spent</Label>
            <p className="text-sm text-muted-foreground">
              How many reward points a buyer earns for every {fiatSymbol}1 they spend on a product purchase.
            </p>
            {pointsLoading ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />Loading…
              </div>
            ) : (
              <>
                <div className="flex items-center gap-3">
                  <Input
                    id="pointsRate"
                    type="number"
                    min="0"
                    step="0.1"
                    value={pointsRateInput}
                    onChange={(e) => setPointsRateInput(e.target.value)}
                    className="max-w-[120px]"
                  />
                  <span className="text-sm text-muted-foreground font-semibold">pts / {fiatSymbol}1</span>
                </div>
                {pointsRateInput && !isNaN(parseFloat(pointsRateInput)) && (
                  <p className="text-xs text-muted-foreground">
                    e.g. {fiatSymbol}500 purchase → {(500 * parseFloat(pointsRateInput)).toFixed(0)} points earned
                  </p>
                )}
                <Button onClick={handleSavePoints} disabled={pointsSaving} className="mt-2">
                  {pointsSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Save Points Rate
                </Button>
                {pointsError && <p className="text-sm text-destructive">{pointsError}</p>}
                {pointsSaved && (
                  <div className="flex items-center gap-2 text-green-400 text-sm">
                    <CheckCircle2 className="h-4 w-4" />Points rate saved
                  </div>
                )}
              </>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Service Fee Rates */}
      <Card className="bg-card w-96">
        <CardHeader>
          <CardTitle>Platform Service Fees</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-400">
            <Info className="h-4 w-4 mt-0.5 shrink-0 text-amber-400" />
            <p>Fee rates apply to <strong>future</strong> transactions only. Existing recorded fees are not retroactively recalculated.</p>
          </div>

          {feeLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />Loading current rates…
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="auctionFee">Auction Service Fee (%)</Label>
                <p className="text-sm text-muted-foreground">Charged on the final winning bid when an auction is settled.</p>
                <div className="flex items-center gap-2">
                  <Input
                    id="auctionFee"
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={auctionFeeInput}
                    onChange={(e) => setAuctionFeeInput(e.target.value)}
                    className="max-w-[100px]"
                  />
                  <span className="text-muted-foreground text-sm font-semibold">%</span>
                  {auctionFeeInput && !isNaN(parseFloat(auctionFeeInput)) && (
                    <span className="text-xs text-muted-foreground">
                      e.g. {fiatSymbol}3,600 bid → {fiatSymbol}{(3600 * parseFloat(auctionFeeInput) / 100).toFixed(2)} fee → seller gets {fiatSymbol}{(3600 - 3600 * parseFloat(auctionFeeInput) / 100).toFixed(2)}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="preOrderFee">Pre-order Service Fee (%)</Label>
                <p className="text-sm text-muted-foreground">Charged per paid reservation slot on seller pre-orders.</p>
                <div className="flex items-center gap-2">
                  <Input
                    id="preOrderFee"
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={preOrderFeeInput}
                    onChange={(e) => setPreOrderFeeInput(e.target.value)}
                    className="max-w-[100px]"
                  />
                  <span className="text-muted-foreground text-sm font-semibold">%</span>
                  {preOrderFeeInput && !isNaN(parseFloat(preOrderFeeInput)) && (
                    <span className="text-xs text-muted-foreground">
                      e.g. {fiatSymbol}3,600 sale → {fiatSymbol}{(3600 * parseFloat(preOrderFeeInput) / 100).toFixed(2)} fee → seller gets {fiatSymbol}{(3600 - 3600 * parseFloat(preOrderFeeInput) / 100).toFixed(2)}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="salesFee">Product Sale Service Fee (%)</Label>
                <p className="text-sm text-muted-foreground">Charged on regular shop orders when a seller confirms payment.</p>
                <div className="flex items-center gap-2">
                  <Input
                    id="salesFee"
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={salesFeeInput}
                    onChange={(e) => setSalesFeeInput(e.target.value)}
                    className="max-w-[100px]"
                  />
                  <span className="text-muted-foreground text-sm font-semibold">%</span>
                  {salesFeeInput && !isNaN(parseFloat(salesFeeInput)) && (
                    <span className="text-xs text-muted-foreground">
                      e.g. {fiatSymbol}3,600 sale → {fiatSymbol}{(3600 * parseFloat(salesFeeInput) / 100).toFixed(2)} fee → seller gets {fiatSymbol}{(3600 - 3600 * parseFloat(salesFeeInput) / 100).toFixed(2)}
                    </span>
                  )}
                </div>
              </div>

              <div className="border-t pt-4 space-y-4">
                <div>
                  <Label className="font-semibold">Fee Credit-Limit Lockout</Label>
                  <p className="text-sm text-muted-foreground">
                    A seller is blocked from creating new listings, products or auctions once their unpaid fees cross
                    either threshold below.
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="creditLimit">Outstanding Fee Limit ({fiatSymbol})</Label>
                  <Input
                    id="creditLimit"
                    type="number"
                    min="0"
                    step="100"
                    value={creditLimitInput}
                    onChange={(e) => setCreditLimitInput(e.target.value)}
                    className="max-w-[140px]"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="overdueDays">Overdue Window (days)</Label>
                  <Input
                    id="overdueDays"
                    type="number"
                    min="1"
                    step="1"
                    value={overdueDaysInput}
                    onChange={(e) => setOverdueDaysInput(e.target.value)}
                    className="max-w-[140px]"
                  />
                  <p className="text-xs text-muted-foreground">Also locks selling if the oldest unpaid fee is older than this, regardless of amount.</p>
                </div>
              </div>

              <div className="pt-2">
                <Button onClick={handleSaveFees} disabled={feeSaving}>
                  {feeSaving && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Save Fee Rates
                </Button>
              </div>

              {feeError && <p className="text-sm text-destructive">{feeError}</p>}
              {feeSaved && (
                <div className="flex items-center gap-2 text-green-400 text-sm">
                  <CheckCircle2 className="h-4 w-4" />Fee rates saved successfully
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
      {/* Platform Payment QR */}
      <Card className="bg-card w-80">
        <CardHeader>
          <div className="flex items-center gap-2">
            <QrCode className="h-5 w-5 text-primary" />
            <CardTitle>Platform Payment QR</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground mt-1">This QR is shown to buyers at checkout. All payments go to the platform — you then cash out to sellers manually.</p>
        </CardHeader>
        <CardContent className="space-y-4">
          {platformQrUrl ? (
            <div className="flex flex-col items-center gap-4">
              <div className="border-4 border-primary/20 rounded-2xl p-3 bg-card">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={platformQrUrl} alt="Platform Payment QR" className="h-52 w-52 object-contain rounded-lg" />
              </div>
              <div className="flex gap-2">
                <Label
                  htmlFor="admin-qr-replace"
                  className="flex items-center gap-2 cursor-pointer px-4 py-2 rounded-md border-2 border-dashed border-border hover:border-primary text-sm text-muted-foreground hover:text-primary transition"
                >
                  {qrUploading
                    ? <><Loader2 className="h-4 w-4 animate-spin" />Uploading…</>
                    : <><Upload className="h-4 w-4" />Replace QR</>}
                </Label>
                <input id="admin-qr-replace" type="file" accept="image/*" className="hidden" onChange={handleQrUpload} disabled={qrUploading} />
                <Button variant="outline" size="sm" onClick={handleQrRemove} disabled={qrSaving} className="text-destructive border-destructive/30 hover:bg-destructive/10">
                  <Trash2 className="h-4 w-4 mr-1" />Remove
                </Button>
              </div>
              <Button onClick={handleQrSave} disabled={qrSaving || qrUploading} className="bg-primary hover:bg-primary/90 w-full max-w-xs">
                {qrSaving ? <><Loader2 className="h-4 w-4 mr-2 animate-spin" />Saving…</> : "Save QR Code"}
              </Button>
            </div>
          ) : (
            <Label
              htmlFor="admin-qr-upload"
              className="flex flex-col items-center justify-center gap-3 p-8 rounded-xl border-2 border-dashed border-border hover:border-primary cursor-pointer transition text-center"
            >
              {qrUploading
                ? <Loader2 className="h-8 w-8 text-primary animate-spin" />
                : <QrCode className="h-8 w-8 text-muted-foreground" />}
              <div>
                <p className="font-medium text-foreground">{qrUploading ? "Uploading…" : "Upload platform payment QR"}</p>
                <p className="text-sm text-muted-foreground mt-1">PNG, JPG up to 10MB · GCash, Maya, bank transfer, etc.</p>
              </div>
              <input id="admin-qr-upload" type="file" accept="image/*" className="hidden" onChange={handleQrUpload} disabled={qrUploading} />
            </Label>
          )}
          {qrError && <p className="text-sm text-destructive">{qrError}</p>}
          {qrSaved && (
            <div className="flex items-center gap-2 text-green-400 text-sm">
              <CheckCircle2 className="h-4 w-4" />QR saved — buyers will see this at checkout
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
