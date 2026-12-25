-- 意見信箱。匿名（nickname 為 NULL）時沒有任何欄位能對回本人：不存帳號、隊員編號與時刻，只有日期。
-- 具名只存送出當下的暱稱。編號隨機、資料表沒有 rowid，看不出同一天的先後順序。
CREATE TABLE feedback (
  id TEXT PRIMARY KEY NOT NULL,
  body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 2000),
  nickname TEXT,
  feedback_date TEXT NOT NULL CHECK(length(feedback_date) = 10),
  handled INTEGER NOT NULL DEFAULT 0 CHECK(handled IN (0, 1))
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX feedback_date ON feedback(feedback_date);
