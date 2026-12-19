-- Split emergency contact into name / phone (staff confirmed they are
-- separate fields), and drop the personal-data notice version columns
-- (notice_version / notice_confirmed_at) per staff decision. The legacy
-- emergency_contact column is retained for schema compatibility but no
-- longer read or written by the app; existing values are split
-- conservatively below and the original text stays in the legacy column
-- so nothing is lost if the split guessed wrong:
--   * a trailing 10-digit mobile (optionally dashed ####-###-###) after a
--     name is moved to emergency_contact_phone, the rest to the name;
--   * a value that is only a phone number goes to the phone column;
--   * anything else is kept whole in emergency_contact_name for staff to
--     fix by hand (phone left empty).
-- Split checks use length/substr and short NOT GLOB patterns only:
-- long GLOB patterns fail on D1 with "pattern too complex".
-- race_fields is rebuilt only to widen the profile_source CHECK with the
-- new 'emergency_name' / 'emergency_phone' sources; the legacy
-- 'emergency_contact' source stays valid and renders name + phone joined.
-- member_profiles has no child tables, so it can be renamed aside.
-- race_fields is referenced by race_field_values and race_attachments;
-- with foreign keys on, renaming it would rewrite those references, so
-- the replacement table is built alongside and the child tables are
-- rebuilt onto it before the old tables are dropped. This works inside
-- the migration transaction without toggling foreign_keys.
ALTER TABLE member_profiles RENAME TO member_profiles_legacy_0017;
--> statement-breakpoint
CREATE TABLE member_profiles (
  member_id TEXT PRIMARY KEY NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  contact TEXT,
  emergency_contact TEXT,
  emergency_contact_name TEXT,
  emergency_contact_phone TEXT,
  birthday TEXT CHECK(birthday IS NULL OR birthday GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
INSERT INTO member_profiles (member_id, contact, emergency_contact,
  emergency_contact_name, emergency_contact_phone, birthday, notes,
  version, created_at, updated_at)
SELECT member_id, contact, emergency_contact,
  CASE
    WHEN ec IS NULL OR ec = '' THEN NULL
    WHEN length(ec) = 10 AND ec NOT GLOB '*[^0-9]*' THEN NULL
    WHEN length(ec) = 12 AND substr(ec, 5, 1) = '-' AND substr(ec, 9, 1) = '-'
      AND replace(ec, '-', '') NOT GLOB '*[^0-9]*' THEN NULL
    WHEN length(ec) > 12 AND substr(ec, -8, 1) = '-' AND substr(ec, -4, 1) = '-'
      AND replace(substr(ec, -12), '-', '') NOT GLOB '*[^0-9]*'
      AND substr(ec, -13, 1) NOT GLOB '[0-9]'
      THEN nullif(trim(substr(ec, 1, length(ec) - 12)), '')
    WHEN length(ec) > 10 AND substr(ec, -10) NOT GLOB '*[^0-9]*'
      AND substr(ec, -11, 1) NOT GLOB '[0-9]'
      THEN nullif(trim(substr(ec, 1, length(ec) - 10)), '')
    ELSE ec
  END,
  CASE
    WHEN ec IS NULL OR ec = '' THEN NULL
    WHEN length(ec) = 10 AND ec NOT GLOB '*[^0-9]*' THEN ec
    WHEN length(ec) = 12 AND substr(ec, 5, 1) = '-' AND substr(ec, 9, 1) = '-'
      AND replace(ec, '-', '') NOT GLOB '*[^0-9]*' THEN ec
    WHEN length(ec) > 12 AND substr(ec, -8, 1) = '-' AND substr(ec, -4, 1) = '-'
      AND replace(substr(ec, -12), '-', '') NOT GLOB '*[^0-9]*'
      AND substr(ec, -13, 1) NOT GLOB '[0-9]'
      THEN substr(ec, -12)
    WHEN length(ec) > 10 AND substr(ec, -10) NOT GLOB '*[^0-9]*'
      AND substr(ec, -11, 1) NOT GLOB '[0-9]'
      THEN substr(ec, -10)
    ELSE NULL
  END,
  birthday, notes, version, created_at, updated_at
FROM (SELECT *, trim(emergency_contact) AS ec FROM member_profiles_legacy_0017);
--> statement-breakpoint
DROP TABLE member_profiles_legacy_0017;
--> statement-breakpoint
CREATE TABLE race_fields_new_0017 (
  id TEXT PRIMARY KEY NOT NULL,
  race_id TEXT NOT NULL REFERENCES race_events(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK(length(trim(label)) BETWEEN 1 AND 80),
  field_type TEXT NOT NULL CHECK(field_type IN ('text','textarea','number','date','select','checkbox')),
  required INTEGER NOT NULL DEFAULT 0 CHECK(required IN (0,1)),
  options TEXT CHECK(options IS NULL OR length(options) BETWEEN 2 AND 4000),
  sort_order INTEGER NOT NULL DEFAULT 0 CHECK(sort_order BETWEEN 0 AND 9999),
  profile_source TEXT
    CHECK(profile_source IS NULL OR profile_source IN
      ('name','nickname','contact','emergency_contact','emergency_name',
       'emergency_phone','birthday','weight','preference')),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((field_type = 'select' AND options IS NOT NULL) OR (field_type <> 'select' AND options IS NULL))
);
--> statement-breakpoint
INSERT INTO race_fields_new_0017 (id, race_id, label, field_type, required,
  options, sort_order, profile_source, version, created_at, updated_at)
SELECT id, race_id, label, field_type, required, options,
  sort_order, profile_source, version, created_at, updated_at
FROM race_fields;
--> statement-breakpoint
CREATE TABLE race_field_values_new_0017 (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES race_entries(id) ON DELETE CASCADE,
  field_id TEXT NOT NULL REFERENCES race_fields_new_0017(id) ON DELETE CASCADE,
  value TEXT NOT NULL CHECK(length(value) BETWEEN 1 AND 5000),
  checked_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(entry_id, field_id)
);
--> statement-breakpoint
INSERT INTO race_field_values_new_0017 (id, entry_id, field_id, value,
  checked_at, version, created_at, updated_at)
SELECT id, entry_id, field_id, value, checked_at, version, created_at, updated_at
FROM race_field_values;
--> statement-breakpoint
CREATE TABLE race_attachments_new_0017 (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES race_entries(id) ON DELETE CASCADE,
  field_id TEXT REFERENCES race_fields_new_0017(id) ON DELETE SET NULL,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL CHECK(length(filename) BETWEEN 1 AND 200),
  content_type TEXT NOT NULL CHECK(content_type IN
    ('image/jpeg','image/png','application/pdf')),
  size INTEGER NOT NULL CHECK(size BETWEEN 1 AND 5242880),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','deleted')),
  uploaded_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  deleted_at TEXT
);
--> statement-breakpoint
INSERT INTO race_attachments_new_0017 (id, entry_id, field_id, object_key,
  filename, content_type, size, status, uploaded_by, created_at, updated_at,
  deleted_at)
SELECT id, entry_id, field_id, object_key, filename, content_type, size,
  status, uploaded_by, created_at, updated_at, deleted_at
FROM race_attachments;
--> statement-breakpoint
DROP TABLE race_field_values;
--> statement-breakpoint
DROP TABLE race_attachments;
--> statement-breakpoint
DROP TABLE race_fields;
--> statement-breakpoint
ALTER TABLE race_fields_new_0017 RENAME TO race_fields;
--> statement-breakpoint
ALTER TABLE race_field_values_new_0017 RENAME TO race_field_values;
--> statement-breakpoint
ALTER TABLE race_attachments_new_0017 RENAME TO race_attachments;
--> statement-breakpoint
CREATE UNIQUE INDEX race_fields_race_label_unique ON race_fields(race_id, lower(trim(label)));
--> statement-breakpoint
CREATE INDEX race_fields_race_order ON race_fields(race_id, sort_order, created_at, id);
--> statement-breakpoint
CREATE INDEX race_field_values_entry ON race_field_values(entry_id, field_id);
--> statement-breakpoint
CREATE INDEX race_attachments_entry ON race_attachments(entry_id, status, created_at, id);
