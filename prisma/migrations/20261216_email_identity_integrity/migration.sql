-- Email identity integrity + working rate limits.
--
-- Context: a user could register twice on the same mailbox — the second
-- address a typo of the first — because /api/auth/become-seller always
-- created a new user. Application code now normalizes and upgrades instead;
-- these constraints enforce it in the data.

-- 1. Canonicalize existing addresses. If two rows collide here, the unique
--    index below fails loudly rather than silently merging two people.
UPDATE users
   SET email = lower(trim(email))
 WHERE email <> lower(trim(email));

-- 2. One account per mailbox, case-insensitively. The column's own UNIQUE
--    constraint is case-SENSITIVE, so "A@x.com" and "a@x.com" were two
--    accounts. This expression index also backs the lower(email) lookups in
--    the signin/signup routes.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users(lower(email));

-- 3. rate_limits was never created in production, and rateLimit() fails open,
--    so every limiter in the app (signin included) silently allowed everything.
CREATE TABLE IF NOT EXISTS rate_limits (
  id          TEXT PRIMARY KEY,
  identifier  TEXT NOT NULL,          -- IP address or user identifier
  timestamp   INTEGER NOT NULL,       -- Unix timestamp in milliseconds
  path        TEXT,                   -- API path being rate limited
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Matches the (identifier, timestamp) filter used by every rate-limit query.
CREATE INDEX IF NOT EXISTS idx_rate_limits_identifier_ts
  ON rate_limits(identifier, timestamp);
