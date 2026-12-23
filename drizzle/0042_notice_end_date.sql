-- 公告顯示到哪一天（含當天，臺北日期）；空白代表不自動下架。到期後從現行公告移到「歷史公告」，資料不刪除。
-- 既有公告維持空白，行為不變；新公告的預設日期由程式決定（modules/notices/dates.js）。
ALTER TABLE notices ADD COLUMN end_date TEXT;
