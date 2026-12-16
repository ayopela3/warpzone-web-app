-- Checkout is pay-first: the customer transfers by QR, uploads a screenshot,
-- and only then does the browser create the order. A timeout or a double tap
-- on that last request used to create a second order for money that was only
-- sent once, and the only way to notice was a customer complaining.
--
-- The browser now mints one key per attempt and resends the same key on a
-- retry. The route returns the order the key already made instead of making
-- another.
--
-- The index is partial so the orders that came before this change — all of
-- them with a NULL key — do not collide with each other.
ALTER TABLE orders ADD COLUMN idempotency_key TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_user_idempotency
  ON orders(user_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
