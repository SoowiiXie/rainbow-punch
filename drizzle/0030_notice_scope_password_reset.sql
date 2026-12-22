-- 2.0 第四階段：公告可見範圍、以 LINE 重新驗證設定新密碼。
-- viewer_scope 是「誰看得到」；既有 audience 是「顯示在哪個主題」，兩者獨立。
-- 預設 member：漏填時只給登入者看。既有公告原本就公開，移轉為 public。
ALTER TABLE notices ADD COLUMN viewer_scope TEXT NOT NULL DEFAULT 'member' CHECK(viewer_scope IN ('public', 'member', 'staff'));
--> statement-breakpoint
UPDATE notices SET viewer_scope = 'public';
--> statement-breakpoint
-- LINE 重新驗證後的一次性重設授權（10 分鐘）；只存 Cookie token 的雜湊。
-- line_sub 與 auth_version 用於使用當下再確認：綁定或密碼已變更時，授權即失效。
CREATE TABLE account_password_resets (
  token_hash TEXT PRIMARY KEY NOT NULL CHECK(length(token_hash) = 64),
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  line_sub TEXT NOT NULL,
  auth_version INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
