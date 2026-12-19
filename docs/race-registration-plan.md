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

### 第 3 項「報名名單（幹部勾選）」

- 站主決策（2026-12-19）：不要隊員意願表單，避免隊員操作失誤多報或漏報。改為幹部主導：幹部在賽事頁勾選要報名的隊員，自動帶出永久資料，缺件標示，隊員只用限時連結補缺的欄位。崔的需求是不要每次讓幹部追隊員資料補齊。
- `drizzle/0007_race_entries.sql`：`race_entries`，`race_id`＋`member_id` 唯一，賽務處理狀態（`pending`／`confirmed`／`rejected`）、確認時間、版本。`interest_status` 欄位保留相容，加入名單即 `interested`，UI 不再呈現意願勾選。
- API（僅超級管理員、僅草稿賽事）：
  - `GET /api/admin/races/:raceId/entries`（報名名單含永久資料摘要、欄位狀態與缺件，另回名冊勾選狀態）
  - `POST /api/admin/races/:raceId/entries`（`member_ids` 陣列勾選同步加入／移除；或單一 `member_id` 加入）
  - `PATCH /api/admin/races/:raceId/entries/:entryId`（處理狀態，帶 `version`）
  - `DELETE /api/admin/races/:raceId/entries/:entryId`（移出名單，帶 `version`，補件值 cascade 刪除）
- 後台：賽事列表「報名名單」頁，名冊勾選、每人缺件標示與處理狀態。
- 稽核：`race_entry.created`／`race_entry.removed`／`race_entry.processed`。

### 第 4 項「隊員永久資料登錄」

- 站主決策（2026-12-19）：隊員資料永久保存，由幹部一次性登錄隊員，不辦隊員帳號；LINE Login 日後再評估，不擋第一版。
- `drizzle/0008_member_profiles.sql`：`member_profiles`，`member_id` 為主鍵並關聯既有名冊 `dispatch_members(id)`（cascade），一對一永久保存，不隨單場賽事刪除。通用低敏感欄位：`contact`（聯絡電話，手機）、`emergency_contact`（緊急聯絡人，2026-12-19 經 `0017` 拆為 `emergency_contact_name`／`emergency_contact_phone` 兩欄，舊合併欄保留不用）、`birthday`、版本與時間戳（原 `notice_version`／`notice_confirmed_at` 個資告知版本欄位同經 `0017` 依站主決定移除；補件頁告知占位文字保留）；欄位皆可空，幹部可逐步補齊。永久資料帶出、隊員有變動才主動告知更新，幹部不用每場重輸；帶出來源新增 `emergency_name`／`emergency_phone`，舊 `emergency_contact` 來源相容顯示姓名＋電話合併。未建身分證、護照等高敏感欄位；實際收集範圍依 12/21 會議決議調整。
- API（僅超級管理員，沿用 session、同源 JSON、actorGuard、稽核與版本衝突模式）：
  - `GET /api/admin/member-profiles`（名冊加 profile 清單，未登錄者 `has_profile:false`、`version:0`）
  - `PUT /api/admin/member-profiles/:memberId`（upsert；新建帶 `version:0` 回 201，更新須帶現行 `version`，衝突回 409）
