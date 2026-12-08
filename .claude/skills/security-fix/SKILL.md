---
name: security-fix
description: Audit or fix a security issue in Warpzone and log it in security-audit.md. Use for security reviews, vulnerability reports, auth/role bugs, race conditions, or "check this for security issues".
---

# Warpzone security fix

`security-audit.md` is the running log. Every fix gets an entry, numbered after the last `### Fix N`.

## Known bug classes to check first
These have all occurred here before; check for them before anything exotic.
- **Auth drift:** routes doing their own session/role lookup instead of `@/lib/auth` helpers (Fix 17). Trusting a client cookie for role (Fix 1).
- **Unauthenticated mutations:** any POST/PATCH/DELETE without a `require*` call (Fixes 3, 11, 12).
- **TOCTOU races:** SELECT-then-INSERT/UPDATE on balances, stock, slots, bids, points (Fixes 4, 5, 14, 18). Fix with a single guarded `INSERT … SELECT … WHERE` / `UPDATE … WHERE` and a `meta.changes` check → 409.
  - Still open per the log: `admin/users/[id]/points/route.ts` and `reward-items/[id]/redeem/route.ts`.
- **Unvalidated enums:** status fields written straight from the body (Fix 2).
- **Error leakage:** `error.message` / `stack` / `details` in responses (Fix 15).
- **Missing rate limits** on money, bids, orders, registrations, auth, upload (Fix 18).
- **Committed secrets/artifacts:** `.env`, `.dev.vars`, `*.db` (Fix 16). Never print secret values when checking.
- **Dependency advisories:** `npm audit` (Fix 19).

## Fixing
- Fix the root cause in the narrowest way; don't widen or narrow anyone's existing access as a side effect.
- Same bug class found nearby? Fold it in if it's the same root cause in a file you're already touching; otherwise list it under "Deliberately left out of scope".
- Destructive or shared-remote actions (history rewrites, force-push, remote DB changes) are never a side effect. Stop and ask.

## Log entry format
```md
### Fix N — <short title>
**Root cause:** what was wrong and why it was exploitable.
**Fix approach:** what changed and why this shape.
**Files changed:** `path`, `path`
**Verified:** exactly what was run and the observed results (status codes per role, lint, build).
**Deliberately left out of scope:** (optional) related issues not fixed here.
```
Also add the item to the Fix Tracker table at the top.

## Verify
- `npx eslint "src/**/*.ts" "src/**/*.tsx"` — no new errors.
- `npm run build:cf` — clean.
- Live test on local Wrangler (port 8788) as anonymous, buyer, seller and admin. For races, test two back-to-back guarded writes and show the second gets 0 rows / 409.
