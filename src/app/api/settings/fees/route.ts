import { NextRequest, NextResponse } from "next/server"
import { getDb } from "@/lib/db"
import { requireAdmin, authErrorResponse } from "@/lib/auth"
const AUCTION_KEY      = "auction_service_fee_rate"
const PRE_ORDER_KEY    = "pre_order_service_fee_rate"
const SALES_KEY        = "sales_service_fee_rate"
const CREDIT_LIMIT_KEY = "fee_credit_limit"
const OVERDUE_DAYS_KEY = "fee_overdue_days"

const DEFAULT_AUCTION_RATE   = 0.10
const DEFAULT_PRE_ORDER_RATE = 0.05
const DEFAULT_SALES_RATE     = 0.05
const DEFAULT_CREDIT_LIMIT   = 2000
const DEFAULT_OVERDUE_DAYS   = 30

async function getRate(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  key: string,
  defaultVal: number
): Promise<number> {
  const row = await db.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first<{ value: string }>()
  const parsed = row ? parseFloat(row.value) : NaN
  return Number.isFinite(parsed) ? parsed : defaultVal
}

async function upsertRate(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  key: string,
  value: number
): Promise<void> {
  const existing = await db.prepare("SELECT id FROM settings WHERE key = ?").bind(key).first<{ id: string }>()
  if (existing) {
    await db.prepare("UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = ?").bind(String(value), key).run()
  } else {
    await db.prepare("INSERT INTO settings (id, key, value) VALUES (?, ?, ?)").bind(crypto.randomUUID(), key, String(value)).run()
  }
}

async function readAll(db: NonNullable<Awaited<ReturnType<typeof getDb>>>) {
  const [auctionFeeRate, preOrderFeeRate, salesFeeRate, feeCreditLimit, feeOverdueDays] = await Promise.all([
    getRate(db, AUCTION_KEY, DEFAULT_AUCTION_RATE),
    getRate(db, PRE_ORDER_KEY, DEFAULT_PRE_ORDER_RATE),
    getRate(db, SALES_KEY, DEFAULT_SALES_RATE),
    getRate(db, CREDIT_LIMIT_KEY, DEFAULT_CREDIT_LIMIT),
    getRate(db, OVERDUE_DAYS_KEY, DEFAULT_OVERDUE_DAYS),
  ])
  return { auctionFeeRate, preOrderFeeRate, salesFeeRate, feeCreditLimit, feeOverdueDays }
}

// ---------------------------------------------------------------------------
// GET /api/settings/fees — returns current fee rates (public, used by seller UI)
// ---------------------------------------------------------------------------
export async function GET() {
  const db = await getDb()
  if (!db) {
    return NextResponse.json({
      success: true,
      auctionFeeRate: DEFAULT_AUCTION_RATE,
      preOrderFeeRate: DEFAULT_PRE_ORDER_RATE,
      salesFeeRate: DEFAULT_SALES_RATE,
      feeCreditLimit: DEFAULT_CREDIT_LIMIT,
      feeOverdueDays: DEFAULT_OVERDUE_DAYS,
    })
  }

  try {
    const rates = await readAll(db)
    return NextResponse.json({ success: true, ...rates })
  } catch (error) {
    console.error("GET /api/settings/fees error:", error)
    return NextResponse.json({
      success: true,
      auctionFeeRate: DEFAULT_AUCTION_RATE,
      preOrderFeeRate: DEFAULT_PRE_ORDER_RATE,
      salesFeeRate: DEFAULT_SALES_RATE,
      feeCreditLimit: DEFAULT_CREDIT_LIMIT,
      feeOverdueDays: DEFAULT_OVERDUE_DAYS,
    })
  }
}

// ---------------------------------------------------------------------------
// PUT /api/settings/fees — admin only, updates fee rates / lockout thresholds
// Body: { auctionFeeRate?; preOrderFeeRate?; salesFeeRate?: number (0-1);
//          feeCreditLimit?: number (>=0); feeOverdueDays?: number (>=1) }
// ---------------------------------------------------------------------------
export async function PUT(request: NextRequest) {
  const db = await getDb()
  if (!db) return NextResponse.json({ success: false, error: "Database not available" }, { status: 503 })

  try {
    await requireAdmin(request, db)

    const body = await request.json() as {
      auctionFeeRate?: number
      preOrderFeeRate?: number
      salesFeeRate?: number
      feeCreditLimit?: number
      feeOverdueDays?: number
    }

    if (body.auctionFeeRate !== undefined) {
      const rate = parseFloat(String(body.auctionFeeRate))
      if (isNaN(rate) || rate < 0 || rate > 1) {
        return NextResponse.json({ success: false, error: "auctionFeeRate must be between 0 and 1" }, { status: 400 })
      }
      await upsertRate(db, AUCTION_KEY, rate)
    }

    if (body.preOrderFeeRate !== undefined) {
      const rate = parseFloat(String(body.preOrderFeeRate))
      if (isNaN(rate) || rate < 0 || rate > 1) {
        return NextResponse.json({ success: false, error: "preOrderFeeRate must be between 0 and 1" }, { status: 400 })
      }
      await upsertRate(db, PRE_ORDER_KEY, rate)
    }

    if (body.salesFeeRate !== undefined) {
      const rate = parseFloat(String(body.salesFeeRate))
      if (isNaN(rate) || rate < 0 || rate > 1) {
        return NextResponse.json({ success: false, error: "salesFeeRate must be between 0 and 1" }, { status: 400 })
      }
      await upsertRate(db, SALES_KEY, rate)
    }

    if (body.feeCreditLimit !== undefined) {
      const limit = parseFloat(String(body.feeCreditLimit))
      if (isNaN(limit) || limit < 0) {
        return NextResponse.json({ success: false, error: "feeCreditLimit must be a non-negative number" }, { status: 400 })
      }
      await upsertRate(db, CREDIT_LIMIT_KEY, limit)
    }

    if (body.feeOverdueDays !== undefined) {
      const days = parseFloat(String(body.feeOverdueDays))
      if (isNaN(days) || days < 1) {
        return NextResponse.json({ success: false, error: "feeOverdueDays must be at least 1" }, { status: 400 })
      }
      await upsertRate(db, OVERDUE_DAYS_KEY, days)
    }

    const rates = await readAll(db)
    return NextResponse.json({ success: true, ...rates })
  } catch (error) {
    const authResponse = authErrorResponse(error)
    if (authResponse) return authResponse
    console.error("PUT /api/settings/fees error:", error)
    return NextResponse.json({ success: false, error: "Failed to update fee rates" }, { status: 500 })
  }
}
