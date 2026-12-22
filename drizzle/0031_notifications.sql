-- 2.0 第 5.5 階段：站內通知。以帳號為接收對象，記錄曾經發生的業務事件；待辦提醒仍即時計算，不存在這裡。
-- (account_id, event_key) 唯一，同一事件不會重複通知同一帳號。內容不得含證號、附件、LINE user ID 或繳費證明。
CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK(length(type) BETWEEN 1 AND 60),
  title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120),
  body TEXT NOT NULL DEFAULT '' CHECK(length(body) <= 300),
  target_url TEXT CHECK(target_url IS NULL OR (target_url LIKE '/%' AND target_url NOT LIKE '//%')),
  event_key TEXT NOT NULL CHECK(length(event_key) BETWEEN 1 AND 200),
  created_at TEXT NOT NULL,
  read_at TEXT,
  UNIQUE (account_id, event_key)
);
--> statement-breakpoint
CREATE INDEX notifications_account ON notifications(account_id, id);
--> statement-breakpoint
CREATE INDEX notifications_unread ON notifications(account_id) WHERE read_at IS NULL;