- 備註屬賽務資料（2026-12-19 站主決策）：`drizzle/0012_profile_notes.sql` 新增 `member_profiles.notes` 並搬移既有主檔備註（無 profile 者新建只含備註），`dispatch_members.notes` 清空、保留欄位相容但不再使用。一般資料（後台／前台公開編輯）不再有備註，前台清單不顯示；批次匯入與 MCP 的備註欄位改寫入賽務資料，未提供備註時不清除既有賽務備註。船次座位備註與隊員備註不同，不受影響。
- 後台：隊務後台新增「隊員資料」分頁（`/central?admin=members`，僅超級管理員），幹部選隊員編輯永久資料；頁面明示永久保存、非隊員帳號、勿填高敏感資料。名冊列表不顯示聯絡方式等欄位值，只顯示是否已填。
- 稽核動作：`member_profile.updated`，target 為隊員 ID；稽核不記錄任何欄位值。
- 隊員主檔搬移（2026-12-19 站主決策）：排船管理移除「隊員主檔」分頁，新增／編輯隊員與批次貼上隊員改到「隊員資料」頁（按鈕與欄位同原排船版）；排船座位的「依隊員主檔帶入」下拉保留。行為變更：隊員資料頁僅超級管理員，一般管理員原本可在排船新增／編輯／批次匯入隊員，搬移後只有超級管理員能做。舊連結 `?dispatch=1&tab=members` 導向隊員資料頁。
- 匯出隔離：profile 不進公開排船、MCP 與業務匯出，測試驗證。

### 第 5 項「限時連結（補件用途）」

- `drizzle/0009_race_links.sql`：一人一場限時連結，只存 token 與交換 session 的 SHA-256 雜湊；明文只在建立回應出現一次，不存 DB、不進稽核。
- 後台 API（僅超級管理員、僅草稿賽事）：`GET/POST /api/admin/races/:raceId/links`（天數 1–30、預設 7，重發撤銷舊連結）、`DELETE .../links/:linkId`。
- 隊員頁 `/race-entry/<token>` 交換為 2 小時 HttpOnly cookie 後轉址 `/race-entry`，token 離開網址。依站主決策，連結用途改為補件：只顯示並填寫自己的缺件欄位（見第 6 項），不勾意願；未在報名名單者只看到提示。
- 安全：不存在／過期／撤銷回應一致；交換端點 IP rate limit；撤銷即令 session 失效；甲不能改乙。
- 稽核：`race_link.created`／`race_link.revoked`，不含 token。

### 第 6 項「勾選帶出資料、缺件計算與補件值」

- `drizzle/0010_race_field_values.sql`：`race_field_values`（`entry_id`＋`field_id` 唯一、value、checked_at、version）；`race_fields` 新增 `profile_source`，欄位設定時可選永久資料帶入來源（姓名／暱稱／聯絡電話／緊急聯絡人／生日／體重／慣用槳側），不帶入者由隊員補件。選此設計而非依欄位名稱猜測對應，明確可維護。
- 缺件計算（讀取時計算、不另存）：必填欄位既無補件值、也無帶入的永久資料值，即為缺件。後台報名名單顯示每人缺件、帶入值與永久資料摘要，幹部可代填補件值並標記已核對。
- API：`PUT /api/admin/races/:raceId/entries/:entryId/values`（`values` 以 field_id 為鍵、`checked` 標記核對；空值刪除）。依 field_type 驗證（數字／日期／下拉選項／勾選／長度）。
- 隊員補件頁依 field_type 渲染缺件與選填欄位，帶入欄位只列名稱不需填；送出只更新 session 本人，表單 member_id 忽略。頁面含個資告知占位文字，正式版待 12/21 會議。
- 稽核：`race_field_value.updated`，不記錄補件值。匯出隔離：補件值不進公開排船、MCP 與業務匯出。
- 正式欄位與高敏感資料收集範圍仍待核准空白報名表與 12/21 會議；未決前只用合成資料。

### 第 7 項「賽務授權與名單匯出送件」

