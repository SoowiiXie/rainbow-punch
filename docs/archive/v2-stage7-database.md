# 彩虹重擊 2.0｜第七階段資料庫及跨模組契約

2026/12/22，GPT／阿水規劃。7-1～7-13 已全部實作（`drizzle/0033`～`0040`）；本文件保留設計理由與跨模組契約，**實際欄位以自動產生的 [ER 圖](../v2-er-diagram.md) 為準**。規劃基準 main d27ce5d。需求以 [需求規格](v2-stage7-requirements.md) 為準；實際 schema 及現有函式以最新 main 為準。

## A. 關聯摘要（第七階段新表與既有表）

```mermaid
erDiagram
  seasons ||--o{ practice_days : "包含"
  practice_days ||--o{ practice_intentions : "每人每日"
  practice_days ||--o{ practice_intention_exceptions : "個別重開"
  dispatch_practices ||--o{ dispatch_boats : "既有船次"
  dispatch_boats |o--o{ dispatch_publications : "發布快照"
  practice_days ||--o{ practice_attendance : "每人每日"
  dispatch_members ||--o{ practice_intentions : "本人意願"
  dispatch_members ||--o{ practice_intention_exceptions : "指定本人"
  dispatch_members ||--o{ practice_attendance : "本人出席"
  activity_categories |o--o{ activities : "分類"
  activities |o--o| race_events : "既有未連結賽事可空"
  activities ||--o{ activity_registrations : "本人報名狀態"
  dispatch_members ||--o{ activity_registrations : "參加"
  activity_registrations ||--o{ activity_registration_changes : "異動事件"
  race_events ||--o{ race_entries : "既有賽事名單"
  dispatch_members ||--o{ race_entries : "現有參賽關聯"
  race_events ||--o{ race_officers : "既有單場賽務"
```

練習日與排船場次以日期對應、公告以名稱對應分類，兩者都沒有外鍵，因此不在圖中。座位仍在 dispatch_boats.seats 及發布快照 JSON（memberId 沒有 SQL 外鍵）；不為第一版另建 seat 資料表。calendar 是查詢整合，沒有獨立持久化表。帳號、角色、主檔、繳費、通知、推播不重建。

## B. Schema 規劃

欄位為建議的最小契約，採現有 TEXT UUID、ISO 日期及時間、INTEGER version、D1 batch、audit_log 慣例。日期 YYYY-MM-DD、台灣時區 Asia/Taipei；精確時間以 UTC ISO 字串儲存／伺服器比較。可合理簡化欄位但不可違反唯一性、私密及歷史保留要求。不要全部一次建表，僅建當子階段需要的 migration，依當時最大編號 +1。下列 FK 預設 RESTRICT 已存在的業務歷史（明確清除合成資料時先刪子列）；非業務短效例外、單純分類視需求處理。所有約束與索引須用實際 D1 演練。

### 7-1 賽季及練習意願

