CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  username TEXT UNIQUE NOT NULL,
  position TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('super', 'admin')),
  active INTEGER NOT NULL CHECK(active IN (0, 1)),
  password_hash TEXT NOT NULL,
  must_change INTEGER NOT NULL CHECK(must_change IN (0, 1)),
  auth_version INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  auth_version INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE login_limits (
  scope TEXT PRIMARY KEY NOT NULL,
  attempts INTEGER NOT NULL,
  until INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE notices (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  category TEXT NOT NULL,
  publish_date TEXT NOT NULL,
  link_url TEXT,
  link_label TEXT,
  pinned INTEGER NOT NULL CHECK(pinned IN (0, 1)),
  visible INTEGER NOT NULL CHECK(visible IN (0, 1)),
  created_at TEXT NOT NULL,
  created_by TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  occurred_at TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE site_settings (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
