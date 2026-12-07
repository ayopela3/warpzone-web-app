"use client"

const REASONS = [
  {
    title: "Run by collectors, not a warehouse",
    body: "Every listing passes through people who play and collect — not a fulfillment line that's never opened a pack.",
  },
  {
    title: "Pricing you can check yourself",
    body: "We price against live market data, so you're never guessing whether a tag is fair.",
  },
  {
    title: "A local shop behind the listings",
    body: "Pickup, trade-ins, and real conversations — the site is a window into a shop that's actually there.",
  },
  {
    title: "Community events, not just a storefront",
    body: "Weekly tournaments and auctions mean the site stays tied to a real, playing community.",
  },
]

export function WhyWarpzone() {
  return (
    <section className="bg-background py-16">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <h2 className="font-display text-2xl font-semibold text-foreground">Why The Warpzone</h2>

        <div className="mt-8 grid grid-cols-1 gap-x-10 gap-y-8 sm:grid-cols-2">
          {REASONS.map((reason) => (
            <div key={reason.title} className="border-l-2 border-primary pl-4">
              <p className="font-display text-base font-semibold text-foreground">{reason.title}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{reason.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
