# 操作紀錄

- server.js：auditPageApi、操作紀錄分頁；admin.js / admin-actions.js：後台顯示與分頁。
- /api/admin/audit，超級管理員；D1 audit_log。
- shared/request.js 的 audit、shared/write.js 的 auditAfterWrite / commitChange 寫入紀錄；shared/admin-core.js 維護顯示標籤。避免將私密附件、Token、密碼寫入稽核明細。
- 測試 npm run test:river（含帳號、MCP、操作紀錄）。
- 顯示：資料庫仍只存編號與代碼。`GET /api/admin/audit` 另回 `names`（本頁編號或帳號 → 目前名稱，已刪除的不列），admin.js 的 `auditSummary()` 把明細換成一般句子；原文保留在每筆的「原始紀錄」。新增操作時在 shared/admin-core.js 的 `events` 補名稱，沒有的顯示「其他操作」。測試 npm run test:audit。
