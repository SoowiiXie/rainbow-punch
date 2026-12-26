# MCP

正式站僅提供通用入口 `/mcp`，幹部與站主均以本人網站帳號連接 AI。超管有 12 項工具。

## 通用入口

- **怎麼連**：幹部首頁「連接 AI」（`/connect`）複製網址，貼到 AI 的自訂連接器，跳回網站登入並按同意。中斷連線在同一頁。
- **權限**：`aiToolAccess`、`aiQueryAccess` 決定看得到哪些工具與查詢，底層寫入再驗一次。隊員帳號不能連。單場賽務只碰得到自己的賽事。
- **`account_manage` 僅限超級管理員**（2026/12/27 站主決定）：建立、改登入名稱及職位、角色、停用或重設其他帳號密碼，沿用後台既有驗權及版本守衛；一般幹部不提供此工具。
- **紀錄**：修改記在本人名下；另記一筆「透過 AI 操作」（哪個 AI、哪項工具）。連接與中斷也有紀錄。
- **失效**：改密碼、停用、移除權限後立即失效，要重新連接。權杖一小時到期，由 AI 自動換發；400 天沒用就清掉。資料表 `ai_connections` 只存雜湊。
- **協定**：OAuth 2.1＋PKCE（S256）、動態註冊（`client_id` 自帶名稱與返回網址，不存資料）；MCP 2025-03-26～2026-07-28，無狀態、只回 JSON。
- **實測**：Claude 手機 App 已連上並查詢成功（2026/12/27，超管看到 11 項工具）；GPT 已用 ChatGPT 幹部版查詢正式站 overview 成功；Muse 尚未實測，未進行正式資料測試寫入。
- 新增工具時，要在 `aiToolAccess` 登記，否則通用入口不會出現。測試 `npm run test:connect`。

## 舊轉接退休

- 2026/12/27：舊 ChatGPT 私人外掛解除安裝；正式站 `/_sites/mcp` 回 404，移除簽章轉送與正式公鑰設定。舊的本機合成測試入口及共用工具邏輯暫保留，正式站不得使用。
- Sites 2.X 專案與原始碼備份分支保留，Google 獨立唯讀 JSON 備份不變。無須為 ChatGPT 額外同步 MCP schema。
- 各工具呼叫既有業務模組、版本守衛及資料庫；不回傳證號、賽務個資與社群聯絡帳號，匯出不等於完整備份。
- `content_manage.fields.audience` 為舊參數，送出會忽略，請用 `viewer_scope`。
- 測試：`npm run test:connect`、`test:river`、`test:races`、`test:fees`、`test:dispatch`、`test:lineup`。

### 工具

通用入口依本人帳號權限提供工具；寫入記在本人名下。

| 工具 | 用途 |
| --- | --- |
| `site_query` | 分頁讀取網站概要、公告、攝影機、設定、隊員、場次、船次、排船重量和歷史發布 |
| `content_manage` | 管理公告與攝影機，公告更新與刪除須帶查詢取得的 `updated_at` |
| `member_manage` | 批次新增或更新隊員，遇同名時回傳候選 |
| `dispatch_manage` | 場次、船次、座位微調、複製、發布或取消發布 |
| `dispatch_import` | 結構化資料、TSV、已設定的 Sheets；預設預覽，發布須指定公開狀態 |
| `account_query` | 讀取職位帳號及版本（既有帳號未記錄時間保留為空值） |
| `account_manage` | 超管限定；建立、改登入名稱、職位、角色、啟停、重設密碼。個別功能權限仍由後台設定。 |
| `race_query` / `race_manage` | 賽事及報名名單查詢與管理，不傳賽務個資或附件 |
| `fee_query` / `fee_manage` | 查詢收費、名單、已登記金額與方式；建立、編輯款項、加入／移出未繳名單與應繳額，不傳證明、末五碼或更改付款狀態 |
| `site_export` | 查詢匯出範圍、操作紀錄或單一 MCP `application/json` 內嵌資源 |

寫入操作均須先查詢最新識別碼與版本（`version` 或 `updated_at`）再執行。

- 2026/12/23（7-13）：`member_manage`、`dispatch_import`、`dispatch_manage` 的一次請求受免費方案 50 個查詢限制，未處理的項目以 `status: 429`、`unprocessed: true` 回報，請只把這些項目再送一次。約可處理 14 位隊員（含備註）至 40 位、8 艘新船。工具與參數沒有變更。
