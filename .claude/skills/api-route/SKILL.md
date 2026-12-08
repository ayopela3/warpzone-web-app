---
name: api-route
description: Create or change a Warpzone API route under src/app/api. Use for any new endpoint, new HTTP method, or edit to an existing route handler.
---

# Warpzone API route

Every route in `src/app/api/**/route.ts` follows the same shape. Copy it exactly; don't invent local helpers.

## Before writing
- Read `AGENTS.md`: this Next.js version differs from training data. Check `node_modules/next/dist/docs/` for route handler APIs.
- Find the closest existing route and mirror it (e.g. `src/app/api/admin/cashouts/[id]/route.ts`, `src/app/api/seller/cashout/route.ts`).

## Template

```ts
import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"
import { rateLimit, getClientIP, createRateLimitResponse } from "@/lib/rate-limit"

// ---------------------------------------------------------------------------
// PATCH /api/thing/[id]
// Body: { ... }
// One line on what it does.
// ---------------------------------------------------------------------------
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }   // params is a Promise — await it
) {
  const { id } = await params
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    const user = await requireAdmin(request, db)
    // ... validate body, query with db.prepare(...).bind(...)
    return NextResponse.json({ success: true, data })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PATCH /api/thing/[id] error:", error)
    return NextResponse.json({ success: false, error: "Failed to update thing" }, { status: 500 })
  }
}
```

## Rules
1. **Auth only via `@/lib/auth`.** Pick the narrowest helper: `resolveSession` / `requireAuth` (any user), `requireSeller` (seller or admin), `requireAdmin`, or `resolveUser` + an ownership check for "admin or owner". Never re-implement session lookup or read a role cookie.
2. **Response shape:** `{ success: boolean, data?, error? }`. 400 bad input, 401/403 via `authErrorResponse`, 404 missing, 409 conflict/race lost, 429 rate limit, 503 no DB.
3. **Never leak internals.** 500s return a fixed generic message; log the real error with `console.error`. No `error.message`, `details`, or `stack` in responses.
4. **Parameterised SQL only** — `.prepare("... ?").bind(...)`. No string interpolation of user input, including in `ORDER BY`/column names (whitelist those).
5. **Validate the body at runtime.** Cast with `as`, then check every field (type, range, enum membership). Trim strings.
6. **Check-then-write is a race.** Any "read balance/stock/slots, then insert/update" must be one atomic statement: `INSERT … SELECT … WHERE <condition>` or `UPDATE … WHERE <condition>`, then check `result.meta.changes` and return 409 on 0. See Fix 14/18 in `security-audit.md`.
7. **Rate-limit state-changing user actions** (money, bids, orders, registrations, uploads, auth): `rateLimit(request, \`<action>:${userId}:${getClientIP(request)}\`, { windowMs, maxRequests })` then `createRateLimitResponse`.
8. Money and status changes record who and when (`settled_by`, `updated_at = datetime('now')`).
9. If the frontend calls it, add a typed method to `src/lib/api-client.ts` instead of a raw `fetch` in a component.

## Verify
- `npx eslint "src/**/*.ts" "src/**/*.tsx"`
- Exercise the route against local Wrangler (`npm run dev:wrangler`, port 8788): unauthenticated → 401, wrong role → 403, correct role → 200, plus each 400/404/409 path. A 403 test alone doesn't prove the success path works.
