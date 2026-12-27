-- Preserve original recorder credit. Ownership is a separate overlay.
ALTER TABLE rep_accounts ADD COLUMN removed_at TEXT;
CREATE TABLE rep_sale_owners (
 brand_id TEXT NOT NULL, sale_id TEXT NOT NULL, owner_rep_id TEXT,
 updated_at TEXT NOT NULL, updated_by TEXT NOT NULL,
 PRIMARY KEY(brand_id,sale_id)
);
CREATE INDEX rep_sale_owner ON rep_sale_owners(brand_id,owner_rep_id);
