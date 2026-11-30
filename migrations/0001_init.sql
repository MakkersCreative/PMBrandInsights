CREATE TABLE events (id TEXT PRIMARY KEY, brand_id TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL DEFAULT '', venue TEXT NOT NULL DEFAULT '', url TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE INDEX events_brand ON events(brand_id,created_at);
CREATE TABLE app_config (brand_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY(brand_id,key));
CREATE TABLE responses (rid TEXT PRIMARY KEY, brand_id TEXT NOT NULL, event_id TEXT NOT NULL, edit_token TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', venue TEXT NOT NULL DEFAULT '', answers TEXT NOT NULL DEFAULT '{}', other TEXT NOT NULL DEFAULT '', clicks TEXT NOT NULL DEFAULT '{}', completed INTEGER NOT NULL DEFAULT 0, started_at TEXT NOT NULL, finished_at TEXT, user_agent TEXT);
CREATE INDEX responses_brand_event ON responses(brand_id,event_id,started_at);
CREATE TABLE rate_limits (brand_id TEXT NOT NULL, key TEXT NOT NULL, count INTEGER NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY(brand_id,key));
CREATE INDEX rate_limits_expiry ON rate_limits(expires_at);
INSERT INTO events VALUES('rimari_first','rimari','Rimari Tasting','','','https://rimaritequila.proofandmarket.com',datetime('now'),datetime('now'));
INSERT INTO app_config VALUES('rimari','current_event','rimari_first');
