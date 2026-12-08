---
name: ui-module
description: Build or redesign Warpzone pages and components within its design system. Use for any UI, layout, styling, or UX work in src/app or src/features.
---

# Warpzone UI module

The design system lives in the header comment and tokens of `src/app/globals.css`. Read it before any UI work; if it has changed since this skill was written, it wins.

## Design rules
- **Palette:** near-black monochrome surfaces, off-white ink (never pure #fff), one neon-ember accent (`--primary` #ff4a1f). The accent is for actions and real meaning only. Action surfaces (buttons, primary CTAs) use `--gradient-primary`; flat `--primary` for thin fills (borders, focus rings, progress, tiny chips).
- **Status colours stay distinct** — they encode meaning, not decoration.
- **Type:** Inter only, two weights max (400 / 600). Hierarchy from size and spacing, mobile-first heading scale.
- **Elevation:** borders over shadows.
- **Layout:** left-aligned content. Grids for scan-many pages (shop listing); horizontal scrolling carousel for small curated rows.
- **Not a SaaS template:** no mono eyebrows, no single-word highlights, no arrow-suffixed CTAs.
- **Theme-relative tokens only** (`bg-background`, `text-foreground`, `text-muted-foreground`, `border-border`). Never `bg-foreground`/`text-background` as a "make it dark" hack — that broke in Module 3.
- Base typography in `globals.css` must stay inside a cascade layer, or it overrides Tailwind v4 utilities.

## Taste skill
If the `design-taste-frontend` skill (Leonxlnx/taste-skill) is installed, use it for layout, composition and polish decisions. Where it conflicts with the Warpzone tokens and rules above, Warpzone wins.

## Code structure
- Pages in `src/app/**/page.tsx` are thin orchestrators. Feature UI goes in `src/features/<feature>/components/`; shared pieces in `src/components/shared/`; primitives (Radix-based) in `src/components/ui/`. Reuse primitives before writing new ones.
- Keep files under ~500 lines.
- Data via typed methods in `src/lib/api-client.ts`, not raw `fetch`.
- Feedback with `sonner` toasts, never `alert()`.
- Images through `src/components/shared/product-image.tsx` (handles broken-image fallback).

## UX checklist
Loading, empty and error states for every data view; disabled + pending state on submit buttons; touch targets ≥ 44px; keyboard focus visible; works at 375px wide first, then scales up.

## Verify
Run `npm run dev`, open the page at mobile and desktop widths, and look at it (screenshot if a browser tool is available). Lint before committing. Ship as its own module — see the `ship-module` skill.
