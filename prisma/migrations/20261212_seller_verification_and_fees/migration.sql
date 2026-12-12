-- Seller verification tier (manual doc review + track record) and the schema
-- foundation for fee-credit-limit enforcement, catalog duplicate flagging,
-- and auction approval gating. See security-audit.md context / the planning
-- conversation for the full rationale.

-- Verification applications: one row per application a seller submits.
-- status: 'pending' | 'approved' | 'rejected'
CREATE TABLE IF NOT EXISTS seller_verifications (
  id                TEXT    PRIMARY KEY,
  seller_id         TEXT    NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  id_document_url   TEXT    NOT NULL,
  business_doc_url  TEXT,
  notes             TEXT,                               -- seller-provided context
  status            TEXT    NOT NULL DEFAULT 'pending',
  reviewed_by        TEXT    REFERENCES profiles(id),
  review_note       TEXT,                                -- admin-provided reason
  submitted_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  reviewed_at       TEXT,
  created_at        TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_seller_verifications_seller_id ON seller_verifications(seller_id);
CREATE INDEX IF NOT EXISTS idx_seller_verifications_status    ON seller_verifications(status);

-- profiles: current verification tier (independent of role — a seller can be
-- demoted back to 'none' by the auto-revert check without losing seller role).
ALTER TABLE profiles ADD COLUMN verification_status TEXT NOT NULL DEFAULT 'none';
ALTER TABLE profiles ADD COLUMN verified_at TEXT;

CREATE INDEX IF NOT EXISTS idx_profiles_verification_status ON profiles(verification_status);

-- products: catalog entries created by a verified seller go live immediately
-- (needs_review = 1) instead of waiting on approval_status = 'pending'.
-- duplicate_of points at the catalog entry a similarity check flagged as a
-- likely match, for the admin merge queue — set by application code, not a
-- real foreign key (SQLite FK enforcement is off here, same as elsewhere).
ALTER TABLE products ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN duplicate_of TEXT;

CREATE INDEX IF NOT EXISTS idx_products_needs_review ON products(needs_review);

-- auctions: unverified sellers' auctions now require approval before going
-- live; verified sellers skip the gate (approval_status defaults to
-- 'approved' so every existing, already-live auction is unaffected) but get
-- flagged via needs_review for the same post-hoc spot-check queue as products.
ALTER TABLE auctions ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';
ALTER TABLE auctions ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_auctions_approval_status ON auctions(approval_status);

-- Fee settings: move the previously-hardcoded 5% order fee into the same
-- settings-driven path as pre_order/auction, plus the credit-limit lockout
-- thresholds (seller selling activity is blocked once unpaid fees cross the
-- limit or the oldest unpaid fee is older than the overdue window).
INSERT OR IGNORE INTO settings (id, key, value) VALUES
  ('sf_sales_fee',      'sales_service_fee_rate', '0.05'),
  ('fee_credit_limit',  'fee_credit_limit',       '2000'),
  ('fee_overdue_days',  'fee_overdue_days',       '30');
