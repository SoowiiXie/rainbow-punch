# ChatGPT Sites MCP

- schema.js：13 項工具宣告及參數規格；server.js：owner 驗證與工具分派、各功能查詢與寫入。
- worker/index.js：/_sites/mcp relay 入口；正式 Cloudflare 與私人 Sites 既有連線不改。
- 各工具呼叫既有業務模組、版本守衛與資料庫，不複製業務規則。賽事／繳費 MCP 不提供私密附件及個資值；匯出不等於完整備份。
- 不回傳證號、賽務個資與社群聯絡帳號。
- 2026/12/22（7-2）：`content_manage` 的 `fields.category` 由五個固定選項改為文字（最長 40 字），由伺服器依後台啟用中的公告分類檢查，不符時錯誤訊息列出可用名稱。**Sites relay 尚待 GPT 同步**；同步前仍只能使用原本五個名稱。
- 修改 schema 或工具契約須同步 Sites relay 與外掛；純路徑重構未改公開契約，不須另外同步版本。
- 測試 npm run test:river、npm run test:races、npm run test:fees、npm run test:dispatch。
