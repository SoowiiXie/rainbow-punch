-- 2.0 第七階段 7-1：賽季、練習日與每日練習意願。只新增資料表，不修改既有資料。
-- 意願、排船、出席是三種不同的資料：這裡只有意願。沒有列＝未填寫，不等於不參加。
CREATE TABLE seasons (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 60),
  start_date TEXT NOT NULL CHECK(length(start_date) = 10),
  end_date TEXT NOT NULL CHECK(length(end_date) = 10),
  status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'active', 'closed')),
  default_open_at TEXT,
  deadline_rule_json TEXT NOT NULL CHECK(json_valid(deadline_rule_json)),
  notes TEXT NOT NULL DEFAULT '' CHECK(length(notes) <= 1000),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(start_date <= end_date)
);
--> statement-breakpoint
-- 全隊普通練習一天一筆，只屬於一個賽季。開放與截止是已算好的確切時間（UTC），日後修改賽季規則不會影響既有日期。
CREATE TABLE practice_days (
  id TEXT PRIMARY KEY NOT NULL,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  practice_date TEXT NOT NULL UNIQUE CHECK(length(practice_date) = 10),
  venue TEXT NOT NULL DEFAULT '' CHECK(length(venue) <= 100),
  notes TEXT NOT NULL DEFAULT '' CHECK(length(notes) <= 500),
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'cancelled')),
  registration_mode TEXT NOT NULL DEFAULT 'auto' CHECK(registration_mode IN ('auto', 'closed')),
  opens_at TEXT,
  closes_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(opens_at IS NULL OR opens_at < closes_at)
);
--> statement-breakpoint
CREATE INDEX practice_days_season ON practice_days(season_id, practice_date);
--> statement-breakpoint
CREATE TABLE practice_intentions (
  practice_day_id TEXT NOT NULL REFERENCES practice_days(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE RESTRICT,
  response TEXT NOT NULL CHECK(response IN ('yes', 'no', 'maybe')),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 200),
  version INTEGER NOT NULL DEFAULT 1,
  responded_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  PRIMARY KEY (practice_day_id, member_id)
);
--> statement-breakpoint
CREATE INDEX practice_intentions_member ON practice_intentions(member_id, practice_day_id);
--> statement-breakpoint
-- 截止後對單一隊員限時開放；短效設定，撤銷即刪除，歷程留在 audit_log。
CREATE TABLE practice_intention_exceptions (
  practice_day_id TEXT NOT NULL REFERENCES practice_days(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  granted_by_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (practice_day_id, member_id)
);
--> statement-breakpoint
CREATE INDEX practice_intention_exceptions_member ON practice_intention_exceptions(member_id);
