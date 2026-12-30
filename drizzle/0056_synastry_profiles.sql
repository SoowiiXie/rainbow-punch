-- 自願記錄的出生資料；一人一筆，不儲存雙人合盤結果。
CREATE TABLE synastry_profiles (
  account_id TEXT PRIMARY KEY NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  member_id TEXT NOT NULL REFERENCES dispatch_members(id) ON DELETE CASCADE,
  birthday TEXT NOT NULL,
  birth_time TEXT NOT NULL,
  utc_offset REAL NOT NULL,
  latitude REAL,
  longitude REAL,
  angles TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
