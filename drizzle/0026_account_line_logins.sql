CREATE TABLE account_line_logins (
  account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  line_sub TEXT UNIQUE NOT NULL,
  line_name TEXT,
  linked_at TEXT NOT NULL
);
