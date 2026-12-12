-- Module 5: seller's own free-text tracking label on a listing (never used
-- for catalog dedup/matching — that's the whole point of a structured SKU).
ALTER TABLE product_listings ADD COLUMN seller_reference TEXT;
