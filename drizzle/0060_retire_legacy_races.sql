-- 舊賽事自訂表及個人補件連結退役；共用隊員附件及現有名單、送件、指派不變。
-- 舊照片可能已由 0019 移至共用附件。只排入沒有有效引用的物件，由既有排程重試。
INSERT INTO race_file_deletions (object_key,member_id,requested_at)
SELECT a.object_key,e.member_id,strftime('%Y-%m-%dT%H:%M:%fZ','now')
FROM race_attachments a JOIN race_entries e ON e.id=a.entry_id
WHERE NOT EXISTS (SELECT 1 FROM member_race_attachments m WHERE m.object_key=a.object_key AND m.status='active')
ON CONFLICT DO NOTHING;
DROP TABLE race_field_values;
DROP TABLE race_attachments;
DROP TABLE race_fields;
DROP TABLE race_links;

-- 不依賴 foreign_keys=OFF（D1 不支援在交易內關閉外鍵）。
-- 先複製父子表至完整新結構，再依子→父順序移除舊表，避免 ON DELETE CASCADE 清掉名單。
CREATE TABLE race_events_new_0060 (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 120),
  status TEXT NOT NULL DEFAULT 'draft',
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  groups_json TEXT NOT NULL DEFAULT '["公開組","混合組","女子組"]',
  activity_id TEXT REFERENCES activities(id) ON DELETE RESTRICT
);
INSERT INTO race_events_new_0060 SELECT id,name,status,version,created_at,updated_at,groups_json,activity_id FROM race_events;
CREATE TABLE race_entries_new_0060 (
  id TEXT PRIMARY KEY NOT NULL,
  race_id TEXT NOT NULL REFERENCES race_events_new_0060(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  processing_status TEXT NOT NULL DEFAULT 'pending' CHECK(processing_status IN ('pending','confirmed','rejected')),
  responded_at TEXT,
  confirmed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  group_name TEXT,
  UNIQUE(race_id,member_id),
  CHECK((processing_status = 'confirmed' AND confirmed_at IS NOT NULL)
    OR (processing_status <> 'confirmed' AND confirmed_at IS NULL))
);
INSERT INTO race_entries_new_0060 SELECT id,race_id,member_id,processing_status,responded_at,confirmed_at,version,created_at,updated_at,group_name FROM race_entries;
CREATE TABLE race_officers_new_0060 (
  race_id TEXT NOT NULL REFERENCES race_events_new_0060(id) ON DELETE CASCADE,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  assigned_by TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (race_id, account_id)
);
INSERT INTO race_officers_new_0060 SELECT race_id,account_id,assigned_by,created_at FROM race_officers;
DROP TABLE race_entries;
DROP TABLE race_officers;
DROP TABLE race_events;
ALTER TABLE race_events_new_0060 RENAME TO race_events;
ALTER TABLE race_entries_new_0060 RENAME TO race_entries;
ALTER TABLE race_officers_new_0060 RENAME TO race_officers;
CREATE UNIQUE INDEX race_events_activity ON race_events(activity_id) WHERE activity_id IS NOT NULL;
CREATE INDEX race_entries_race_status ON race_entries(race_id,processing_status,updated_at,id);
CREATE INDEX race_entries_member ON race_entries(member_id,race_id);
CREATE INDEX race_officers_account ON race_officers(account_id,race_id);
