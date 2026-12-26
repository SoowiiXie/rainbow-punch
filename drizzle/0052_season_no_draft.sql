-- 賽季取消草稿狀態（阿水 2026/12/26 決定）：建賽季直接進行中，加練習日隊員就能填意願。
-- 既有草稿賽季轉為進行中。status 的 CHECK 仍保留 draft 字面，避免重建 seasons 與其子表；
-- 程式不再建立或使用 draft。
UPDATE seasons SET status = 'active' WHERE status = 'draft';
