ALTER TABLE accounts ADD COLUMN version INTEGER NOT NULL DEFAULT 1;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN created_at TEXT;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN updated_at TEXT;
