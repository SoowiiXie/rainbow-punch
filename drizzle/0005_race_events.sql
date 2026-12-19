CREATE TABLE race_events (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  interest_deadline TEXT,
  supplement_deadline TEXT,
  official_deadline TEXT,
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(interest_deadline IS NULL OR supplement_deadline IS NULL OR interest_deadline <= supplement_deadline),
  CHECK(supplement_deadline IS NULL OR official_deadline IS NULL OR supplement_deadline <= official_deadline),
  CHECK(interest_deadline IS NULL OR official_deadline IS NULL OR interest_deadline <= official_deadline)
);
