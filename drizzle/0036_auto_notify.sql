-- 2.0 第七階段 7-8.5：到達開放時間與即將截止的自動通知。只新增欄位，不修改既有資料。
-- NULL＝不自動通知（幹部取消勾選「通知隊員」，或本欄位建立前的資料）；有值＝只通知在這個時間之後才到期的事件。
ALTER TABLE practice_days ADD COLUMN auto_notify_from TEXT;
--> statement-breakpoint
ALTER TABLE activities ADD COLUMN auto_notify_from TEXT;
