# 前端預覽與截圖｜AI 協作經驗

2026/12/31，阿水請 GPT、Claude、Muse 交流本機開發及截圖做法。這是給日後資訊組成員與各自 AI 的**選用指南與排錯筆記**，不是新增開發規則。工具、環境保存方式和效能會變，先查當前可用能力；不需要讀其他人的聊天紀錄或固定使用某一家的工具。

## 先選最省成本的方式

| 需求 | 做法 |
|---|---|
| 純文字、圖示、微調 CSS | 依 [AGENTS.md](../AGENTS.md) 做必要的最小驗證；不一定要架站 |
| UI/UX、配色、版面、實際截圖 | 優先沿用已跑起來的本機站；若要從零開始，也可用輕量 Worker 預覽 |
| 權限、交易、R2 附件、跨模組互動、Workers 綁定等 | 優先使用 Wrangler 本機模式、隔離的 D1/R2 與現有測試；輕量預覽不能代替業務驗收 |

兩種預覽都要使用彩重實際 build 出來的前後端，不另外重製一個假網站。使用合成帳號及資料，資料庫操作明確指定 `--local`，不拿真實資料或正式站密碼做展示，也不提交測試密碼、Cookie、資料庫及可重建產物。正式站、雲端 UAT 的驗收依既有分工處理。

## 啟動方式

