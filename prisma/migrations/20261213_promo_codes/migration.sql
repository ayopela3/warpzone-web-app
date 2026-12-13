-- Store-specific promo codes / vouchers.
-- A promo code belongs to exactly one seller (store) and only ever discounts
-- orders placed with that seller — orders are already single-seller (see
-- src/app/api/orders/route.ts), so that scoping falls out naturally: the
-- same code text can exist for two different sellers independently, and
-- a buyer checking out a cart that spans multiple sellers only gets the
-- discount applied to the specific seller's order they typed the code for.
--
-- discount_type: 'percentage' | 'fixed'
--   percentage -> discount_value is 0-100, optionally capped by max_discount_amount
--   fixed      -> discount_value is a flat currency amount, capped to the order subtotal
--
-- usage_limit:    NULL = unlimited total redemptions; otherwise capped at used_count
-- per_user_limit: 0 = unlimited per buyer; otherwise capped per buyer (default 1)
-- starts_at / expires_at: NULL = no bound on that side of the date window
CREATE TABLE IF NOT EXISTS promo_codes (
  id                  TEXT    PRIMARY KEY,
  seller_id           TEXT    NOT NULL,
  code                TEXT    NOT NULL,
  description         TEXT,
  discount_type       TEXT    NOT NULL DEFAULT 'percentage',
  discount_value      REAL    NOT NULL,
  max_discount_amount REAL,
  min_order_amount    REAL    NOT NULL DEFAULT 0,
  usage_limit         INTEGER,
  used_count          INTEGER NOT NULL DEFAULT 0,
  per_user_limit      INTEGER NOT NULL DEFAULT 1,
  starts_at           TEXT,
  expires_at          TEXT,
  is_active           INTEGER NOT NULL DEFAULT 1,
  created_at          TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at          TEXT    NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (seller_id) REFERENCES profiles(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_codes_seller_code ON promo_codes(seller_id, code);
CREATE INDEX IF NOT EXISTS idx_promo_codes_seller ON promo_codes(seller_id);

-- One row per order a promo code was actually applied to. Used to enforce
-- per_user_limit atomically alongside usage_limit (see the guarded UPDATE in
-- src/app/api/orders/route.ts) and to show buyers/sellers which orders used
-- which code.
CREATE TABLE IF NOT EXISTS promo_code_redemptions (
  id              TEXT PRIMARY KEY,
  promo_code_id   TEXT NOT NULL,
  order_id        TEXT NOT NULL,
  user_id         TEXT NOT NULL,
  seller_id       TEXT NOT NULL,
  discount_amount REAL NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id) ON DELETE CASCADE,
  FOREIGN KEY (order_id)      REFERENCES orders(id)      ON DELETE CASCADE,
  FOREIGN KEY (user_id)       REFERENCES users(id)       ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_promo_redemptions_order ON promo_code_redemptions(order_id);
CREATE INDEX IF NOT EXISTS idx_promo_redemptions_promo_user ON promo_code_redemptions(promo_code_id, user_id);

-- Links an order to the promo code it used (if any) and records the discount
-- actually applied, so order totals stay self-explanatory on receipts.
-- orders.total already reflects the post-discount amount the buyer pays.
ALTER TABLE orders ADD COLUMN promo_code_id TEXT;
ALTER TABLE orders ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;
