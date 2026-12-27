CREATE TABLE rep_accounts (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL,
 kind TEXT NOT NULL DEFAULT 'rep' CHECK(kind IN ('rep','ambassador')),
 status TEXT NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','active','disabled')),
 password_hash TEXT, password_salt TEXT, password_iterations INTEGER,
 auth_version INTEGER NOT NULL DEFAULT 1, verified_at TEXT, created_at TEXT NOT NULL, last_login_at TEXT,
 UNIQUE(brand_id,email)
);
CREATE TABLE rep_event_assignments (
 brand_id TEXT NOT NULL, rep_id TEXT NOT NULL, event_id TEXT NOT NULL,
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)), assigned_at TEXT NOT NULL, revoked_at TEXT,
 PRIMARY KEY(brand_id,rep_id,event_id)
);
CREATE INDEX rep_assignments_event ON rep_event_assignments(brand_id,event_id,active);
CREATE TABLE rep_account_tokens (
 token_hash TEXT PRIMARY KEY, brand_id TEXT NOT NULL, rep_id TEXT NOT NULL,
 expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL
);
CREATE TABLE rep_sessions (
 token_hash TEXT PRIMARY KEY, brand_id TEXT NOT NULL, rep_id TEXT NOT NULL,
 auth_version INTEGER NOT NULL, expires_at TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX rep_sessions_account ON rep_sessions(brand_id,rep_id);
ALTER TABLE event_sales ADD COLUMN rep_id TEXT;
ALTER TABLE event_sales ADD COLUMN rep_name TEXT;
CREATE INDEX sales_rep_event ON event_sales(brand_id,rep_id,event_id);
CREATE TABLE rep_sale_reviews (
 brand_id TEXT NOT NULL, sale_id TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('verified','flagged','unreviewed')),
 note TEXT NOT NULL DEFAULT '', reviewed_at TEXT, reviewed_by TEXT,
 PRIMARY KEY(brand_id,sale_id)
);
CREATE TABLE rep_activity (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL, rep_id TEXT, event_id TEXT,
 actor TEXT NOT NULL, action TEXT NOT NULL, target_id TEXT, details TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL
);
CREATE INDEX rep_activity_account ON rep_activity(brand_id,rep_id,created_at);
INSERT OR IGNORE INTO app_config(brand_id,key,value) VALUES('rimari','rep_accounts_required','0');

CREATE UNIQUE INDEX rep_recorded_once ON rep_activity(brand_id,action,target_id) WHERE action='sale_recorded';