- `drizzle/0013_race_officers.sql`：新增 `race_officers` 多對多指派表（賽事＋帳號主鍵、指派者、時間；刪除賽事或帳號 cascade）。選多對多而非 `race_events.assigned_account_id` 單欄：一場賽事可有多位賽務、一位賽務可管多場，單欄無法表達。另加 `race_events.submitted_at`／`submission_note` 與 `audit_log.detail`（匯出計數用）。
- 指派：超級管理員在賽事列表勾選一般管理員帳號指派（`GET/PUT /api/admin/races/:raceId/officers`，PUT 為全集同步；賽務須為啟用中的一般管理員）。稽核 `race_officers.updated`。
- 權限矩陣：超級管理員全權；被指派賽務可看指派賽事列表、報名名單與缺件、代填與核對補件、產生／撤銷補件連結、唯讀欄位定義、匯出、標記送件；不可存取未指派賽事（403，含跨場）、不可改欄位定義、永久資料、指派、賽事草稿或建立賽事。後台導覽對一般管理員顯示「賽事管理」（只列指派賽事，無新增／欄位設定／指派控制項）。解除指派立即失效。
- 匯出：`GET /api/admin/races/:raceId/export`，欄位依 `sort_order`，值取補件值或永久資料帶入；預設只匯出 `confirmed` 且無缺件者，`?include_pending=1` 另含待確認（仍須無缺件）。CSV 公式注入防護（開頭 `= + - @` 加 `'` 前綴）、UTF-8 BOM、檔名「賽事名-日期.csv」。稽核 `race_export.created`，`detail` 只記 `{rows, fields, include_pending}`，不含匯出值。
- 送件留證：`PUT /api/admin/races/:raceId/submission`（`submitted` 布林、`submission_note` 證明連結／說明文字、`version` 守衛）；可標記、更新備註、取消。稽核 `race.submitted`／`race.submission_cleared`。檔案附件留待第 8 項。
- 財務可見範圍、訓練角色與弱密碼強化依 12/21 會議決議，未在本項變更。

### 第 8 項「附件、資安檢查與正式上線」（程式完成，待開通與決議）

- `drizzle/0014_race_attachments.sql`：`race_attachments`（`entry_id` cascade、`field_id` 可空且欄位刪除時 SET NULL、`object_key` 唯一、檔名、類型、大小、狀態、uploaded_by、時間、`deleted_at`）。檔案本體放私人 R2，D1 只存物件鍵與中繼資料；物件鍵不含檔名或姓名。
- R2 尚未開通：`wrangler.jsonc` 刻意不加不存在的 bucket 綁定（避免部署失敗）；程式以 `env.ATTACHMENTS` 是否存在判斷，未綁定時上傳／下載／刪除回 503 並明示待開通。開通步驟（建 private bucket `rainbow-punch-attachments`、加 `r2_buckets` 綁定 `ATTACHMENTS`、重新部署）見 `docs/race-registration-launch-checklist.md`。
- 附件 API（指派賽務／超級管理員，沿用第 7 項權限閘門）：`GET/POST /api/admin/races/:raceId/entries/:entryId/attachments`（清單／multipart 上傳）、`GET/DELETE /api/admin/races/:raceId/attachments/:attachmentId`（Worker 驗權下載／軟刪加刪 R2 物件）。隊員補件連結：`POST /race-entry/attachments` 上傳自己的附件、`GET /race-entry/attachments/:id` 下載、`POST /race-entry/attachments/:id/delete` 刪除；他人附件與不存在回應一致。後台報名名單與隊員補件頁皆有附件清單、上傳與刪除介面，未開通時明示。
- 限制：僅 JPG／PNG／PDF、5MB 以內、magic bytes 與宣告類型須相符、同源檢查、隊員上傳 IP rate limit。稽核 `race_attachment.uploaded`／`race_attachment.deleted`，detail 只記附件 ID、大小與類型，不記檔名（檔名可能含姓名）。
- 保留期限清除工具（僅超級管理員、須 `confirm: true` 二次確認）：`POST /api/admin/races/:raceId/purge-supplements` 清除本場全部補件值與附件（名單、欄位、永久資料保留）；`POST /api/admin/member-profiles/:memberId/purge` 退隊清除（永久資料、全部補件值、附件與補件連結；排船名冊與報名處理狀態保留）。有附件但 R2 未綁定時回 503 不清除，避免失去物件追蹤。稽核 `race_supplements.purged`／`member_race_data.purged`，detail 只記筆數。
- 資安隔離測試彙總（`tests/races.mjs` 第 8 項段落）：公開排船、前台隊員清單、MCP 工具清單與查詢／匯出、業務 JSON 匯出皆不含賽務資料、補件值與附件中繼資料；附件權限（未指派賽務、跨場、甲隊員讀乙附件）、類型／大小／magic 驗證、未綁 R2 的 503、清除工具與稽核不含檔名。
- 正式上線待辦見 `docs/race-registration-launch-checklist.md`：12/21 會議決議、R2 開通、個資告知定版、弱密碼強化（現行下限 4 字元）、合成資料完整演練與備援。完成前只用合成資料，不開放真人補件與附件。

