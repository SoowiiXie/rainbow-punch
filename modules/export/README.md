# 既有業務 JSON 匯出

- server.js：既有業務匯出；admin.js：後台下載入口。
- /api/admin/export、超級管理員；MCP 匯出功能走 mcp/server.js。
- 公告、河道、排船、歷史快照、帳號非秘密資料、操作紀錄與既有設定。不包含永久賽務個資、繳費資料及私人附件，也不是整庫備份。
- 賽事 CSV 在 modules/races/server.js；財務 CSV 在 modules/fees/server.js。不要混同。
- 測試 npm run test:river、npm run test:races、npm run test:fees。
