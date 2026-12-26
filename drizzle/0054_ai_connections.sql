-- 幹部把自己的 AI 助理（Claude、ChatGPT、Muse 等）連到 /mcp。一列是一個連線，只存雜湊，刪掉帳號或中斷連線就整列刪除。
CREATE TABLE ai_connections (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  auth_version INTEGER NOT NULL,
  client_name TEXT NOT NULL,
  client_hash TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  code_hash TEXT UNIQUE,
  code_challenge TEXT,
  code_expires_at INTEGER,
  access_hash TEXT UNIQUE,
  access_expires_at INTEGER,
  refresh_hash TEXT UNIQUE,
  previous_refresh_hash TEXT UNIQUE,
  previous_expires_at INTEGER,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);
CREATE INDEX ai_connections_account_idx ON ai_connections(account_id);
