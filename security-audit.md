# Security Audit — Warpzone App
**Date:** 2026-05-24  
**Auditor:** Cascade  

---

## Fix Tracker

| # | Severity | Issue | File(s) | Status |
|---|---|---|---|---|
| 1 | 🔴 Critical | `wz_role` cookie forgeable — middleware bypass | `middleware.ts`, `signin/route.ts` | ✅ Fixed |
| 2 | 🔴 Critical | `allocation_status` not runtime-validated | `pre-orders/[id]/route.ts` | ✅ Fixed |
| 3 | 🔴 Critical | Upload endpoint unauthenticated | `upload/route.ts` | ✅ Fixed |
| 4 | 🟠 High | Bid race condition — non-atomic update | `auctions/[id]/bid/route.ts` | ✅ Fixed |
| 5 | 🟠 High | Reservation slots TOCTOU race condition | `pre-orders/[id]/reserve/route.ts` | ✅ Fixed |
| 6 | 🟠 High | No email/password validation on signup | `auth/signup/route.ts` | ✅ Fixed |
| 7 | 🟠 High | Scrape route duplicates auth logic, skips ban check | `admin/scrape-preorders/route.ts` | ✅ Fixed |
| 8 | 🟡 Medium | Missing `__Secure-` cookie prefix | `auth/signin/route.ts` + all routes | ✅ Fixed |
| 9 | 🟡 Medium | No rate limiting on reserve/create/upload | multiple | ✅ Fixed |
| 10 | 🟡 Medium | Session ID read from `localStorage` in import dialog | `ImportPreOrdersDialog.tsx` | ✅ Fixed |

---

## Detail Notes

### Fix 1 — `wz_role` cookie forgeable
**Root cause:** `wz_role` is an unsigned plain-text cookie (`httpOnly: false`) used by middleware for route decisions. Any user can set it in DevTools.  
**Fix approach:** Add an `HMAC-SHA256` signature to `wz_role` value (`role.timestamp.sig`). Middleware verifies the signature using `COOKIE_SECRET` env var before trusting the role. If signature is missing/invalid, treat as guest.  
**Files changed:** `src/app/api/auth/signin/route.ts`, `src/app/api/auth/signout/route.ts`, `src/middleware.ts`, `src/lib/cookie-sign.ts` (new)

### Fix 2 — `allocation_status` not runtime-validated
**Root cause:** TypeScript union type (`'pending' | 'allocated' | 'shortlisted' | 'refunded'`) is stripped at runtime. Any string passes through to the DB UPDATE and can trigger the shortlisted wallet credit logic with an unexpected value.  
**Fix approach:** Add an explicit runtime allowlist check and return 400 if value is not in the set.  
**Files changed:** `src/app/api/pre-orders/[id]/route.ts`

### Fix 3 — Upload endpoint unauthenticated
**Root cause:** `POST /api/upload` has no session check. Any anonymous request can upload files to R2.  
**Fix approach:** Add `resolveSession` check at top of handler; return 401 if no valid session.  
**Files changed:** `src/app/api/upload/route.ts`

### Fix 4 — Bid race condition
**Root cause:** Bid INSERT and `current_bid` UPDATE are two separate queries. Concurrent bids can both read the same `current_bid`, pass the minimum check, and both succeed.  
**Fix approach:** Use a conditional `UPDATE auctions SET current_bid = ? WHERE id = ? AND current_bid < ?` (or `= old_value`). If 0 rows updated, the bid was superseded — reject with 409.  
**Files changed:** `src/app/api/auctions/[id]/bid/route.ts`

### Fix 5 — Reservation slots TOCTOU
**Root cause:** `SELECT COUNT(*)` then `INSERT` are two separate statements. Concurrent requests both pass the count check and both insert, exceeding `max_slots`.  
**Fix approach:** Use a single atomic INSERT with a sub-query guard: `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < max_slots`. Check `meta.rows_written` to detect if the slot was taken.  
**Files changed:** `src/app/api/pre-orders/[id]/reserve/route.ts`

---

**Note (2026-12-03):** Re-verified #6–#10 against current code — all five were in fact already implemented (the "Remaining" list above was stale). Confirmed: signup has email regex + 8–128 char password validation; `scrape-preorders` uses `requireAdmin()`; signin sets the `__Secure-` prefix in production; `reserve`/`pre-orders` create/`upload` all call `rateLimit()`; `ImportPreOrdersDialog` no longer reads `localStorage`.

---

## Audit 2 — 2026-12-03
**Auditor:** Claude (full app-flow / dependency / auth review)

