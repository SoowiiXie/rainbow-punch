-- 右上角要顯示什麼，由本人選擇：line LINE 照片（預設）、race 選手證照片、initial 暱稱第一個字。
-- 只存選擇，不複製照片；沒有或已刪除時由程式依序改用 LINE 照片、第一個字。
ALTER TABLE accounts ADD COLUMN avatar TEXT NOT NULL DEFAULT 'line' CHECK(avatar IN ('line', 'race', 'initial'));
