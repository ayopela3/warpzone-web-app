---
name: ship-module
description: Finish, verify, commit and optionally deploy a unit of Warpzone work as a self-contained module. Use when wrapping up a feature or fix, or when asked to commit, ship, or deploy.
---

# Ship a Warpzone module

Work ships in modules so it's easy to track: one coherent change per commit/PR (e.g. "Module 2: shop listing", "Fix 18: rate limiting").

## 1. Verify
- `npx eslint "src/**/*.ts" "src/**/*.tsx"` — no new errors.
- `npm run build:cf` — OpenNext Cloudflare build must pass (this is what production runs, not plain `next build`).
- Run what changed: API routes against `npm run dev:wrangler` (port 8788) per role; UI in the browser at mobile + desktop widths; relevant tests in `tests/` or `scripts/role-tests.mjs`.
- Schema changed? Make sure it's a migration (see `d1-migration`) and `npm run init-local-db` applies cleanly.

## 2. Commit
- Branch off `main` (`feature/…`, `fix/…`, `security/…`); don't commit straight to main.
- `git status` first. Never stage `.env`, `.dev.vars`, `*.db`, `.claude/rules/personal/`, `.next/`, `.open-next/`.
- Message style used here: imperative title naming the module or fix ("Redesign shop filters as a bento grid", "Fix 13: migrate …"), then a body explaining *why*, any real bugs surfaced along the way, and how it was verified.

## 3. Deploy — only on explicit request
`npm run deploy` pushes to production Cloudflare Workers. Don't run it unless the user asked to deploy in this conversation.
1. If remote migrations are pending, back up and apply them first (`d1-migration`), with the user's go-ahead.
2. `npm run deploy`.
3. Smoke-test the live site: home, shop, sign-in, one authenticated API call.
Report what shipped and anything left for the next module.
