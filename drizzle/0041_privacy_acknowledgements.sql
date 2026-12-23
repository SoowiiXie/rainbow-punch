-- 個資告知的確認紀錄：每個帳號、每個版本一筆，只新增、不修改。告知文字與版本代號在程式（modules/members/privacy-notice.js）。
-- 既有帳號沒有紀錄，不影響登入與使用。
CREATE TABLE privacy_acknowledgements (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  version TEXT NOT NULL CHECK(length(version) BETWEEN 1 AND 40),
  language TEXT NOT NULL,
  acknowledged_at TEXT NOT NULL,
  PRIMARY KEY (account_id, version)
);