### 實測用測試資料（一鍵建立）

- 後台賽事管理頁「建立測試賽事與隊員」按鈕，`POST /api/admin/races/seed-demo`（僅超級管理員、同源、稽核 `race_demo.seeded`；路由在 `:raceId` 比對之前，不會被吃掉）。
- 冪等（固定 ID）：建立草稿「範例賽事（測試）」、欄位（姓名／聯絡電話／生日由永久資料帶入、參賽組別 select 必填需補件、備註選填）、名冊「測試隊員」（暱稱「測試」）與合成永久資料，並勾入報名名單，缺件只剩參賽組別。已存在不重複建立，回傳 ids 與 `created` 旗標；移出名單後再按只補回名單。既有 profile 空白欄位會補合成值，不覆寫幹部已填內容。
- 不污染公開排船：公開排船只顯示已發布船次快照、不顯示名冊；測試隊員另外設 `active=0` 並在備註標記測試資料，不參與排船，報名勾選與補件連結仍可正常使用。合成 profile／補件不進公開排船與業務匯出（測試驗證；業務匯出的名冊本身會含這位停用的測試隊員）。
- 刪除：賽事目前沒有刪除功能；測試後可把隊員移出名單、刪除欄位，測試隊員可在排船名冊刪除（profile 與名單 cascade）。

## 驗收（僅隔離資料）

```sh
npm run build
npm run validate
npm run test:races
npm run test:dispatch
```

`tests/races.mjs` 涵蓋附件上傳／下載／刪除權限與類型大小驗證、未綁 R2 的 503、保留期限清除工具、公開／MCP／匯出隔離彙總、賽務指派權限矩陣（未指派／跨場阻擋、指派可操作、解除即失效）、匯出內容與公式防護及稽核計數、送件標記、欄位定義與帶入來源、幹部勾選加入／移除、帶出永久資料、缺件計算、補件值代填與隊員連結填寫驗證、隊員永久資料、限時連結安全、唯一性、權限阻擋、版本衝突、稽核不含個資值與 token、匯出隔離、測試資料冪等建立與後台渲染。禁止使用 wrangler remote、正式 D1 migration 或部署指令做本機驗收；正式 migration 與部署由站主流程處理。

## 接手資訊

- 八項程式皆已完成；正式上線真人資料前，依 `docs/race-registration-launch-checklist.md` 完成 R2 開通、個資告知定版、弱密碼強化與合成資料演練。接手前先讀根目錄 `AGENTS.md`、本文件、上線清單與會議提案，並同步最新 `main`。正式部署分支為 `main`，站主委託的小幅變更可直接推 main；隊員與其 AI 開分支 PR 到 main。
- 未決事項：正式欄位待核准空白報名表；個資收集範圍、保留期限、財務可見範圍等 12/21 會議決議。決議前只用合成資料，不收集真人個資或附件。

- `drizzle/0018_member_social.sql`：一般資料新增社群帳號 `social_type`（Line／Instagram）＋`social_account`，為唯一不展示的一般資料：前台隊員清單不顯示也不回傳，公開編輯表單只寫不讀（留空保留、勾選清除），後台一般資料表單可編輯；`dispatch_members.updated_at` 記錄一般資料最後更新，前後台編輯表單唯讀顯示（台灣時間）。