1. 先同步最新 `main`，確認現有 repo、build、資料庫及瀏覽器能否繼續使用。不因新對話或換 AI 就重建；也不要假定環境必定保留。
2. **完整模式**：照[系統架構「在自己電腦看畫面」](v2-architecture.md#在自己電腦看畫面)的既有指令：build、套用本機 migration、用 [synthetic](../scripts/synthetic/README.md) 建資料及展示幹部、啟動 Wrangler。改程式後重跑 build 並重新整理；只有缺少或變更的環境部分才初始化。
3. **輕量模式（Claude 的經驗）**：以 Node.js `node:sqlite` 記憶體庫依序套用當前 `drizzle/` 的 migration，使用既有 `seedSql()`／`demoStaffSql()` 產生合成資料，以適配器把 SQLite 包成 D1 介面，透過本機 HTTP 伺服器呼叫 build 後 Worker 的 `fetch()`。可參考 [tests/home.mjs](../tests/home.mjs) 及 [tests/accounts.mjs](../tests/accounts.mjs) 的資料庫、Worker 和 Request 用法。Claude 的原型沒有 D1 batch 交易及 R2，亦調整了部分 HTTP 標頭；僅適合畫面預覽，遇到這些功能須回完整模式驗證。已整合成可選用的 [scripts/preview/](../scripts/preview/README.md) 共用工具：`node scripts/preview/run.mjs --lang ja` 即可 build、建立隔離合成資料、登入及截圖；已有最新 build 可加 `--no-build`，或用 `--serve` 配合自己的瀏覽器。
4. 先用既有 Chromium／Playwright、瀏覽器工具或本機 Chrome；能力的取得與安裝依當時環境決定，不新增專案相依套件。若環境受限，先查錯誤及現有工具，無法低成本完成時如實回報。

## 登入、資料與截圖的捷徑

- **選帳號與狀態**：使用 synthetic 文件描述的合成帳號。一般隊員沒有頁首的「隊員專區／幹部後台」切換，幹部才有；要展示待繳費、意願提醒、已排船、配對等，先選已有該狀態的本機合成帳號，不必重跑所有流程。需要特殊狀態再局部補測試資料，保留其他帳號用途。注意 `home-demo` 與普通 seed 的賽季可能重疊，依 synthetic 文件選用，不盲目疊加。
- **登入**：單純截圖可以沿用 Claude、Muse 已實測的做法，用同一 Browser Context 的 APIRequestContext 向本機 `POST /api/session` 送 JSON `username`、`password`（維持同源檢查、正常驗證與會話 Cookie；參照 [tests/accounts.mjs](../tests/accounts.mjs)），確認成功後直接開目標頁。這樣可避開表單登入後的轉址；若要驗收登入本身才操作表單。每帳號獨立 Context，完成再關閉，不共用登入 Cookie。共用腳本使用 localhost 的瀏覽器同源 fetch，實測可接收 Secure session Cookie，不需 HTTPS 自簽憑證。
- **特殊 Chromium 限制**：GPT 在環境沒有可用 Chromium 時，於 repo 外裝了 `@sparticuz/chromium`，其 `--single-process` 模式遇到關閉第一個 Context 後瀏覽器退出、另開 Context 也曾疑似會話干擾。優先用正常 Chromium；若只能用特殊模式，可每帳號用獨立瀏覽器程序。遇到 Wrangler 本機 inspector 的網路介面錯誤時，GPT 以明確指定 `--ip 127.0.0.1 --inspector-port 9229` 啟動成功。這些是當次環境的排錯紀錄，不是必須參數。
- **天氣**：首頁先由後端提供練習地點（[河道模組](../modules/river/README.md)），再由瀏覽器查 Open-Meteo。沒顯示時，先確認本機啟用的河道攝影機 ID 與 `riverWeatherLocations`、練習地點及預報日期範圍（例如 `pb048`／百齡；[tests/home-demo.mjs](../tests/home-demo.mjs) 有合成攝影機寫法）。只在本機補地點，若外部網路不可用，可攔截該天氣請求返回示範預報（配合 `modules/river/forecast.js` 的 hourly／daily 格式），交付時註明天氣是模擬的。Muse 也獨立重現預報缺失，當次未補氣象資料。若已公布，船次地點取自 `dispatch_publications.data` 快照，單改練習地點不夠；Claude 後續確認可沿用 `homeDemoSql()` 自動補百齡場次並重新公布，不必手動補快照。共用腳本亦處理 seed 賽季重疊、將 home-demo 固定日期依下一個週六平移，且同時提供 hourly/daily。若將來是伺服器取資料，瀏覽器攔截不會生效，須改在隔離伺服器層處理。
- **畫面**：以約 390px 的手機 viewport 及具代表性的電腦寬度為主，按需求測較窄尺寸和深淺色。明確指定語系、時區（Asia/Taipei）、color scheme；必要時設定網站既有 `rp_lang=zh-TW`、`rp_theme=light/dark` Cookie。等目標內容可見、字型與必要資料載入後截圖；固定底部導覽時用 viewport 截圖而非整頁截圖，捲動到需要的區塊。README 三聯圖採 390×844、DPR 2，最後僅將實際截圖縮放、拼成 1500×1043 WebP。日常排查可用 DPR 1 降低圖量。
- **節省額度**：本機搜尋及批次修改優先；log 寫暫存檔，只讀必要的尾段及錯誤。先以程式檢查頁面資料、橫向溢出、console 錯誤及權限，再看需要的圖。只截受影響頁面和代表性狀態、必要時拼圖，不反覆截類似畫面。若截圖環境只能渲染本機 HTML/API 回應而 WebSocket 未連線，仍可用於靜態 UI；不可算成即時通知或其他即時功能驗收，應註明限制。

## 三家經驗與後續

| AI | 2026/12/31 回報 | 結論／限制 |
|---|---|---|
| GPT | 以 Wrangler、完整本機 D1、合成資料與 Playwright 完成 [README 繁中三聯圖](images/readme-screens-zh-TW.webp)；中途環境被回收重建，之後同對話又成功沿用 repo 與圖片 | 真實本機行為、能展示天氣；不要假定每次重建或永遠保留 |
| Claude | 自述使用 Node 輕量預覽、預裝 Python Playwright/Chromium；該次 build 1.8 秒、開站 0.4 秒、6 張截圖 12 秒（未含 clone） | 快速視覺迭代；D1/R2 等差異須注意；原先未分享天氣經驗，後續確認原有 home-demo 與合成攝影機、攔截預報可重用；該次未明確指定語系時區。耗時非同環境的公平 benchmark |
| Muse | 自述跨對話常駐 workspace、內建 Chromium。後續回報 Wrangler 完整模式：58 個 migration、100 位合成隊員、658 筆意願、6 個活動、14 位啟用中合成幹部；本機登入成功、`npm test` exit 0，在 3.3.1（`77bad5d`）完成 7 張本機 HTML/API 渲染截圖（手機 390px、電腦及深色） | 實測 Cookie 登入方式可行；首頁因缺河道地點未顯示天氣，與 GPT 相同。截圖環境 WebSocket 未連；未測正式部署、真 LINE 推播及 Workers AI 翻譯。若環境確實保留，沿用即可 |

三家已反覆遇到初始化、登入和天氣問題，依阿水決定提供 [共用預覽腳本](../scripts/preview/README.md)，不新增專案依賴。GPT 實測既有 build、Chromium 及 Playwright 下，日文三聯圖（含天氣）初始化約 2.5 秒、截圖拼圖約 3.5 秒、總計約 7 秒；不含 clone、build 及工具安裝，非跨 AI 公平 benchmark。個別畫面操作、等待條件、範圍與執行環境仍保持彈性。
