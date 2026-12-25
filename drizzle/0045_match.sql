-- 配對（modules/match/）。只新增資料表，不改既有資料表。以登入帳號為主，不記錄隊員編號；個人資料、滑卡與配對隨退出一起刪除；match_hidden 見下方說明。
-- 開放範圍：off 關閉、listed 只有 match_access 的帳號、all 全部隊員。預設關閉。
CREATE TABLE match_settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  mode TEXT NOT NULL DEFAULT 'off' CHECK(mode IN ('off', 'listed', 'all'))
);
INSERT INTO match_settings (id) VALUES (1);
CREATE TABLE match_access (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE
);
-- ref 為對外使用的隨機碼，重新加入會換新。label 為本人選的標籤，NULL 不顯示，不寫回隊員主檔的 preference。
CREATE TABLE match_profiles (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  ref TEXT NOT NULL UNIQUE,
  label TEXT CHECK(label IS NULL OR label IN ('L', 'L>R', 'both', 'R>L', 'R')),
  show_weight INTEGER NOT NULL CHECK(show_weight IN (0, 1)),
  photo TEXT NOT NULL CHECK(photo IN ('none', 'line', 'upload')),
  share_line INTEGER NOT NULL CHECK(share_line IN (0, 1)),
  share_instagram INTEGER NOT NULL CHECK(share_instagram IN (0, 1)),
  consented_at TEXT NOT NULL,
  reset_on TEXT,
  updated_at TEXT NOT NULL
);
-- 上傳的照片。account_id 為 NULL 表示已不使用（換掉、退出），等待刪除 R2 物件，刪掉後才移除這一列。
CREATE TABLE match_photos (
  object_key TEXT PRIMARY KEY,
  account_id TEXT UNIQUE REFERENCES match_profiles(account_id) ON DELETE SET NULL,
  content_type TEXT NOT NULL CHECK(content_type IN ('image/jpeg', 'image/png')),
  size INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE match_swipes (
  account_id TEXT NOT NULL REFERENCES match_profiles(account_id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES match_profiles(account_id) ON DELETE CASCADE,
  liked INTEGER NOT NULL CHECK(liked IN (0, 1)),
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, target_id),
  CHECK(account_id <> target_id)
);
CREATE INDEX match_swipes_target ON match_swipes(target_id);
-- 兩人固定由小到大存一列，同時互滑也只會成立一次。id 為隨機碼，供通知去重。
CREATE TABLE match_pairs (
  low_id TEXT NOT NULL REFERENCES match_profiles(account_id) ON DELETE CASCADE,
  high_id TEXT NOT NULL REFERENCES match_profiles(account_id) ON DELETE CASCADE,
  id TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL,
  PRIMARY KEY (low_id, high_id),
  CHECK(low_id < high_id)
);
CREATE INDEX match_pairs_high ON match_pairs(high_id);
-- 一列即雙向永久看不到。hide 不想看到他，unmatch 解除配對（含已配對時按不想看到他）。
-- 對應帳號而不是個人資料：對方退出再加入仍然有效。本人退出時只刪除自己按的 hide，其餘保留。
CREATE TABLE match_hidden (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(reason IN ('hide', 'unmatch')),
  created_at TEXT NOT NULL,
  PRIMARY KEY (account_id, target_id),
  CHECK(account_id <> target_id)
);
CREATE INDEX match_hidden_target ON match_hidden(target_id);
