-- Permanent member profile, registered once by staff (no member account).
-- Generic low-sensitivity fields only; no national ID / passport / documents.
-- All fields nullable so staff can fill them in gradually.
CREATE TABLE member_profiles (
  member_id TEXT PRIMARY KEY NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  contact TEXT,
  emergency_contact TEXT,
  birthday TEXT CHECK(birthday IS NULL OR birthday GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
  notice_version TEXT,
  notice_confirmed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
