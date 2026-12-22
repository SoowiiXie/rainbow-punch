-- 2.0 第七階段 7-2：活動、報名與異動紀錄；賽事連結活動；活動與公告的自訂分類。
-- 既有資料不改：race_events 只加一個可空欄位，notices 不動（分類名稱仍存在 notices.category）。
CREATE TABLE activity_categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 40),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
-- kind 是業務類型，建立後不變；category 只是顯示分類，名稱叫「賽事」也不會變成賽事。
-- 活動日期與時間為台灣當地日期時間（可只有日期，或尚未決定）；報名與修改期限為 UTC 確切時間。
CREATE TABLE activities (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('general', 'race')),
  category_id TEXT REFERENCES activity_categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK(length(description) <= 3000),
  venue TEXT NOT NULL DEFAULT '' CHECK(length(venue) <= 200),
  start_date TEXT CHECK(start_date IS NULL OR length(start_date) = 10),
  start_time TEXT CHECK(start_time IS NULL OR length(start_time) = 5),
  end_date TEXT CHECK(end_date IS NULL OR length(end_date) = 10),
  end_time TEXT CHECK(end_time IS NULL OR length(end_time) = 5),
  cover_key TEXT UNIQUE,
  cover_type TEXT CHECK(cover_type IS NULL OR cover_type IN ('image/jpeg', 'image/png')),
  cover_size INTEGER,
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'published', 'cancelled')),
  registration_opens_at TEXT,
  registration_closes_at TEXT,
  modification_closes_at TEXT,
  cancelled_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(start_time IS NULL OR start_date IS NOT NULL),
  CHECK(end_date IS NULL OR (start_date IS NOT NULL AND end_date >= start_date)),
  CHECK(end_time IS NULL OR start_time IS NOT NULL),
  CHECK(registration_opens_at IS NULL OR registration_closes_at IS NULL OR registration_opens_at < registration_closes_at),
  CHECK(status = 'draft' OR registration_closes_at IS NOT NULL),
  CHECK((status = 'cancelled') = (cancelled_at IS NOT NULL)),
  CHECK((cover_key IS NULL) = (cover_type IS NULL) AND (cover_key IS NULL) = (cover_size IS NULL))
);
--> statement-breakpoint
CREATE INDEX activities_list ON activities(status, start_date);
--> statement-breakpoint
-- 目前的報名狀態；沒有列＝未回覆。joined 即報名完成，不需審核；取消改為 declined，不刪除。
CREATE TABLE activity_registrations (
  activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE RESTRICT,
  status TEXT NOT NULL CHECK(status IN ('joined', 'declined')),
  version INTEGER NOT NULL DEFAULT 1,
  responded_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  PRIMARY KEY (activity_id, member_id)
);
--> statement-breakpoint
CREATE INDEX activity_registrations_member ON activity_registrations(member_id, activity_id);
--> statement-breakpoint
-- 每次真正的狀態變化一列，只增不改；id 遞增，可當財務讀取的游標。group_name 為取消當下的原賽事組別。
CREATE TABLE activity_registration_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  activity_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  registration_version INTEGER NOT NULL,
  previous_status TEXT CHECK(previous_status IS NULL OR previous_status IN ('joined', 'declined')),
  next_status TEXT NOT NULL CHECK(next_status IN ('joined', 'declined')),
  group_name TEXT,
  source TEXT NOT NULL CHECK(source IN ('member', 'staff', 'mcp', 'link')),
  changed_at TEXT NOT NULL,
  actor_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  UNIQUE (activity_id, member_id, registration_version),
  FOREIGN KEY (activity_id, member_id) REFERENCES activity_registrations(activity_id, member_id) ON DELETE RESTRICT
);
--> statement-breakpoint
ALTER TABLE race_events ADD COLUMN activity_id TEXT REFERENCES activities(id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX race_events_activity ON race_events(activity_id) WHERE activity_id IS NOT NULL;
--> statement-breakpoint
CREATE TABLE notice_categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE CHECK(length(trim(name)) BETWEEN 1 AND 40),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
-- 原本寫死在程式的五個分類。
INSERT INTO notice_categories (id, name, sort_order, created_at, updated_at) VALUES
  ('00000000-0000-4000-8000-0000000c0001', '練習通知', 10, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('00000000-0000-4000-8000-0000000c0002', '隊務公告', 20, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('00000000-0000-4000-8000-0000000c0003', '聚餐活動', 30, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('00000000-0000-4000-8000-0000000c0004', '新生招募', 40, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('00000000-0000-4000-8000-0000000c0005', '其他', 50, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
--> statement-breakpoint
-- 既有公告若用了清單以外的分類也一併建立，不留下無法編輯的公告。
INSERT INTO notice_categories (id, name, sort_order, created_at, updated_at)
SELECT '00000000-0000-4000-8000-0000000d' || printf('%04d', ROW_NUMBER() OVER (ORDER BY category)), category, 90,
  strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
FROM (SELECT DISTINCT category FROM notices WHERE length(trim(category)) BETWEEN 1 AND 40 AND category NOT IN (SELECT name FROM notice_categories));
