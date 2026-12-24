-- 採買登記：活動新增「採買」類型，隊員可複選商品、尺寸與數量。既有活動、報名與收費方案都不變。
-- kind 有 CHECK 且 activities 被多張表參照，重建會連帶刪除譯文，因此另加 collect：
-- NULL＝一般活動或賽事；order＝採買（隊員自己選）；dues＝指定應繳，預留，目前程式不開放。只有截止時間，沒有活動日期。
ALTER TABLE activities ADD COLUMN collect TEXT CHECK(collect IS NULL OR (collect IN ('order', 'dues') AND kind = 'general' AND start_date IS NULL AND start_time IS NULL AND end_date IS NULL));
--> statement-breakpoint
-- 商品：同一商品各尺寸同價。sold_out 仍看得到但不能再選；removed 不再顯示，保留給既有明細參照。
CREATE TABLE fee_activity_items (
  id TEXT PRIMARY KEY NOT NULL,
  activity_id TEXT NOT NULL REFERENCES fee_activities(activity_id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 60),
  amount INTEGER NOT NULL CHECK(amount >= 0),
  max_per_member INTEGER CHECK(max_per_member IS NULL OR max_per_member BETWEEN 1 AND 99),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'sold_out', 'removed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX fee_activity_items_activity ON fee_activity_items(activity_id, sort_order);
--> statement-breakpoint
-- 尺寸：沒有列＝這個商品不分尺寸。
CREATE TABLE fee_activity_item_sizes (
  id TEXT PRIMARY KEY NOT NULL,
  item_id TEXT NOT NULL REFERENCES fee_activity_items(id) ON DELETE RESTRICT,
  name TEXT NOT NULL CHECK(length(trim(name)) BETWEEN 1 AND 30),
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active', 'sold_out', 'removed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX fee_activity_item_sizes_item ON fee_activity_item_sizes(item_id, sort_order);
--> statement-breakpoint
-- 每人目前的登記明細，保存送出當下的名稱、尺寸、單價與數量。registration_version 對應報名版本；修改後只留最新版本，歷史在 activity_registration_changes.items_json。
CREATE TABLE activity_order_lines (
  activity_id TEXT NOT NULL,
  member_id TEXT NOT NULL,
  registration_version INTEGER NOT NULL,
  line_no INTEGER NOT NULL,
  item_id TEXT NOT NULL REFERENCES fee_activity_items(id) ON DELETE RESTRICT,
  size_id TEXT REFERENCES fee_activity_item_sizes(id) ON DELETE RESTRICT,
  item_name TEXT NOT NULL,
  size_name TEXT,
  unit_price INTEGER NOT NULL CHECK(unit_price >= 0),
  quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 99),
  PRIMARY KEY (activity_id, member_id, registration_version, line_no),
  FOREIGN KEY (activity_id, member_id) REFERENCES activity_registrations(activity_id, member_id) ON DELETE RESTRICT,
  CHECK((size_id IS NULL) = (size_name IS NULL))
);
--> statement-breakpoint
CREATE INDEX activity_order_lines_item ON activity_order_lines(item_id);
--> statement-breakpoint
-- items＝狀態沒變、只改了採買明細；不是重新報名。items_json 為該次的完整明細，取消時為取消前的明細。
ALTER TABLE activity_registration_changes ADD COLUMN change_type TEXT NOT NULL DEFAULT 'status' CHECK(change_type IN ('status', 'items'));
--> statement-breakpoint
ALTER TABLE activity_registration_changes ADD COLUMN items_json TEXT;
