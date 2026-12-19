ALTER TABLE dispatch_members ADD COLUMN serial_no INTEGER;
--> statement-breakpoint
UPDATE dispatch_members
SET serial_no = (
  SELECT COUNT(*) FROM dispatch_members other
  WHERE other.rowid <= dispatch_members.rowid
);
--> statement-breakpoint
CREATE UNIQUE INDEX dispatch_members_serial_no_idx ON dispatch_members(serial_no);
