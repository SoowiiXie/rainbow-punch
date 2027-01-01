# 操作紀錄

- server.js：auditPageApi、操作紀錄分頁；admin.js / admin-actions.js：後台顯示、篩選與分頁。日期以台灣日曆為準，操作者與功能類別可合併查詢；操作者與功能類別皆可全選、清除選取或個別勾選（本人置頂），零項不等於全選；少數取消選取用排除清單，選項包含歷史操作者，先篩選完整紀錄再以游標每頁 10 筆，舊 API 無 limit 仍為 50 筆。篩選與結果分卡，選項顯示選取數；游標分頁顯示目前頁碼（不假設總頁數）。每筆摘要只顯示操作、對象、操作者與時間，展開可查明細及原始紀錄。
- /api/admin/audit，超級管理員；D1 audit_log。
- shared/request.js 的 audit、shared/write.js 的 auditAfterWrite / commitChange 寫入紀錄；shared/admin-core.js 維護顯示標籤。避免將私密附件、Token、密碼寫入稽核明細。
- 測試 npm run test:river（含帳號、MCP、操作紀錄）。
- 顯示：資料庫仍只存編號與代碼。`GET /api/admin/audit` 另回 `names`（本頁編號或帳號 → 目前名稱，已刪除的不列），admin.js 的 `auditSummary()` 把明細換成一般句子；原文保留在每筆的「原始紀錄」。新增操作時在 shared/admin-core.js 的 `events` 補名稱，沒有的顯示「其他操作」。測試 npm run test:audit。

- MCP `site_export.audit` 與網站共用 `auditSelectionFilters()`（操作者／功能分類的多選及排除，含「其他」），可另帶 `exclude_self=true`。