> **已實作**，以 `drizzle/0033_training_intentions.sql` 與 [training](../../modules/training/README.md) 為準。與下表原設計的差異（不影響已定案的可觀察行為）：
> - `registration_mode` 只有 auto／closed。原本的 open 與開放、截止時間並存時意義不明；「立即開放」改為清除 `opens_at`，「重新開放」改為設定新的截止時間。
> - `closes_at` 必填：每一天都有確切截止時間，介面與提醒不需處理「沒有截止」。
> - 每週規則統一為「練習日之前（不含當天）最近的星期幾」。原文同時寫了「所在週」與「最近不晚於」，對週一、週二的加開練習會得到不同結果，前者還會晚於練習；週六日的結果兩者相同。
> - 限時開放表的外鍵用 CASCADE（短效設定，歷程在稽核）；操作者帳號用 SET NULL。
> - 不建 day + response 索引：每日約百筆，主鍵已足夠。
> - 本人寫入路徑為 `PUT /api/me/training/intentions`（批次，複數）。
> - `dispatch_practices.practice_day_id` 不建立：7-4 確認以日期對應即足夠；見 [開發計畫的審查紀錄](v2-stage7-development-plan.md#審查紀錄claude20261222)。

| 表 | 核心欄位 | 重要約束 |
|---|---|---|
| seasons | id PK, name, start_date, end_date, status (draft/active/closed), default_open_at nullable, deadline_rule_json nullable, notes, version, created_at, updated_at | 起訖合法；日期規則 JSON 只允許支援的閉合格式。賽季日期可重疊但普通練習日不重複；不得改日期範圍使既有日不在範圍 |
| practice_days | id PK, season_id FK, practice_date, venue/notes nullable, status (scheduled/cancelled), opens_at nullable, closes_at nullable, registration_mode (auto/open/closed), version, created_at, updated_at; 7-5 增 attendance_finalized_at/by | UNIQUE(practice_date)（全隊普通練習日，只屬一季）；日期須在賽季範圍，開放截止合法；不設複雜排程。草稿賽季不開放；啟用賽季後正常未來練習日預設在有效期間對全體開放，open 明確操作可立即開放，manual closed 優先；過去日原則不自助 |
| practice_intentions | practice_day_id FK, member_id FK, response (yes/no/maybe), note, version, responded_at, updated_at, updated_by_account_id nullable | 複合 PK(day,member)，未填無列，備註選填，更新須驗權及期限，回復未填須稽核；索引 member_id + day、day + response |
| practice_intention_exceptions | practice_day_id FK, member_id FK, expires_at, granted_by_account_id nullable, created_at | 複合 PK；撤銷刪除並稽核；只允許指定啟用隊員修改本人，無法覆蓋取消場次／停用帳號 |
| dispatch_practices（既有） | 新增 nullable practice_day_id FK（**不採用**：7-4 已確認以日期對應） | 舊有 id、date、venue_key、starts、ends、notes、version 及唯一鍵不變；已連結者 date 與 practice_date 相符，由服務驗證。可在 7-4 再加 FK，若 7-1 UI 不需要時段則不提前建 |

開放判定：由伺服器統一計算 day status、opens_at/closes_at、registration_mode、有效個別例外；過期不能由前端繞過。預設截止規則可用簡單 JSON {mode: "days_before", days: N, time: "HH:mm"} 或 {mode:"weekly", weekday:3, time:"23:59"}（以該日期所在週或最近不晚於該日期的指定星期為準，UI 顯示實際日期並可預覽）。生成時落地到 practice_days 的確切時間，避免修改模板使舊日狀態自動改變。每週日／周六的同週截止以台灣週一為週首；例外週內早於截止的日期要明示並手動調整。啟用賽季時預覽並明確設定開放及截止時間（預設供全體啟用隊員填寫；未設定截止可採練習日開始前，標示確切時間），草稿不開放；教練可覆寫。整季開放、指定日覆寫、截止後重開及關閉皆需有權限與必要 audit。批次更新要避免半成功及跨帳號寫入；版本衝突回 409。

### 7-2 活動與賽事、公告類別

> **已實作**，以 `drizzle/0034_activities.sql` 與 [activities](../../modules/activities/README.md) 為準。與下表原設計的差異：
> - 活動時間改存台灣當地 `start_date`、`start_time`、`end_date`、`end_time`（可只有日期或未定），與排船場次一致；報名期限仍是 UTC 確切時間。
> - 不做 archived 狀態：已結束的活動由日期判斷。日後需要時加一個可空欄位即可，不必重建表。
> - `modification_closes_at` 為空代表與報名截止相同，改截止時不會漏改另一欄。新增 `cancelled_at` 供財務判斷。
> - 異動紀錄的 `id` 改為遞增整數，可直接當讀取游標；另存 `group_name`（原組別）與 `source`。
> - 公告不加 `category_id`：`notice_categories` 只管理名稱，改名時同一交易更新 `notices.category`（阿水、GPT 已同意）。
> - 沒有「是否收費」欄位；7-10 由財務端的 `fee_activities` 對應，並在報名列保存方案與金額快照。

| 表 | 核心欄位 | 重要約束 |
|---|---|---|
| activity_categories | id PK, name UK, active, sort_order, version | 可改名停用，歷史保持分類；類別不是業務類型 |
| activities | id PK, category_id FK nullable, kind (general/race), title, description, start_at/end_at（全天可另日期）, venue, cover_key nullable, status (draft/published/cancelled/archived), registration_opens_at, registration_closes_at, modification_closes_at, version, created_at, updated_at | 期間合法，預設 modification_closes_at = registration_closes_at；published 且合法期間才允許本人填寫；已報名不得改 kind；R2 封面用隔離前綴、明確授權與大小限制 |
| activity_registrations | activity_id FK, member_id FK, status (joined/declined), version, responded_at, updated_at, updated_by_account_id nullable | 複合 PK；無列=未回覆；joined 是已報名，不另審核；取消為 declined，不刪歷史。活動、隊員兩方向索引 |
| activity_registration_changes | id PK, activity_id + member_id FK（對 registration 複合鍵）, registration_version, previous_status nullable, next_status, changed_at, actor_account_id nullable, source | UNIQUE(activity_id,member_id,registration_version)，真正狀態變化寫入，同一 D1 batch；供 Tom 可靠讀報名／取消事件，不含敏感資料或金額 |
| race_events（既有） | nullable activity_id FK，UNIQUE（非空）；其餘不重做 | 舊賽事可無活動，只有幹部明確建立新賽事活動或連結舊事件才上架；禁止一活動連多賽事／一般活動連賽事 |
| race_entries（既有） | 沿用 race_id+member_id 唯一、group_name 等欄位 | 對已連結活動，joined 才有目前賽務名單列；現有舊版匯出以名單列存在為準，因此個人取消參加時須使此列退出有效名單（實作前核對外鍵、補件及照片關聯，避免破壞歷史；若可安全移除則移除此列，異動歷史在 registrations/changes；組別需重新確認，不自動復原），依單場授權及原補件規則處理；未連結舊賽事完全不改 |
| notice_categories | id PK, name UK, active, sort_order, version | 依既有 notices.category 值及預設選項初始化；notices 可新增 nullable category_id FK 或以相容層映射，原 category 欄位保留供舊 API/MCP/view；改名及停用保留歷史與原 viewer_scope/audience 行為 |

**賽事關聯與單一真相**：現有真正表名是 race_events，不是 races。race_events.status = draft 目前是舊賽務讀寫的入口條件，不使用它當新活動發布狀態；活動發布由 activities.status 控制。現有 race_events.name 非空，已連結名稱以 activities.title 為準，必要的 legacy name 同交易同步；舊路徑修改不能產生不一致。現有 race_entries.interest_status / processing_status 為早期保留欄位，現在名單存在即入列。新版已連結活動的參加意願由 activity_registrations 唯一管理，race_entries 是維持既有組別、補件、匯出的賽務名單關聯；所有隊員、幹部單筆／批次、MCP 等會影響名單的寫入統一調用報名服務（或同一交易同步），任一寫入失敗不可留下不同步。不要機械改用舊 interest_deadline 等停用欄位。
- 舊賽事選擇連結時，以原有效名單建 joined 對應，保留既有 ID、組別、補件、指派及照片；不自動公布、不向真實隊員發補發通知、不因導入新增財務債務。處理活動取消時保留已報名紀錄、公告及通知，給財務取消事件來源（可從活動狀態和時間取得），不亂退費。
- 賽事本人報名前獨立查本人主檔使用現有 entryFieldState／profileSourceValue 等可重用驗證，服務端同樣檢查；先照現有 nationalIdRequested=false 的業務規則，不催收證號，組別由幹部決定不阻擋本人報名；其餘現行必要個資及已定附件要求照既有規則。這不是翻開歷史已停用 race_fields 動態表。個人資料寫回仍走本人 API，不讓活動組查看。
- 活動是否收費、金額、何時入帳及取消後如何沖銷是財務業務。先定報名資料契約，不同時建立新帳本／直接寫 fee_entries。財務未接入時不得顯示「已產生待繳」的假結果。（7-10 已接入基礎應收，見下。）活動狀態取消也要提供可識別版本供財務知道整場異動；需要額外費用關聯由 Tom 另設。

### 7-4 排船（無 migration）

> **已實作**，見 [dispatch](../../modules/dispatch/README.md)。沿用 `dispatch_practices`、`dispatch_boats`、`dispatch_publications`：
> - 教練與舵手的隊員 id 存在 `dispatch_boats.details` 的 `coachId`、`helmId`（可空），發布時隨快照保存。舊資料沒有這兩欄即為尚未對應。
> - 有效公布為 `snapshot_id` 指向且 `visible=1` 的快照。`site_settings` 的 `dispatch.namesPublic` 已不使用，資料列保留、不再讀取或匯出。
> - 曾出現在草稿或任何快照的隊員不能刪除；有排船場次的練習日不能刪除。

### 7-5 出席（以 7-4 的 `practiceBoatRoster()` 取得發布名單）

> **已實作**，以 `drizzle/0035_practice_attendance.sql` 與 [training](../../modules/training/README.md) 為準。與下表原設計的差異：
> - 當日版本另用 `practice_days.attendance_version`，不與練習日設定的 `version` 共用，教練登記時不會和修改練習日的人互相衝突；結案時兩者都遞增。
> - 資料庫限制 `expected` 與 `status` 的組合：非應到者只能是已出席（臨時）或不需出席。
> - 結案前只存例外與手動加入者，其他應到者即時取自已公布船次。
> - 未加 `created_at` 以外的更正歷程表：版本、`updated_at` 晚於結案時間即為更正，前後狀態在 `audit_log`。

| 表 | 核心欄位 | 重要約束 |
|---|---|---|
| practice_days | attendance_finalized_at/by（新增 nullable）及 version | 已完結／已取消日不能默認重開；更正明確稽核 |
| practice_attendance | practice_day_id FK, member_id FK, expected INTEGER 0/1, status (pending/present/no_show/excused/not_expected), note, source (roster/manual), version, updated_at, updated_by_account_id nullable | 複合 PK(day,member)；expected 與 status 獨立：已應到可請假，未排船臨時出席可 expected=0/present；未安排不自動缺席；結案不得有 pending；缺席需明確標記，非應到者不得標 no_show |

不用另做獨立應到名單表：先由當日現行已發布船次快照中的成員 ID 去重，教練可維護當日出席工作名單、加臨時參加／手動更正。UI 標異常時不自動計入出席；結案時同一交易保存最終 work list、應到設定及狀態，未標異常的應到者設 present。已結案後以保存值查詢；原船位再發布、刪改或體重更新不改出席結果。需要修改時透過訓練幹部的明確補登／更正，更新 version、audit；取消已結案日須提示並明確處理，不自動刪除歷史。沒有排船的陸訓允許幹部人工建立應到和出席名單。教練／舵手的既有文字名不可自動匹配成隊員，需要穩定 ID 或人工確認。

### 7-8.5 自動通知（已實作，`drizzle/0036_auto_notify.sql`）
`practice_days`、`activities` 各加 `auto_notify_from TEXT`：`NULL` 不自動通知；有值時只通知在該時間之後才到期的事件。設定與執行摘要存 `site_settings`，去重沿用 `notifications`，沒有新增資料表。

### 7-10 基礎計費（已實作，`drizzle/0037_fee_charges.sql`）
沿用 `fee_items`、`fee_entries`，新增 `fee_activities`、`fee_activity_options`、`fee_seasons`、`fee_entry_changes`；`fee_entries` 加 `review_reason`，`activity_registrations` 與異動表加方案快照欄位。全部可空或新表，既有活動、賽季與收費項目沒有對應資料，因此不計費、不追溯。規則與接手見 [fees](../../modules/fees/README.md#自動應收7-100037)。

### 7-11.5 賽務個資（已實作，`drizzle/0038_race_personal_data.sql`）
`member_profiles` 加 `nationality`、`sex`、`address` 與四個保留／清除欄位；`member_race_attachments` 加 `kind`，唯一條件改為每人每種一份；新表 `race_file_deletions` 記錄等待刪除的 R2 物件。送件狀態沿用 0007 就有、一直沒使用的 `race_entries.processing_status`／`confirmed_at`，沒有新增資料表。既有資料全部保留原值。規則見 [members](../../modules/members/README.md#註冊欄位賽務資料保留與清除7-1150038)、[races](../../modules/races/README.md#報名前檢查與送件7-115)。

### 7-12 內容翻譯（已實作，`drizzle/0039_content_translations.sql`）
新表 `content_translations`：每則公告或活動、每個語言一列，外鍵隨內容刪除。保存送翻時的原文並與目前內容比對，因此公告與活動主檔完全沒有改動，新增語言也不必改表。規則見 [translation](../../modules/translation/README.md)。

### 7-6 統計暫定口徑（不作強制政策）

> **已實作**，沒有新增資料表，公式與下列口徑一致，見 [training 的「出席率」](../../modules/training/README.md)。

- 期間：單季、多季、自訂起訖；普通練習 date 全隊唯一，重疊篩選去重。已舉行且已結案且未取消者作「已確認可計日」；已過期未結案另列待登記數，不算已缺席、不偷偷加入分母；前端標示資料尚未完整，分母為零顯示 —。
- 賽季出席率 = 期間本人 present 的練習日數／期間已確認可計練習日數。第一版以選定賽季全部已確認日為分母，不猜測新人加入日，開發須標明暫定口徑，可依更多資料後調整。請假不當成出席。
- 應到出席率 = expected=1 且 present 的結案日數／expected=1 的結案日數（包含請假，暫不扣除；另顯示請假、應到未到數；未預期臨時出席不灌高分子）。顯示分子／分母、避免大於 100%。日後請假、新人、正式參賽政策由隊長及陳龍定案。
- 只讀查詢聚合，不另外儲存出席率，不讓沒有訓練權限的人取得完整個人清單；財務只取得其必要的已結案日期、隊員 ID、出席狀態、版本／最後異動時間。修正可提供相同日鍵與新版本供 Tom 再計算，不改財務歷史。

## C. 權限／API 契約（具體路徑可依現有慣例微調）

| API 能力（建議路徑） | 對象／限制 |
|---|---|
| GET /api/me/training?from=&to= | 本人，僅練習日期與本人意願、可編輯狀態；預建無帳號者由幹部操作；未連主檔提示 |
| PUT /api/me/training/intention | session member_id；只可送合法 day_id、response、note、version；不能接受他人 member_id；支持範圍小的批次 |
| /api/admin/training/* | training 寫賽季、日、截止、意願代登、個別例外、出席；dispatch 只有排船所需的意願讀取；超管全權 |
| GET /api/activities 及活動詳情 | 登入身分；只展示發布中可見資料；回覆及篩選單獨；不回他人名單 |
| PUT /api/me/activities/:id/registration | 本人，參加／取消及期限、停用、必要賽務欄位檢查 |
| /api/admin/activities/* | activity 管一般；race 或單場 race_officers 管對應賽事；授權分流不洩露賽務敏感欄位 |
| /api/admin/notices/* | administration 管公告及類別，沿用 viewer_scope |
| GET /api/me/calendar?from=&to= | 本人，限制合理日期區間，僅本人活動、練習與已公布自己的船；不新做公開 feed |
| GET /api/dispatch | 登入限定；本人只取得所屬已發布船，不能用 date/boatId 列出別人；具 dispatch 的後台保持可看全部草稿、名單 |
| /api/admin/dispatch/* | dispatch，保留版本、匯入、MCP 相容；super 限定試算表來源等 |
| GET /api/me/training/attendance、/api/me/training/stats（已實作） | 本人；已完成日及暫定口徑 |
| trainingAttendanceForFinance(), activityRegistrationChanges()（內部共用服務） | 受 finance 權限管理、必要的日期與 member_id/狀態/版本/來源；不回證號、意願備註、照片。不開任意未驗權內部 API，Tom 依實際模組接入 |
| LINE Bot | 身分沿用 lineSelf 私訊；群組預設訪客，7-8 例外僅授權群組+具 training 的已綁定帳號，可標當日例外；群組只回最少操作確認，詳情私訊 |

新增 training、activity 於 auth/access.js 的 permissionNames 時一起更新 permissions 文件與測試矩陣；administration 跟 activity 分開授權，現有 super 保持全權，不替真實人自動指派。教練與舵手長建議兩者 training + dispatch，賽務權限不自動取得。無權幹部仍能進後台首頁。

> **7-3 已實作**，沒有新增資料表，見 [calendar](../../modules/calendar/README.md)。與示意相比多了 `endDate`、`timePending` 與 `export`；練習另附 `intention`。

共用行事曆 provider（原設計）：getCalendarEntries(db, memberId, from, to) 合併 sources 回傳 { key, source: 'practice'|'boat'|'activity'|'race', date, startsAt, endsAt, allDay, title, location, status, canEdit, detailUrl }。key 含 source/實體 id，活動賽事同一筆不重複；在已安排船的日期保留練習意願可改入口，不把同日多船誤算多日。僅本人、無其他隊員私密資訊；所有日期與來源參數驗證。外部行事曆使用最小中性標題／時間地點，避免外傳 roster、證號、欠費、敏感 URL；.ics 正確轉義／時區／穩定 UID，不提供自動訂閱。透過使用者主動操作，裝置行為由阿水驗收。

共用通知：現有 notify(env,{members or accounts,type,title,body,url,key})，事件只在成功寫入且狀態變更後送。例 practice.signup_opened（批次一通知）、practice.changed/practice.cancelled、activity.registration_changed、activity.cancelled、dispatch.published/changed/unpublished。key 包含業務 id 與版本／發布 id，每收件者每事件一次；只對有權限者。Web Push 固定中性文字，不改 service worker，不在通知明文展示體重或其他個資。WebSocket 僅傳合法範圍的刷新信號，不送名單或私人內容；不用額外建 WS。
 
## D. 移轉與維運
- 各階段先同步 main、查現有 schema，備份 D1 並以本機 D1 演練新增與舊程式相容；新表／欄位先增量，不重建 accounts/race_events/dispatch_boats 等連帶刪除歷史。依法規／隱私文字待確認，不輸出敏感資料至 GitHub；不論 repo 可見範圍，嚴禁測試憑證、備份、真實個資。
- 舊排船未連季不反推歷史意願出席；可由幹部明確選擇未來場次關聯，舊快照無 memberId 不由姓名猜測。合成資料依固定批次識別，新增表後清除工具與備份演練要覆蓋 FK、活動封面 R2 與事件；不重建全批或清除真實資料。
- 活動封面與其他 R2 分離且 backup/restore/cleanup 規劃相容；不可曝光現有賽務、財務附件。新路由註冊 source-manifest、shared/page-router、shared/return-path，必要時更新 MCP schema 並由 GPT 同步 Sites；不因產品規劃自動新增 MCP 工具或更改已封存 1.0。
- 規格如需更改：留明確理由與受影響契約、測試、roadmap；未定的財務與參賽規則不作假實作。

### 7-13 索引（已實作，`drizzle/0040_query_indexes.sql`）

只加 `fee_entries(member_id, fee_id)` 與 `sessions(account_id)`，不改資料。前者讓首頁與繳費頁只讀本人的應收，後者供即時事件驗證與登出其他裝置。其餘沒有索引的外鍵只在刪除或極少數查詢使用，資料量小，不另外加。
