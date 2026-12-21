# 排船

- admin.js：後台排船、匯入與編輯；table.js：前後端共用座位表／重量與貼上解析；page.js：公開座位圖。
- practice.js：場次欄位；boats.js：船次與座位驗證；server.js：場次、船次、發布快照、查詢及匯入 API；sheets.js：Google Sheets 唯讀取資料。共用驗證 shared/dispatch-helpers.js。
- /dispatch、/central；/api/dispatch 與 /api/admin/dispatch/*。MCP dispatch_manage / dispatch_import 等由 mcp/ 對應。
- D1 dispatch_practices、dispatch_boats、dispatch_publications、dispatch_members（隊員主檔在 members 模組維護）。發布使用快照；保留左右重量、槳側偏好、公開名單設定及既有匯入行為。勿拿賽務個資或繳費附件放進公開快照。
- 測試 npm run test:dispatch；Sheets 真實連線另由站主驗收。
