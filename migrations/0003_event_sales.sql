CREATE TABLE sales_access (
 brand_id TEXT NOT NULL, event_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1,
 PRIMARY KEY(brand_id,event_id)
);
CREATE TABLE event_sales (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL, event_id TEXT NOT NULL,
 product TEXT NOT NULL CHECK(product IN ('cocktail','blanco','reposado','pour')),
 quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
 tasted INTEGER NOT NULL CHECK(tasted IN (0,1)),
 unit_cents INTEGER, created_at TEXT NOT NULL, voided_at TEXT,
 channel TEXT NOT NULL CHECK(channel IN ('off_premise','on_premise')),
 access_version INTEGER NOT NULL
);
CREATE INDEX event_sales_event ON event_sales(brand_id,event_id,created_at);
CREATE TABLE sales_prices (
 brand_id TEXT NOT NULL,event_id TEXT NOT NULL, cocktail INTEGER,blanco INTEGER,reposado INTEGER,pour INTEGER,
 PRIMARY KEY(brand_id,event_id)
);
