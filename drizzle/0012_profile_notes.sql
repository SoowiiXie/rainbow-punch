-- Member notes move from general data to race-registration (賽務) data:
-- member_profiles.notes is the only home now. Existing roster notes are
-- carried over (creating a notes-only profile when needed; appended when a
-- profile note already exists), then the roster column is cleared.
-- dispatch_members.notes is retained for schema compatibility but unused.
ALTER TABLE member_profiles ADD COLUMN notes TEXT;
--> statement-breakpoint
INSERT INTO member_profiles (member_id, notes, created_at, updated_at)
SELECT id, notes,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM dispatch_members
WHERE notes <> ''
  AND NOT EXISTS (SELECT 1 FROM member_profiles p WHERE p.member_id = dispatch_members.id);
--> statement-breakpoint
UPDATE member_profiles
SET notes = CASE
      WHEN notes IS NULL OR notes = '' THEN
        (SELECT m.notes FROM dispatch_members m WHERE m.id = member_profiles.member_id)
      WHEN notes = (SELECT m.notes FROM dispatch_members m WHERE m.id = member_profiles.member_id)
        THEN notes
      ELSE notes || char(10) ||
        (SELECT m.notes FROM dispatch_members m WHERE m.id = member_profiles.member_id)
    END,
    updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    version = version + 1
WHERE EXISTS (SELECT 1 FROM dispatch_members m
  WHERE m.id = member_profiles.member_id AND m.notes <> ''
    AND (member_profiles.notes IS NULL OR member_profiles.notes = ''
      OR member_profiles.notes <> m.notes));
--> statement-breakpoint
UPDATE dispatch_members SET notes = '' WHERE notes <> '';
