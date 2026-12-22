# 1.0 移植獨立 ChatGPT Sites 注意事項

更新：2026/12/22（Claude 依程式碼評估；未實際在 Sites 建置或部署）。供第 3 項「封存與展示版」接手使用；正式站不需為此先行重構。

## 不可帶入展示版

- **MCP 轉送**：不得設定 `RP_MCP_RELAY_URL`、`RP_MCP_RELAY_PRIVATE_KEY`。設定後 `mcp/server.js` 會把展示站的 MCP 呼叫轉送到正式站資料。
- 不沿用既有 Sites 專案（正式站 MCP relay 用），另建新站。
- 不帶 `wrangler.jsonc` 的正式 D1／R2 綁定與 `vars`（`RP_CLOUDFLARE_HOSTED`、`LINE_LOGIN_CHANNEL_ID`、`RP_MCP_RELAY_ORIGIN`、`RP_MCP_RELAY_PUBLIC_KEY`）。
- 不帶任何 secrets 與正式資料。

## 相依項目

| 相依 | 位置 | 展示版處理 |
|---|---|---|
| D1（`DB`） | 全部功能；`drizzle/` | `.openai/hosting.json` 已宣告 `d1: DB`。依序套用 migrations（只含結構、舊資料搬移與三種繳費方式），再灌合成資料。需確認 Sites 的 D1 支援 `batch` 與 `changes()` 語意。 |
| R2（`ATTACHMENTS`） | 照片、附件、繳費證明 | `hosting.json` 為 `r2: null`。介面保留，上傳／下載回 503 原因；若資料庫有附件列但無 R2，縮圖會是破圖，需提供合成圖或佔位處理。 |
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

## 合成資料要涵蓋

LINE 頭像欄位只在「已綁定」時出現，需灌合成的 `line_bindings`、`account_line_logins`；繳費公開頁在沒有項目時不展開後續區塊，需灌合成費用項目與名單。另備公告、排船場次、賽事／報名／照片、繳費紀錄與鏡頭。

## 展示版驗收

逐頁確認：首頁與公告、河道、排船、賽事與補件、隊員清單、繳費與財務、帳號與權限、LINE Login／Bot、MCP。入口與圖片位置仍在；不可用的操作顯示原因，不可顯示假的成功。
