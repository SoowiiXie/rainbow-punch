# 友好店家

隊員登入後的「小工具」，排在抽早餐下面，路徑 `/friendly-shops`。收錄隊員經營或與彩重合作的店家與優惠。

行政組公關業務：所有具 `administration` 權限的幹部與超管可在頁尾「編輯友好店家」新增、修改、刪除，其他登入隊員及幹部只能瀏覽。名單存既有 `site_settings` 的 `friendlyshops.places`，未儲存過使用 `server.js` 的預設法菲利，已存過以資料庫為準（空名單也保留）。不需 migration。原始預設簡介及優惠有五語；新增或修改的文字以原文顯示。第一間法菲利的點頭打招呼優惠為阿水指定的玩笑範例，未宣稱店家提供折扣。店家公開資訊來自阿水提供的 Facebook 截圖、店家工商文及臺北餐廳週／Gomaji 店家頁面；營業時間以店家公告為準，不另外儲存易變動時段。Google 地圖連結由店名與地址產生，不需要地圖 API。

網站與 MCP 共用 `/api/friendly-shops`（GET 所有登入帳號，POST/PATCH/DELETE 需行政；修改刪除帶 id、version），寫入有競爭檢查與操作紀錄。全體幹部用 `site_query` 的 `friendly_shops` 查詢，行政用 `content_manage` 的 `kind=friendly_shop`、`action=create/update/delete` 修改。地圖欄位可留空自動產生或貼網址；電話、社群為公開店家資料，非隊員個資。完整 D1 備份包含名單，受限每週業務匯出範圍不變。未複製店家照片。測試：`test:connect`、`test:permissions`、`test:beta-data`。
