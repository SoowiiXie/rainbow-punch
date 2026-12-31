# 本機 UI／UX 快速預覽（可選用）

三家 AI（Claude、Muse、GPT）的前端預覽經驗整合。適合畫面、版面、配色、深淺色及多語系截圖；不取代 Wrangler／D1／R2 的功能驗收。使用實際 build 出來的 Worker，不另外維護一個前端。

## 最短指令

先同步最新 main，確認 Node.js 22.13+（或支援 `node:sqlite` 的版本）、Bash、Playwright（Node.js）及 Chromium 可用；在 repo 根目錄：

```sh
node scripts/preview/run.mjs --lang ja
```

預設 build、啟動隔離的本機站、擷取隊員首頁、船次、幹部連接 AI 頁，再合成 README 規格的 WebP 三聯圖。輸出 `.preview/`（已忽略 Git）；不要自動提交圖或改 README。預設 390×844、DPR 2、淺色、繁中、台北時區，帳號分開登入。每次顯示初始化、截圖及總時間，不含 clone 或安裝。

```sh
# 已有最新 build 時省去重建；換語系或深淺色
node scripts/preview/run.mjs --no-build --lang th --theme dark
# 單頁自訂（一般隊員預設為 syn-member-001，connect 預設為 preview-cap）
node scripts/preview/run.mjs --no-build --pages /calendar --lang ja --width 390 --height 844 --dpr 1
# 公開頁、幹部頁、指定本機合成帳號、捲動到所需區塊
node scripts/preview/run.mjs --no-build --pages /official --user public
node scripts/preview/run.mjs --no-build --pages /connect --user preview-cap
node scripts/preview/run.mjs --no-build --pages /dispatch --scroll-to '.boat-staff' --wait-for '.boat-staff'
# 只啟動本站，使用自己的瀏覽器、Python Playwright 或 IDE 工具；終端列出隨機本機帳密
node scripts/preview/run.mjs --serve --port 8877
```

五語 `zh-TW`、`en`、`ja`、`th`、`ko`，主題 `light`、`dark`。`--pages` 接受逗號分隔的本機相對路徑；`--user public` 不登入；四個本機幹部為 `preview-cap`、`preview-train`、`preview-money`、`preview-office`。`--wait-for` 與 `--scroll-to` 只用於單頁，其他操作仍自行決定。`--out` 可指定不同的輸出目錄；`--help` 查看參數。自訂頁面內容由網站載入，必要時依該頁選擇等待條件，不假設所有 API 都已完成。

## 使用已有瀏覽器，不替專案增加依賴

`run.mjs` 會使用 Node 可解析的 `playwright` 與其 Chromium。若環境已裝在其他位置，可指定 `RP_PREVIEW_PLAYWRIGHT` 為 Playwright 模組路徑，以及 `RP_PREVIEW_CHROMIUM` 為 Chromium 可執行檔路徑（不指定就使用 Playwright 的瀏覽器）。環境特殊時可用 `RP_PREVIEW_CHROMIUM_ARGS` 傳 JSON 字串陣列；不使用 `--single-process`，避免 Context 干擾。

只有真的缺少工具、且環境允許安裝時才在 repo 外安裝，例如：

```sh
npm install --prefix "$HOME/.cache/rainbow-punch-preview" playwright
export RP_PREVIEW_PLAYWRIGHT="$HOME/.cache/rainbow-punch-preview/node_modules/playwright"
node "$RP_PREVIEW_PLAYWRIGHT/cli.js" install chromium
```

已具備 Python Playwright、內建瀏覽器而不想另裝套件者，使用 `--serve` 後沿用自己的工具即可。不要因為此腳本有 Node 截圖功能就要求其他環境改用同一瀏覽器。如果使用其他工具截圖，天氣請按下方說明攔截。現有完整本機 Wrangler 站已經在執行時，可優先沿用，不必另起輕量站。

## 資料和排錯

快速驗證：`node scripts/preview/check.mjs`（需先 build；不需瀏覽器）。

- 所有 migration 照最新 repo 套用在**新的記憶體 SQLite**，不呼叫 Wrangler、不使用正式憑證、不連正式 DB。重啟清除本次資料。本機伺服器只監聽 loopback；使用 `--serve` 才會印出臨時合成帳密（勿提交截圖 log 或密碼），可選環境變數 `RP_PREVIEW_PASSWORD` 指定一般合成隊員密碼。
- 使用既有 `seedSql`、`demoStaffSql`、`homeDemoSql`；在全新的記憶體庫排除重疊的 seed 賽季和活動，保留隊員、船次及必要資料。日期按週平移到下一個週六，保留星期、相對截止日、已公布船次及合成公告中的日期。正式 `home-demo` 的固定日期流程不變。
- 天氣補了 `pb048`（百齡）攝影機，`homeDemoSql` 重新公布船次；首頁 `next_practice.forecast_place` 必須有座標。截圖模式攔截 Open-Meteo，從請求日期組裝 hourly、daily 模擬預報，其他外部請求一律阻擋。天氣是**模擬的**。`--serve` 手動瀏覽不會自動攔截瀏覽器外部 API；若需天氣請在自己的 context route 處理，不能直接把畫面當真實天氣。
- 用 localhost 的瀏覽器同源 `POST /api/session` 正常設定 Secure/HttpOnly Cookie，不用登入表單、不把 Cookie 去掉 Secure、不需要自簽憑證；各帳號獨立 Context，完成後一起關閉。
- D1 adapter 支援常用 statement 與 batch 交易，附件僅提供既有合成圖片的記憶體讀取。不模擬 R2 寫入、Durable Object、WebSocket、LINE、AI 或其他服務。這些功能、真實權限與交易驗收仍依完整環境及現有測試。
- 開發中改過程式碼一定要重新 build（不要加 `--no-build`）；若瀏覽器無法啟動先檢查現有安裝，不反覆盲裝。請見 [前端預覽與截圖經驗](../../docs/frontend-preview.md)。
