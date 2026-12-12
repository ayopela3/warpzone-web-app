import { getDb } from "./db"

type DB = NonNullable<Awaited<ReturnType<typeof getDb>>>

/**
 * Thrown when a seller's unpaid platform fees exceed the credit limit or
 * overdue window. Caught alongside auth errors via feeErrorResponse().
 */
export class FeeLockoutError extends Error {}

export type FeeStanding = {
  totalUnpaid: number
  oldestUnpaidDays: number | null
  creditLimit: number
  overdueDays: number
  blocked: boolean
  reason: string | null
}

async function getNumericSetting(db: DB, key: string, fallback: number): Promise<number> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>()
  const parsed = row ? parseFloat(row.value) : NaN
  return Number.isFinite(parsed) ? parsed : fallback
}

/** Current rate charged on regular product-sale orders (as a 0–1 fraction). */
export async function getSalesFeeRate(db: DB): Promise<number> {
  return getNumericSetting(db, "sales_service_fee_rate", 0.05)
}

/**
 * A seller's outstanding-fee position: how much they owe, how long the
 * oldest unpaid fee has been sitting, and whether that crosses either the
 * credit limit or the overdue window configured in settings.
 */
export async function getSellerFeeStanding(db: DB, sellerId: string): Promise<FeeStanding> {
  const [creditLimit, overdueDays] = await Promise.all([
    getNumericSetting(db, "fee_credit_limit", 2000),
    getNumericSetting(db, "fee_overdue_days", 30),
  ])

  const row = await db
    .prepare(
      `SELECT COALESCE(SUM(fee_amount), 0) AS total_unpaid, MIN(created_at) AS oldest_created_at
       FROM service_fees WHERE seller_id = ? AND status = 'unpaid'`
    )
    .bind(sellerId)
    .first<{ total_unpaid: number; oldest_created_at: string | null }>()

  const totalUnpaid = row?.total_unpaid ?? 0
  const oldestUnpaidDays = row?.oldest_created_at
    ? Math.floor((Date.now() - new Date(row.oldest_created_at).getTime()) / (24 * 60 * 60 * 1000))
    : null

  const overLimit = totalUnpaid > creditLimit
  const overdue = oldestUnpaidDays !== null && oldestUnpaidDays > overdueDays
  const blocked = overLimit || overdue

  const reason = overLimit
    ? `outstanding fees of ${totalUnpaid.toFixed(2)} exceed the ${creditLimit.toFixed(2)} limit`
    : overdue
      ? `a fee has been unpaid for ${oldestUnpaidDays} days (limit ${overdueDays})`
      : null

  if (blocked) {
    // A verified seller who breaches their fee standing loses the auto-approval
    // perk until they re-apply and pass review again — verification is a trust
    // signal, and an unpaid platform debt is evidence that trust needs revisiting.
    await db
      .prepare("UPDATE profiles SET verification_status = 'revoked', updated_at = datetime('now') WHERE id = ? AND verification_status = 'verified'")
      .bind(sellerId)
      .run()
  }

  return { totalUnpaid, oldestUnpaidDays, creditLimit, overdueDays, blocked, reason }
}

/**
 * Throws FeeLockoutError if the seller is currently locked out of creating
 * new selling activity (new listings, products, or auctions). Callers
 * should skip this entirely for admin-acting requests, same as the existing
 * isAdminSeller fee-waiver convention.
 */
export async function enforceSellingAllowed(db: DB, sellerId: string): Promise<void> {
  const standing = await getSellerFeeStanding(db, sellerId)
  if (standing.blocked) {
    throw new FeeLockoutError(
      `Selling is temporarily locked because ${standing.reason}. Settle your outstanding platform fees to continue.`
    )
  }
}

export function feeErrorResponse(error: unknown): Response | null {
  if (error instanceof FeeLockoutError) {
    return Response.json({ success: false, error: error.message, code: "fee_lockout" }, { status: 403 })
  }
  return null
}
