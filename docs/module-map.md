# 彩虹重擊｜功能模組與 AI 接手索引

2026/12/21：按功能整理現有程式，先不納入會議後尚未確認的業務改版。

## 從哪裡開始

| 功能 | 接手文件 | 網站／介面 | 測試 |
|---|---|---|---|
| 首頁、主題與吉祥物 | [home](../modules/home/README.md) | /、/official、/campaign | tests/themes.mjs |
| 公告 | [notices](../modules/notices/README.md) | 首頁、/central | tests/themes.mjs、tests/river.mjs |
| 排船 | [dispatch](../modules/dispatch/README.md) | /dispatch、/central | tests/dispatch.mjs |
| 隊員主檔及照片 | [members](../modules/members/README.md) | /members、/central | tests/races.mjs、tests/dispatch.mjs |
| 賽事及補件 | [races](../modules/races/README.md) | /central、/race-entry | tests/races.mjs |
| 財務／隊員繳費 | [fees](../modules/fees/README.md) | /fees、/central | tests/fees.mjs |
| 河道及天氣 | [river](../modules/river/README.md) | /river、/central | tests/river.mjs、tests/river-weather.mjs |
| LINE Bot | [line](../modules/line/README.md) | /line/webhook | tests/line.mjs |
| 登入、帳號與權限 | [auth](../auth/README.md) | /central、/api/session | tests/river.mjs、tests/themes.mjs |
| 稽核 | [audit](../modules/audit/README.md) | /central | tests/river.mjs |
| 既有業務匯出 | [export](../modules/export/README.md) | /api/admin/export | tests/river.mjs、tests/races.mjs、tests/fees.mjs |
| MCP | [mcp](../mcp/README.md) | /mcp、/_sites/mcp | tests/river.mjs、tests/races.mjs、tests/fees.mjs |
| 共用 UI、路由與基礎工具 | [shared](../shared/README.md) | 全站 | npm run validate |

## 架構與分工

- 功能負責人、直接推送 main 及共用檔案協作，見 [功能負責人與直推規範](module-ownership.md)。

- 模組化單體：仍是單一 Cloudflare Worker、原有 D1、私人 R2。沒有搬資料、改 API 合約或新增 migration。
- `modules/<功能>/` 集中伺服器、頁面、後台表單及操作；`auth/`、`mcp/` 和 `shared/` 是跨功能共用範圍。
- `worker/index.js` 仍是 HTTP、MCP relay 與 Worker fetch 入口；`shared/page-router.js` 及 `shared/admin-router.js` 保留共用路由。新增介面時可能需協調這些檔。
- `scripts/source-manifest.json` 定義後端與前端組裝順序。維持現有串接式建置，並非各檔獨立 ES module；同一 bundle 的共用函式／常數不可重複命名。新增 JS 檔須放入相應 manifest 清單；不要直接修改生成的 dist。
- `web/campaign/` 保留既有美術素材及授權範圍；`shared/site.css` 為全站共用 CSS。公開靜態資源 URL 如 /admin.js、/fees.js、/site.css 不變。
- `drizzle/` 仍集中保存依序執行的 DDL；不得將已部署 migration 移入模組或改號。資料表與 R2 跨功能關聯見各模組說明。

## AI 修改流程

先讀 AGENTS.md、同步 main，再讀此索引與對應 README。只改負責模組及必要共用點，涉及其他模組、MCP、資料庫或頁面路由時先查相依。對應功能測試前先執行 npm run build；npm run validate 會檢查生成 Worker 與前端 JS 語法。瀏覽器驗收由站主操作。會議結論與待辦仍以現行 docs/ 中的業務規劃及站主指示為準。

舊規劃、會議紀錄、歷史 commit 若提到 worker/races.js 等舊路徑，請以本索引與各模組 README 的新位置為準。授權與分支策略依 AGENTS.md 及 module-ownership.md；資料夾分工不是 GitHub 技術層級的寫入限制。
