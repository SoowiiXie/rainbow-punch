-- 刪除舊欄位複本（阿水 2026/12/26 決定，避免歷史遺債）：
-- member_profiles.emergency_contact（0017 拆分前的合併欄，值已搬到姓名／電話新欄位）、
-- dispatch_members.social_type／social_account（0029 前的社群欄，值已搬到 line_contact_id／instagram_account）。
ALTER TABLE member_profiles DROP COLUMN emergency_contact;
--> statement-breakpoint
ALTER TABLE dispatch_members DROP COLUMN social_type;
--> statement-breakpoint
ALTER TABLE dispatch_members DROP COLUMN social_account;
