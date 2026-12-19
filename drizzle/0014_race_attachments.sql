-- Stage 8: race supplement attachments. File bodies live in a private R2
-- bucket bound as ATTACHMENTS; D1 only stores the object key and metadata.
-- The bucket is not bound yet: code checks env.ATTACHMENTS and returns 503
-- until staff create the private bucket and add the binding (see
-- docs/race-registration-launch-checklist.md). object_key never contains
-- the original filename or member name. Deletion is soft (status/deleted_at)
-- plus removing the R2 object; audit rows never record the filename.
CREATE TABLE race_attachments (
  id TEXT PRIMARY KEY NOT NULL,
  entry_id TEXT NOT NULL REFERENCES race_entries(id) ON DELETE CASCADE,
  field_id TEXT REFERENCES race_fields(id) ON DELETE SET NULL,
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
CREATE INDEX race_attachments_entry ON race_attachments(entry_id, status, created_at, id);
