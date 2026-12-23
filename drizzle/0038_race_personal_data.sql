-- 2.0 第七階段 7-11.5：國籍、生理性別、居住地址；證件附件類型；賽務資料的保留選擇與清除。
-- 只加欄位、索引與一張小表，既有隊員、帳號、LINE 綁定、名單與附件都不改。既有照片一律視為選手證照片。
-- 送件狀態沿用 race_entries.processing_status 與 confirmed_at（0007 建立後一直沒有使用，全部是 pending）：confirmed＝幹部已確認向主辦單位送件。
-- nationality 為 ISO 3166-1 兩碼，名稱由畫面依語言顯示；選項由程式驗證，日後增加不必重建資料表。
ALTER TABLE member_profiles ADD COLUMN nationality TEXT CHECK(nationality IS NULL OR length(nationality) = 2);
--> statement-breakpoint
ALTER TABLE member_profiles ADD COLUMN sex TEXT CHECK(sex IS NULL OR length(sex) BETWEEN 1 AND 20);
--> statement-breakpoint
ALTER TABLE member_profiles ADD COLUMN address TEXT CHECK(address IS NULL OR length(address) BETWEEN 1 AND 300);
--> statement-breakpoint
-- 隊員的選擇：keep 持續保留、files 送件後清除照片與證件附件、all 送件後清除全部指定賽務個資。NULL 為尚未選擇，視同保留。
ALTER TABLE member_profiles ADD COLUMN race_data_retention TEXT CHECK(race_data_retention IS NULL OR race_data_retention IN ('keep', 'files', 'all'));
--> statement-breakpoint
-- 已成立、等待執行的清除：與觸發它的操作在同一交易寫入，執行完清成 NULL；中途失敗由排程接手。
ALTER TABLE member_profiles ADD COLUMN race_data_clear_due_at TEXT;
--> statement-breakpoint
ALTER TABLE member_profiles ADD COLUMN race_data_clear_scope TEXT CHECK(race_data_clear_scope IS NULL OR race_data_clear_scope IN ('files', 'all'));
--> statement-breakpoint
ALTER TABLE member_profiles ADD COLUMN race_data_cleared_at TEXT;
--> statement-breakpoint
CREATE INDEX member_profiles_clear_due ON member_profiles(race_data_clear_due_at) WHERE race_data_clear_due_at IS NOT NULL;
--> statement-breakpoint
ALTER TABLE member_race_attachments ADD COLUMN kind TEXT NOT NULL DEFAULT 'athlete' CHECK(kind IN ('athlete', 'id_front', 'id_back'));
--> statement-breakpoint
DROP INDEX member_race_attachments_current;
--> statement-breakpoint
CREATE UNIQUE INDEX member_race_attachments_current ON member_race_attachments(member_id, kind) WHERE status = 'active';
--> statement-breakpoint
-- 等待刪除的 R2 物件：與附件標記刪除同一交易寫入，物件真的刪掉才移除這一列；留著就代表還沒刪乾淨，由排程重試。
CREATE TABLE race_file_deletions (
  object_key TEXT PRIMARY KEY NOT NULL,
  member_id TEXT REFERENCES dispatch_members(id) ON DELETE SET NULL,
  requested_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_failed_at TEXT
);
