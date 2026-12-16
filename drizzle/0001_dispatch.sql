CREATE TABLE dispatch_members (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  nickname TEXT NOT NULL,
  weight REAL,
  preference TEXT NOT NULL,
  active INTEGER NOT NULL CHECK(active IN (0,1)),
  notes TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE dispatch_practices (
  id TEXT PRIMARY KEY NOT NULL,
  date TEXT NOT NULL,
  venue TEXT NOT NULL,
  venue_key TEXT NOT NULL,
  starts TEXT NOT NULL,
  ends TEXT NOT NULL,
  notes TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  UNIQUE(date, venue_key, starts, ends)
);
--> statement-breakpoint
CREATE TABLE dispatch_boats (
  id TEXT PRIMARY KEY NOT NULL,
  practice_id TEXT NOT NULL REFERENCES dispatch_practices(id),
  name_key TEXT NOT NULL,
  details TEXT NOT NULL CHECK(json_valid(details)),
  seats TEXT NOT NULL CHECK(json_valid(seats)),
  version INTEGER NOT NULL DEFAULT 1,
  snapshot_id TEXT,
  UNIQUE(practice_id, name_key)
);
--> statement-breakpoint
CREATE TABLE dispatch_publications (
  id TEXT PRIMARY KEY NOT NULL,
  boat_id TEXT REFERENCES dispatch_boats(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  visible INTEGER NOT NULL CHECK(visible IN (0,1)),
  data TEXT NOT NULL CHECK(json_valid(data))
);
