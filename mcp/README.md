# MCP

12 項工具（schema.js、server.js）有兩個入口，互不影響：

| 入口 | 誰用 | 身分 |
|---|---|---|
| `/mcp` 通用入口（connect.js，2026/12/27） | 任何幹部，用自己的 Claude、ChatGPT、Muse 等 | 本人的網站帳號與權限 |
| `/_sites/mcp` ChatGPT Sites 轉接 | 只有站主 | `site-mcp`，等同超級管理員 |

## 通用入口

- **怎麼連**：幹部首頁「連接 AI」（`/connect`）複製網址，貼到 AI 的自訂連接器，跳回網站登入並按同意。中斷連線在同一頁。
- **權限**：`aiToolAccess`、`aiQueryAccess` 決定看得到哪些工具與查詢，底層寫入再驗一次。隊員帳號不能連。單場賽務只碰得到自己的賽事。
- **不開放 `account_manage`**：能建立帳號、重設密碼的權杖一旦外流，等於整個網站被接管。要開放由站主決定。
- **紀錄**：修改記在本人名下；另記一筆「透過 AI 操作」（哪個 AI、哪項工具）。連接與中斷也有紀錄。
- **失效**：改密碼、停用、移除權限後立即失效，要重新連接。權杖一小時到期，由 AI 自動換發；400 天沒用就清掉。資料表 `ai_connections` 只存雜湊。
- **協定**：OAuth 2.1＋PKCE（S256）、動態註冊（`client_id` 自帶名稱與返回網址，不存資料）；MCP 2025-03-26～2026-07-28，無狀態、只回 JSON。
- **實測**：Claude 手機 App 已連上並查詢成功（2026/12/27，超管看到 11 項工具）；Muse 與 ChatGPT 尚未實測，寫入也還沒在正式站試過。
- 新增工具時，要在 `aiToolAccess` 登記，否則通用入口不會出現。測試 `npm run test:connect`。

## ChatGPT Sites 轉接

- schema.js：12 項工具宣告及參數規格；server.js：owner 驗證與工具分派、各功能查詢與寫入。
- worker/index.js：/_sites/mcp relay 入口；正式 Cloudflare 與私人 Sites 既有連線不改。
- 各工具呼叫既有業務模組、版本守衛與資料庫，不複製業務規則。賽事／繳費 MCP 不提供私密附件及個資值；匯出不等於完整備份。
- 不回傳證號、賽務個資與社群聯絡帳號。
- 2026/12/22（7-2）：`content_manage` 的 `fields.category` 由五個固定選項改為文字（最長 40 字），由伺服器依後台啟用中的公告分類檢查，不符時錯誤訊息列出可用名稱。Sites relay 已於 v39 同步。
- 2026/12/23（7-4）：`dispatch_manage` 的 `fields` 與 `dispatch_import` 的船次新增可空的 `coachId`、`helmId`；回傳新增 `unlinked`（姓名未對應隊員者與候選），**姓名不再自動對應**。`visible=true` 改為公布給同船隊員並會通知，`false` 只保存快照。同一人排在重疊時段回 409；連續的 publish／unpublish 視為同一批一起生效；內容沒變時回 `unchanged`。`site_query` 的設定不再含 `dispatch.namesPublic`。舊參數全部相容，欄位與說明已於 Sites relay v39 同步。
- 2026/12/23（7-9）：移除 `theme_manage`；`site_query` 與 `site_export` 的設定不再含首頁主題。`content_manage` 公告的 `audience` 仍可送出但會忽略，讓尚未同步的 Sites relay 繼續可用；Sites v40 保留舊參數以相容既有呼叫，標記為忽略；請改用 `viewer_scope`。
- 2026/12/23（7-10）：`race_manage` 的 `add_member` 新增可空的 `fee_option_id`（賽事有多種收費方案時必填）；`race_query` 的 races 新增 `fee`；`fee_query` 的 items 新增 `source`、`review_count`，entries 新增 `review_reason`。`source` 為 `activity`／`season` 的項目，`fee_manage` 不能改名稱、金額與名單。只增加欄位，舊參數相容；活動方案與練習費率沒有 MCP 寫入工具。
- 2026/12/26（GPT）：既有 Sites relay v40（原始碼 `ec5617e`）已發布，12 項工具不變。`content_manage.fields.end_date`（YYYY-MM-DD，含當天；新增省略或 null 無期限、更新省略保留原期限、null 清除期限）、`dispatch_manage.items[].fields` 與 `dispatch_import.items[]` 的 `gatherAt`／`warmupAt`（HH:MM，可空白，暖身不早於集合；`warmup` 仍是帶暖身者姓名）已同步。`member_manage.items.nickname` 的說明補上正式站既有驗證：新增或變更限中文、英文字母、數字及中間空格，至少一個中文或英文字；原值不變免驗，後台可留空。業務驗證仍由正式站負責。
- 本機 build、validate、test:relay（含模擬簽章、欄位透傳及拒絕非法請求）均通過；發布 `has_mcp=true`，原私人外掛 `site_query overview` 成功；額度恢復後重新取得私人外掛工具契約，確認 `end_date`、兩種船次工具的 `gatherAt`／`warmupAt` 與暱稱說明均已更新；正式外掛 `dispatch_import` 使用合成資料 `mode=preview`，正常時間通過、暖身早於集合回 400。未對正式 D1／R2 進行測試寫入；公告與暱稱正式寫入待實際使用驗證。
- 同步項目總表見 [2.0 交接](../docs/v2-handoff.md#mcp-與外掛契約)。
- 修改 schema 或工具契約須同步 Sites relay 與外掛；純路徑重構未改公開契約，不須另外同步版本。
- 測試 npm run test:river、npm run test:races、npm run test:fees、npm run test:dispatch、npm run test:lineup。

### 工具

私人外掛經 ChatGPT Sites 驗證站主身分後轉接到 Cloudflare；寫入共用正式 D1 與業務驗證，操作人記為 `site-mcp`。

| 工具 | 用途 |
| --- | --- |
| `site_query` | 分頁讀取網站概要、公告、攝影機、設定、隊員、場次、船次、排船重量和歷史發布 |
| `content_manage` | 管理公告與攝影機，公告更新與刪除須帶查詢取得的 `updated_at` |
| `member_manage` | 批次新增或更新隊員，遇同名時回傳候選 |
| `dispatch_manage` | 場次、船次、座位微調、複製、發布或取消發布 |
| `dispatch_import` | 結構化資料、TSV、已設定的 Sheets；預設預覽，發布須指定公開狀態 |
| `account_query` | 讀取職位帳號及版本（既有帳號未記錄時間保留為空值） |
| `account_manage` | 建立、改登入名稱或權限、停用、重設；指定隨機初始密碼時僅在當次回傳 |
| `race_query` / `race_manage` | 賽事及報名名單查詢與管理，不傳賽務個資或附件 |
| `fee_query` / `fee_manage` | 查詢收費、名單、已登記金額與方式；建立、編輯款項、加入／移出未繳名單與應繳額，不傳證明、末五碼或更改付款狀態 |
| `site_export` | 查詢匯出範圍、操作紀錄或單一 MCP `application/json` 內嵌資源 |

寫入操作均須先查詢最新識別碼與版本（`version` 或 `updated_at`）再執行。

- 2026/12/23（7-13）：`member_manage`、`dispatch_import`、`dispatch_manage` 的一次請求受免費方案 50 個查詢限制，未處理的項目以 `status: 429`、`unprocessed: true` 回報，請只把這些項目再送一次。約可處理 14 位隊員（含備註）至 40 位、8 艘新船。工具與參數沒有變更。
