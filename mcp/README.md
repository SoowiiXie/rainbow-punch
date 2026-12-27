# MCP

正式站僅提供通用入口 `/mcp`，幹部與站主均以本人網站帳號連接 AI。超管有 17 項工具。

## 通用入口

- **怎麼連**：幹部首頁「連接 AI」（`/connect`）複製網址，貼到 AI 的自訂連接器，跳回網站登入並按同意。中斷連線在同一頁。
- **權限**：`aiToolAccess` 決定看得到哪些工具；同一工具各區段權限不同時（`site_query`、`fee_query`、`training_query`）列在 `aiQueryAccess`，本人只看得到自己能用的 section。底層寫入再驗一次。隊員帳號不能連。單場賽務只碰得到自己的賽事。
- **`account_manage` 僅限超級管理員**（2026/12/27 站主決定）：建立、改登入名稱及職位、角色、功能權限（`permissions`，整份取代）、停用或重設其他帳號密碼，沿用後台既有驗權及版本守衛；一般幹部不提供此工具。
- **紀錄**：修改記在本人名下；另記一筆「透過 AI 操作」（哪個 AI、哪項工具）。連接與中斷也有紀錄。
- **失效**：改密碼、停用、移除權限後立即失效，要重新連接。權杖一小時到期，由 AI 自動換發；400 天沒用就清掉。資料表 `ai_connections` 只存雜湊。
- **協定**：OAuth 2.1＋PKCE（S256）、動態註冊（`client_id` 自帶名稱與返回網址，不存資料）；MCP 2025-03-26～2026-07-28，無狀態、只回 JSON。
- **實測（2026/12/27）**：公告、排船（新增草稿、換座位、刪除）與繳費（調整應繳金額）已在正式站用 AI 改成功；活動（建立、設收費、改金額）由 Muse 改成功。訓練只試過查詢，賽事還沒試，修改以合成資料測過。Claude（站主帳號；官方說明免費版可加一個，尚未用免費帳號試）、ChatGPT（付費方案，在網頁版 `chatgpt.com/plugins` 新增）、Muse 都已連上。Gemini 的自訂應用程式目前限美國。
- 各家 AI 的步驟寫在「連接 AI」頁（`connect-client.js`、`i18n/connect.json`），介面改版時改那裡。要複製的網址、邀請碼等直接放在用到的那一步（步驟文字裡的 `{url}`、`{prompt}` 等）。還沒連的人先看到步驟；已連好的人先看到「我的連線」和範例句，步驟在最後。Muse 步驟含站主的邀請碼（站主決定，畫面寫明雙方都有獎勵）。
- **Muse**：在聊天裡請它新增自訂連接器。若表單要求「用戶端編號」，對 `/oauth/register` 註冊 `https://agent.meta.ai/api/hatch/oauth/callback` 與 `https://muse.ai/api/hatch/oauth/callback` 取得（不是秘密）。它的 Python 程式會被 Cloudflare 擋（error 1010），要加固定的 User-Agent。Meta 預設會用互動內容改善 AI，**連接前先到 Muse 的「設定 → Data controls」關掉「Help improve our AI models」**（Meta 說明關閉後也適用先前的互動）。
- 還沒有幹部權限的帳號打開 `/connect`，會看到自己的登入帳號和要告訴誰（`needStaff()`），不顯示步驟。
- 「可以這樣問」第一句（`connect.try_basic`）所有幹部都能用，用來確認有連上；其他依本人權限顯示（`aiTries`），一類一段收合，句子在 `i18n/connect.json` 的 `connect.try_*`，一行一句，點了就複製。
- **圖片**：工具不收檔案，AI 只能看圖後代為操作，不能上傳附件；「連接 AI」頁已寫明，並提醒核對結果（阿水 12/27）。
- **參數與錯誤**：用不到的參數一律退回，不默默忽略；錯誤訊息要列出可用的選項或欄位，讓 AI 自己改對。版本衝突（409）另附 `hint` 請它重新查詢。
- **通知**：後台能選擇通不通知的操作，AI 都必須明確帶 `notify`。代為報名、加入賽事名單在後台本來就一定通知，工具說明已寫明要先告訴使用者。
- 新增工具時，要在 `aiToolAccess` 登記，否則通用入口不會出現。測試 `npm run test:connect`。

## 舊轉接退休

