CREATE TABLE line_bindings (
  line_user_id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL UNIQUE REFERENCES dispatch_members(id) ON DELETE CASCADE,
  bound_at TEXT NOT NULL
);
