# 1.0 移植獨立 ChatGPT Sites 注意事項

> 本文件記錄 **1.0** 的移植，路徑以 `v1.0.0` 為準。2.0 已移除競選主題與 `web/campaign/`，請勿依此修改 main。

更新：2026/12/22（Claude 依程式碼分析與本機測試；未實際在 Sites 建置或部署）。供第 3 項「封存與展示版」接手使用；正式站不需為此先行重構。

## 不可帶入展示版

- **MCP 轉送**：不得設定 `RP_MCP_RELAY_URL`、`RP_MCP_RELAY_PRIVATE_KEY`。設定後 `mcp/server.js` 會把展示站的 MCP 呼叫轉送到正式站資料。
- 不沿用既有 Sites 專案（正式站 MCP relay 用），另建新站。
- 不帶 `wrangler.jsonc` 的正式 D1／R2 綁定與 `vars`（`RP_CLOUDFLARE_HOSTED`、`LINE_LOGIN_CHANNEL_ID`、`RP_MCP_RELAY_ORIGIN`、`RP_MCP_RELAY_PUBLIC_KEY`）。
- 不帶任何 secrets。帳號密碼雜湊與外部服務憑證不公開（展示帳號另設密碼）。

## 現有測試資料可利用

2026/12/22 阿水確認：現有 D1 資料與 R2 兩個附件均為自行建立的測試資料，展示版可利用，也可沿用展示分支的合成資料。備份位置見 [備份與還原](../backup-restore.md)。公開前留意：

- 兩張原始照片的 EXIF 含 GPS 位置，公開請用去除 EXIF 的版本。
- 繳費憑證那張測試圖，畫面是含真實姓名的個人文件，建議改用佔位圖。
- `sessions`、`login_limits`、限時連結雜湊與 LINE 綁定資料對展示版沒有作用，不需搬入。

## 相依項目

| 相依 | 位置 | 展示版處理 |
|---|---|---|
| D1（`DB`） | 全部功能；`drizzle/` | `.openai/hosting.json` 已宣告 `d1: DB`。依序套用 migrations（只含結構、舊資料搬移與三種繳費方式），再套用展示分支產生的 seed。需確認 Sites 的 D1 支援 `batch` 與 `changes()` 語意。 |
| R2（`ATTACHMENTS`） | 照片、附件、繳費證明 | `hosting.json` 為 `r2: null`。正式原始碼下上傳／下載回 503；展示分支以合成附件解決縮圖。 |
| Cloudflare Worker | `worker/`、`scripts/build.sh`、`CF-Connecting-IP`（限流，缺少時記為 `unknown`） | 確認 Sites 的 Worker 相容性。`build.sh` 只在 `WORKERS_CI=1` 且 main 時跑遠端 migration。 |
| 正式網域 | `modules/home/themes.js` 的 `publicSiteOrigin`（og 標籤、主題網址、LINE 訊息連結）；`tests/line.mjs`、`tests/themes.mjs` 有斷言 | 移植時改成展示網址，測試一併調整。 |
| 對外連結 | 首頁／導覽的 LINE Bot `@838rusyp`、Instagram、貼圖商店 | 決定保留或標示為正式隊伍連結。 |
| Google Sheets | `modules/dispatch/sheets.js`、`GOOGLE_SHEETS_SERVICE_ACCOUNT`；設定預設試算表 ID 寫在程式 | 不設定；匯入選單停用並提示原因。 |
| LINE Login | `auth/line-login.js`、`LINE_LOGIN_CHANNEL_ID`／`SECRET` | 不設定；按鈕保留並提示未啟用。 |
| LINE Bot | `modules/line/server.js`、`LINE_CHANNEL_SECRET`／`ACCESS_TOKEN` | 不設定；webhook 回 404。 |
| MCP | `mcp/server.js`、`RP_MCP_OWNER_EMAIL` | `RP_CLOUDFLARE_HOSTED` 不可為 `1` 才走 Sites 的 `/mcp`；身分依 `oai-authenticated-user-email`，需實測。 |
| 天氣 | Open-Meteo、`shared/page-router.js` 的 CSP | 天氣面板依鏡頭 ID `pb113`、`pb048`、`dajia`（LINE 天氣亦同），合成鏡頭須沿用。 |
| 首位超管 | `BOOTSTRAP_CODE`、`/central?setup=1` | 展示版另設新值。 |
| 河道鏡頭 | `RIVER_INITIAL_CAMERAS` | 可用合成內容；未設影像時顯示佔位框。 |

## 功能對照表

依程式分析整理；「沿用」指程式碼層面不需修改，Sites 上是否可執行仍需實測。所有功能都依賴 D1（`DB`）。

