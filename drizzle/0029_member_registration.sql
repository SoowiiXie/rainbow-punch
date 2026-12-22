-- 2.0 第二階段：LINE 首次註冊、既有主檔認領、社群帳號拆成兩欄、身分證字號／居留證號碼。
-- 社群帳號改為可同時保存。line_contact_id 是本人提供的好友搜尋 ID，與登入用的 account_line_logins.line_sub 無關。
-- 舊的 social_type／social_account 保留移轉當下的內容，程式不再讀寫，日後另行移除。
ALTER TABLE dispatch_members ADD COLUMN line_contact_id TEXT;
--> statement-breakpoint
ALTER TABLE dispatch_members ADD COLUMN instagram_account TEXT;
--> statement-breakpoint
UPDATE dispatch_members SET line_contact_id = social_account WHERE social_type = 'line' AND social_account <> '';
--> statement-breakpoint
UPDATE dispatch_members SET instagram_account = social_account WHERE social_type = 'instagram' AND social_account <> '';
--> statement-breakpoint
-- 身分證字號與新舊式居留證號碼共用；敏感個資，只供本人及賽務權限讀取。
ALTER TABLE member_profiles ADD COLUMN national_id TEXT CHECK(national_id IS NULL OR length(national_id) = 10);
--> statement-breakpoint
-- 專屬隊員的一次性認領連結；只存 token 雜湊。每位隊員最多一條尚未使用且未撤銷的連結。
CREATE TABLE member_claim_links (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  used_at TEXT,
  account_id TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX member_claim_links_open ON member_claim_links(member_id) WHERE revoked_at IS NULL AND used_at IS NULL;
--> statement-breakpoint
-- LINE 已驗證、尚未填完註冊表單的暫存身分（30 分鐘）。只存 Cookie token 的雜湊。
CREATE TABLE line_registrations (
  token_hash TEXT PRIMARY KEY NOT NULL CHECK(length(token_hash) = 64),
  line_sub TEXT NOT NULL,
  line_name TEXT,
  line_picture TEXT,
  claim_id TEXT REFERENCES member_claim_links(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
