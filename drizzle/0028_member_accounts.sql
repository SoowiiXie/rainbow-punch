-- 2.0 第一階段：一人一帳號、一份隊員主檔、多個職務。
-- 刻意不重建 accounts：DROP TABLE 會連帶觸發 sessions、race_officers、account_line_logins 的 ON DELETE CASCADE。
-- 改以加欄、複製、刪舊欄、改名的方式放寬 role 的 CHECK；主鍵、密碼雜湊與所有子表資料原地不動。
ALTER TABLE accounts ADD COLUMN role_next TEXT NOT NULL DEFAULT 'member' CHECK(role_next IN ('super', 'admin', 'member'));
--> statement-breakpoint
UPDATE accounts SET role_next = role;
--> statement-breakpoint
ALTER TABLE accounts DROP COLUMN role;
--> statement-breakpoint
ALTER TABLE accounts RENAME COLUMN role_next TO role;
--> statement-breakpoint
ALTER TABLE accounts ADD COLUMN member_id TEXT REFERENCES dispatch_members(id) ON DELETE RESTRICT;
--> statement-breakpoint
CREATE UNIQUE INDEX accounts_member_id_idx ON accounts(member_id);
--> statement-breakpoint
CREATE TABLE account_roles (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL CHECK(length(role_code) BETWEEN 1 AND 60),
  PRIMARY KEY (account_id, role_code)
);