| 功能與檔案 | 頁面／API | 資料表 | 變數與外部服務 | 沿用 | 需調整或佔位 |
|---|---|---|---|---|---|
| 首頁、公告、主題：`modules/home/*`、`modules/notices/*` | `/`、`/official`、`/campaign`；`/api/notices`、`/api/admin/notices`、`/api/admin/theme` | `notices`、`site_settings` | 靜態圖 `web/campaign/` | 全部 | 正式網域、對外連結 |
| 登入與權限：`auth/*`、`shared/actor.js` | `/central`；`/api/setup`、`/api/session`、`/api/password`、`/api/logout`、`/api/admin/accounts`、`/api/admin/audit` | `accounts`、`sessions`、`login_limits`、`audit_log` | `BOOTSTRAP_CODE` | 全部（PBKDF2、角色 `super`／`admin`、強制改密碼） | 合成帳號；確認 HTTPS（`__Host-` cookie）、Origin 檢查、PBKDF2 十萬次的 CPU 限制 |
| LINE Login：`auth/line-login.js` | `/line/login`、`/line/login/callback`；`/api/line-login`（`/unlink`） | `account_line_logins`、`sessions` | `LINE_LOGIN_CHANNEL_ID`／`SECRET` | 介面與未啟用提示 | 不設定 |
| LINE Bot：`modules/line/server.js` | `/line/webhook` | `line_bindings`、讀取公告／排船／繳費／隊員 | `LINE_CHANNEL_SECRET`／`ACCESS_TOKEN` | 程式保留 | 不設定，webhook 回 404；無網頁入口需佔位 |
| 排船：`modules/dispatch/*`、`shared/dispatch-helpers.js` | `/dispatch`；`/api/dispatch`、`/api/admin/dispatch/*` | `dispatch_members`、`dispatch_practices`、`dispatch_boats`、`dispatch_publications`、`site_settings` | 無（手動、貼上匯入） | 編排、發布、匯出；需 D1 `json_each`／`json_extract` | 合成場次 |
| Google Sheets：`modules/dispatch/sheets.js` | `/api/admin/dispatch/sheet`、`sheet/test`、`sheet/read` | `site_settings` | `GOOGLE_SHEETS_SERVICE_ACCOUNT` | 停用提示 | 不設定 |
| 隊員清單：`modules/members/*` | `/members`（1.0 含 POST 自助修改；2.0 已移除）；`/api/admin/member-profiles` | `dispatch_members`、`member_profiles`、`line_bindings` | `CF-Connecting-IP` 限流 | 全部 | 無此標頭時所有訪客共用限流額度 |
| 照片上傳：`modules/members/attachments.js` | `/api/admin/member-profiles/:id/attachments`、`/api/admin/races/:id/…/attachments` | `member_race_attachments` | R2 `ATTACHMENTS` | 權限、格式與 5MB 檢查 | 展示分支提供合成圖，上傳存 D1 |
| 賽事與補件：`modules/races/*` | `/central`、`/race-entry/*`；`/api/admin/races/*` | `race_events`、`race_entries`、`race_officers`、`race_links` | R2 | 賽事、名單、限時連結 | 連結網址取自請求 origin，不需改 |
| 繳費與財務：`modules/fees/*` | `/fees`；`/api/fees`、`/api/admin/fees/*` | `fee_items`、`fee_entries`、`fee_methods`、`site_settings` | R2（證明） | 名單、金額、手動登記、CSV | 展示分支的證明存 D1 |
| 河道監控：`modules/river/*` | `/river`；`/api/river`、`/api/river/cards`、`/api/admin/river` | `river_cameras` | `RIVER_INITIAL_CAMERAS`、Open-Meteo、外部影像 | 版面與天氣 | 合成鏡頭、影像佔位 |
| MCP：`mcp/*` | `/mcp`、`/_sites/mcp` | 多表 | `RP_MCP_OWNER_EMAIL`、`RP_CLOUDFLARE_HOSTED`、`RP_MCP_RELAY_*` | `/mcp` 工具 | 不帶轉送變數；Sites 身分標頭待實測 |
| 業務匯出：`modules/export/*` | `/api/admin/export` | 部分資料表 | 無 | 全部 | 非完整備份，見 [備份與還原](../backup-restore.md) |

## 已準備的移植分支

`demo/sites-port`（`f72ae06`；基底 `30b4b46`，只新增 `demo/` 與 `.gitignore` 一行，**不併入 main**）：合成資料、合成附件、展示版建置與自我檢查。用法見該分支 `demo/README.md`。
分支上的建置包裝會忽略 MCP 轉送變數；沒有 R2 時提供合成附件，訪客上傳存 D1（單檔 1.5MB）。

`30b4b46` 之後 main 只有文件與 `scripts/backup/`，功能與分支相同，不需為 SHA 一致而合併。

## 驗證狀態（2026/12/22）

**已測試**

- `demo/test-demo.mjs`（模擬 D1）：兩種幹部權限、帳號、公告、排船、隊員、賽事與限時連結補件、照片、收費與查帳、河道鏡頭、匯出、`DEMO_SEED_TAG` 重設。
- 本機 Cloudflare 執行環境（wrangler dev）：超管登入、上傳繳費證明並讀回、改標籤後套用 seed 清空上傳檔。
- 備份與還原演練，見 [備份與還原](../backup-restore.md)。

**未測試**

- 瀏覽器畫面與前端按鈕操作（上述是呼叫 API 與表單）、手機版面。
- MCP 工具在展示版的操作、真正 R2 搭配展示版、大量訪客或併發。
- 正式站的 `--remote` 備份與還原。

**只能在 ChatGPT Sites 驗證**：見下節。

## 必須在 Sites 實際環境確認

1. 能否部署本 Worker 格式，以及是否讀 `dist/`（分支預設輸出 `dist-demo/`，可用 `DEMO_OUT=dist`）。
2. D1 是否依序套用 `drizzle/*.sql`（含展示 seed），及 `batch`、`changes()`、JSON 函式行為。
3. D1 能否存取 1.5MB 的 BLOB（展示版上傳依賴）；是否提供 R2。
   改 `DEMO_SEED_TAG` 後，舊 seed 檔消失、新檔出現時是否照樣套用。
4. 能否設定環境變數、`/mcp` 身分標頭、對外連線（Open-Meteo）。
5. 取得網址後以 `DEMO_SITE_ORIGIN` 重新建置。
6. 展示帳號是否公開、公開聲明與重設頻率（阿水決定）。

## 展示版驗收

逐頁確認：首頁與公告、河道、排船、賽事與補件、隊員清單、繳費與財務、帳號與權限、LINE Login／Bot、MCP。入口與圖片位置仍在；不可用的操作顯示原因，不可顯示假的成功。
