import { NextRequest, NextResponse } from "next/server"
import { getDb } from "./db"

export interface RateLimitResult {
  success: boolean
  limit: number
  remaining: number
  resetTime: number
}

export interface RateLimitOptions {
  windowMs?: number
  maxRequests?: number
  /**
   * Whether a passing check spends one of the allowance. Set false to ask
   * "would this be allowed?" without counting it — sign-in uses that so a
   * correct password never counts against anyone.
   */
  consume?: boolean
}

/** Rows older than this are dead weight whoever they belong to. */
const PRUNE_AFTER_MS = 24 * 60 * 60 * 1000

/** Roughly one call in fifty also clears out other identifiers' old rows. */
const PRUNE_PROBABILITY = 0.02

/**
 * Sliding-window rate limit backed by D1.
 *
 * Note it fails open: if the table or the database is unavailable the request
 * is allowed. That is deliberate — a database hiccup should never lock people
 * out of signing in — but it does mean a missing `rate_limits` table silently
 * disables every limit in the app, which is exactly what happened in
 * production until the table was created.
 */
export async function rateLimit(
  request: NextRequest,
  identifier: string,
  options: RateLimitOptions = {}
): Promise<RateLimitResult> {
  const windowMs = options.windowMs ?? 60 * 1000 // 1 minute default
  const maxRequests = options.maxRequests ?? 5 // 5 requests per window default
  const consume = options.consume ?? true

  const db = await getDb()
  if (!db) {
    // If DB unavailable, allow request but log warning
    console.warn("Rate limiting disabled: database unavailable")
    return { success: true, limit: maxRequests, remaining: maxRequests, resetTime: Date.now() + windowMs }
  }

  const now = Date.now()
  const windowStart = now - windowMs

  try {
    // Clean up old entries for this identifier
    await db
      .prepare("DELETE FROM rate_limits WHERE identifier = ? AND timestamp < ?")
      .bind(identifier, windowStart)
      .run()

    // Count current requests in window
    const countResult = await db
      .prepare("SELECT COUNT(*) as count FROM rate_limits WHERE identifier = ? AND timestamp >= ?")
      .bind(identifier, windowStart)
      .first<{ count: number }>()

    const currentCount = countResult?.count ?? 0

    if (currentCount >= maxRequests) {
      // Rate limit exceeded
      const oldestRequest = await db
        .prepare("SELECT timestamp FROM rate_limits WHERE identifier = ? ORDER BY timestamp ASC LIMIT 1")
        .bind(identifier)
        .first<{ timestamp: number }>()

      const resetTime = (oldestRequest?.timestamp ?? now) + windowMs

      return {
        success: false,
        limit: maxRequests,
        remaining: 0,
        resetTime,
      }
    }

    if (consume) {
      await db
        .prepare("INSERT INTO rate_limits (id, identifier, timestamp, path) VALUES (?, ?, ?, ?)")
        .bind(crypto.randomUUID(), identifier, now, new URL(request.url).pathname)
        .run()
    }

    // The per-identifier cleanup above only ever touches identifiers that come
    // back. Without this, rows for one-off IPs would accumulate forever.
    if (Math.random() < PRUNE_PROBABILITY) {
      await db
        .prepare("DELETE FROM rate_limits WHERE timestamp < ?")
        .bind(now - PRUNE_AFTER_MS)
        .run()
    }

    return {
      success: true,
      limit: maxRequests,
      remaining: Math.max(0, maxRequests - currentCount - (consume ? 1 : 0)),
      resetTime: now + windowMs,
    }
  } catch (error) {
    console.error("Rate limit error:", error)
    // On error, allow request to proceed (fail open)
    return { success: true, limit: maxRequests, remaining: maxRequests, resetTime: now + windowMs }
  }
}

/**
 * Spend one unit of an allowance without checking it first. Sign-in records
 * a failure this way, so only failures count.
 */
export async function recordRateLimitHit(
  request: NextRequest,
  identifier: string,
): Promise<void> {
  const db = await getDb()
  if (!db) return

  try {
    await db
      .prepare("INSERT INTO rate_limits (id, identifier, timestamp, path) VALUES (?, ?, ?, ?)")
      .bind(crypto.randomUUID(), identifier, Date.now(), new URL(request.url).pathname)
      .run()
  } catch (error) {
    console.error("Rate limit record error:", error)
  }
}

/**
 * Forget an identifier's history. Called when a sign-in succeeds, so someone
 * who mistyped their password a few times is not left half locked out.
 */
export async function clearRateLimit(identifier: string): Promise<void> {
  const db = await getDb()
  if (!db) return

  try {
    await db.prepare("DELETE FROM rate_limits WHERE identifier = ?").bind(identifier).run()
  } catch (error) {
    console.error("Rate limit clear error:", error)
  }
}

/**
 * Get client IP from request headers
 */
export function getClientIP(request: NextRequest): string {
  // Cloudflare-specific headers
  const cfConnectingIP = request.headers.get("cf-connecting-ip")
  if (cfConnectingIP) return cfConnectingIP

  // Standard forwarding headers
  const forwardedFor = request.headers.get("x-forwarded-for")
  if (forwardedFor) {
    return forwardedFor.split(",")[0].trim()
  }

  const realIP = request.headers.get("x-real-ip")
  if (realIP) return realIP

  // Fallback to a hash of user agent (less reliable but better than nothing)
  const userAgent = request.headers.get("user-agent") ?? "unknown"
  return `ua-${hashString(userAgent)}`
}

/**
 * Simple string hash for fallback IP
 */
function hashString(str: string): string {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i)
    hash = ((hash << 5) - hash) + char
    hash = hash & hash
  }
  return Math.abs(hash).toString(36)
}

/**
 * Create a rate limit response
 */
export function createRateLimitResponse(result: RateLimitResult): NextResponse {
  const resetSeconds = Math.ceil((result.resetTime - Date.now()) / 1000)

  return NextResponse.json(
    {
      success: false,
      error: "Rate limit exceeded. Please try again later.",
      retryAfter: resetSeconds,
    },
    {
      status: 429,
      headers: {
        "X-RateLimit-Limit": String(result.limit),
        "X-RateLimit-Remaining": String(result.remaining),
        "X-RateLimit-Reset": String(Math.ceil(result.resetTime / 1000)),
        "Retry-After": String(resetSeconds),
      },
    }
  )
}
