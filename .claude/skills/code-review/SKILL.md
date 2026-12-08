---
name: code-review
description: Review Warpzone code changes (a diff, branch, commit or PR) for bugs, security issues and convention violations. Use when asked to review code before merging.
---

# Warpzone code review

Act as a senior engineer finding real bugs, not style nits.

## Scope
Get the diff (`git diff main...HEAD`, a commit, or a PR). If given a commit, it may not be checked out — read it with `git show`. Explore related code in parallel, but don't over-explore.

## Look for
1. Logic errors and incorrect behaviour
2. Unhandled edge cases; null/undefined access
3. Race conditions — especially check-then-write on balances, stock, slots, bids, points (must be atomic + `meta.changes` check)
4. Security: auth not via `@/lib/auth`, wrong role helper, unvalidated input/enums, SQL built with interpolation, error details leaked to clients, missing rate limits
5. Resource leaks
6. API contract violations (`{ success, data?, error? }` shape, status codes, `src/lib/api-client.ts` types out of sync)
7. Caching bugs: staleness, wrong keys, missing invalidation
8. Violations of patterns in the `api-route`, `d1-migration` and `ui-module` skills

## Rules
- Report pre-existing bugs you find too, labelled as pre-existing.
- No speculative or low-confidence findings — every finding rests on code you actually read.
- For each finding: file:line, what's wrong, a concrete failing scenario, and the fix. Order by severity.
