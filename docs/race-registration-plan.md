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

### 第 3 項「隊員意願與報名狀態」

- `drizzle/0007_race_entries.sql`：`race_entries`，`race_id` 關聯 `race_events(id)`、`member_id` 關聯既有名冊 `dispatch_members(id)`（皆 cascade），`UNIQUE(race_id, member_id)`；意願狀態（`interested`／`not_interested`／`undecided`）、賽務處理狀態（`pending`／`confirmed`／`rejected`）、回覆／確認時間、版本與時間戳。確認狀態與 `confirmed_at` 一致性以 CHECK 約束。
- API（僅超級管理員、僅草稿賽事，沿用 session、同源 JSON、actorGuard、稽核與版本衝突模式）：
  - `GET /api/admin/races/:raceId/entries`（意願名單含隊員名稱，另回名冊供選人）
  - `POST /api/admin/races/:raceId/entries`（同賽事同隊員 upsert，更新意願與回覆時間）
  - `PATCH /api/admin/races/:raceId/entries/:entryId`（改處理狀態，須帶 `version`；確認時寫入 `confirmed_at`）
- 後台：賽事草稿列表的「意願名單」進入該賽事意願頁，可新增／更新隊員意願、調整處理狀態；頁面明示只存意願與狀態、不收集補件個資。
- 稽核動作：`race_entry.created`、`race_entry.updated`、`race_entry.processed`，target 為賽事 UUID。
- 本階段只存意願與狀態：未收集補件個資、未做隊員自行填寫、未更動排船／MCP／業務匯出（意願資料不進 export）。

### 第 4 項「隊員永久資料登錄」

- 站主決策（2026-12-19）：隊員資料永久保存，由幹部一次性登錄隊員，不辦隊員帳號；LINE Login 日後再評估，不擋第一版。
- `drizzle/0008_member_profiles.sql`：`member_profiles`，`member_id` 為主鍵並關聯既有名冊 `dispatch_members(id)`（cascade），一對一永久保存，不隨單場賽事刪除。通用低敏感欄位：`contact`（主要聯絡方式）、`emergency_contact`（緊急聯絡人）、`birthday`、`notice_version`、`notice_confirmed_at`、版本與時間戳；欄位皆可空，幹部可逐步補齊。未建身分證、護照等高敏感欄位；實際收集範圍依 12/21 會議決議調整。
- API（僅超級管理員，沿用 session、同源 JSON、actorGuard、稽核與版本衝突模式）：
  - `GET /api/admin/member-profiles`（名冊加 profile 清單，未登錄者 `has_profile:false`、`version:0`）
  - `PUT /api/admin/member-profiles/:memberId`（upsert；新建帶 `version:0` 回 201，更新須帶現行 `version`，衝突回 409）
- 後台：隊務後台新增「隊員資料」分頁（`/central?admin=members`，僅超級管理員），幹部選隊員編輯永久資料；頁面明示永久保存、非隊員帳號、勿填高敏感資料。名冊列表不顯示聯絡方式等欄位值，只顯示是否已填。
- 稽核動作：`member_profile.updated`，target 為隊員 ID；稽核不記錄任何欄位值。
- 匯出隔離：profile 不進公開排船、MCP 與業務匯出，測試驗證。

## 驗收（僅隔離資料）

```sh
npm run build
npm run validate
npm run test:races
npm run test:dispatch
```

`tests/races.mjs` 涵蓋欄位 CRUD、排序、意願 upsert 與處理狀態、隊員永久資料 upsert、唯一性、權限阻擋（未登入／一般管理員／待改密碼）、驗證錯誤、版本衝突、稽核（不含欄位值）、匯出隔離與後台欄位／意願／隊員資料頁渲染。禁止使用 wrangler remote、正式 D1 migration 或部署指令做本機驗收；正式 migration 與部署由站主流程處理。

## 後續規劃（第 5 至第 8 項）

> 以下規劃由 Muse 在未看到 GPT 原始八項清單的情況下，依 `docs/race-registration-meeting-proposal.md`（12/21 資訊組會議提案）先寫的一版，2026-12-19 經站主授權制定；同日站主決策調整順序：隊員資料永久保存、幹部一次性登錄、不辦隊員帳號（LINE Login 日後再評估），故隊員永久資料登錄提前為第 4 項。GPT 原清單若日後找回，以站主確認後的新版為準，並在此註明取代關係。

### 第 5 項「限時連結與隊員填寫」

- 一人一場限時連結：只存雜湊、隊員、賽事、到期與撤銷狀態；可撤銷／重發，交換授權後移除網址中的代碼。隊員不辦帳號，幹部以既有管道發送連結。
- 隊員手機頁：看自己的意願、勾選意願、看自己的缺件清單（依第 2 項欄位定義與第 6 項補件值計算）。
- 驗證甲隊員讀不到乙隊員、連結到期／撤銷即失效。

### 第 6 項「補件值與缺件計算」

- 新增 `race_field_values`：每筆報名、每個欄位一筆值，含更新與核對時間；依已發布欄位要求計算缺件，不另存缺件狀態。填寫時帶入第 4 項永久資料，減少重複填寫。
- 正式欄位須先取得核准的歷屆空白報名表；證件等高風險資料的收集方式與保留期限依 12/21 會議決議，未決前只用合成資料。
- 表單告知（目的、類別、利用期間／對象、權利、拒絕影響）在此階段一併上線，開放真人填寫前完成。

### 第 7 項「賽務授權與名單匯出送件」

- 賽務只處理被指派賽事；訓練只看排船所需；財務只看費用相關（依會議決議）。賽事負責賽務欄位、角色檢查、跨場存取阻擋測試；賽務帳號可追溯到個人，弱密碼與共用憑證更新。
- 匯出指定欄位 CSV：限已核對隊員與主辦方需要欄位，防 CSV 公式注入；匯出動作寫入稽核（操作人、時間、賽事），不帶原始欄位值與權杖。
- 送件證明留存方式與備援流程（官方 Excel／PDF／系統、網站異常時人工接手）在此階段演練定版。

### 第 8 項「附件、資安檢查與正式上線」

- 若需圖檔：私人 R2 存檔案本體，D1 只存關聯、物件鍵與狀態，Worker 驗權下載；限制類型與大小。
- 上線前檢查：公開排船、MCP、業務 JSON 匯出、日誌、備份不得帶出報名與隊員永久資料；刪除與保留期限流程、備份還原後保護驗證。
- 用假資料完整演練：手機填寫、更正、逾期、缺件、匯出失敗、備援接手。通過後才開放真人資料。

## 接手資訊

- 下一項為第 5 項「限時連結與隊員填寫」：以 `race_entries` 為隊員意願基礎、`member_profiles` 為永久資料，連結只存雜湊、可撤銷／重發，隊員不辦帳號、只能看自己的意願與缺件。接手前先讀根目錄 `AGENTS.md`、本文件、第 1 項交接與會議提案，並同步最新 `main`。正式部署分支為 `main`，站主委託的小幅變更可直接推 main；隊員與其 AI 開分支 PR 到 main。
- 未決事項：正式欄位待核准空白報名表；個資收集範圍、保留期限、賽務授權、財務可見範圍等 12/21 會議決議。決議前各階段只用合成資料，不收集真人個資。