| # | Severity | Issue | File(s) | Status |
|---|---|---|---|---|
| 11 | 🔴 Critical | `POST /api/products/[id]/purchase` unauthenticated, trusts client-supplied `userId` | `products/[id]/purchase/route.ts` | ✅ Fixed (removed — dead code, unused by frontend) |
| 12 | 🔴 Critical | `POST /api/tournaments` had no auth — anyone could create tournaments | `tournaments/route.ts` | ✅ Fixed |
| 13 | 🔴 Critical | Next.js pinned to `15.5.2`, which has multiple HIGH/CRITICAL CVEs (unauthenticated RCE, middleware bypass, Edge `httpOnly` cookie exposure) | `package.json` | ⛔ Blocked — see note below |
| 14 | 🟠 High | Seller cashout request has a TOCTOU race — concurrent requests can both pass the "available balance" check | `seller/cashout/route.ts` | ✅ Fixed |
| 15 | 🟠 High | 6 routes return raw error messages/stack traces to the client on 500 | `admin/payments/[id]/approve/route.ts` + 5 others | ✅ Fixed |
| 16 | 🟠 High | `warpzone.db` (SQLite) committed to git and pushed to GitHub; not gitignored, and local scripts write seed data into it | repo root | ✅ Fixed (untracked + gitignored; history not rewritten — see note) |
| 17 | 🟡 Medium | ~56 route files re-implement session/role checks inline instead of using `resolveUser`/`requireAdmin`/`requireSeller` from `@/lib/auth` — same failure class as Fix #7 above | most of `src/app/api/**` | ✅ Fixed |
| 18 | 🟡 Medium | Rate limiting missing on bid, cashout, order creation, tournament registration | multiple | ✅ Fixed |
| 19 | 🟢 Low | Outdated transitive deps with known advisories | `package-lock.json` | ✅ Fixed (partial — remainder documented below) |

### Fix 11 — Unauthenticated purchase route
**Root cause:** No session check; `userId` taken directly from request body and used to create a real order + decrement seller stock.
**Fix approach:** Confirmed unused by the frontend (the real checkout path is `/api/orders`, which already validates stock/session/seller correctly) — deleted the route rather than patch dead code.
**Files changed:** `src/app/api/products/[id]/purchase/route.ts` (removed)

### Fix 12 — Unauthenticated tournament creation
**Root cause:** No auth check at all; the admin `TournamentsTab` UI is the only caller, but the server never enforced that.
**Fix approach:** Added `requireAdmin()` / `authErrorResponse()` from `@/lib/auth` (the centralized helper, not another inline copy).
**Files changed:** `src/app/api/tournaments/route.ts`
**Verified:** against a local Wrangler + D1 dev server — no session → 401; real session, non-admin role → 403; route removed for #11 → 404.

### Blocked — #13 Next.js CVEs
Bumping to the patched `15.5.29` builds fine with plain `next build`, but **breaks the Cloudflare deploy pipeline**: `@cloudflare/next-on-pages@1.13.16` (the adapter `npm run build:cf`/`deploy` depend on) declares `peerDependencies: next <=15.5.2`, and its build step shells out to the Vercel CLI, which hard-fails with `ERESOLVE` on anything newer — there is no newer `next-on-pages` release (1.13.16 is latest; the package looks unmaintained). Reverted the bump to keep deploys working.
**This needs a decision, not a patch:** either migrate off `@cloudflare/next-on-pages` to Cloudflare's actively-maintained Workers adapter (OpenNext/`vinext`), or accept the CVE exposure with compensating controls (WAF rules, disabling Image Optimization, re-checking the middleware-bypass CVE against this app's `middleware.ts` access matrix) until the ecosystem catches up.

### Fix 14 — Seller cashout TOCTOU race
**Root cause:** "available balance" was computed via a `SELECT`, then a separate `INSERT` happened after — the same bug class as the bid/reservation races fixed earlier, but missed here. Two concurrent requests could both read the same available balance and both insert pending cashout requests, together exceeding what the seller actually has.
**Fix approach:** Same pattern already used for reservations/bids — a single `INSERT … SELECT … WHERE` statement that re-derives the available balance (`net_earnings - settled - pending`) at insert time, so only one of two racing requests can land. If 0 rows insert, return 409.
**Files changed:** `src/app/api/seller/cashout/route.ts`
**Verified:** isolated SQL-level test (two back-to-back guarded inserts against a 100.00 balance, both requesting 100.00) — first succeeds, second inserts 0 rows; a normal within-balance request still succeeds (no regression).

### Fix 15 — Raw error details/stack traces returned to clients
**Root cause:** Several catch-all 500 handlers returned `details: error.message` and/or `stack: error.stack` directly in the JSON response, and in some cases interpolated the raw message into the `error` field itself — leaking DB column names, internal logic, and file paths to any client.
**Fix approach:** Kept full `console.error` logging server-side; client response now returns a fixed, generic message with no internal detail. Left alone: `OrderValidationError` messages in `orders/route.ts` (deliberate user-facing validation text, e.g. "Insufficient stock") and the two `details:` strings that just echo back an ID the caller already supplied.
**Files changed:** `admin/orders/[id]/status/route.ts`, `admin/payments/[id]/approve/route.ts`, `admin/payments/[id]/reject/route.ts`, `admin/reservations/[id]/approve-payment/route.ts`, `admin/reservations/[id]/reject-payment/route.ts`, `orders/route.ts`

