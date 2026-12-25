-- 配對改為全員有基本卡，加入後才有完整卡。只調整 0045 的 match_* 資料表，不改其他資料表。
-- 改表時若已有人加入，設定、滑卡與配對會清空（照片轉為待刪除），需要重新加入；隱藏與解除紀錄保留。
DROP TABLE match_pairs;
DROP TABLE match_swipes;
DROP TABLE match_profiles;
-- 每張卡片一列，第一次需要時才建立。ref 為對外使用的隨機碼，退出或關掉卡片會換新。
-- closed 本人關掉卡片；reset_on 最後一次清空重滑的日期。
CREATE TABLE match_people (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  ref TEXT NOT NULL UNIQUE,
  closed INTEGER NOT NULL DEFAULT 0 CHECK(closed IN (0, 1)),
  reset_on TEXT,
  updated_at TEXT NOT NULL
);
-- 有這一列＝已加入。label 為本人選的標籤，NULL 不顯示，不寫回隊員主檔的 preference。
CREATE TABLE match_profiles (
  account_id TEXT PRIMARY KEY REFERENCES match_people(account_id) ON DELETE CASCADE,
  label TEXT CHECK(label IS NULL OR label IN ('L', 'L>R', 'both', 'R>L', 'R')),
  photo TEXT NOT NULL CHECK(photo IN ('none', 'line', 'upload')),
  share_line INTEGER NOT NULL CHECK(share_line IN (0, 1)),
  share_instagram INTEGER NOT NULL CHECK(share_instagram IN (0, 1)),
  consented_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- 加入的人才能滑；對象可以還沒加入。
CREATE TABLE match_swipes (
  account_id TEXT NOT NULL REFERENCES match_profiles(account_id) ON DELETE CASCADE,
  target_id TEXT NOT NULL REFERENCES match_people(account_id) ON DELETE CASCADE,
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
-- 卡片是否顯示體重：全站設定。
ALTER TABLE match_settings ADD COLUMN show_weight INTEGER NOT NULL DEFAULT 1 CHECK(show_weight IN (0, 1));
