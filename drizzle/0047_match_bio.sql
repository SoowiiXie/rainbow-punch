-- 配對：加入的人可以填一句介紹。NULL 為沒填；隨個人設定一起刪除。
ALTER TABLE match_profiles ADD COLUMN bio TEXT;
