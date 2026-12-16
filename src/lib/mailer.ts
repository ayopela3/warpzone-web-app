/**
 * Transactional email through Cloudflare Email Sending (`send_email` binding
 * `EMAIL` in wrangler.toml).
 *
 * With no binding — plain `next dev`, outside the Workers runtime — sending
 * is a logged no-op, so local development works without Cloudflare. Under
 * `npm run dev:wrangler` the binding exists and Wrangler records the message
 * locally rather than delivering it.
 *
 * Never logs a recipient address or, in production, a message body: bodies
 * carry one-time links, which are credentials.
 */

import { getCloudflareContext } from "@opennextjs/cloudflare"

/** Must match `allowed_sender_addresses` on the binding in wrangler.toml. */
const DEFAULT_FROM = "noreply@warpzone.shop"
const FROM_NAME = "The Warpzone"

/**
 * Where links in emails point. Taken from config, never from the request's
 * Host header — otherwise a forged Host could send a victim a genuine reset
 * token attached to an attacker's site.
 */
const DEFAULT_APP_URL = "https://warpzone.shop"

export interface MailMessage {
  to: string
  subject: string
  text: string
  html: string
}

/** The structured-message form of the Workers `send_email` binding. */
interface SendEmailBinding {
  send(message: {
    from: string | { email: string; name: string }
    to: string | string[]
    subject: string
    text?: string
    html?: string
  }): Promise<unknown>
}

interface MailerEnv {
  EMAIL?: SendEmailBinding
  MAIL_FROM?: string
  APP_URL?: string
}

interface WaitUntilContext {
  waitUntil(promise: Promise<unknown>): void
}

function cloudflare(): { env: MailerEnv; ctx: WaitUntilContext | null } {
  try {
    const { env, ctx } = getCloudflareContext()
    return { env: env as MailerEnv, ctx: (ctx as WaitUntilContext | undefined) ?? null }
  } catch {
    return { env: {}, ctx: null }
  }
}

/**
 * Base URL for links in emails, without a trailing slash. Outside production
 * it follows the request, so links from a local preview point back at it.
 */
export function appUrl(requestUrl: string): string {
  const configured = cloudflare().env.APP_URL
  if (configured) return configured.replace(/\/+$/, "")
  if (process.env.NODE_ENV !== "production") return new URL(requestUrl).origin
  return DEFAULT_APP_URL
}

/** "user@gmail.com" → "u***@gmail.com", for logs. */
function redact(address: string): string {
  const at = address.lastIndexOf("@")
  if (at <= 0) return "***"
  return `${address[0]}***${address.slice(at)}`
}

/**
 * Send one message. Resolves to whether it was handed to Cloudflare; never
 * throws, because no caller should answer differently when mail fails — that
 * would tell a stranger which addresses have accounts.
 */
export async function sendMail(message: MailMessage): Promise<boolean> {
  const { env } = cloudflare()

  if (!env.EMAIL) {
    console.info(`[mailer] no EMAIL binding; not sending "${message.subject}" to ${redact(message.to)}`)
    if (process.env.NODE_ENV !== "production") console.info(`[mailer] body:\n${message.text}`)
    return false
  }

  try {
    await env.EMAIL.send({
      from: { email: env.MAIL_FROM || DEFAULT_FROM, name: FROM_NAME },
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
    })
    return true
  } catch (error) {
    console.error(`[mailer] send failed for "${message.subject}" to ${redact(message.to)}:`, error)
    return false
  }
}

/**
 * Send after the response has gone. The routes that mail a link answer the
 * same whether or not an account exists; awaiting the send would make the
 * "exists" answer measurably slower and give that away.
 */
export function sendMailInBackground(message: MailMessage): void {
  const pending = sendMail(message)
  const { ctx } = cloudflare()
  if (ctx) ctx.waitUntil(pending)
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/**
 * A plain, single-action message: a paragraph, an optional button, a
 * footnote. Kept deliberately simple — transactional mail renders best (and
 * scores best with spam filters) when it is mostly text.
 */
export function composeMail({
  to,
  subject,
  intro,
  action,
  footnote,
}: {
  to: string
  subject: string
  intro: string
  action?: { label: string; url: string }
  footnote: string
}): MailMessage {
  const text = [intro, action ? `${action.label}: ${action.url}` : "", footnote, "— The Warpzone"]
    .filter(Boolean)
    .join("\n\n")

  const button = action
    ? `<p style="margin:24px 0"><a href="${escapeHtml(action.url)}" style="display:inline-block;padding:12px 20px;border-radius:8px;background:#ff4a1f;color:#0b0b0b;font-weight:600;text-decoration:none">${escapeHtml(action.label)}</a></p>
<p style="font-size:13px;color:#666">Or paste this link into your browser:<br><span style="word-break:break-all">${escapeHtml(action.url)}</span></p>`
    : ""

  const html = `<!doctype html><html><body style="margin:0;padding:24px;font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.5;color:#111">
<div style="max-width:520px">
<p>${escapeHtml(intro)}</p>
${button}
<p style="font-size:13px;color:#666">${escapeHtml(footnote)}</p>
<p style="font-size:13px;color:#666">— The Warpzone</p>
</div></body></html>`

  return { to, subject, text, html }
}
