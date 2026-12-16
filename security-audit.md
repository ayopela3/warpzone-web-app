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
| 13 | 🔴 Critical | Next.js pinned to `15.5.2`, which has multiple HIGH/CRITICAL CVEs (unauthenticated RCE, middleware bypass, Edge `httpOnly` cookie exposure) | `package.json` | ✅ Fixed |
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

### Fix 13 — Next.js CVEs via migration to the OpenNext Cloudflare adapter
**Root cause:** `@cloudflare/next-on-pages@1.13.16` (the Pages-based adapter the app's `build:cf`/`deploy`/`dev:wrangler` scripts depended on) pins `peerDependencies: next <=15.5.2` and is effectively unmaintained (1.13.16 is latest, no newer release), which blocked bumping `next` past `15.5.2` and left the app exposed to the CVEs patched in `15.5.29`/`16.4.5` — most concretely, an internal `x-middleware-set-cookie` response header leaking into the public response on Edge-runtime routes that set cookies via `NextResponse` (CVE-2026-119346 / GHSA-f3mh-rxg3-f5g2), which **I empirically confirmed was exploitable on this exact app** via `curl -i` against `POST /api/auth/signin` before starting this fix — the raw session ID leaked into a response header readable by same-origin JavaScript, defeating the cookie's `HttpOnly` flag.
**Decision:** presented the option to mitigate with a compensating control (a Cloudflare Transform Rule stripping the header) and defer the adapter migration, versus migrating now to a maintained adapter. User chose to migrate now, to `@opennextjs/cloudflare` (Worker-direct, not Pages-based) over `vinext` (ruled out: targets Next 16 only, self-admittedly unproven, and this app is still on Next 15).
**Fix approach:** `@opennextjs/cloudflare` does not support the Edge runtime at all (Node.js only), so the migration required:
  - Removing all 98 `export const runtime = "edge"` directives app-wide.
  - Swapping every `getRequestContext()` call (6 files) for `getCloudflareContext()` from `@opennextjs/cloudflare`, and centralizing D1 access in `src/lib/db.ts` on the same API.
  - Replacing `wrangler.toml`'s Pages-style config (`pages_build_output_dir`) with a direct-Worker config (`main = ".open-next/worker.js"`, `[assets]`, a `WORKER_SELF_REFERENCE` service binding), keeping the existing D1/R2 binding blocks unchanged.
  - Adding `open-next.config.ts`, calling `initOpenNextCloudflareForDev()` in `next.config.ts` for local dev binding access, and removing `@cloudflare/next-on-pages`/`eslint-plugin-next-on-pages`.
  - Bumping `next` to `^15.5.29` and `eslint-config-next` to match, as required by `@opennextjs/cloudflare`'s own peer range — this is what actually resolves the CVEs; the adapter swap is the unblocking step, not the fix itself.
  - Updating `dev:wrangler`/`build:cf`/`deploy` npm scripts to the `opennextjs-cloudflare` CLI.
**Incidental fix found during verification, folded into this item:** `npm run init-local-db` only ever applied `schema.sql` plus two hardcoded migration files, silently drifting out of sync with `prisma/migrations/` (flagged but not fixed during Fix #18's testing). This surfaced for real here because the new adapter's `wrangler dev` resolves local D1 persistence to a different file than the old `wrangler pages dev` did, so a *fresh* local D1 copy was built from the stale script and was missing columns several routes depend on (e.g. `products.featured`), causing `GET /api/products/featured` to 500. Replaced the hardcoded script with `scripts/init-local-db.sh`, which applies `schema.sql` then every `prisma/migrations/*/migration.sql` in chronological order, tolerating "already applied"/no-op errors so it's safe to re-run against a partially-initialized DB. While fixing this, also found and fixed a second, independent drift bug: `schema.sql`'s own `products` table definition was missing a `set_name` column that a later migration only ever adds via `CREATE TABLE IF NOT EXISTS products (...)` — which silently no-ops (and never adds the column) when `schema.sql` already created the table first. Added `set_name` to `schema.sql`'s `products` definition so the baseline and the full migration history agree. (A systematic diff of every table both `schema.sql` and a migration define found no other instances of this masking bug.)
**Files changed:** `next.config.ts`, `open-next.config.ts` (new), `wrangler.toml`, `package.json`, `package-lock.json`, `.gitignore`, `.claude/launch.json`, `src/lib/db.ts`, `scripts/init-local-db.sh` (new), `schema.sql`, 6 files converted off direct `getRequestContext()` calls (`shop/[id]/page.tsx`, `pre-order/[id]/page.tsx`, `api/product-listings/route.ts`, `api/images/[key]/route.ts`, `api/admin/products/[id]/update-quantity/route.ts`, `api/upload/route.ts`), and `export const runtime = "edge"` removed from 92 other files.
**Verified:** live end-to-end testing against the new `opennextjs-cloudflare preview` dev server — home page and all touched page/API routes return 200/404/401 as expected (no 500s); D1 read/write confirmed via a full signup → signin → role-flip → seller-route-access cycle; R2 confirmed via a real upload → retrieve round trip through `/api/upload` and `/api/images/[key]`; `wz_role` HMAC signature correctly rejects a hand-crafted cookie at the page-middleware layer while the session-based API auth (Fix #17) still accepts a valid session — defense-in-depth intact. **Re-ran the exact `curl -i` signin test used to originally demonstrate the cookie leak**: with `next@15.5.29`, no `x-middleware-set-cookie` header appears in the response, and `wz_session` keeps its `HttpOnly` flag — the CVE is confirmed closed on this app, not just assumed fixed from the advisory text.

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
**Update (Fix #13, this audit):** the `next`/`postcss`/`sharp`/`@cloudflare/next-on-pages` advisories referenced above as blocked are now resolved — the OpenNext migration bumped `next` to `15.5.29` and removed `@cloudflare/next-on-pages` entirely. Post-migration `npm audit` reports 6 (5 moderate, 1 high), both newly introduced by `@opennextjs/cloudflare`'s own build tooling: `postcss` bundled inside `next`'s own `node_modules` (fix requires forcing `next` to `16.5.0`, a major version out of scope here) and `terser` transitive of `@opennextjs/aws`'s minification step (fix requires downgrading `@opennextjs/cloudflare` itself). Neither ships in the deployed Worker bundle — both are build-time only — and neither is fixable without `--force`-ing a breaking change, so left as-is, consistent with the no-`--force` approach used throughout this audit.

---

## Audit 3 — 2026-12-16
**Auditor:** Claude (triggered by a production account-integrity incident)

| # | Severity | Issue | File(s) | Status |
|---|---|---|---|---|
| 20 | 🟠 High | Rate limiting was a no-op in production — `rate_limits` table never created | `lib/rate-limit.ts`, migrations | ✅ Fixed |
| 21 | 🟠 High | `become-seller` was unauthenticated account creation with no validation or rate limit | `auth/become-seller/route.ts` | ✅ Fixed |
| 22 | 🟡 Medium | Duplicate accounts per mailbox — seller signup never upgraded an existing account | `auth/become-seller/route.ts`, `auth/become-seller/page.tsx` | ✅ Fixed |
| 23 | 🟡 Medium | Emails never normalized — case/whitespace variants became separate accounts | `auth/signup`, `auth/signin`, `lib/email.ts` | ✅ Fixed |

### Fix 20 — Rate limiting silently disabled in production
**Root cause:** `rateLimit()` catches every error and fails open (`// On error, allow request to proceed`). The `rate_limits` table exists in `schema.sql` but was never created in the production D1 database — confirmed by listing `sqlite_master` on the remote DB. Every call therefore threw "no such table", was swallowed, and returned `success: true`. Signin (5/min), signup (3/min), bid, reserve, upload, cashout, order creation and tournament registration limits were all inert in production — i.e. unlimited credential-stuffing attempts against `/api/auth/signin`.
**Also found:** `d1_migrations` is empty in production — migrations have been applied by hand rather than through `wrangler d1 migrations apply`, which is how `rate_limits` and `promo_codes`/`promo_code_redemptions` came to exist in `prisma/migrations/` but not in the database. Flagged as a process issue; not fixed here.
**Fix approach:** Create the table and a `(identifier, timestamp)` index — the exact filter every rate-limit query uses — in a migration, and add the index to `schema.sql` so fresh installs match. Fail-open was left as-is deliberately: a database hiccup should not lock users out of signin.
**Files changed:** `prisma/migrations/20261216_email_identity_integrity/migration.sql`, `schema.sql`
**Verified:** live against local Wrangler + D1 — the 4th `POST /api/auth/become-seller` within a minute returned `429` with `Retry-After`, where before the table existed it returned `200`.

### Fix 21 — `become-seller` accepted unvalidated, unlimited account creation
**Root cause:** The endpoint checked only that `businessName` was non-empty, then inserted a `users` row. No email format check, no password length check (the client enforced 6 characters; the API enforced nothing, while `/api/auth/signup` required 8–128), and no `rateLimit()` call at all — so it was an open, unmetered account-creation endpoint, unlike every other write route in the app.
**Fix approach:** Rate limit at 3/min per IP, matching `/api/auth/signup`. Validate every profile field it writes (presence + 200-char cap) and, on the signed-out path, email format and 8–128 character password via the shared helpers. Client-side minimum raised 6 → 8 on both seller and customer signup so the two agree.
**Files changed:** `src/app/api/auth/become-seller/route.ts`, `src/app/auth/become-seller/page.tsx`, `src/app/auth/signup/page.tsx`
**Verified:** live — short password → 400, missing business name → 400, malformed email → 400, 4th request in a window → 429, valid request → 200.

### Fix 22 — Seller signup created a second account instead of upgrading
**Root cause:** `POST /api/auth/become-seller` only ever `INSERT`ed a new user, and "Sell with us" in the navbar/footer links straight to a full signup form even for a signed-in customer. There was no upgrade path in the codebase at all. A customer who clicked it got a second account; since `users.email` is UNIQUE they had to use a different address, and nothing in the app can change an email afterwards (no password reset, no `PATCH /api/admin/users/[id]`, and `PUT /api/user/profile` does not touch `users.email`) — so the split was permanent without a direct database write.
**Observed in production:** one seller held two accounts on the same mailbox — a `regular-user` account and a `seller` account whose address was a typo of the first, created minutes apart. Resolved by deleting the empty duplicate and moving the correct address onto the seller account, after confirming both held zero orders, bids, points, wallet credits, listings, fees and reports. A full database export was taken first. Account identifiers are deliberately not recorded here.
**Fix approach:** The endpoint now branches on the session. Signed in → `UPDATE profiles … SET role = 'pending-seller'` on the account that already exists, no new row; a submitted `email` is ignored on this path so a session can never move itself to another address; banned accounts are refused, and accounts that are already `seller`/`admin`/`pending-seller` get a 400 rather than a second application. Signed out → the previous create path, but a taken address now returns 409 `ACCOUNT_EXISTS` telling the user to sign in and upgrade instead of registering again. The page mirrors this: it reads the authoritative profile on mount, and for a signed-in user hides the email and password fields entirely, prefills from the existing profile and shows "Applying as <email>".
**Files changed:** `src/app/api/auth/become-seller/route.ts`, `src/app/auth/become-seller/page.tsx`, `src/app/auth/seller-pending/page.tsx`
**Verified:** live — signed-in customer submitted the form and the database held **one** user with `role = 'pending-seller'` and the business details attached (previously this produced a second `users` row); revisiting the page then showed "Application under review" instead of a blank form; signed-out submission on a taken address returned 409 and rendered the message with a Sign in link; signed-out submission on a free address still created the account normally.

### Fix 23 — Email addresses never normalized
**Root cause:** Neither signup, seller signup nor signin trimmed or lowercased the address; signup's length/regex check ran against `email.trim()` but bound the raw value. `users.email TEXT UNIQUE` uses binary collation, so `A@x.com`, `a@x.com` and `a@x.com ` were three separate accounts, and whichever variant a user typed at signin had to match byte-for-byte.
**Fix approach:** New `src/lib/email.ts` with `normalizeEmail` (trim + lowercase), `isValidEmail` (rejects `a@b.1`, which the old regex accepted) and `suggestEmailCorrection` (misspelled provider domains, keyed on the full domain so a legitimate `.co` address is never flagged). All three auth routes normalize before lookup and insert, and look up with `lower(email) = ?`. A `UNIQUE INDEX ON users(lower(email))` enforces one account per mailbox in the data, and backs those lookups. Both signup forms surface the suggestion inline — "Did you mean …?" — so a typo is caught before it becomes a permanent login identity.
**Files changed:** `src/lib/email.ts` (new), `src/app/api/auth/signup/route.ts`, `src/app/api/auth/signin/route.ts`, `src/app/api/auth/become-seller/route.ts`, `src/app/auth/signup/page.tsx`, `src/app/auth/become-seller/page.tsx`, `prisma/migrations/20261216_email_identity_integrity/migration.sql`, `schema.sql`
**Verified:** 11 unit tests (`npm run test:unit`) covering normalization, validation and typo suggestion; live — signin with `  TESTER@Gmail.COM  ` returned the same `userId` as `tester@gmail.com`; a seller application for `  TESTER@Gmail.COM ` was rejected as an existing account; a new signup for `  FreshSeller@Gmail.COM ` stored `freshseller@gmail.com`; a direct `INSERT` of a case-variant address was rejected by `idx_users_email_lower`.
**Note:** production was checked for existing collisions before adding the index — no case or whitespace variants and no duplicate mailboxes, so the migration's `UPDATE … lower(trim(email))` is a no-op there. If a collision ever exists the index creation fails loudly rather than silently merging two people's accounts.

### Not fixed — flagged
- **No password reset and no email change.** The app has no way for a user to recover an account or correct their address, and no admin endpoint to do it for them. Any future typo still needs a direct database write. This is the single biggest remaining gap in account recovery.
- **`getClientIP` trusts `x-forwarded-for`.** Behind Cloudflare, `cf-connecting-ip` is set by the edge and takes priority, so this is not currently exploitable, but the fallback would be client-controlled if the Worker were ever reachable directly.
- **Migration drift.** `d1_migrations` is empty in production and `promo_codes`/`promo_code_redemptions` from `20261213_promo_codes` are missing there. Any code path touching promo codes will fail in production.

## 2026-12-16 — Auth and checkout hardening (modules 1–3)

Three modules shipped in sequence, each deployed and verified before the next.

**Fixed and deployed**

- The Edge role guard could be forged: `COOKIE_SECRET` was never set on the
  Worker, so the signed-cookie check fell through to an unsigned dev path and a
  hand-written `wz_role=admin` cookie rendered the admin shell. APIs always
  resolved a real session, so no data was reachable. The secret is now set and
  verification fails closed in production.
- The client decided who was signed in from localStorage, which nothing ever
  cleared. 37 of 41 production sessions were expired behind browsers still
  showing a signed-in UI. The server answers that question now, via
  `GET /api/auth/session`, and a 401 anywhere clears client state.
- Role changes took up to seven days to reach a user. A refresh hop re-issues
  the signed role cookie from the database.
- Sign-in limiting counted successes per IP, so one shared connection locked
  everyone out for a minute. Only failures count now, keyed per account+address
  (5/15 min), per account (30/hour) and per address (20/5 min).
- Sign-up made a second call to sign in, with its own limit, so an account
  could be created and the sign-in refused. Sign-up creates its own session.
- `?next=` was dropped, so anyone bounced out of checkout landed on the
  homepage. Sign-in, sign-up and profile completion carry it, validated.
- **Production's `orders` table was missing `promo_code_id` and
  `discount_amount`**, which the order insert references: every checkout was
  failing after the customer had paid. The promo migration was applied.
- Order creation had no idempotency, so a retry after a timeout could create a
  second paid order. One key per attempt, enforced by a partial unique index.
- The payment step now checks the session before the customer transfers money,
  and the page keeps the uploaded proof and the attempt key across a re-sign-in.

**Open**

- Password reset and email change (module 4, on Cloudflare Email Sending) —
  built, see below; not yet deployed, and its migration is not yet applied in
  production.
- Hygiene cron (module 5): prune expired `sessions` and old `rate_limits`;
  `d1_migrations` is still empty, so migrations are applied by hand — which is
  how the promo tables went missing in the first place.
- ~40 components still build `Authorization: Bearer` headers from localStorage
  with raw `fetch`. They work (cookies take priority server-side) but bypass the
  central 401 handler.
- `getClientIP` trusts `x-forwarded-for` when Cloudflare's header is absent.

## 2026-12-16 — Module 4: password reset and email change

Closes the "no account recovery" gap from Audit 3. Built and verified
against a local preview; **not deployed**, and
`prisma/migrations/20261216_auth_tokens` is **not applied in production**.

- **Tokens.** 32 random bytes, base64url, mailed as a link. Only the SHA-256
  is stored (`auth_tokens.token_hash`, unique index). One hour to live.
  Consumed by a single `UPDATE … WHERE used_at IS NULL AND expires_at > ?
  RETURNING`, so of two simultaneous clicks exactly one wins. A new link
  retires the user's older unused links of the same purpose.
  Helpers in `src/lib/auth-tokens.ts`, with 20 unit tests in
  `tests/unit/auth-tokens.test.mjs` that run the real migration on
  `node:sqlite`.
- **No enumeration.** Asking for a reset answers identically for known and
  unknown addresses. Mail is sent after the response (`ctx.waitUntil`), so
  response time doesn't give the answer away either. An email change to an
  address another account holds gets the same answer as a free one, and no
  mail is sent.
- **Rate limits.** Each route uses sign-in's three buckets (pair, account,
  IP), checked with `consume: false`. The confirm routes count failures only:
  bad, expired or used links. The request routes count every well-formed
  request, because each one can send mail. Counting only unknown addresses
  would let anyone flood a real mailbox, and the 429 would come at a different
  count for real and unknown addresses. Malformed requests spend nothing.
- **Reset ends every session.** The new password, `DELETE FROM sessions
  WHERE user_id = ?` and the new session are one D1 batch. A suspended account
  gets its password changed but no session, as at sign-in.
- **Email change needs the current password**, mails the new address, and
  changes nothing until that link is opened. Confirming it also retires reset
  links already sent to the old address, and tells the old address about the
  change.
- **Links come from config, not the Host header**: `APP_URL`, which defaults
  to https://warpzone.shop in production. A forged Host can't attach a real
  token to someone else's site. Landing pages remove the token from the
  address bar. The email-change page only redeems its token on a click, so
  mail scanners that open links can't use it up.

**Open:** expired `auth_tokens` rows join the module 5 prune list.

