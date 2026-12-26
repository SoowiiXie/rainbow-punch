# 賽事管理｜第 1 項交接

> 2026/12/21 模組化後的程式位置見 [功能模組索引](../module-map.md)；下文既有階段進度／歷史紀錄保留原意。

基準 main：`998b3571404faae3c7e5ac8a1ead5b163682b952`。已讀取 12/21 資訊組會議提案、阿水開發規範及根目錄 AGENTS.md。

## 已完成範圍

- `drizzle/0005_race_events.sql`：同一 D1 新增 `race_events`，一場賽事一個 UUID；名稱、三個截止時間、草稿狀態、版本、建立及異動時間。
- `modules/races/ 與 modules/members/`：GET /api/admin/races、POST /api/admin/races、PATCH /api/admin/races/:id。沿用 session、初始密碼限制、同源 JSON、超級管理員檢查、版本衝突及操作稽核。僅草稿可編輯；不接受發布或刪除。
- `modules/races/admin.js、admin-actions.js`：/central?admin=races，沿用既有後台樣式；一般管理員沒有入口，直接呼叫 API 仍會拒絕。
- 草稿名稱必填；截止未公布可留白。期限採台灣時間 YYYY-MM-DDTHH:mm；已填期限須依意願、補件、官方送件順序（允許相同時間）。
- 未新增個資、報名、附件或後續階段資料表；未更動排船、MCP、業務資料匯出、README、頁尾或正式部署設定。現階段業務匯出不收錄賽事草稿內容，但既有稽核紀錄照常留下賽事 UUID。

## 重跑驗收（僅隔離資料）

```sh
npm run build
npm run validate
npm run test:races
npm run test:dispatch
```

測試使用 Node 內建 SQLite、合成帳號及資料，建立並刪除暫存資料庫。禁止使用 wrangler remote、正式 D1 migration 或部署指令。第 1 項測試含前版遷移保留名冊、建立／編輯／重開 DB 讀回、無權限阻擋、期限與版本衝突、稽核、公開排船與匯出隔離，以及後台入口／表單／列表的程式化渲染確認。

本次直接 Git clone 因憑證問題未成功，透過 GitHub 取得固定 main SHA 的相關文字原始碼，本地建置測試未下載既有圖片資產；不影響 Worker/API 與表單渲染檢查。未做瀏覽器實際點擊或雲端 D1 驗證。完整 GitHub 分支保留原有資產，接手者可完整 checkout 再執行上述指令。

## 下一步

第 2 項已完成，見 docs/race-registration-plan.md。原規劃從工作分支接第 2 項「可設定的賽事欄位」，以 `race_events.id` 為未來欄位設定的關聯基礎。先取得核准的歷屆空白報名表；不得先假定正式欄位或開始收集真人資料。賽務授權、補件、名單匯出、附件與正式上線依原順序處理。正式部署分支為 main（cloudflare-production 已退役），站主委託的小幅變更可直接推 main；正式個資及保留期限等 12/21 會議決議。
