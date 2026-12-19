-- Supplement values for staff-enrolled race entries (stage 6).
-- Staff enroll members; members only fill missing fields via expiring link.
-- profile_source maps a field to permanent member data carried in automatically.
ALTER TABLE race_fields ADD COLUMN profile_source TEXT
  CHECK(profile_source IS NULL OR profile_source IN
    ('name','nickname','contact','emergency_contact','birthday','weight','preference'));
CREATE TABLE race_field_values (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES race_entries(id) ON DELETE CASCADE,
  field_id TEXT NOT NULL REFERENCES race_fields(id) ON DELETE CASCADE,
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 5000),
  checked_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(entry_id, field_id)
);
CREATE INDEX race_field_values_entry ON race_field_values(entry_id, field_id);
