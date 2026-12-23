-- 2.0 第七階段 7-10：活動收費方案、賽季練習費與應收異動（財務模組）。
-- 每場收費活動、每個計費賽季各對應一個既有的收費項目 fee_items；應收仍是 fee_entries，每人每項一筆。
-- 既有活動、賽季與收費項目不會有任何對應資料，因此不計費，也不產生歷史欠款。

-- 沒有列＝尚未設定收費方式（不計費，也不對隊員標示免費）。
CREATE TABLE fee_activities (
  activity_id TEXT PRIMARY KEY NOT NULL REFERENCES activities(id) ON DELETE RESTRICT,
  mode TEXT NOT NULL CHECK(mode IN ('free', 'priced', 'pending')),
  fee_id TEXT UNIQUE REFERENCES fee_items(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK(mode <> 'priced' OR fee_id IS NOT NULL)
);
--> statement-breakpoint
-- 單一費用就是只有一個方案。移除的方案改為停用，保留給已選擇的人查閱。
CREATE TABLE fee_activity_options (
  id TEXT PRIMARY KEY NOT NULL,
  activity_id TEXT NOT NULL REFERENCES fee_activities(activity_id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 60),
  amount INTEGER NOT NULL CHECK(amount >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX fee_activity_options_activity ON fee_activity_options(activity_id, sort_order);
--> statement-breakpoint
-- 暫定練習費：min(有效參加意願日數 × daily_rate, season_cap)。
CREATE TABLE fee_seasons (
  season_id TEXT PRIMARY KEY NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  fee_id TEXT NOT NULL UNIQUE REFERENCES fee_items(id) ON DELETE RESTRICT,
  daily_rate INTEGER NOT NULL CHECK(daily_rate >= 0),
  season_cap INTEGER NOT NULL CHECK(season_cap >= 0),
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0, 1)),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
-- 自動應收的每次變動一列，只增不改；id 遞增。paid 為變動當時是否已登記繳款。
CREATE TABLE fee_entry_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fee_id TEXT NOT NULL REFERENCES fee_items(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE RESTRICT,
  previous_amount INTEGER NOT NULL,
  next_amount INTEGER NOT NULL CHECK(next_amount <> previous_amount),
  reason TEXT NOT NULL,
  detail TEXT,
  paid INTEGER NOT NULL CHECK(paid IN (0, 1)),
  changed_at TEXT NOT NULL,
  actor_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL
);
--> statement-breakpoint
CREATE INDEX fee_entry_changes_entry ON fee_entry_changes(fee_id, member_id, id);
--> statement-breakpoint
CREATE INDEX fee_entry_changes_member ON fee_entry_changes(member_id);
--> statement-breakpoint
-- 登記繳款後應收有變動，待財務處理；繳款資料與證明不受影響。
ALTER TABLE fee_entries ADD COLUMN review_reason TEXT CHECK(review_reason IS NULL OR review_reason IN ('cancelled', 'amount_changed'));
--> statement-breakpoint
-- 報名當時選的方案與金額；之後改價不影響。fee_amount 為 NULL＝沒有計費（免費、費用待定或未設定）。
ALTER TABLE activity_registrations ADD COLUMN fee_option_id TEXT REFERENCES fee_activity_options(id) ON DELETE RESTRICT;
--> statement-breakpoint
ALTER TABLE activity_registrations ADD COLUMN fee_option_name TEXT;
--> statement-breakpoint
ALTER TABLE activity_registrations ADD COLUMN fee_amount INTEGER CHECK(fee_amount IS NULL OR fee_amount >= 0);
--> statement-breakpoint
ALTER TABLE activity_registration_changes ADD COLUMN fee_option_name TEXT;
--> statement-breakpoint
ALTER TABLE activity_registration_changes ADD COLUMN fee_amount INTEGER;
