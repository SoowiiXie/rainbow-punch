-- 2.0 第七階段 7-13：只加索引，不改資料。
-- 本人應收：主鍵是 (fee_id, member_id)，依隊員查詢只能掃過全隊的應收；首頁每次開啟會查兩次、繳費頁一次。
CREATE INDEX fee_entries_member ON fee_entries(member_id, fee_id);
--> statement-breakpoint
-- 即時事件送出前重新驗證、登出其他裝置時，依帳號找登入紀錄。
CREATE INDEX sessions_account ON sessions(account_id);
