"use client"

const ITEMS = [
  {
    title: "Condition-checked",
    body: "Every card and sealed product is inspected in-store before it's listed.",
  },
  {
    title: "Free in-store pickup",
    body: "Skip shipping — collect your order at our physical shop.",
  },
  {
    title: "Live auctions, weekly",
    body: "Bid on grails, graded slabs, and sealed boxes every week.",
  },
  {
    title: "New stock, every week",
    body: "Singles and sealed product restocked on a regular schedule.",
  },
]

export function TrustStrip() {
  return (
    <section className="border-t border-border bg-muted py-14">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="grid grid-cols-1 gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
          {ITEMS.map((item) => (
            <div key={item.title} className="border-l-2 border-primary-hover pl-4">
              <p className="font-display text-base font-semibold text-foreground">{item.title}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
