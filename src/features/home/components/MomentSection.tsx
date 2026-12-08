/** The page's one dealt moment: a type-led break in the grid rhythm
 *  between the two product sections — no card, no icon, just the
 *  brand's actual position, set large. */
export function MomentSection() {
  return (
    <section className="bg-muted py-20 lg:py-28">
      <div className="mx-auto max-w-7xl px-4 lg:px-8">
        <div className="max-w-3xl border-l-2 border-primary pl-6 lg:pl-10">
          <p className="label-meta text-primary">Our standard</p>
          <p className="mt-4 font-display text-3xl font-semibold leading-[1.15] text-foreground lg:text-5xl">
            We only list what we&rsquo;d be happy to pull out of our own binders.
          </p>
        </div>
      </div>
    </section>
  )
}
