# 彩虹重擊 Rainbow Punch

彩虹重擊是一支性別友善的龍舟隊，隊員以男同志、女同志為主，也包含少數異性戀隊員；我們相信龍舟不分性別與性傾向，任何人都能上船揮槳。本專案服務這支隊伍的日常運作，也希望透過數位工具傳承中華傳統龍舟文化，讓更多元的人參與這項傳統運動。

正式網站：https://rainbow-punch.e64009117.workers.dev/

本專案由維護者與 AI 協作開發完成：ChatGPT（GPT）負責架構與功能開發、Cloudflare Workers 與 D1 提供部署與資料庫、Muse、Antigravity 及 GitHub Copilot 參與介面與流程改進，並使用 Google Sheets API 直讀排船試算表。公開程式碼採 MIT 授權，實際供龍舟隊日常排船、公告與河道監控使用，並持續維護更新。

功能亮點：排船系統（Google Sheets 直讀與複製貼上匯入、左右重量與差值核對、公開排船查詢）、河道監控、私人 Site MCP 整合、手機管理介面。

## 願景

本專案的長期目標，是讓龍舟隊的隊務運作能被更多人、更低門檻地使用與共同維護：

1. **共享 AI 外掛**：讓不同使用者能透過同一個 GPT 外掛（MCP）查詢與操作排船、公告等隊務，不必各自架設。目前外掛仍為站主私用，待平台開放分享後再逐步擴大。
2. **多 AI 協作開發**：讓不同開發者使用不同的 AI 工具共同開發同一專案，以 Git 分支、commit 規範與自動部署確保成果不互相覆蓋。本專案已由 ChatGPT、Muse、Antigravity 與 GitHub Copilot 實際協作開發。
3. **LINE Bot 入口**：拓展至 LINE 機器人，讓隊員在熟悉的聊天介面就能查詢排船與公告，大幅降低使用門檻；可參考維護者 GitHub 上的其他 LINE Bot 專案經驗。

## 授權

本專案的程式碼及相關軟體文件採 [MIT License](LICENSE)，歡迎隊員及其他開發者使用、修改與分享。散布時請保留著作權及授權聲明；本專案依現況提供，不保證功能或持續維護。

彩虹重擊正式隊徽、品牌識別、龍舟三槳角色圖片、槳晚安競選素材及其他美術素材（包括 `web/campaign/` 內的美術檔案）不在 MIT 授權範圍內，權利仍歸各原權利人。使用程式碼不代表取得品牌或圖片使用許可，也不代表獲得彩虹重擊背書。第三方素材沿用其原有授權。

## 建置

1. **建置**：需要 Node.js 與 Bash，執行 `npm run build && npm run validate`。D1 結構由 `drizzle/` 下的 SQL migrations 管理。
2. **正式部署**：Cloudflare Workers Builds 會從 GitHub 的 `main` 自動部署。網站運行於 Cloudflare Workers，正式業務資料存於 D1。ChatGPT Sites 提供既有私人 MCP 的身分驗證及轉接。
3. **自行部署**：建立自己的 Worker 與 D1，在 `wrangler.jsonc` 設定 Worker 名稱和 `DB` 綁定。需要 Google Sheets 直讀時，再設定下方的唯讀憑證。

<details>
<summary><strong>第 01 項｜首頁與隊務管理</strong></summary>

### 首次設定與日常使用

全新空資料庫可在 Worker 的伺服器環境設定一次性秘密 `BOOTSTRAP_CODE` 後部署。持有設定碼的站主可開啟 `/central?setup=1` 建立首個超級管理員。設定只在帳號表尚無帳號時開放。到 `/central` 登入後，需先修改初始密碼並重新登入。後續職位帳號由超級管理員建立或重設密碼。

職位帳號與 ChatGPT 身分無關。Session 採 HTTPS 同源 HttpOnly Cookie，D1 只保存隨機權杖的 SHA-256 雜湊。帳號密碼以獨立 salt 的 PBKDF2 儲存。帳號停用、權限變更或密碼更新會增加認證版本，舊 Session 即失效。初始與重設密碼只可進入修改密碼或登出流程。

公告作者與異動資訊由伺服器紀錄。首頁與公開 API 僅讀取已到發布日期且允許顯示的公告欄位。台灣時區決定發布日期。超級管理員可管理帳號及操作紀錄，一般管理員可管理公告。D1 migration 只定義結構。正式資料存於 Cloudflare D1，伺服器秘密放在各服務的執行環境設定。新增 schema 時使用循序的 migration。

