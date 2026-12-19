-- One-member-one-race expiring links. Only the SHA-256 hash of the token is
-- stored; the plaintext token is shown to staff once at creation time.
-- The short-lived member session exchanged from a link is likewise hashed.
CREATE TABLE race_links (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  race_id TEXT NOT NULL REFERENCES race_events(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  session_hash TEXT UNIQUE CHECK(session_hash IS NULL OR length(session_hash) = 64),
  session_expires_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX race_links_race_member ON race_links(race_id, member_id, created_at, id);
CREATE INDEX race_links_expiry ON race_links(expires_at, revoked_at);
