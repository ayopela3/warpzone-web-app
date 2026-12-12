"use client"

import { useState } from "react"
import { X } from "lucide-react"

const MESSAGES = [
  "Free in-store pickup on every order, no minimum.",
  "New singles added every week — check back often.",
]

export function AnnouncementBar() {
  const [visible, setVisible] = useState(true)

  if (!visible) return null

  return (
    <div className="bg-primary-gradient relative px-10 py-2 text-center text-sm font-semibold text-primary-foreground">
      {/* Highest-priority message first; append future promos below rather than picking one at random. */}
      <span>{MESSAGES[0]}</span>
      <button
        type="button"
        onClick={() => setVisible(false)}
        className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-primary-foreground/60 transition-colors hover:text-primary-foreground"
        aria-label="Dismiss announcement"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}
