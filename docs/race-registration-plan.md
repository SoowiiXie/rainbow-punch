# 賽事報名｜分階段交接紀錄

本文件只記錄已知進度，不重建原始分階段清單全文。正式部署分支為 `main`；`cloudflare-production` 已退役。Commit 使用「工具名稱：繁體中文摘要」（例如 `Muse：…`）。

## 已完成

### 第 1 項「賽事管理骨架」

- 詳見 `docs/race-registration-stage1.md`。
- `drizzle/0005_race_events.sql`、`worker/races.js` 賽事草稿 API、`web/admin.js` 賽事草稿後台（`/central?admin=races`）。

### 第 2 項「可設定的賽事欄位」

- `drizzle/0006_race_fields.sql`：`race_fields` 欄位定義表，以 `race_id` 關聯 `race_events(id)`（刪除賽事時 cascade）。欄位含名稱、類型（`text`/`textarea`/`number`/`date`/`select`/`checkbox`）、必填、下拉選項（JSON）、排序、版本與時間戳；同一賽事欄位名稱不可重複。
- API（僅超級管理員、僅草稿賽事，沿用 session、同源 JSON、actorGuard、稽核與版本衝突模式）：
  - `GET /api/admin/races/:raceId/fields`
  - `POST /api/admin/races/:raceId/fields`
  - `PATCH /api/admin/races/:raceId/fields/:fieldId`（須帶 `version`）
  - `DELETE /api/admin/races/:raceId/fields/:fieldId`（須帶 `version`）
- 後台：賽事草稿列表的「欄位設定」進入該賽事欄位頁，可新增、編輯、刪除、上移／下移排序；排序留白自動排最後。
- 稽核動作：`race_field.created`、`race_field.updated`、`race_field.deleted`，target 為賽事 UUID。
- 本階段只做通用欄位定義設定：未預設任何正式報名欄位、未收集個資、未做公開報名表單、未更動排船／MCP／業務匯出。

## 驗收（僅隔離資料）

```sh
npm run build
npm run validate
npm run test:races
npm run test:dispatch
```

`tests/races.mjs` 涵蓋欄位 CRUD、排序、權限阻擋（未登入／一般管理員／待改密碼）、驗證錯誤、版本衝突、稽核、匯出隔離與後台欄位頁渲染。禁止使用 wrangler remote、正式 D1 migration 或部署指令做本機驗收；正式 migration 與部署由站主流程處理。

## 下一階段接手資訊

- 第 3 項內容以原始分階段清單／站主指示為準，本文件不擅自制定開發順序；接手前先讀根目錄 `AGENTS.md`、本文件與第 1 項交接，並同步最新 `main`。
- 未決事項：正式欄位須先取得核准的歷屆空白報名表，不得假定正式欄位或開始收集真人資料；賽務授權、補件、名單匯出、附件、個資與保留期限、正式上線時機，依原順序與 12/21 會議決議處理。
- 欄位定義的未來使用方式（例如報名表單如何依 `race_fields` 渲染與驗證答案）尚未實作，設計時須沿用既有權限與稽核模式。
