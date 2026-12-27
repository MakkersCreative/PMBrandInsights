CREATE TABLE rep_access_requests (
 id TEXT PRIMARY KEY,
 brand_id TEXT NOT NULL,
 name TEXT NOT NULL,
 email TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('rep','ambassador')),
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','declined')),
 requested_at TEXT NOT NULL,
 reviewed_at TEXT,
 rep_id TEXT,
 UNIQUE(brand_id,email)
);
CREATE INDEX rep_requests_status ON rep_access_requests(brand_id,status,requested_at);
