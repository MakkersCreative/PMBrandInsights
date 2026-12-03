CREATE TABLE stock_requests (
  id TEXT PRIMARY KEY,
  brand_id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('bar','restaurant','liquor_store')),
  business_name TEXT NOT NULL,
  city TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX stock_requests_brand_event ON stock_requests(brand_id,event_id,created_at);
