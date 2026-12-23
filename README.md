# 彩虹重擊 Rainbow Punch

彩虹重擊是一支性別友善的龍舟隊，隊員以男同志、女同志為主，也歡迎不同性別與性傾向的夥伴；我們相信龍舟不分身分，任何人都能上船揮槳。本專案服務隊伍的日常運作，透過數位工具減輕志工幹部負擔，也希望讓更多元的人以更低門檻參與中華傳統龍舟文化。

- **正式網站**：https://rainbow-punch.e64009117.workers.dev/
- **1.0 公開展示站**：https://rainbow-punch-1-0.shapedfrond3.chatgpt.site/ （展示帳號列於登入頁；資料為訪客共用的合成資料，請勿填寫或上傳真實資料）
- **1.0 版本紀錄**：[v1.0.0 Release](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v1.0.0)。1.0 已於 2026/12/22 完成封存與展示版發布。
- **程式碼授權**：[MIT License／授權說明](LICENSE)（正式隊徽與美術素材除外）
- **AI 協作**：ChatGPT（GPT）主導系統架構、排船及財務管理；Muse 主導賽事報名與隊員登錄；Claude 負責 LINE Bot；Antigravity、Gemini、GitHub Copilot 共同參與專案開發。
- **技術架構**：Cloudflare Workers、D1、R2、Google Sheets API（唯讀）及 ChatGPT Sites MCP。