### Fix 16 — Committed `warpzone.db`
**Root cause:** A local SQLite artifact (created by `init-local-db`) was committed and pushed to `github.com/ayopela3/warpzone-web-app`; `.gitignore` never excluded `*.db`.
**Fix approach:** `git rm --cached warpzone.db` (file kept locally, just untracked going forward) + added `*.db`/`*.sqlite`/`*.sqlite3` to `.gitignore`.
**Not done — needs an explicit decision:** git history still contains this file. It was empty (0 rows) at every commit I checked, so the actual exposure looks minimal, but I didn't rewrite history (`git filter-repo`/BFG + force-push) without asking — that's destructive to a shared remote and should be a deliberate call, not a side-effect of this cleanup.
**Files changed:** `.gitignore`, `warpzone.db` (untracked)

### Fix 17 — Inline session/role checks consolidated onto `@/lib/auth`
**Root cause:** ~56 route files each re-implemented their own `resolveSession`/`resolveProfile`/`requireAdmin`-style helper inline (same failure class as Fix #7 — any one of them could silently drift from the others, as #7 itself proved).
**Fix approach:** For every file, identified its *original* authorization requirement — any authenticated user, strict seller-only, seller-or-admin, strict admin-only, or admin-or-owning-resource — and mapped it onto the narrowest matching centralized helper (`resolveSession`, `resolveUser`, `requireAdmin`, `requireSeller`, `authErrorResponse`) from `src/lib/auth.ts`, never broadening or narrowing the existing access scope as a side effect of the refactor. Mechanical renames (`session.user_id`→`session.userId`, `profile.id`→`profile.profileId`) followed from switching off the local ad-hoc session shape.
**Files changed:** ~37 files across `src/app/api/admin/**`, `src/app/api/seller/**`, `src/app/api/user/**`, `src/app/api/settings/**`, plus `orders/[id]/route.ts`, `orders/route.ts`, `pre-orders/route.ts`, `pre-orders/[id]/route.ts`, `reward-items/route.ts`, `reward-items/[id]/route.ts`, `reward-items/[id]/redeem/route.ts`.
**Incidental fixes found during the sweep (same root cause, folded into this fix rather than opened as separate items):**
- `admin/redemptions/route.ts`, `admin/redemptions/[id]/route.ts`, `reward-items/[id]/route.ts`, `reward-items/[id]/redeem/route.ts` each had a *local* helper with the same name as a centralized one but a different signature (e.g. a local `requireAdmin` returning `boolean` next to the real one that throws) — removed the local shadow, imported the centralized version.
**Verified:** full lint (`npx eslint "src/**/*.ts" "src/**/*.tsx"`) — 0 errors, only the same 15 pre-existing warnings unrelated to this change; `npm run build:cf` clean; live end-to-end testing against a local Wrangler + D1 dev server (see Fix 18 below — the two fixes were verified together).

### Fix 18 — Rate limiting on bid/cashout/order/tournament-registration + incidental TOCTOU fix
**Root cause:** `rateLimit()` (from `src/lib/rate-limit.ts`, already used by reserve/create/upload per Fix #9) was never added to the seller cashout, order-creation, or tournament-registration endpoints. Bid already had it.
**Fix approach:** Added the same `rateLimit(request, \`<action>:${userId}:${getClientIP(request)}\`, { windowMs, maxRequests })` + `createRateLimitResponse()` pattern used elsewhere: cashout 5/min, order creation 10/min, tournament registration 5/min, all keyed per-user+IP.
**Files changed:** `seller/cashout/route.ts`, `orders/route.ts`, `tournaments/[id]/register/route.ts`
**Incidental fix found while touching tournament registration (folded in, same TOCTOU class already fixed for bids/reservations/cashout in Fixes #4/#5/#14):** registration read `registered_players` vs `player_size`, then did a separate `INSERT` + `UPDATE registered_players + 1` — two concurrent requests could both pass the capacity check and both insert, overselling the tournament. Replaced with the same atomic `INSERT … SELECT … WHERE (SELECT COUNT(*) …) < player_size` guard, checking `meta.changes` and returning 409 on 0 rows.
**Verified:** live end-to-end testing against a local Wrangler + D1 dev server, as an authenticated regular user, then as seller, then as admin (role flipped directly in the local dev DB for the same throwaway test account — no production credentials involved):
- Unauthenticated / wrong-role requests to every touched admin-only and seller-only endpoint → 401/403 as expected, with each route's original error message preserved.
- Same requests, now as seller / admin → 200, confirming the `profile.profileId` / `session.userId` renames didn't break the success path (a 403 test alone never exercises that code).
- `POST /api/tournaments/[id]/register` against a nonexistent tournament → 404 (confirms the rate limit + atomic-guard logic runs correctly beyond just the auth layer).
- During this testing, uncovered that the local Wrangler/D1 dev database was missing several already-merged migrations (`wallet_credits`, `wallet_transactions`, `cashout_requests`, and a handful of `ALTER TABLE` columns) — pre-existing local-environment drift, unrelated to this fix. Applied the missing `prisma/migrations/**` files directly to the active local D1 SQLite file to unblock testing. **Separately flagged below (not part of #17/#18): `npm run init-local-db` is stale and should be updated to include these migrations, or Wrangler's D1 migration tooling should be pointed at `prisma/migrations` correctly, so a fresh local setup doesn't hit this again.**
- Also uncovered and fixed, as a trivial one-line correctness bug unrelated to #17/#18 but guaranteeing a 500 on every call: `seller/refunds/route.ts` selected a nonexistent `p.email` (profiles has no `email` column — it lives on `users`) alongside an already-correct, redundant `u.email`. Removed the dead column, kept `u.email AS buyer_email`.
**Deliberately left out of scope (same bug class, pre-existing, not touched by #17/#18):** a TOCTOU race on admin points-balance deduction in `admin/users/[id]/points/route.ts`, and a similar points/stock race in `reward-items/[id]/redeem/route.ts`. Both would need the same atomic-guard treatment as Fixes #4/#5/#14/#18 but are a separate, explicit fix item rather than incidental scope creep on this one.

### Fix 19 — Outdated transitive deps with known advisories
**Root cause:** `npm audit` reported 42 advisories (3 critical, 17 high, 20 moderate, 2 low). The original note ("postcss/sharp/source-map-js, Low") undersold it — the full picture is a mix of genuinely fixable packages and ones gated behind the same `@cloudflare/next-on-pages@1.13.16` → `next <=15.5.2` pin already tracked as Blocked #13.
**Fix approach:** `npm audit fix --legacy-peer-deps` (plain `npm audit fix` hit an `ERESOLVE` from `@cloudflare/next-on-pages`'s own peer range on `@cloudflare/workers-types`/`wrangler`, so `--legacy-peer-deps` was needed to let npm proceed — this only relaxes peer-dependency *resolution*, it does not bypass semver ranges or force any package outside its stated range). Ran it twice (dependency resolution surfaced a couple more auto-fixable packages on the second pass). **No `--force` used, `package.json` untouched** — `next` stayed pinned at `15.5.2` throughout; only `package-lock.json` changed (transitive patch/minor bumps). Verified with a full `rm -rf .next .vercel && npm run build:cf`, `npx eslint`, and a live smoke test (home page + 4 API routes) after each pass.
**Result:** 42 → 11 advisories (1 low, 2 moderate, 7 high, 1 critical). The remaining 11 are **not independently fixable without crossing the #13 boundary or breaking the local dev toolchain**:
  - `next` (critical), `postcss` (high), `sharp` (high) — all three resolve to the *same* fix: bump `next` to `15.5.29`. This is exactly Blocked #13 — `@cloudflare/next-on-pages@1.13.16` pins `next <=15.5.2`, and there's no newer `next-on-pages` release. Not re-litigated here; tracked under #13.
  - `@cloudflare/next-on-pages` (moderate) — the adapter package itself has no fix; same root cause.
  - `@fastify/busboy`, `undici`, `ws`, `zod` (high), `esbuild` (moderate), `cookie` (low) — all transitive of `wrangler`/`miniflare` (the local Cloudflare Workers dev-server simulator this project's own `wrangler pages dev` depends on for every local test run in this audit). No fix is available upstream for the versions `miniflare` itself pins; npm's "fix available" hint for `esbuild` turned out to be unreachable without `--force`, which would risk breaking `wrangler`/`miniflare` — not worth it for a dev-only dependency.
**Production exposure of what's left:** none of these 11 ship in the deployed Cloudflare Worker bundle. `postcss`/`sharp`(next's copy)/`esbuild`/`ws`/`zod`/`@fastify/busboy`/`undici`/`cookie` are build-time or local-dev-only (Next's build pipeline, or wrangler/miniflare's dev simulator) — none of that code is in `.vercel/output/static/_worker.js`, which is what actually runs on Cloudflare. The real exposure is the already-tracked #13 decision (Next.js CVEs in the deployed app itself) and ordinary build-time supply-chain risk (a compromised dev dependency affecting a developer machine or CI), not a remotely-exploitable production vector.
**Files changed:** `package-lock.json` only.
