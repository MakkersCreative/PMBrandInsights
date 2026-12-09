ALTER TABLE event_sales ADD COLUMN revision INTEGER NOT NULL DEFAULT 0;
CREATE TABLE report_audit (
 id TEXT PRIMARY KEY, brand_id TEXT NOT NULL, event_id TEXT NOT NULL,
 action TEXT NOT NULL, target_id TEXT NOT NULL, before_json TEXT NOT NULL,
 after_json TEXT NOT NULL, reason TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX report_audit_event ON report_audit(brand_id,event_id,created_at);
