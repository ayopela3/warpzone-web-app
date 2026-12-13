-- Links an auction (Pokemon category) to a card in the pokemontcg.io catalog,
-- and stores daily market-price snapshots pulled from that free public API
-- (TCGplayer/CardMarket prices) so a price-history chart can be shown next to
-- the auction — there is no historical-price API available (Collectr has no
-- public API), so history is built up one snapshot at a time from today.

ALTER TABLE auctions ADD COLUMN pokemon_card_id TEXT;
ALTER TABLE auctions ADD COLUMN pokemon_card_name TEXT;
ALTER TABLE auctions ADD COLUMN pokemon_card_image TEXT;

CREATE TABLE IF NOT EXISTS pokemon_price_snapshots (
  id TEXT PRIMARY KEY,
  pokemon_card_id TEXT NOT NULL,
  captured_on TEXT NOT NULL,               -- date-only, 'YYYY-MM-DD'; one snapshot per card per day
  market_price REAL,                       -- TCGplayer "market" price (ungraded), NULL if unavailable
  low_price REAL,
  mid_price REAL,
  high_price REAL,
  cardmarket_avg REAL,                     -- CardMarket average sell price, NULL if unavailable
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (pokemon_card_id, captured_on)
);

CREATE INDEX IF NOT EXISTS idx_pokemon_price_snapshots_card ON pokemon_price_snapshots(pokemon_card_id);
CREATE INDEX IF NOT EXISTS idx_auctions_pokemon_card_id ON auctions(pokemon_card_id);