</details>

<details>
<summary><strong>第 02 項｜排船系統</strong></summary>

訪客用 `/dispatch` 依日期查看公開排船。幹部從 `/central?dispatch=1` 操作隊員、場次、船次和發布。超級管理員可在排船設定開啟「公開名單與座位」。開啟後，公開船次會顯示當次姓名、座位、體重、槳側偏好、教練、熱身、舵手與重量統計。內部備註僅供後台查看。

匯入時複製試算表矩形範圍，含表頭、L／R 欄及左右排數。以九欄區塊為辨識基準，可多個區塊並排或上下放置。原表只有月日需填匯入年份，或在預覽逐筆填日期。HTML 保留合併位置，以非白色淡色輔助預勾他船，幹部應確認。純文字以 Tab 保留空白欄。調整後勾選船次直接發布，預設公開給一般訪客，取消勾選才僅限幹部。同場次的同名船次預設會被擋下，可勾選「更新同名既有船次」或略過。若同一槳手被排進同場次的另一艘船，須先修正座位。

Google Sheets 直讀採單一服務帳戶。啟用 Google Sheets API，將指定試算表分享給服務帳戶「檢視者」，將 `GOOGLE_SHEETS_SERVICE_ACCOUNT` 設為 Cloudflare Worker 的執行階段機密。超級管理員在後台填入實際網址與有限 A1 矩形範圍，例如 `排船!A1:AM120`。幹部之後只按「從 Google Sheets 讀取」。服務帳戶在伺服器以唯讀 scope 換取臨時權杖。來源檔可以維持私人分享。

`0001_dispatch.sql` 新增隊員、場次、船次和發布快照。座位以草稿 JSON 陣列儲存，保留當次文字及可選的主檔 ID。發布保存當時的船次與場次，公開端只讀當前已發布快照，重新發布會保留舊快照。密碼最低 4 字元，沿用既有雜湊與登入流程。

### 管理 API 與 MCP

各管理路徑沿用既有職位 Session、同源 JSON 寫入、伺服器驗證與操作紀錄。既有私人 MCP 經 Sites 驗證後，會轉接至 Cloudflare 共用這些業務邏輯。

| 路徑（前綴 `/api/admin/dispatch/`） | 用途 |
| --- | --- |
| GET `state` / `export` | 隊員、場次、船次及重量 / 附發布快照的管理 JSON |
| POST `member` / `members/import` | 主檔寫入 / `{items:[...]}` 批次增修 |
| POST `practice` / `boat` | 場次、船次草稿。更新帶入 `id` 與 `version` |
| POST `import` | `{items:[...]}` 船次批次預覽後儲存，逐筆回傳結果。以 `update:true` 允許更新相符草稿 |
| POST `publish` | `{id,version,practiceVersion,visible}` 或 `{items:[...]}`，可含 `unpublish:true` |
| POST `sheet/read` | 從已設定的唯讀來源讀取矩陣，供後續預覽 |

場次欄位為 `date,venue,starts,ends,notes`。船次使用 `practiceId` 或 `practice` 物件，以及 `name,rows,kind,training,coach,warmup,helm,notes,seats`。座位使用 `side,row,name,memberId,weight,preference,other,notes`，體重可為 null，槳側為空字串、L、R、both、L>R 或 R>L。主檔用 `name,nickname,weight,preference,active,notes`。公開查詢 `GET /api/dispatch?date=YYYY-MM-DD`，日期可省略。

</details>

<details>
<summary><strong>第 03 項｜河道監控與完整匯出</strong></summary>

