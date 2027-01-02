# 彩虹重擊｜資訊組共同開發

從 3.6.0 起共同維護。先同步 `main`，改自己的功能、驗證、提交即可。不需要先讀完整個 repo。

## 誰負責什麼

| 負責人 | 主要範圍 |
|---|---|
| Tom | 繳費、財務、會計 |
| 陳龍 | 訓練、出席、排船、賽事、行事曆 |
| 子賢 | 公告、活動、行政、首頁、前端設計及匯出 |
| 阿水（站主） | 帳號、隊員、權限、LINE、MCP、通知、共用架構與跨模組整合 |

完整檔案、API 及相依範圍見 [功能分工](docs/module-ownership.md)。有 Write 權限即可直接推自己負責的功能，含必要的 MCP／API 新增與來源登記；站主與站主直接授權的 AI 可直推全部。涉及別人的功能、共用契約或權限，先和負責人／站主確認。無 Write 時使用分支／PR 或請站主接手。資料庫 migration 的編號與提交由站主統一處理（可先提出 SQL），既有檔案不改、不補號。

## 開工與驗證

1. `git pull --ff-only origin main`，讀 [AGENTS.md](AGENTS.md)、[交接](docs/v2-handoff.md) 與自己模組的 README。
2. Node.js 24（至少 22.16）、Bash；`npm run dev` 一鍵建置、啟動含合成資料的本機站。終端列出測試帳號與網址，不需帳號、憑證、瀏覽器自動化或 Wrangler。重啟重置資料；需要真正 Wrangler／D1／R2/DO 模擬時走[本機完整環境](docs/v2-architecture.md#5-開發部署與維運)。
3. 修改後依風險測試：純 Markdown 執行 `npm run test:docs`；文案／圖示／CSS 做 build、validate（介面文字加 i18n）；單一功能再跑對應測試；跨功能、資料庫、權限走 `npm test`。新增 API／MCP、migration 的護欄也包含在全套測試。
4. 意圖改變 API／MCP 契約且已協調時，`npm run contract:update` 後查看 diff，與程式一起提交；不是失敗就盲目更新。
5. 提交前再次同步 main。AI commit 與 PR 用實際執行工具署名，例如 `GPT：修正排船`、`Muse：新增成就查詢`；自己提交可用自己的名稱。禁止提交密碼、帳號 ID、正式資料、dist 或本機資料庫。

實際部署由 main 的既有流程處理，不必人工發布。若測試失敗，先看第一個錯誤與單獨重跑指令；必要時 `npm test -- --verbose`，不需開瀏覽器或把整份 log 交給 AI。正式站執行的 commit 可查 [部署版本](https://rainbow-punch.e64009117.workers.dev/api/version)。

上述是快速入口，細節以 [AGENTS.md](AGENTS.md) 為準；Harness 的執行方式及檢查邊界見 [開發護欄](docs/harness.md)。
