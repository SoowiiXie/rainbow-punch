-- Member interest and staff processing state for a draft race.
-- Interest/status only: no supplement answers or personal documents are stored here.
CREATE TABLE race_entries (
  id TEXT PRIMARY KEY NOT NULL,
  race_id TEXT NOT NULL REFERENCES race_events(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  interest_status TEXT NOT NULL DEFAULT 'undecided'
    CHECK(interest_status IN ('interested','not_interested','undecided')),
  processing_status TEXT NOT NULL DEFAULT 'pending'
    CHECK(processing_status IN ('pending','confirmed','rejected')),
  responded_at TEXT,
  confirmed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(race_id, member_id),
  CHECK((processing_status = 'confirmed' AND confirmed_at IS NOT NULL)
    OR (processing_status <> 'confirmed' AND confirmed_at IS NULL))
);
CREATE INDEX race_entries_race_status ON race_entries(race_id, processing_status, interest_status, updated_at, id);
CREATE INDEX race_entries_member ON race_entries(member_id, race_id);
