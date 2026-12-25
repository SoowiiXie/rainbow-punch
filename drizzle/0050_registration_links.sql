-- 全隊共用的註冊連結：可重複使用，到期或停用前都有效。只存雜湊，連結本身只在產生時顯示一次。同時只有一條未停用。
CREATE TABLE registration_links (
  id TEXT PRIMARY KEY NOT NULL,
  token_hash TEXT NOT NULL UNIQUE CHECK(length(token_hash) = 64),
  expires_at TEXT NOT NULL,
  revoked_at TEXT,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX registration_links_current ON registration_links((1)) WHERE revoked_at IS NULL;
--> statement-breakpoint
-- 註冊中的 LINE 身分是憑哪一條連結來的；停用連結後不能再完成註冊。
ALTER TABLE line_registrations ADD COLUMN invite_id TEXT REFERENCES registration_links(id) ON DELETE CASCADE;
