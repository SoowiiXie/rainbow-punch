# 操作紀錄

- server.js：auditPageApi、操作紀錄分頁；admin.js / admin-actions.js：後台顯示與分頁。
- /api/admin/audit，超級管理員；D1 audit_log。
- shared/request.js 的 audit、shared/write.js 的 auditAfterWrite / commitChange 寫入紀錄；shared/admin-core.js 維護顯示標籤。避免將私密附件、Token、密碼寫入稽核明細。
- 測試 npm run test:river（含帳號、MCP、操作紀錄）。
