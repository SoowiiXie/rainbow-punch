-- 2.0 第七階段 7-12：公告與活動的動態翻譯。只新增一張表，既有公告與活動不變，也不會自動翻譯。
-- 每則內容、每個語言一列；新增語言不必改資料表。日後要翻譯其他內容時，再加一個可空的外鍵欄位。
-- source_title、source_body 是送翻時的原文。讀取時必須與目前原文完全相同才採用，原文一改舊翻譯就自動失效，不需要另外標記。
CREATE TABLE content_translations (
  id INTEGER PRIMARY KEY,
  notice_id TEXT REFERENCES notices(id) ON DELETE CASCADE,
  activity_id TEXT REFERENCES activities(id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK(length(language) BETWEEN 2 AND 10),
  source_title TEXT NOT NULL,
  source_body TEXT NOT NULL,
  title TEXT,
  body TEXT,
  origin TEXT NOT NULL DEFAULT 'ai' CHECK(origin IN ('ai', 'staff')),
  needs_review INTEGER NOT NULL DEFAULT 0 CHECK(needs_review IN (0, 1)),
  status TEXT NOT NULL CHECK(status IN ('pending', 'done', 'failed')),
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  -- pending 時為下次可執行的時間；執行中先往後推，等於租約，避免同時重複翻譯。
  next_attempt_at TEXT,
  requested_by TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK((notice_id IS NULL) <> (activity_id IS NULL)),
  CHECK((title IS NULL) = (body IS NULL)),
  CHECK(status <> 'done' OR title IS NOT NULL),
  CHECK((status = 'pending') = (next_attempt_at IS NOT NULL)),
  UNIQUE(notice_id, language),
  UNIQUE(activity_id, language)
);
--> statement-breakpoint
CREATE INDEX content_translations_pending ON content_translations(next_attempt_at) WHERE status = 'pending';
