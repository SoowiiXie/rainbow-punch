-- 隊員標籤：幹部自由取名（例如「2027 公開 A」），一個人可以有好幾個。只用來找人，不綁任何規則；只有幹部看得到。
CREATE TABLE member_tags (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 20),
  name_key TEXT NOT NULL UNIQUE,
  color TEXT NOT NULL DEFAULT 'blue',
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  version INTEGER NOT NULL DEFAULT 1 CHECK(version >= 1),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE member_tag_links (
  tag_id TEXT NOT NULL REFERENCES member_tags(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  PRIMARY KEY (tag_id, member_id)
);
--> statement-breakpoint
CREATE INDEX member_tag_links_member ON member_tag_links(member_id, tag_id);
