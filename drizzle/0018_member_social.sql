-- Social account is general member data but the only general field never
-- shown on the public member list; staff and the member edit form can
-- write it, the public list never returns it. updated_at tracks general
-- data changes (existing rows stay NULL until next edited).
ALTER TABLE dispatch_members ADD COLUMN social_type TEXT CHECK(social_type IS NULL OR social_type IN ('line','instagram'));
--> statement-breakpoint
ALTER TABLE dispatch_members ADD COLUMN social_account TEXT;
--> statement-breakpoint
ALTER TABLE dispatch_members ADD COLUMN updated_at TEXT;
