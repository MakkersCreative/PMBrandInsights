ALTER TABLE responses ADD COLUMN marketing_opt_in INTEGER NOT NULL DEFAULT 0 CHECK(marketing_opt_in IN(0,1));
CREATE TABLE email_preferences (
 brand_id TEXT NOT NULL,email TEXT NOT NULL,opted_in INTEGER NOT NULL DEFAULT 0 CHECK(opted_in IN(0,1)),
 opted_in_at TEXT,unsubscribed_at TEXT,unsubscribe_token TEXT NOT NULL UNIQUE,
 PRIMARY KEY(brand_id,email)
);
INSERT OR IGNORE INTO email_preferences(brand_id,email,unsubscribe_token)
 SELECT brand_id,lower(trim(email)),lower(hex(randomblob(24))) FROM responses WHERE trim(email)<>'' GROUP BY brand_id,lower(trim(email));
CREATE TABLE email_campaigns (
 id TEXT PRIMARY KEY,brand_id TEXT NOT NULL,event_id TEXT,purpose TEXT NOT NULL CHECK(purpose IN('event','updates')),
 subject TEXT NOT NULL,body TEXT NOT NULL,from_email TEXT NOT NULL,payload_hash TEXT NOT NULL,created_at TEXT NOT NULL,
 delivery TEXT NOT NULL DEFAULT 'draft' CHECK(delivery IN('draft','dashboard')),
 send_lock_until INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE email_recipients (
 campaign_id TEXT NOT NULL,email TEXT NOT NULL,name TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN('pending','sent','skipped','review')),sent_at TEXT,
 PRIMARY KEY(campaign_id,email)
);
CREATE INDEX email_campaign_brand ON email_campaigns(brand_id,created_at);
