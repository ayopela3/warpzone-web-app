/**
 * Validate a `?next=` destination before navigating to it.
 *
 * Anything that is not a plain in-app path is rejected, so a crafted link
 * cannot use the sign-in or refresh hop as an open redirect to another site.
 * Rejected values fall back to the given default.
 */

const DEFAULT_PATH = "/"

export function safeNextPath(raw: unknown, fallback: string = DEFAULT_PATH): string {
  if (typeof raw !== "string") return fallback

  const value = raw.trim()
  if (!value) return fallback

  // Must be rooted in this app.
  if (!value.startsWith("/")) return fallback

  // "//evil.com" and "/\evil.com" are protocol-relative URLs, not local paths.
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback

  // A control character or whitespace can smuggle a second header or URL.
  if (/[\u0000-\u001F\u007F\s]/.test(value)) return fallback

  // Never bounce back into an auth hop: that is how redirect loops start.
  if (value === "/auth/refresh" || value.startsWith("/auth/refresh?")) return fallback
  if (value === "/auth/signin" || value.startsWith("/auth/signin?")) return fallback

  return value
}
