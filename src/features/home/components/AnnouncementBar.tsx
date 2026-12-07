"use client"

import { useEffect, useState } from "react"
import { X } from "lucide-react"

const MESSAGES = [
  "Free in-store pickup on every order, no minimum.",
  "New singles added every week — check back often.",
]

export function AnnouncementBar() {
  const [visible, setVisible] = useState(true)
  /** Always start at 0 (SSR-safe), randomise after hydration */
  const [msgIndex, setMsgIndex] = useState(0)

  useEffect(() => {
    setMsgIndex(Math.floor(Math.random() * MESSAGES.length))
  }, [])

  if (!visible) return null

  return (
    <div className="bg-primary-gradient relative px-10 py-2 text-center text-sm font-semibold text-primary-foreground">
      <span>{MESSAGES[msgIndex]}</span>
      <button
        type="button"
        onClick={() => setVisible(false)}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-primary-foreground/60 transition-colors hover:text-primary-foreground"
        aria-label="Dismiss announcement"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
