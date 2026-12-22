-- 2.0 第 5.6 階段：Web Push 訂閱。一列是一台裝置上的一個瀏覽器；endpoint 只會屬於一個帳號。
-- auth_version：訂閱當時的登入版本。帳號停用、改密碼、權限移除等會使版本改變，訂閱即停止使用，同一人在該裝置重新登入後恢復。
-- session_hash：目前使用該裝置的登入，登出時據此移除。endpoint 等同推播位址，不得輸出、匯出或寫入操作紀錄。
CREATE TABLE push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE CHECK(endpoint LIKE 'https://%' AND length(endpoint) <= 2048),
  p256dh TEXT NOT NULL CHECK(length(p256dh) = 87),
  auth TEXT NOT NULL CHECK(length(auth) = 22),
  auth_version INTEGER NOT NULL,
  session_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX push_subscriptions_account ON push_subscriptions(account_id);
