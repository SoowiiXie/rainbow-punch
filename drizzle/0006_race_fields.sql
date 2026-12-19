-- Generic, configurable field definitions for a draft race.
-- Definitions only: no registrant answers or personal data are stored here.
CREATE TABLE race_fields (
  id TEXT PRIMARY KEY NOT NULL,
  race_id TEXT NOT NULL REFERENCES race_events(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 80),
  field_type TEXT NOT NULL CHECK(field_type IN ('text','textarea','number','date','select','checkbox')),
  required INTEGER NOT NULL DEFAULT 0 CHECK(required IN (0,1)),
  options TEXT CHECK(options IS NULL OR length(options) BETWEEN 2 AND 4000),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order BETWEEN 0 AND 9999),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((field_type = 'select' AND options IS NOT NULL) OR (field_type <> 'select' AND options IS NULL))
);
CREATE UNIQUE INDEX race_fields_race_label_unique ON race_fields(race_id, lower(trim(label)));
CREATE INDEX race_fields_race_order ON race_fields(race_id, sort_order, created_at, id);
