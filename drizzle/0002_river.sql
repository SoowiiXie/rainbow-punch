CREATE TABLE river_cameras (
  id TEXT PRIMARY KEY NOT NULL,
  location TEXT NOT NULL,
  name TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_code TEXT NOT NULL,
  provider TEXT NOT NULL,
  image_url TEXT NOT NULL,
  watch_url TEXT NOT NULL,
  backup_url TEXT NOT NULL,
  description TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('embed','image','link','pending')),
  sort_order INTEGER NOT NULL CHECK(sort_order BETWEEN 0 AND 9999),
  active INTEGER NOT NULL CHECK(active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1
);
