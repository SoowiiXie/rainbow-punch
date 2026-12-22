-- 2.0 第七階段 7-5：實際出席。以練習日計，與意願、排船分開儲存；只新增欄位與資料表，不修改既有資料，也不回填歷史。
-- attendance_finalized_at 有值才是正式出席紀錄。attendance_version 為當日出席的版本，每次登記、結案與更正都遞增。
ALTER TABLE practice_days ADD COLUMN attendance_finalized_at TEXT;
--> statement-breakpoint
ALTER TABLE practice_days ADD COLUMN attendance_finalized_by TEXT REFERENCES accounts(id) ON DELETE SET NULL;
--> statement-breakpoint
ALTER TABLE practice_days ADD COLUMN attendance_version INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
-- 結案前只存例外與手動加入的人，其餘應到者即時取自已公布船次；結案時寫入完整名單，之後改船不影響這裡。
-- expected 為是否應到，與 status 分開：臨時出席是 expected=0、present。
CREATE TABLE practice_attendance (
  practice_day_id TEXT NOT NULL REFERENCES practice_days(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE RESTRICT,
  expected INTEGER NOT NULL CHECK(expected IN (0, 1)),
  status TEXT NOT NULL CHECK(status IN ('pending', 'present', 'no_show', 'excused', 'not_expected')),
  note TEXT NOT NULL DEFAULT '' CHECK(length(note) <= 200),
  source TEXT NOT NULL CHECK(source IN ('roster', 'manual')),
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  updated_by_account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  PRIMARY KEY (practice_day_id, member_id),
  CHECK((expected = 1 AND status <> 'not_expected') OR (expected = 0 AND status IN ('present', 'not_expected')))
);
--> statement-breakpoint
CREATE INDEX practice_attendance_member ON practice_attendance(member_id, practice_day_id);
