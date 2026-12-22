# 排船

- admin.js：後台排船、匯入與編輯；table.js：前後端共用座位表／重量與貼上解析；page.js：公開座位圖。
- practice.js：場次欄位；boats.js：船次與座位驗證；server.js：場次、船次、發布快照、查詢及匯入 API；sheets.js：Google Sheets 唯讀取資料。共用驗證 shared/dispatch-helpers.js。
- /dispatch、/central；/api/dispatch 與 /api/admin/dispatch/*。MCP dispatch_manage / dispatch_import 等由 mcp/ 對應。
- D1 dispatch_practices、dispatch_boats、dispatch_publications、dispatch_members（隊員主檔在 members 模組維護）。發布使用快照；保留左右重量、槳側偏好及既有匯入行為。勿拿賽務個資或繳費附件放進公開快照。
- 測試 npm run test:dispatch；Sheets 真實連線另由站主驗收。
- 權限：需要 dispatch；公開設定與試算表來源限超管。`member` 動作在只有 dispatch 時僅能改既有隊員的暱稱、體重、槳側；新增、匯入、刪除隊員需要 member_management。
- `publicDispatch()` 對公開頁與 LINE Bot 只輸出場次與船型。`dispatch.namesPublic` 設定保留，但公開端一律不顯示姓名、體重、槳側與座位；登入接軌後由已驗權的呼叫端傳 `showRoster`。
