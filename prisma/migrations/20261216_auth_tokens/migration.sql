-- One-time links mailed to a user: password reset and email change.
--
-- Only a SHA-256 hash of each token is stored. The token itself exists in the
-- email and nowhere else, so a leaked database export cannot be replayed as
-- a pile of working reset links.
--
-- purpose:   'password_reset' | 'email_change'
-- new_email: the address being moved to, for 'email_change' only (normalized).
-- expires_at: ISO-8601 UTC (toISOString), one hour after issue. Compared as a
--            string against another toISOString value, which sorts correctly.
-- used_at:   set exactly once, by the guarded UPDATE that consumes the token
--            (`... WHERE used_at IS NULL AND expires_at > ?`), which is what
--            makes a link single-use even under two simultaneous clicks.
--            Issuing a new link also stamps the user's older unused links of
--            the same purpose, so only the newest one works.
--
-- Rows are tiny and expire within the hour; pruning them belongs with the
-- sessions/rate_limits hygiene cron (module 5).
CREATE TABLE IF NOT EXISTS auth_tokens (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  purpose TEXT NOT NULL CHECK (purpose IN ('password_reset', 'email_change')),
  new_email TEXT,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- Every confirm looks a token up by its hash.
CREATE UNIQUE INDEX IF NOT EXISTS idx_auth_tokens_hash ON auth_tokens(token_hash);

-- Issuing a link retires the user's earlier unused links of the same purpose.
CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose ON auth_tokens(user_id, purpose);