- 公開頁 `/river` 及唯讀 `GET /api/river` 只讀取啟用的攝影機。靜態影像在畫面可見時約每 60 秒取一張，不保存畫面。直播接受 YouTube 嵌入網址。每筆現用來源保留外部觀看入口。
- 後台 `/central?river=1`。兩級管理員皆可使用 `GET /api/admin/river` 與 `POST /api/admin/river`。修改照回傳的 `id`、`version` 帶入，其餘為 `location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active`。模式為 `embed,image,link,pending`。存檔即更新 D1，並記錄操作。
- `0002_river.sql` 建立結構。若是新部署，可在 Worker 執行環境設定 `RIVER_INITIAL_CAMERAS` 放入來源陣列，項目欄位同攝影機 API，每筆加唯一 `id`。正式來源只在 D1 首次初始化時匯入，之後以後台設定為準。首次驗證發現內嵌失敗時，可透過同一設定的 {rows, fallbackId} 一次改用外連。系統只切換仍為初始版本且已存外連的來源，保護後台已修改的設定。
- 超級管理員從 `/central?export=1` 下載 `GET /api/admin/export` 的完整業務 JSON。檔案包含 schema 版本、匯出時間、公告、攝影機、隊員、場次、船次及槳位、發布快照、職位帳號基本資料、操作紀錄與非秘密業務設定。
- 資料關聯：`boats[].practiceId` 對應場次，`boats[].seats[].memberId` 為可選主檔關聯，`boats[].snapshotId` 指向當前發布快照，`publications[].boat_id` 為原船次（草稿刪除後可為空）。歷史快照內保留當時的場次及座位資料。公告與操作紀錄使用當時的職位登入名稱。
- 私人 MCP 共用 Cloudflare 的攝影機、公告、排船、職位帳號、稽核及匯出後端。完整匯出可供後續規劃等效還原，建立登入時需另設初始密碼。

</details>

<details>
<summary><strong>第 04 項｜私人 Site MCP</strong></summary>

既有私人外掛沿用 ChatGPT Sites 的連線，Cloudflare 則承接業務操作。Sites 以 `RP_MCP_OWNER_EMAIL` 核對站主身分，再將已授權的呼叫簽章轉接至 Cloudflare。網站後台仍使用自己的職位帳號。MCP 寫入共用正式 D1 與業務驗證，操作人記為 `site-mcp`。

| 工具 | 用途 |
| --- | --- |
| `theme_manage` | 查詢或更新預設首頁與競選頁公開設定 |
| `site_query` | 分頁讀取網站概要、公告、攝影機、設定、隊員、場次、船次、排船重量和歷史發布 |
| `content_manage` | 管理公告與攝影機，公告更新及刪除帶查詢取得的 `updated_at` |
| `member_manage` | 批次新增或更新隊員，遇同名時回傳候選 |
| `dispatch_manage` | 場次、船次、座位微調、複製、發布或取消發布 |
| `dispatch_import` | 結構化資料、TSV、已設定的 Sheets；預設預覽，發布須指定公開狀態 |
| `account_query` | 讀取職位帳號及版本，既有帳號的未記錄時間保留為空值 |
| `account_manage` | 建立、改登入名稱或權限、停用、重設；指定隨機初始密碼時只在當次回傳 |
| `site_export` | 匯出範圍、操作紀錄、單一 MCP application/json 內嵌資源 |

明確要求修改時先查識別碼及版本，再使用對應工具。討論或詢問可行性不會執行寫入。網站隊務管理亦支援登入名稱修改，改名保留 ID 及原操作紀錄，舊 Session 會失效。完整匯出需要產出檔案時，隊務管理原下載入口仍可使用。MCP 匯出以單一資源傳輸，實際可搬運量取決於客戶端上限。

</details>

<details>
<summary><strong>第 05 項｜手機管理與排船匯入</strong></summary>

隊務管理的功能選單預設收合，帳號選單放修改密碼與登出。排船可用 `/central?dispatch=1&tab=import` 直接開啟匯入，也可用 `/central?dispatch=1&tab=settings` 開啟超級管理員的來源設定。

匯入可選 Google Sheets 或從原表複製完整範圍。貼上後先辨識、核對日期與座位，勾選後直接發布，預設公開，取消勾選公開選項則僅限幹部。月日以台灣當年為預設，原表已載明的年份優先使用。貼上的內容與未儲存的預覽會保留到本次頁面關閉、重新載入或登出。「載入範例排船」提供唯讀預覽。若用合成試算表練習讀取或貼上，看到預覽即可，請勿按發布。

超級管理員可填試算表網址、工作表名稱與儲存格起訖，儲存或測試讀取。既有設定仍是預設來源，可另外加入 8 個唯讀來源。幹部可從已儲存的清單選取來源，不會收到試算表識別碼或伺服器金鑰。所有來源沿用原先的單一服務帳戶。舊的 `dispatch_import` Sheets 呼叫仍使用預設來源，既有 MCP 工具的參數維持相容。

</details>