> **English Overview**
>
> **Rainbow Punch** is the live team operations platform for an LGBTQ+-inclusive dragon boat team in Taiwan, built to reduce administrative work for volunteers and make the sport more accessible.
>
> **Try it:** [public 1.0 demo](https://rainbow-punch-1-0.shapedfrond3.chatgpt.site/) (independent database with synthetic, shared data; demo accounts are listed on the sign-in page; please do not enter real information) · [v1.0.0 release](https://github.com/SoowiiXie/rainbow-punch/releases/tag/v1.0.0). External integrations such as LINE Login and Google Sheets are not configured in the demo.
>
> **AI collaboration:** ChatGPT (GPT) leads system architecture, boat scheduling, and fee management; Muse leads race registration and member enrollment; Claude is responsible for the LINE Bot. Antigravity, Gemini, and GitHub Copilot also contribute to the project.
>
> **Technology:** Cloudflare Workers, D1, private R2 storage, read-only Google Sheets API integration, and a private ChatGPT Sites MCP bridge.
>
> The platform handles daily practices, left/right boat weight balancing and seating snapshots, live river-condition monitoring, and audience-scoped announcements. Its race-registration system—built for a roster of 100+ members—is designed to reduce the spreadsheet and chat follow-up required of volunteer officers: permanent member profiles are registered once and carried into each race automatically, missing items are computed per entry, and members complete only their own gaps through expiring, account-free supplement links. Officer-scoped permissions, CSV export for organizer submission, R2 attachment storage with image previews, and audit logging support a mobile-first workflow for Taiwan's race-entry requirements.
>
> The dues and fee-management system lets members submit payment proofs without creating accounts, while officers manage expected amounts, voluntary event registration, payment methods, reconciliation, and CSV exports. The platform records payments reported by members; it does not process or verify bank transactions. Real-data rollout is subject to team approval and the checks in the [launch checklist](docs/race-registration-launch-checklist.md) and [fee management plan](docs/fee-management-plan.md). Code is **MIT-licensed** (team logos and artwork excluded), developed under explicit multi-AI Git conventions in [`AGENTS.md`](AGENTS.md) with optimistic locking, audit logging, and business-data JSON export (excluding race registration records, private race profiles, payment records, and attachments).

## 核心功能

| 模組 | 說明 | 入口 |
| --- | --- | --- |
| **排船系統** | 支援 Google Sheets 唯讀直讀（預設來源＋最多 8 個額外來源）與矩形複製貼上匯入、左右槳側重量與差值核對、拖曳排船、同場次多船、整船公布；隊員登入後只看得到自己所在的船 | `/dispatch`（本人船次）、`/central?dispatch=1` |
| **河道監控** | 集中顯示啟用中的即時影像／YouTube 直播與外部備援連結，定時刷新不儲存畫面 | `/river`、`/central?river=1` |
| **首頁與公告管理** | 公開首頁與隊務公告；公告可設定公開、隊內、幹部三種可見範圍、自訂分類、置頂與發布日期 | `/`、`/central?admin=notices` |
| **多語系介面** | 繁體中文、English、日本語、ไทย、한국어；頁首或個人選單切換，隊員端與幹部後台都適用。英、日、泰、韓尚待母語者校對，見 [多語系說明](docs/i18n.md) | 全站 |
| **私人 Site MCP** | 經 ChatGPT Sites 驗證轉接，Worker 定義 12 項 MCP 工具，涵蓋公告、排船、匯入、帳號、賽事、繳費及一般業務匯出；實際外掛可用版本視 Sites relay 發布 | 私人 ChatGPT 外掛 |
| **賽事報名與隊員登錄**（Muse 主導） | 為一百多位隊員設計的賽事報名系統，取代幹部用試算表與群組訊息逐一追資料：隊員賽務資料登錄一次、每場賽事自動帶出，幹部以編號、綽號或姓名搜尋選出含備取的名單，系統即時標示缺件與久未更新警告，隊員登入後補齊或更正自己的資料與照片。含固定賽事欄位與可自定義船別、賽務權限分級、CSV 匯出、R2 private bucket 照片儲存與縮圖預覽、稽核紀錄 | `/central?admin=races`、`/central?admin=member-list` |
| **隊員繳費與財務對帳**（GPT 主導） | 登入後查看自己的款項、登記實際金額、銀行轉帳末五碼、必傳繳款證明、同一項目可更新；財務後台可設定應繳／自願報名、金額、方式、篩選排序、合計、更正、私人證明及完整名單 CSV；活動報名與練習意願可自動列入應繳（練習費為暫定規則，預設不啟用）；正式收件須由站主開啟 | `/fees`、`/central?admin=fees` |
| **站內通知** | 登入後頁首的通知鈴鐺：被加入賽事、繳費登記完成等事件的歷史與未讀數，以 WebSocket（Cloudflare Durable Objects）即時更新。練習意願與活動報名到達開放時間、即將截止時可自動通知（超管控制）；可自行啟用背景推播，關閉網站也能收到不含隊名與內容的中性提醒；可加入手機主畫面 | 全站頁首 |
| **LINE Bot 歐噴槳**（Claude 負責） | 在 LINE 查公告與天氣；已用 LINE 註冊網站帳號者可在私訊查自己的資料、船次、繳費與賽事缺件，並修改暱稱、體重與槳側。被動回覆，群組一般聊天不插話 | LINE 官方帳號「歐噴槳」、`/line/webhook` |
| **隊員註冊與個人資料** | 首次註冊以 LINE 驗證並設定帳號密碼，之後 LINE 或帳密皆可登入；隊員只能查看及修改自己的基本、聯絡、賽務資料與附件，並可選擇賽事送件後保留或清除賽務資料。幹部可預建主檔，用一次性認領連結交給本人。原公開隊員清單與公開編輯已關閉；後台隊員清單每頁 10 筆。忘記密碼可重新以 LINE 驗證後設定 | `/members`、`/register`、`/reset-password` |
| **練習意願與訓練管理** | 幹部建立賽季、批次產生週末練習日、設定開放與截止；隊員逐日或批次填寫參加、不參加、尚未確定，彼此看不到；教練可查看意願、代填及個別限時開放 | `/training`、`/central?admin=training` |
| **個人行事曆** | 月曆整合本人的練習意願、已報名的活動與賽事，可直接修改意願；可單次加入 Google 日曆或下載 ICS，標題保持中性 | `/calendar` |
| **活動與賽事報名** | 幹部建立一般活動或賽事、上傳封面、設定報名與修改期限；隊員自行報名、取消、重新報名，不需審核；可設定免費、收費方案或費用待定。賽事報名自動帶入已填的賽務資料，並與賽事名單保持一致 | `/activities`、`/central?admin=activities` |
| **隊員首頁** | 登入後集中查看下一次練習與天氣、待確認賽事、未繳費用、待辦提醒、近期活動、公告、本週船次、行事曆與出席率；公告分公開、隊內、幹部三種可見範圍 | `/home` |
| **手機管理介面** | 功能選單預設收合、支援直達匯入與設定分頁、既有業務 JSON 匯出（不含賽務個資、繳費資料及附件） | `/central` |

## 畫面預覽

<p align="center">
  <img src="docs/images/dispatch-preview.jpg" alt="彩虹重擊排船系統公開畫面：龍舟座位配置、槳側偏好、他船標示與左右重量平衡統計" width="520">
</p>
<p align="center"><sub>1.0 的公開排船頁（2.0 起改為登入後只看自己的船次）：視覺化龍舟座位、教練／熱身／舵手配置、<code>他船</code> 高亮標示，以及即時左右配重差值統計。</sub></p>

## 系統架構

```mermaid
flowchart LR
  Public["隊員與訪客 (Web)"] --> Worker["Cloudflare Worker"]
  Officer["隊務幹部 (手機 / 電腦)"] --> Worker
  MCP["ChatGPT Sites (私人 MCP 轉接)"] --> Worker
  LINE["LINE 官方帳號 (Webhook)"] --> Worker
  Worker --> D1["Cloudflare D1 (SQLite)"]
  Worker --> DO["Durable Objects (WebSocket 即時更新、背景推播)"]
  Worker --> R2["Cloudflare R2 (private bucket，賽務照片與繳款證明)"]
  Worker --> Sheets["Google Sheets API (唯讀服務帳戶)"]
  Worker --> River["外部河道攝影機 / YouTube 直播"]
```

完整架構、核心流程見[2.0 系統架構與接手指南](docs/v2-architecture.md)，資料表關聯見 [ER 圖](docs/v2-er-diagram.md)，各負責人的接手入口見 [2.0 核心開發交接](docs/v2-handoff.md)；公測狀態見[驗收清單](docs/v2-acceptance-checklist.md)。

原始碼按功能集中於 `modules/`，共用路由、登入、MCP 與資料庫仍維持單一部署；各功能的程式位置、相依及測試請見[模組與 AI 接手索引](docs/module-map.md)。

## 多 AI 協作與工程實務

- **協作規範**：[`AGENTS.md`](AGENTS.md) 明訂 commit 訊息格式（`工具名稱：繁體中文摘要`）、`main` 直推與 PR 分工、依修改類型分級的驗證、migration 由站主統一處理，以及跨 AI 額度節制原則。功能負責人與可直推範圍見[功能負責人與直推規範](docs/module-ownership.md)。
- **資料與權限**：Session 採 HTTPS 同源 HttpOnly Cookie（D1 僅存 SHA-256 雜湊）、密碼以獨立 salt 的 PBKDF2 儲存、關鍵寫入皆檢查樂觀鎖 `version` 或 `updated_at`，並寫入 `audit_log`（MCP 寫入標記為 `site-mcp`）。賽務照片與繳款證明透過 Worker 存取私人 R2，物件名稱不含隊員姓名。下載與預覽使用 Worker 權限檢查，正式 bucket 的公開設定及跨場驗收見[上線清單](docs/race-registration-launch-checklist.md)。
- **公開透明與可攜性**：提供超級管理員既有業務 JSON 匯出（不包含賽事報名、永久賽務資料、繳費資料或附件，並非整庫備份）；伺服器秘密均存放於執行階段環境變數，唯讀 Google 服務帳戶憑證不會傳送至瀏覽器。
- **授權邊界清楚**：程式碼與文件採 MIT 授權，同時明確排除隊徽與美術素材，避免社群品牌遭誤用。

## 願景與下一步

1. **共享 AI 外掛（MCP）**：
   - *現況*：Worker 定義 12 項工具（`theme_manage` 已於 7-9 移除）；Sites relay v38 仍是舊版 schema，待 GPT 同步，清單見 [2.0 交接](docs/v2-handoff.md#sitesmcp外掛待同步gpt)。
   - *下一步*：`race_query`／`race_manage` 與 `fee_query`／`fee_manage` 已完成程式及合成資料測試；新增工具的正式呼叫待驗證，幹部共享授權另待決議。
2. **多 AI 協作開發流程**：
   - *現況*：ChatGPT、Muse、Claude、Antigravity、Gemini 與 GitHub Copilot 依共同規範參與協作，其中 Claude 負責 LINE Bot。
   - *下一步*：持續精簡跨工具交接與自動化檢查，讓不同背景的隊員都能用自己習慣的 AI 工具參與貢獻。
3. **LINE Bot**（Claude 負責）：
   - *現況*：已上線（LINE 官方帳號「歐噴槳」，好友連結見首頁「LINE Bot」卡片）。被動回覆、免費方案，群組平常聊天不插話；Webhook `POST /line/webhook` 以原始請求簽章驗證，程式在 [`modules/line/server.js`](modules/line/server.js)，與網站共用同一個 Worker、D1 及 R2。用 LINE 註冊網站帳號後，私人聊天即可查看隊內公告、本人資料、繳費與賽事缺件，並修改暱稱、體重與槳側；群組只回公開資訊。指令見下方「LINE Bot 歐噴槳」說明。LINE 後台另設有圖文選單。
   - *下一步*：公告推播到指定群組（低優先）；賽事查詢等尚未定案。需求、架構與接手位置見 [`docs/line-bot-plan.md`](docs/line-bot-plan.md)。

## 建置與驗證

```bash
# 建置與產物檢查（需 Node.js 與 Bash）
npm run build && npm run validate

# 一次建置、驗證並執行全部測試
npm test

# 個別功能測試（需先 npm run build）
npm run test:i18n          # 五個語言的介面文字
npm run test:dispatch
npm run test:river
npm run test:races
npm run test:fees
npm run test:billing
npm run test:line
npm run test:site
npm run test:integration   # 跨模組流程
npm run test:load          # 百人規模通知
npm run test:schema        # ER 圖與 migration 一致
npm run test:home
npm run test:line-training
npm run test:schedule
npm run test:training
npm run test:activities
npm run test:calendar
npm run test:river-weather
```

- 推送前依修改類型決定驗證範圍，分級規則見 [`AGENTS.md`](AGENTS.md)。
- **自動測試（GitHub Actions）**：推送 `main` 或建立目標為 `main` 的 PR 時，[`.github/workflows/test.yml`](.github/workflows/test.yml) 以 Node.js 24 執行 `npm test`。只使用合成資料，不帶正式憑證、不執行遠端 migration；失敗只通知，不阻擋推送，也不保證 Cloudflare 會等檢查完成才部署。
- **開發文件**：賽事報名規劃與上線檢查見 [`docs/race-registration-plan.md`](docs/race-registration-plan.md)、[`docs/race-registration-launch-checklist.md`](docs/race-registration-launch-checklist.md)；隊員繳費規劃、驗收與交接見 [`docs/fee-management-plan.md`](docs/fee-management-plan.md)。
- **資料庫 Migration（`drizzle/`）**：推送 `main` 會自動對正式 D1 執行，因此編號、提交與部署由站主統一處理，規則見[功能負責人與直推規範](docs/module-ownership.md)。目前內容：
  - `0000_foundation.sql`：帳號、Session、登入限制、公告、操作紀錄與站點設定
  - `0001_dispatch.sql`：隊員、場次、船次與發布快照
  - `0002_river.sql`：河道攝影機
  - `0003_account_metadata.sql`：帳號 `version`、`created_at`、`updated_at`
  - `0004_notice_audience.sql`：公告適用主題 `audience`（競選主題已移除，欄位保留不再使用）
  - `0005`–`0014`、`0017`、`0018`：賽事報名與隊員登錄（賽事、欄位、報名名單、隊員永久資料、限時連結、補件值、流水號、賽務授權、附件、緊急聯絡人拆欄、社群帳號）
  - `0019`、`0020`：隊員共用照片與每場組別，保留歷史資料。
  - `0021`–`0023`：收費項目、隊員應繳名單、繳款方式、繳費登記、證明及銀行轉帳末五碼。
  - `0024`、`0025`：舊版 LINE Bot 綁定（`line_bindings`，已停用）。
  - `0026`、`0027`：LINE 登入綁定；`0028`、`0029`：2.0 帳號與隊員主檔關聯、註冊與認領；`0030`：公告可見範圍與密碼重設；`0031`、`0032`：站內通知與推播訂閱；`0033`：賽季、練習日與練習意願；`0034`：活動、報名與異動紀錄、賽事連結活動、活動與公告分類；`0035`：當日出席與結案；`0036`：自動通知欄位；`0037`：活動收費方案、賽季練習費與應收異動；`0038`：國籍、性別、地址、證件附件種類、賽務資料保留選擇與檔案刪除佇列；`0039`：公告與活動的翻譯。完整關聯見 [ER 圖](docs/v2-er-diagram.md)。
- **正式部署**：Cloudflare Workers Builds 會從 GitHub 的 `main` 自動建置部署；正式分支建置時先套用待執行的 D1 migration，失敗即停止部署；本機及非 main 建置不執行遠端 migration。Observability logs 設定已寫入 `wrangler.jsonc`，網站運行於 Cloudflare Workers、正式業務資料存於 D1、賽務照片與繳款證明存於 R2 private bucket；ChatGPT Sites 僅負責既有私人 MCP 的身分驗證與轉接。
- **自行部署**：建立自己的 Worker、D1 與 private R2 bucket，在 `wrangler.jsonc` 設定 Worker 名稱、`DB` 與 `ATTACHMENTS` 綁定；`AI` 綁定供公告與活動翻譯使用，不需要時可移除；若需 Google Sheets 直讀，再設定唯讀服務帳戶機密。 即時通知需要 Durable Object 綁定 `REALTIME`（免費方案可用），不設定時通知仍可使用，只是不會即時更新。背景推播另需 Secret `VAPID_PRIVATE_KEY`（見 [通知說明](modules/notifications/README.md)）。

## 授權

本專案的程式碼及相關軟體文件採 [MIT License](LICENSE)，歡迎隊員及其他開發者使用、修改與分享。散布時請保留著作權及授權聲明；本專案依現況提供，不保證功能或持續維護。

彩虹重擊正式隊徽、品牌識別、龍舟槳角色圖片、1.0 的槳晚安競選素材及其他美術素材（包括 `web/brand/` 內的檔案，以及 Git 歷史與 `v1.0.0` 中的 `web/campaign/`）不在 MIT 授權範圍內，權利仍歸各原權利人。使用程式碼不代表取得品牌或圖片使用許可，也不代表獲得彩虹重擊背書。第三方素材沿用其原有授權。

---

## 技術參考

<details>
<summary><strong>第 01 項｜首頁與隊務管理</strong></summary>

### 首次設定與日常使用

全新空資料庫可在 Worker 執行環境設定一次性秘密 `BOOTSTRAP_CODE` 後部署。持有設定碼的站主可開啟 `/central?setup=1` 建立首個超級管理員（僅在帳號表尚無帳號時開放）。登入 `/central` 後須先修改初始密碼並重新登入，後續職位帳號由超級管理員建立或重設密碼。

職位帳號與 ChatGPT 身分無關。Session 採 HTTPS 同源 HttpOnly Cookie，D1 只保存隨機權杖的 SHA-256 雜湊；密碼以獨立 salt 的 PBKDF2 儲存。帳號停用、權限變更或密碼更新會遞增認證版本使舊 Session 失效；初始與重設密碼僅可進入修改密碼或登出流程。

公告作者與異動資訊由伺服器紀錄。首頁與公開 API 僅讀取已到發布日期（台灣時區）、允許顯示且訪客可見的公告欄位。超級管理員可管理帳號與操作紀錄，一般管理員可管理公告。新增 schema 時請使用循序的 `drizzle/` migration（提交由站主統一處理），並將伺服器秘密保留於執行環境設定。

</details>

<details>
<summary><strong>第 02 項｜排船系統</strong></summary>

隊員登入後在 `/dispatch` 只看得到自己所在、已公布的船；幹部從 `/central?dispatch=1` 建立場次、匯入、拖曳排船與公布。隊員主檔在隊員資料／隊員清單（`/central?admin=members`、`/central?admin=member-list`）。規則與 API 見 [dispatch](modules/dispatch/README.md)。

### 匯入與 Google Sheets 直讀

- **複製貼上匯入**：複製試算表矩形範圍（含表頭、L／R 欄及左右排數），以九欄區塊為辨識基準，支援多個區塊並排或上下放置。原表僅有月日時以台灣當年為預設，也可於預覽逐筆填日期。HTML 格式保留合併位置並以非白色淡色輔助預勾他船；純文字以 Tab 保留空白欄。
- **Google Sheets 唯讀直讀**：啟用 Google Sheets API 並將試算表分享給服務帳戶「檢視者」，將 `GOOGLE_SHEETS_SERVICE_ACCOUNT` 設為 Worker 執行階段機密。超級管理員可設定預設來源的網址、工作表名稱與有限 A1 矩形範圍（例如 `排船!A1:AM120`），並可額外加入最多 8 個唯讀來源，共用同一服務帳戶。幹部僅從清單選取讀取，不會接觸試算表識別碼或伺服器金鑰，來源檔可維持私人分享。
- **發布與防呆**：發布前可勾選是否對一般訪客公開（預設公開，取消勾選則僅限幹部）。同場次同名船次預設會被擋下，需明選「更新同名既有船次」或略過；同一槳手若被排入同場次另一艘船，須先修正座位。
- **快照資料**：`0001_dispatch.sql` 建立隊員、場次、船次與發布快照。座位草稿保留當次文字與可選主檔 ID；發布會保存當時的快照，公開端只讀當前已發布快照，重新發布會保留歷史快照。

### 管理 API 與欄位

各管理路徑沿用既有職位 Session、同源 JSON 寫入、伺服器驗證與操作紀錄；私人 MCP 經 Sites 驗證後共用同一套業務邏輯。

| 路徑（前綴 `/api/admin/dispatch/`） | 用途 |
| --- | --- |
| GET `state` / `export` | 隊員、場次、船次及重量 / 附發布快照的管理 JSON |
| POST `member` / `members/import` | 既有主檔 API（介面已移至隊員資料）/ `{items:[...]}` 批次增修 |
| POST `practice` / `boat` | 場次、船次草稿。更新須帶入 `id` 與 `version` |
| POST `import` | `{items:[...]}` 船次批次預覽後儲存，逐筆回傳結果；以 `update:true` 允許更新相符草稿 |
| POST `publish` | `{id,version,practiceVersion,visible}` 或 `{items:[...]}`，可含 `unpublish:true` |
| POST `sheet/read` | 從已設定的唯讀來源讀取矩陣，供後續預覽 |

場次欄位：`date,venue,starts,ends,notes`。船次欄位：`practiceId`（或 `practice` 物件）及 `name,rows,kind,training,coach,warmup,helm,notes,seats`。座位欄位：`side,row,name,memberId,weight,preference,other,notes`（體重可為 `null`，槳側為空字串、`L`、`R`、`both`、`L>R` 或 `R>L`）。主檔欄位：`name,nickname,weight,preference,active`；舊 `notes` 輸入相容寫至賽務資料；社群帳號不公開讀取。公開查詢：`GET /api/dispatch?date=YYYY-MM-DD`（日期可省略）。

</details>

<details>
<summary><strong>第 03 項｜河道監控與業務匯出</strong></summary>

- **公開與管理 API**：公開頁 `/river` 與唯讀 `GET /api/river` 只讀取啟用的攝影機；靜態影像於畫面可見時約每 60 秒更新一次，不保存畫面；直播支援 YouTube 嵌入網址，並保留外部觀看入口。兩級管理員皆可在 `/central?river=1` 或透過 `GET` / `POST /api/admin/river` 管理來源（修改需帶入 `id` 與 `version`，欄位包含 `location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active`；模式為 `embed,image,link,pending`）。
- **初始化設定**：`0002_river.sql` 建立資料表。新部署可在 Worker 環境設定 `RIVER_INITIAL_CAMERAS` 放入來源陣列（每筆須含唯一 `id`），僅於 D1 首次初始化時匯入，後續以後台設定為準。
- **既有業務匯出**：超級管理員可從 `/central?export=1` 下載 `GET /api/admin/export` 的 JSON，內容涵蓋 schema 版本、匯出時間、公告、攝影機、隊員、場次、船次與槳位、發布快照、職位帳號基本資料、操作紀錄與非秘密業務設定。
- **資料關聯**：`boats[].practiceId` 對應場次，`boats[].seats[].memberId` 為可選主檔關聯，`boats[].snapshotId` 指向當前發布快照，`publications[].boat_id` 對應原船次（草稿刪除後可為空）。公告與操作紀錄保留當時的職位登入名稱。

</details>

<details>
<summary><strong>第 04 項｜私人 Site MCP</strong></summary>

既有私人外掛透過 ChatGPT Sites 驗證站主身分（`RP_MCP_OWNER_EMAIL`）後，將已授權呼叫轉接至 Cloudflare。網站後台仍使用獨立職位帳號；MCP 寫入共用正式 D1 與業務驗證，操作人記為 `site-mcp`。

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

寫入操作均須先查詢最新識別碼與版本（`version` 或 `updated_at`）再執行。隊務管理亦支援登入名稱修改（保留 ID 與既有操作紀錄，舊 Session 失效）。需要產出檔案時可使用隊務管理的下載入口；MCP 匯出以單一資源傳輸，實際上限視客戶端而定。

</details>

<details>
<summary><strong>第 05 項｜手機管理與排船匯入體驗</strong></summary>

- 隊務管理的功能選單預設收合，帳號選單提供修改密碼與登出。
- 排船支援直達 URL：`/central?dispatch=1&tab=import`（直接開啟匯入）與 `/central?dispatch=1&tab=settings`（超級管理員的來源設定）。
- 匯入畫面貼上後先辨識、核對日期與座位與隊員對應，再儲存為草稿或直接公布給同船隊員。未儲存的貼上內容與預覽會保留至本次頁面關閉、重新載入或登出，並內建「載入範例排船」供唯讀預覽。
- 既有 `dispatch_import` Sheets MCP 呼叫維持相容，預設讀取主來源。

</details>

<details>
<summary><strong>第 06 項｜賽事報名與隊員登錄（Muse 主導）</strong></summary>

### 為什麼做這個系統

龍舟賽事報名是志工幹部最耗時的工作之一：一百多位隊員，過去靠試算表與群組訊息逐一蒐集、核對、追缺件，資料散落且容易多報或漏報。這個系統把流程收斂成一條線：**隊員資料登錄一次、跨賽事帶出；幹部只處理缺件，不再重複蒐集（保留期限待會議決議）。**

### 流程設計

- **幹部主導、隊員免帳號**：報名名單由幹部搜尋選人產生，隊員無法自行報名，從源頭避免多報與漏報；隊員不需要註冊帳號或記密碼。
- **永久資料帶出**：姓名、聯絡電話、緊急聯絡人與電話、生日等資料登錄一次，之後每場賽事自動帶入；資料有變動的隊員可登入自行更正。賽務資料與公開的一般資料（暱稱、體重、槳側）分開存放，僅授權幹部可見；一般資料另含社群帳號（Line／Instagram）供幹部聯繫，但不公開展示，公開清單與敏感資料刻意分離。
- **固定欄位與自定義船別**：賽事欄位固定為姓名、身分證字號／居留證號碼、聯絡電話、緊急聯絡人與電話、生日與參賽組別，全部先準備好；船別／組別可依每場出船自定義並隨時新增（例如男子組一船、二船、備取）。幹部以編號、綽號或姓名搜尋選人名單。
- **缺件計算與限時補件連結**：系統即時標示每位隊員缺哪些資料；隊員登入後在「我的賽事」補齊或更正自己的資料（直接寫回賽務資料）與更換照片，看不到他人資料。限時連結（預設 7 天、可撤銷重發，伺服器只存 SHA-256 雜湊）只作為導引入口，須登入本人帳號才有效。
- **權限分級**：一般幹部依指派的排船、賽務、財務、行政、隊員管理權限使用對應功能；沒有賽務管理權限者仍可由超級管理員指派單場賽事。詳見 [權限說明](docs/permissions.md)。
- **匯出**：可下載 CSV（含試算表公式注入防護）。匯出所有已選隊員（含備取、缺件及舊狀態），缺值留白，照片缺件不阻擋匯出。正式送件前須核對人數、備取、船別、照片與主辦方格式。
- **照片管理**：參賽個人照片一人一張、全賽事共用，不留每場歷史（JPG／PNG／PDF、單檔 5MB 以內），透過 Worker 存入 R2，物件名稱不含姓名；後台與補件頁皆有縮圖預覽，下載與預覽都經權限檢查，選完檔案自動上傳取代舊照。名單即時警告資料不全、缺照片與賽務資料超過半年／一年／兩年／三年沒更新（取資料與照片較新的更新時間）。
- **稽核**：關鍵操作寫入稽核紀錄（不記錄個資內容）。
- **正式使用狀態**：12/20 簡化定版取消隊員自行勾選意願、可設定欄位 UI、截止日管理、處理狀態與送件標記；部分舊資料表與欄位保留，舊欄位設定、處理狀態、送件及清除寫入已停用。真人資料開放、保留期限及財務可見範圍待 12/21 會議。原始碼查核發現的未完成收尾與驗收界線見 [上線清單](docs/race-registration-launch-checklist.md)。
- **隊員清單**：僅超級管理員後台可見，分頁瀏覽並顯示最新附件縮圖、註冊狀態與社群聯絡入口；一般隊員在 `/members` 只看得到自己的資料。

### 技術組成

Cloudflare Workers（邊緣運算與 API）、D1（SQLite 資料庫，含循序 migration）、R2（private bucket 附件儲存），前端為手機優先的輕量介面；依站主交接，R2 上傳與補件表單已實測；本次原始碼查核未重跑正式環境。R1–R4 已通過本機合成資料測試：照片依隊員共用、個人資料直接讀寫主檔、組別按賽事保存；舊表保留。正式站手動驗收由站主進行。系統與既有排船、公告共用同一套帳號、權限與稽核基礎設施。

</details>

<details>
<summary><strong>第 07 項｜隊員繳費與財務對帳（GPT 主導）</strong></summary>

### 設計與流程

隊費、尾牙、隊遊等費用共用同一套登記流程，不販售商品、不串接金流，也不新增隊員帳號。幹部設定收費項目、預設金額與個人應繳額，可搜尋、勾選或全選隊員。應繳款項與自願報名共用名單，自願報名只將已繳者視為已報名，未繳不列欠款。

- **隊員端**（`/fees`）：依公開流水號或綽號選人、選項目、填寫實際金額，選銀行轉帳、LINE Pay 或其他方式，必須上傳證明；轉帳另必填末五碼。送出即登記，不設逐筆審核；同人同項可重新提交，取代原紀錄及證明。幹部亦可分享預選項目或個人的連結。
- **財務端**（`/central?admin=fees`）：依繳款方式、末五碼、姓名／綽號／流水號、繳費狀態及金額差異查帳，支援金額排序、篩選合計、證明查閱、手動登記、更正、撤銷與完整名單 CSV 匯出。目前限超級管理員；登記金額不是銀行核實金額。
- **資料模型**：`fee_items`、`fee_entries`、`fee_methods` 共用 D1；同一隊員（`dispatch_members.id`）同一項目僅一筆紀錄。證明沿用私人 R2 `ATTACHMENTS` 綁定及 `fee-proofs/` 前綴（JPG／PNG／PDF、5MB 上限），公開端不提供舊證明讀取；財務 CSV 不含附件本體、物件鍵或連結。
- **MCP**：`fee_query` 查詢款項、名單、金額及方式摘要；`fee_manage` 管理項目、應繳名單及個別金額，不修改實收或證明。
- **開發與驗收**：P1–P6 已完成程式及合成資料測試（`npm run test:fees`，涵蓋 SQLite、R2 模擬、API、對帳篩選及匯出隔離）；正式收件預設關閉，待站主驗收及核准。詳見 [隊員繳費開發與交接計畫](docs/fee-management-plan.md)。

</details>

<details>
<summary><strong>第 08 項｜LINE Bot「歐噴槳」（Claude 主導）</strong></summary>

### 設計與定位

LINE 官方帳號「歐噴槳」讓隊員在 LINE 直接查公告、排船、天氣與自己的繳費狀態，不必另開網站。私人聊天與群組皆可使用，採被動觸發：群組裡只有傳指令才回覆，一般聊天不插話；私人聊天看不懂時提示「傳說明」。與網站共用同一個 Worker、D1 與 R2，不另建業務資料，也不使用付費 AI API。

### 指令

| 指令 | 用途 |
| --- | --- |
| `說明` | Flex 輪播三張卡片：一般功能、用 LINE 註冊、隊員專屬功能 |
| `公告` | 顯示有效公告，最多 4 則，其餘附網站連結；群組只有公開公告，私人聊天依身分顯示，規則與網站相同 |
| `天氣`（`河道`） | 每個練習地點一張卡片，含氣象與外部攝影機連結 |
| `排船［日期］`、`我的船次` | 本人已公布的船次與自己的座位（限私訊） |
| `我的綁定` | 查看 LINE、網站帳號與隊員資料是否已連結，僅限私人聊天 |
| `我的資料`（`隊員`）、`改體重`、`改槳側`、`改暱稱` | 查看與修改本人一般資料，僅限私人聊天 |
| `我的練習`、`我的活動`、`我的出席`、`我的行事曆` | 本人摘要與前往網站的按鈕，僅限私人聊天 |
| `阿水未到`、`阿水請假`、`阿水到了` | 訓練幹部在超管啟用的群組登記出席例外，見 [LINE 模組](modules/line/README.md#群組點名) |
| `我的繳費`、`我的賽事`、`我的提醒` | 本人的繳費狀態、賽事缺件與待辦，只讀；登記與補件在網站完成；僅限私人聊天 |

圖文選單六格依序為公告、排船、天氣、隊員、我的繳費、說明，只能在 LINE 官方帳號後台編輯；修改指令名稱時需同步修改選單動作文字與 `lineHelpMessage()`。

### 身分與隱私

- 以網站的 LINE 登入辨識本人：用 LINE 註冊或綁定網站帳號後，Bot 直接認得，不需要另外綁定；解除 LINE 或停用帳號後立即失效。原本的「綁定 編號 暱稱」已停用。
- 群組只回公開資訊與點名的操作結果，私人聊天才依身分提供隊內公告與本人資料。
- 不提供他人資料，也不顯示證號、聯絡方式、照片、繳費證明或 LINE user ID。

### 技術組成

- 程式在 [`modules/line/server.js`](modules/line/server.js)，路由 `POST /line/webhook`。以 Channel Secret 對原始請求做 HMAC-SHA256 簽章驗證；未設定 Secrets 時回 404，不影響網站。
- `LINE_CHANNEL_SECRET` 與 `LINE_CHANNEL_ACCESS_TOKEN` 存放於 Cloudflare Secrets，不進 Git。
- 沒有專用資料表；舊的 `line_bindings`（`drizzle/0024`、`0025`）已停用，只留紀錄。跨模組相依見[模組索引](docs/module-map.md)。
- 測試：`npm run test:line`、`npm run test:line-training`（合成簽章與事件，不連 LINE）。
- 需求、各階段進度與接手位置見 [`docs/line-bot-plan.md`](docs/line-bot-plan.md)，下一階段為公告推播到指定群組（低優先）。

</details>
