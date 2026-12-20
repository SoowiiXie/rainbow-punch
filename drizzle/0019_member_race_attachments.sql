-- R1: photos belong to members, independently of race entry lifetime.
-- Keep the old table and object keys unchanged for compatibility/recovery.
-- Only the newest active photo per member is carried forward; any duplicate
-- legacy objects remain private and require a separately approved cleanup.
CREATE TABLE member_race_attachments (
  id TEXT PRIMARY KEY NOT NULL,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE RESTRICT,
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
CREATE UNIQUE INDEX member_race_attachments_current
  ON member_race_attachments(member_id) WHERE status='active';
INSERT INTO member_race_attachments
  (id,member_id,object_key,filename,content_type,size,status,uploaded_by,created_at,updated_at,deleted_at)
SELECT id,member_id,object_key,filename,content_type,size,status,uploaded_by,created_at,updated_at,deleted_at
FROM (
  SELECT a.*,e.member_id,
    ROW_NUMBER() OVER (PARTITION BY e.member_id ORDER BY a.created_at DESC,a.id DESC) AS photo_order
  FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id
  WHERE a.status='active'
)
WHERE photo_order=1;
