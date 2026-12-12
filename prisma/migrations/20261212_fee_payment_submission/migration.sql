-- Lets a seller self-serve submit proof of an off-platform fee payment
-- instead of only waiting for an admin to notice and chase them.
-- status now has three values: 'unpaid' | 'pending_review' | 'paid'.
ALTER TABLE service_fees ADD COLUMN payment_reference TEXT;
ALTER TABLE service_fees ADD COLUMN payment_proof_url TEXT;
ALTER TABLE service_fees ADD COLUMN submitted_at TEXT;

CREATE INDEX IF NOT EXISTS idx_service_fees_seller_status ON service_fees(seller_id, status);
