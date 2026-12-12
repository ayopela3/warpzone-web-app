"use client"

import Link from "next/link"
import { ShieldCheck, Store, Gavel, PackageCheck } from "lucide-react"
import { Button } from "@/components/ui/button"

const ITEMS = [
  {
    icon: ShieldCheck,
    title: "Condition-checked",
    body: "Every card and sealed product is inspected in-store before it's listed.",
  },
  {
    icon: Store,
    title: "Free in-store pickup",
    body: "Skip shipping — collect your order at our physical shop.",
  },
  {
    icon: Gavel,
    title: "Live auctions, weekly",
    body: "Bid on grails, graded slabs, and sealed boxes every week.",
  },
  {
    icon: PackageCheck,
    title: "New stock, every week",
    body: "Singles and sealed product restocked on a regular schedule.",
  },
]

export function TrustStrip() {
  return (
    <section className="border-t border-border bg-muted py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="grid grid-cols-1 gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
          {ITEMS.map(({ icon: Icon, title, body }) => (
            <div key={title} className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full border border-border bg-card">
                <Icon className="h-5 w-5 text-primary" />
              </div>
              <p className="mt-4 font-display text-base font-semibold text-foreground">{title}</p>
              <p className="mt-1.5 max-w-[220px] text-sm leading-relaxed text-muted-foreground text-pretty">{body}</p>
            </div>
          ))}
        </div>

        <div className="mt-12 flex justify-center">
          <Button size="lg" asChild>
            <Link href="/shop" prefetch={false}>Shop the catalog</Link>
          </Button>
        </div>
      </div>
    </section>
  )
}