- 2026/12/27：舊 ChatGPT 私人外掛解除安裝；正式站 `/_sites/mcp` 回 404，移除簽章轉送與正式公鑰設定。舊的本機合成測試入口及共用工具邏輯暫保留，正式站不得使用。
- Sites 2.X 專案與原始碼備份分支保留，Google 獨立唯讀 JSON 備份不變。無須為 ChatGPT 額外同步 MCP schema。
- 各工具呼叫既有業務模組、版本守衛及資料庫；不回傳證號、賽務個資與社群聯絡帳號，匯出不等於完整備份。
- 測試：`npm run test:connect`、`test:river`、`test:races`、`test:fees`、`test:dispatch`、`test:lineup`。

### 工具

通用入口依本人帳號權限提供工具；寫入記在本人名下。

| 工具 | 用途 |
| --- | --- |
| `site_query` | 待處理的事（`overview` 的 `todo`，同幹部首頁）、隊員（可用編號找）、公告、譯文、場次、船次、座位與重量、歷史公布、攝影機、設定 |
| `content_manage` | 管理公告與攝影機，公告更新與刪除須帶查詢取得的 `updated_at`；顯示或修改公告須帶 `notify` |
| `member_manage` | 批次新增或更新隊員，遇同名時回傳候選 |
| `dispatch_manage` | 場次、船次、座位微調、複製、公布或取消公布（須帶 `notify`）；存完回傳版本，可直接公布 |
| `dispatch_import` | 結構化資料、TSV、已設定的 Sheets；預設預覽，公布須指定 `visible` 與 `notify` |
| `account_query` | 讀取職位帳號及版本（既有帳號未記錄時間保留為空值） |
| `account_manage` | 超管限定；建立、改登入名稱、職位、角色、功能權限、啟停、重設密碼。 |
| `race_query` / `race_manage` | 賽事及報名名單查詢與管理、誰還沒送件、誰的資料沒填齊與缺哪些項目；不傳賽務個資或附件，不能標記送件（會觸發清除個資） |
| `fee_query` 的 `status` | 誰還沒繳、各差多少；**全體幹部**（同 `/api/admin/fees/status`） |
| `fee_query` 其他區段 / `fee_manage` | 限財務。查詢收費、名單、已登記金額與方式、練習費率（帶新費率只試算不儲存）；標示待處理的變動已處理；建立、編輯款項、加入／移出未繳名單與應繳額，不傳證明、末五碼或更改付款狀態 |
| `training_query` | 賽季、練習日、某日誰會來（有 `dispatch` 時附體重、槳側與當天已排入的船）、某日出席名單、出席率（`training`；只有 `dispatch` 的人看得到賽季與意願，看不到出席） |
| `training_manage` | 賽季、練習日、取消或恢復練習、代填與延長意願、點名、臨時補位與移出、不需出席、完成出席（`training`） |
| `activity_query` / `activity_manage` | 活動、採買與賽事報名：建立、修改、收費、公布、取消、代為報名（`activity`；賽事為 `race` 或該場賽務） |
| `translation_manage` | 公告（`administration`）與活動（同活動管理）的譯文：由網站產生、存入修正或 AI 自己翻的、移除。在 `translation.js`，呼叫後台的翻譯介面；`source_key` 代表查詢時的原文，原文改過就退回 |
| `site_export` | 查詢匯出範圍、操作紀錄或單一 MCP `application/json` 內嵌資源 |

訓練與活動工具在 `schedule.js`，全部呼叫後台既有的介面，規則與後台相同。差別只有：

- 日期直接用 `YYYY-MM-DD`，不必先查練習日編號；`update_days` 自動使用目前版本。
- 時間一律是台灣時間；`update_season`、活動 `update` 沒提到的欄位沿用目前內容。
- 會發通知的操作必須明確帶 `notify`，由 AI 先問使用者。後台沒帶時預設會通知，這裡沒帶就退回。
- 意願與請假的備註不回傳，只標示有沒有寫；名單只有編號與顯示名稱，不含真實姓名（沒有暱稱時才用姓名）。

寫入操作均須先查詢最新識別碼與版本（`version` 或 `updated_at`）再執行。

- 2026/12/23（7-13）：`member_manage`、`dispatch_import`、`dispatch_manage` 的一次請求受免費方案 50 個查詢限制，未處理的項目以 `status: 429`、`unprocessed: true` 回報，請只把這些項目再送一次。約可處理 14 位隊員（含備註）至 40 位、8 艘新船。工具與參數沒有變更。
