# 彩虹重擊｜系統架構

更新：2026/12/28。給沒有參與先前開發的工程師與 AI。**不用從頭讀完**，照目錄查需要的那一節；改單一功能時，看[模組索引](module-map.md)與該模組 README 就夠。內容與 `main` 的程式不一致時以程式為準，並請更新本文件。

1. [整體架構](#1-整體架構)：各部分怎麼連起來
2. [資料庫](#2-資料庫)：主要關聯與容易誤解的地方
3. [核心流程](#3-核心流程)：註冊、登入、報名、通知
4. [共用服務怎麼用](#4-共用服務怎麼用)：驗權、寫入、通知、導覽的範例程式
5. [開發、部署與維運](#5-開發部署與維運)：在自己電腦看畫面、migration、設定、回復版本

## 1. 整體架構

```mermaid
flowchart TB
  subgraph Client["使用者端"]
    Web["瀏覽器／主畫面 App（Punch）"]
    SW["Service Worker<br/>只處理推播，不快取"]
    LineApp["LINE App"]
  end
  subgraph CF["Cloudflare（單一 Worker）"]
    W["worker/index.js<br/>頁面、/api、/ws、/line、/mcp"]
    DO["Durable Object AccountRealtime<br/>每個帳號一個"]
    D1[("D1 rainbow-punch")]
    R2[("R2 私人附件")]
    Cron["Cron Trigger<br/>每 15 分鐘"]
  end
  Cron -->|scheduled| W
  Web -->|HTTPS，session Cookie| W
  Web <-->|WSS /ws| DO
  W -->|驗證 session 後轉交| DO
  W --> D1
  W --> R2
  DO -->|送出前重新驗證 session| D1
  DO -->|Web Push，無內容| Push["瀏覽器廠商推播服務"]
  Push --> SW
  LineApp -->|Webhook，簽章| W
  W -->|Reply API，只被動回覆| LineApp
  W <-->|LINE Login OAuth| LL["LINE Login"]
  GPT["ChatGPT／Claude 等 AI"] -->|OAuth 2.1，/mcp| W
  W -->|唯讀| GS["Google Sheets"]
  Web --> OM["Open-Meteo、河道影像"]
```

- **單一 Worker、無框架**。`scripts/build.sh` 依 `scripts/source-manifest.json` 把 JS **串接**成 `dist/server/index.js`，前端程式以字串內嵌。同一組（bundle）內的函式與常數不可重名；新檔案要登記 manifest；不可直接改 `dist/`。
- **頁面**：`shared/page-router.js` 分派網址，`shared/layout.js` 的 `shell()` 產生共用頁首、導覽與頁尾，`shared/page-shell.js` 定義導覽項目與 PWA manifest。隊員頁面的外框是 `modules/members/public.js`，內容由 `client.js` 登入後向 API 取得。
- **Session**：Cookie `__Host-rp_session`（HttpOnly、SameSite=Strict、400 天，有在用就每天自動延長，等於不會過期），D1 只存雜湊。從 LINE 等外站導回的第一個請求不帶這個 Cookie，所以頁面一律由前端再確認登入狀態。
- **R2**：選手證照片、證件附件與繳款證明，只能經 Worker 驗權後讀取。賽務附件的刪除排在 `race_file_deletions`，刪除成功才移除，失敗由排程重試。
- **Workers AI**：只用於幹部要求的公告與活動翻譯，免費額度用完會停止、不收費，見 [translation](../modules/translation/README.md)。
- **MCP**：幹部與站主均使用本人網站帳號走通用 `/mcp`（OAuth 2.1＋PKCE），依本人權限執行 `mcp/server.js`；舊 Sites 專用轉接已退休。
- **Service Worker 與 PWA**：`/sw.js` 沒有 fetch 事件、不用 Cache；只有使用者啟用推播時才安裝。詳見 [notifications](../modules/notifications/README.md)。

## 2. 資料庫

D1（SQLite，外鍵啟用）。目前 migration 到 `0055`（以 ER 圖為準）；`0015`、`0016` 不存在。**全部資料表、欄位、外鍵與索引見自動產生的 [ER 圖](v2-er-diagram.md)**；本節只說明重點關聯與容易誤解的地方，圖中只列主要欄位。時間欄位除 `sessions`、`login_limits`、`line_registrations`、`account_password_resets` 的到期時間為毫秒整數外，都是 ISO 字串。

### 帳號與隊員

```mermaid
erDiagram
  dispatch_members |o--o| accounts : "accounts.member_id 可空、唯一、RESTRICT"
  dispatch_members ||--o| member_profiles : "CASCADE"
  dispatch_members ||--o{ member_claim_links : "CASCADE"
  dispatch_members ||--o{ member_race_attachments : "RESTRICT"
  dispatch_members ||--o| line_bindings : "停用的舊綁定"
  accounts ||--o{ account_roles : "CASCADE"
  accounts ||--o| account_line_logins : "CASCADE"
  accounts ||--o{ sessions : "CASCADE"
  accounts ||--o{ account_password_resets : "CASCADE"
  accounts |o--o{ member_claim_links : "account_id 可空、SET NULL"
  accounts ||--o{ notifications : "CASCADE"
  accounts ||--o{ push_subscriptions : "CASCADE"
  member_claim_links |o--o{ line_registrations : "claim_id 可空、CASCADE"
  accounts {
    TEXT id PK
    TEXT username UK
    TEXT role "super admin member"
    TEXT member_id FK,UK "可空"
    TEXT position "職稱，只供顯示"
    INTEGER active
    INTEGER must_change
    INTEGER auth_version "改變即登出"
    INTEGER version "樂觀鎖"
    TEXT password_hash
  }
  account_roles {
    TEXT account_id PK,FK
    TEXT role_code PK "功能權限代碼"
  }
  account_line_logins {
    TEXT account_id PK,FK
    TEXT line_sub UK "LINE user ID，不輸出"
    TEXT line_name
    TEXT line_picture
  }
  sessions {
    TEXT token_hash PK
    TEXT account_id FK
    INTEGER auth_version
    INTEGER expires_at
  }
  dispatch_members {
    TEXT id PK
    INTEGER serial_no UK "顯示編號"
    TEXT name "真實姓名"
    TEXT nickname
    REAL weight "可空"
    TEXT preference "槳側"
    INTEGER active
    INTEGER version
    TEXT line_contact_id "好友搜尋 ID，不是登入身分"
  }
  member_profiles {
    TEXT member_id PK,FK
    TEXT national_id "可空，敏感"
    TEXT contact
    TEXT birthday
    TEXT emergency_contact_name
    INTEGER version
  }
  member_claim_links {
    TEXT id PK
    TEXT token_hash UK
    TEXT member_id FK "未撤銷未使用者唯一"
    TEXT account_id FK "可空"
    TEXT expires_at
  }
  notifications {
    INTEGER id PK
    TEXT account_id FK
    TEXT event_key "與 account_id 唯一"
    TEXT type
    TEXT target_url "可空，站內路徑"
    TEXT read_at "可空"
  }
  push_subscriptions {
    INTEGER id PK
    TEXT account_id FK
    TEXT endpoint UK "敏感，不輸出"
    INTEGER auth_version
    TEXT session_hash
  }
```

- `dispatch_members` 是**全站唯一的隊員主檔**（名稱沿用歷史，不只用於排船），可以沒有帳號；帳號也可以沒有主檔。已連結帳號的主檔不能刪除。
- 另有 `line_registrations`、`account_password_resets`（短效一次性憑證）、`login_limits`（限流）、`audit_log`（不設外鍵，保留歷史）、`site_settings`（鍵值設定）。

### 賽事

```mermaid
erDiagram
  race_events ||--o{ race_entries : "CASCADE"
  dispatch_members ||--o{ race_entries : "CASCADE"
  race_events ||--o{ race_officers : "CASCADE"
  accounts ||--o{ race_officers : "單場賽務，CASCADE"
  race_events ||--o{ race_links : "CASCADE"
  dispatch_members ||--o{ race_links : "CASCADE"
  race_events {
    TEXT id PK
    TEXT name
    TEXT groups_json "參賽組別"
    INTEGER version
  }
  race_entries {
    TEXT id PK
    TEXT race_id FK "與 member_id 唯一"
    TEXT member_id FK
    TEXT group_name "可空"
  }
  race_officers {
    TEXT race_id PK,FK
    TEXT account_id PK,FK
  }
  race_links {
    TEXT token_hash UK
    TEXT race_id FK
    TEXT member_id FK
    TEXT expires_at
    TEXT revoked_at "可空"
  }
```

- 賽務個資只存一份在 `member_profiles`、`member_race_attachments`，不在每場複製；缺件由程式即時計算。
- `race_fields`、`race_field_values`、`race_attachments` 與 `race_events` 的截止日欄位是舊流程，保留但不再使用。

### 繳費

```mermaid
erDiagram
  fee_items ||--o{ fee_entries : "RESTRICT"
  dispatch_members ||--o{ fee_entries : "RESTRICT"
  fee_methods |o--o{ fee_entries : "payment_method_id 可空"
  fee_items {
    TEXT id PK
    TEXT name
    INTEGER default_amount
    TEXT fee_kind "required voluntary"
    INTEGER active
  }
  fee_entries {
    TEXT fee_id PK,FK
    TEXT member_id PK,FK
    INTEGER amount_override "可空"
    TEXT paid_at "可空，有值即已登記"
    INTEGER paid_amount
    TEXT bank_last5
    TEXT proof_key "R2 物件"
  }
  fee_methods {
    TEXT id PK
    TEXT name UK
  }
```

`paid_at` 代表「已登記」，不代表財務已核對入帳。7-10 起活動與賽季可各對應一個收費項目，應收由報名與練習意願自動推導，見 [fees 的「自動應收」](../modules/fees/README.md#自動應收7-100037)。

### 排船

```mermaid
erDiagram
  dispatch_practices ||--o{ dispatch_boats : "場次有船次時不可刪"
  dispatch_boats |o--o{ dispatch_publications : "boat_id 可空、SET NULL"
  dispatch_practices {
    TEXT id PK
    TEXT date "與 venue_key、starts、ends 唯一"
    TEXT venue
    TEXT starts
    TEXT ends
    INTEGER version
  }
  dispatch_boats {
    TEXT id PK
    TEXT practice_id FK "與 name_key 唯一"
    TEXT details "JSON：船型、教練、舵手"
    TEXT seats "JSON：座位陣列"
    TEXT snapshot_id "目前發布的快照，無外鍵"
    INTEGER version
  }
  dispatch_publications {
    TEXT id PK
    TEXT boat_id FK
    INTEGER visible
    TEXT data "JSON：發布當下的完整快照"
  }
```

座位內的 `memberId` 只存在 JSON，**沒有外鍵**。

### 活動與報名

```mermaid
erDiagram
  activity_categories |o--o{ activities : "RESTRICT，可空"
  activities ||--o{ activity_registrations : "RESTRICT"
  dispatch_members ||--o{ activity_registrations : "RESTRICT"
  activity_registrations ||--|{ activity_registration_changes : "RESTRICT，只增不改"
  activities |o--o| race_events : "race_events.activity_id 可空、唯一、RESTRICT"
  race_events ||--o{ race_entries : "已連結時由報名狀態推導"
  activities {
    TEXT id PK
    TEXT kind "general race，不可變"
    TEXT status "draft published cancelled"
    TEXT start_date "台灣日期，可空"
    TEXT registration_closes_at "UTC"
    TEXT cover_key UK "R2 物件，可空"
    INTEGER version
  }
  activity_registrations {
    TEXT activity_id PK,FK
    TEXT member_id PK,FK
    TEXT status "joined declined；沒有列即未回覆"
    INTEGER version
  }
  activity_registration_changes {
    INTEGER id PK "遞增，財務游標"
    INTEGER registration_version "與活動、隊員唯一"
    TEXT previous_status "可空"
    TEXT next_status
    TEXT group_name "取消當下的原組別"
    TEXT source "member staff mcp link"
  }
```

`notice_categories` 與 `activity_categories` 結構相同；公告以名稱對應（`notices.category`），活動以 id 對應。規則見 [activities](../modules/activities/README.md)。

### 練習意願

```mermaid
erDiagram
  seasons ||--o{ practice_days : "RESTRICT"
  practice_days ||--o{ practice_intentions : "RESTRICT"
  practice_days ||--o{ practice_attendance : "RESTRICT"
  dispatch_members ||--o{ practice_attendance : "RESTRICT"
  dispatch_members ||--o{ practice_intentions : "RESTRICT"
  practice_days ||--o{ practice_intention_exceptions : "CASCADE"
  dispatch_members ||--o{ practice_intention_exceptions : "CASCADE"
  accounts |o--o{ practice_intentions : "最後修改者，SET NULL"
  seasons {
    TEXT id PK
    TEXT status "active closed（draft 已停用）"
    TEXT deadline_rule_json "截止規則"
  }
  practice_days {
    TEXT id PK
    TEXT season_id FK
    TEXT practice_date UK "全隊普通練習一天一筆"
    TEXT status "scheduled cancelled"
    TEXT registration_mode "auto closed"
    TEXT opens_at "UTC，可空"
    TEXT closes_at "UTC"
    TEXT attendance_finalized_at "有值才是正式出席"
    INTEGER attendance_version
  }
  practice_attendance {
    TEXT practice_day_id PK,FK
    TEXT member_id PK,FK
    INTEGER expected "是否應到"
    TEXT status "pending present no_show excused not_expected"
    INTEGER version
  }
  practice_intentions {
    TEXT practice_day_id PK,FK
    TEXT member_id PK,FK
    TEXT response "yes no maybe；沒有列即未填寫"
    TEXT note
    INTEGER version
  }
  practice_intention_exceptions {
    TEXT practice_day_id PK,FK
    TEXT member_id PK,FK
    TEXT expires_at
  }
```

與 `dispatch_practices` 以日期對應，沒有外鍵。規則見 [training](../modules/training/README.md)。

其餘資料表（公告、攝影機、隊員標籤、採買、配對、划船路線、意見信箱、AI 連接等）關聯簡單，直接看 [ER 圖](v2-er-diagram.md)。

**沒有外鍵、靠程式維持的對應**：練習日與排船場次以日期對應；座位、教練、舵手的隊員 id 在 JSON 內；公告以名稱對應分類；`dispatch_boats.snapshot_id` 指向發布快照；R2 物件以 `*_key` 欄位記錄。刪除前的檢查寫在各模組。

## 3. 核心流程

| 流程 | 步驟 | 程式 |
|---|---|---|
| 新隊員註冊 | 開啟全隊註冊連結 → LINE 登入 → callback 驗證 → 身分暫存 30 分鐘 → `/register` 設帳密與基本資料 → 同一批次建立主檔、帳號、LINE 綁定 | auth/line-login.js、registration.js |
| 既有隊員認領 | 超管對主檔產生一次性連結（7 天）→ 本人開啟並用 LINE 驗證 → 註冊時連到該主檔，保留編號、繳費、賽事 | modules/members/claims.js |
| 登入 | LINE 或帳密 → 同一種 session；隊員進 `/home`、幹部進 `/central`；返回頁只接受 `shared/return-path.js` 列出的頁面 | auth/login.js、line-login.js |
| 報名與應收 | 報名寫入 → 保存方案與金額 → 同一交易推導應收與異動紀錄；已登記繳款者只標記待財務處理 | activities/registrations.js、fees/charges.js |
| 練習意願與練習費 | 意願或練習日狀態寫入 → 同一交易依暫定公式重算每季一筆應收 | training/self.js、fees/charges.js |
| 幹部帳號連結主檔 | 超管在「帳號與權限」連結；帳號 ID、角色、密碼、LINE 不變 | auth/accounts.js `manageAccountLinks()` |
| 權限指派 | 超管設定等級與功能權限；移除權限即登出，改變等級時清空舊權限 | auth/accounts.js、[權限說明](permissions.md) |
| 忘記密碼 | 重新登入 LINE（核對 `auth_time`）→ 10 分鐘一次性授權 → 新密碼；原 session 全部失效 | auth/password-reset.js |
| LINE Bot 身分 | 私訊 user ID → `account_line_logins` → 帳號 → 主檔，每次重新查詢；群組一律視為訪客，只有超管啟用的群組可由具 `training` 的幹部點名 | modules/line/server.js `lineAccount()`、attendance.js |

通知：

```mermaid
sequenceDiagram
  participant M as 業務模組
  participant N as notify()
  participant D as D1
  participant O as 收件帳號的 Durable Object
  participant P as 瀏覽器／裝置
  M->>D: 業務資料寫入成功
  M->>N: 收件人、文字、連結、key
  N->>D: 新增 notifications（重複 key 略過）
  N-->>O: 只對新增的帳號送信號（背景執行，超過 20 人經轉送物件）
  O->>D: 重新驗證各連線的 session
  O-->>P: WebSocket「notifications.changed」
  O-->>P: Web Push（固定中性文字）
  P->>D: 經 API 重新讀取本人通知
```

## 4. 共用服務怎麼用

**驗權**（伺服器，[權限說明](permissions.md)）：路由在 `worker/index.js`。隊員本人 API 放在 `requireStaff(account)` 之前，並以 session 的 `member_id` 為準；後台 API 放在之後，並檢查功能權限。

```js
// 本人資料：不接受前端傳入隊員或帳號
const memberId = requireMemberId(account);
// 後台：具備任一項即可；不要比對職稱或自行判斷 role
requirePermission(account, 'dispatch');
if (can(account, 'race')) { /* 依權限增減欄位 */ }
```

**寫入**：D1 `batch` 是交易。帶版本條件與操作者守衛，並寫稽核：

```js
await commitChange(db, sql(db, 'UPDATE t SET x=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard,
  value, id, body.version, ...actorBindings(account)), account, ['module.updated'], id);
```

**隊員主檔**：以 `dispatch_members.id` 關聯，不要用編號、暱稱或另建隊員表。查詢給一般幹部功能時用 `dispatchMemberColumns`，避免帶出敏感欄位。

**待辦提醒**（目前還沒完成的事，即時計算）：寫一個 `(db, memberId) => 提醒或 null`，加進 `modules/home/reminders.js` 的 `reminderProviders`，隊員首頁就會出現：

```js
async function activityReminder(db, memberId) { // 完整實例見 modules/training/self.js 的 trainingReminder()
  const open = await openActivitiesWithoutReply(db, memberId); // 由活動模組實作
  return open.length ? { key: 'activity', title: '活動待回覆（' + open.length + ' 項）', items: open.map(a => a.title), action: { label: '前往回覆', url: '/activities' } } : null;
}
```

**通知**（發生過的事，有歷史）：業務寫入成功後呼叫一次，會自動更新開著的頁面並推播。收件人輔助函式與完整規則見 [notifications](../modules/notifications/README.md)：

```js
await notify(env, { members: [memberId], type: 'race.enrolled', title: '你已被加入賽事名單',
  body: '「' + race.name + '」。', url: '/race-entry', key: 'race.enrolled:' + raceId + ':' + now });
```

**只要即時更新、不留紀錄**：`realtimePublish()` 與前端事件 `rp:realtime`，見 [realtime](../modules/realtime/README.md)。

**時間到了才通知**：寫一個來源函式加進 `modules/notifications/schedule.js` 的 `scheduledNotices`，由同一個 Worker 的 Cron Trigger 每 15 分鐘執行，仍經 `notify()` 發送。開關在後台「自動通知」，見 [notifications](../modules/notifications/README.md#排程通知)。

**個人行事曆**：各模組提供 `(db, memberId, from, to) => 事件清單`，加進 `modules/calendar/server.js` 的 `calendarProviders` 就會出現在月曆與匯出；沒有獨立資料表。格式見 [calendar](../modules/calendar/README.md)。

**導覽與頁面**：新增頁面時在 `shared/page-router.js` 註冊、在 `shared/page-shell.js` 的 `routes` 加一筆並指定最低身分，個人選單與首頁卡片會自動依身分顯示；登入後頁首只有加上 `bar: true` 的入口，請保持精簡。隊員首頁的區塊見 [home](../modules/home/README.md)。入口只是顯示，不是權限：

```js
{ url: '/training', viewer: 'member', nav: '練習意願' } // guest 所有人、member 登入後、staff 幹部
```

可作為登入返回頁或通知連結的頁面，另加進 `shared/return-path.js`。後台新增「點進去看一筆」的畫面時，在 `shared/admin-place.js` 加一行，前後台切換才會回到同一筆。頁面內容請由 API 取得，不要把個人資料寫進伺服器產生的 HTML。後台功能在 `shared/admin-core.js` 的 `adminTabs()` 與 `shared/admin-router.js` 註冊。

**練習地點欄位**用 `venueField()`、**操作結果**用 `message()`（畫面外時自動變成浮動提示）、**深色模式**由建置時自動算出，不用另外寫。這些與前端刻意的做法見 [shared](../shared/README.md)。

### 介面文字與錯誤訊息

介面文字用 `t()`／`msg()`，內容在 `i18n/`；選過的語言記在 Cookie `rp_lang`，沒選過就依 `Accept-Language` 跟隨手機系統（`requestLanguage()`）。錯誤回應為 `{ error, code, message? }`，`error` 固定是繁體中文。見 [i18n.md](i18n.md)。

## 5. 開發、部署與維運

### 測試

```bash
npm run build && npm run test:fees   # 單一功能
npm test                             # 建置、驗證與全部測試
```

需要 Node.js 22.16 以上（CI 用 24；更舊的版本沒有測試用到的 `node:sqlite` 功能）與 Bash。測試用 `node:sqlite` 模擬 D1，全部是合成資料，不連外部服務，也不需要任何帳號。

### 在自己電腦看畫面

不需要 Cloudflare 帳號，全程不碰正式站：

```bash
npm run build
npx wrangler@4 d1 migrations apply DB --local
export SYNTHETIC_PASSWORD='本機一般隊員密碼' SYNTHETIC_STAFF_PASSWORD='本機幹部密碼'
export SYNTHETIC_DEMO_USERS='cap,train,money,office'
export SYNTHETIC_DEMO_PASSWORDS='local-pass-0001,local-pass-0002,local-pass-0003,local-pass-0004'
node scripts/synthetic/members.mjs seed --local --apply        # 100 位合成隊員與各種資料
node scripts/synthetic/members.mjs demo-staff --local --apply  # 四個展示幹部，cap 是超管
npx wrangler@4 dev --local                                     # http://localhost:8787，用 Chrome 開
```

- `cap` 用第一組展示密碼登入 `/central`，看得到全部後台；`syn-member-001` 用一般隊員密碼登入 `/home`。其他權限的帳號見 [scripts/synthetic](../scripts/synthetic/README.md#內容)，改到權限或共用畫面時，用只有單一權限的帳號各看一次最容易發現問題。
- **要加 `--local`**，否則 AI 翻譯的綁定會要求登入 Cloudflare。沒有它時只有翻譯與 LINE 登入不能用。
- 改程式後重新 `npm run build`，再重新整理。資料存在 `.wrangler/`（不會進 Git），刪掉就重來。本機 Secret 放 `.dev.vars`。

### Migration 與部署

1. `drizzle/` 編號由站主或站主授權的 AI 統一處理（最大號加一）。`accounts` 不可用「重建資料表」的方式修改，會觸發 CASCADE 刪除登入與權限。
2. 新增資料表時要一起改的地方，除了第一項與最後一項，漏了 `npm test` 都會指出來：
   - `scripts/backup/test-backup.mjs` 補一列合成資料，並執行該演練。
   - `scripts/schema/er-diagram.mjs` 的 `groups` 加上資料表，執行 `node scripts/schema/er-diagram.mjs` 重新產生 ER 圖。
   - 決定要不要放進每週備份：要就改 `scripts/backup/business-worker.mjs`，不要就在 `tests/business-backup.mjs` 寫原因。在已備份的表新增欄位也一樣。
   - `tests/cleanup.mjs` 讓模擬隊員用一次新功能，需要時補 `cleanupSql()`。
   - 下方的 migration 一覽加一行。
3. 推送 `main` 後，GitHub Actions 執行 `npm test`（獨立回報，不阻擋推送）。Cloudflare Workers Builds 的 Build command 為 `WORKERS_CI=0 npm test`（Node.js 24，含建置、驗證與合成資料測試）；測試成功才執行 Deploy command：`npx wrangler d1 migrations apply DB --remote && npx wrangler deploy`。`WORKERS_CI=0` 使既有 build.sh 不會提前套用正式 migration，避免重複執行。只有 `main` 會部署。Wrangler 暫不精確鎖版，維持零依賴；若實際發生版本相容性問題再評估鎖版。

Migration 一覽（完整關聯見 [ER 圖](v2-er-diagram.md)）：

| 編號 | 內容 |
|---|---|
| 0000～0004 | 帳號、登入、公告、稽核、設定；隊員、場次、船次與快照；河道 |
| 0005～0014、0017～0020 | 賽事、名單、隊員賽務資料、限時連結、照片（0015、0016 不存在） |
| 0021～0023 | 收費項目、應收名單、繳款登記與證明 |
| 0024、0025 | 舊 LINE Bot 綁定（停用） |
| 0026～0030 | LINE Login、帳號與主檔關聯、註冊認領、公告可見範圍、密碼重設 |
| 0031、0032 | 站內通知、推播訂閱 |
| 0033～0036 | 賽季與意願、活動與報名、出席、自動通知 |
| 0037 | 活動收費方案、練習費、應收異動 |
| 0038、0039 | 賽務個資與清除、內容翻譯 |
| 0040 | 索引：本人應收、帳號的登入紀錄 |
| 0041 | 個資告知確認紀錄 |
| 0042 | 公告自動下架日期 |
| 0043 | 採買登記：商品、尺寸、明細 |
| 0044 | 右上角的本人照片選擇 |
| 0045 | 配對：開放範圍、本人設定、照片、滑卡、配對、隱藏 |
| 0046 | 配對：全員基本卡、關掉卡片、體重全站設定（只調整 0045 的表） |
| 0047 | 配對：一句介紹 |
| 0048 | 划船路線 |
| 0049 | 划船路線可一天多趟、對應船次（重建 0048 的表，資料保留） |
| 0050 | 全隊共用的註冊連結 |
| 0051 | 意見信箱；匿名沒有任何身分欄位，只存日期 |
| 0052 | 賽季取消草稿狀態，既有草稿轉為進行中 |
| 0053 | 刪除三個已搬走的舊欄位（合併緊急聯絡人、舊社群帳號） |
| 0054 | 幹部連接 AI 的授權（`ai_connections`，只存雜湊） |
| 0055 | 隊員標籤（`member_tags`、`member_tag_links`），只有幹部看得到 |

### 設定與 Secret（只列名稱）

| 名稱 | 用途 | 位置 |
|---|---|---|
| `AI` | Workers AI 綁定（內容翻譯）；不設定時其他功能照常 | wrangler.jsonc |
| `DB`、`ATTACHMENTS`、`REALTIME` | D1、R2、Durable Object 綁定 | wrangler.jsonc |
| `triggers.crons` | 共用排程通知、賽務資料清除與內容翻譯的重試、練習隔天中午自動完成出席、到期通知與意見刪除，每 15 分鐘 | wrangler.jsonc |
| `LINE_LOGIN_CHANNEL_ID` | LINE Login（非機密） | wrangler.jsonc |
| `LINE_LOGIN_CHANNEL_SECRET` | LINE Login | Secret |
| `LINE_CHANNEL_SECRET`、`LINE_CHANNEL_ACCESS_TOKEN` | LINE Bot | Secret |
| `VAPID_PRIVATE_KEY` | 背景推播 | Secret |
| `GOOGLE_SHEETS_SERVICE_ACCOUNT` | 排船試算表唯讀 | Secret |
| `RP_CLOUDFLARE_HOSTED` | 正式 Cloudflare 環境標記（不開放舊合成測試入口） | wrangler.jsonc |
| `RP_PRIVACY_NOTICE`、`RP_REGISTRATION` | 個資告知已確認的版本、開放註冊的對象（`invite`／`open`），見 [個資告知](privacy-notice-draft.md) | wrangler.jsonc |
| `preview_urls` | 必須為 `false`：歷史版本的網址會連到正式 D1 | wrangler.jsonc |
| `BOOTSTRAP_CODE` | 只在全新資料庫建立第一位超管時需要 | Secret，平時不設 |

### 備份與還原

- 完整備份、還原與演練：[backup-restore.md](backup-restore.md)。D1 另有 Cloudflare Time Travel 可回復到近期時間點（保留天數依方案，操作前先查官方文件）；它會讓**整個資料庫**回到過去。
- R2 沒有版本或時間點回復，要靠備份工具。Durable Object 沒有儲存資料，不需備份。
- Secret 無法讀回，需自行保管（`VAPID_PRIVATE_KEY` 除外，可重建）。

### 回復版本

- **不可開啟 Preview URLs**。1.0 等舊版本沒有現在的權限檢查，開啟後任何人都能讀到正式資料。
- **不能在 Cloudflare 後台回復到第 5.5 階段（commit `7fc18fc`）之前的版本**，因為當時還沒有 Durable Object。要退回請用 `git revert` 重新部署，並保留 `wrangler.jsonc` 的 `REALTIME` 與 `exports`。
- Migration 不會隨程式回復，舊程式須能在新 schema 上執行。

### 重建推播金鑰

產生 P-256 金鑰，把私鑰 JWK 存成 Secret `VAPID_PRIVATE_KEY`（不要輸出到畫面或檔案），再清空 `push_subscriptions`；使用者重新啟用即可。

### 公測合成資料

用法、測試帳號與清除方式見 [scripts/synthetic](../scripts/synthetic/README.md)。**導入真實資料（預計 2027/1/17）前必須清除**，因為合成幹部帳號具有真實的功能權限。

### 免費方案上限

| 項目 | 上限 | 目前情況 |
|---|---|---|
| D1 查詢數 | 每次請求 50 個，`batch()` 整批算一個 | 一般請求最多 13 個；逐筆匯入用 `shared/query-budget.js` 控制，見 [7-13 審查](archive/v2-stage7-13-review.md) |
| Worker CPU | 每次 HTTP 或 Cron 10ms | 停用狀態的 Cron 正式站約 3.7ms；全隊通知由轉送物件扇出，見 [notifications](../modules/notifications/README.md#百人規模與免費方案) |
| 子請求 | 每次對外 50、Cloudflare 服務 1,000 | 排程單次約 10 多個；推播由各帳號物件分別送出 |
| Cron Trigger | 每帳號 5 個 | 使用 1 個 |
| Worker、Durable Object 請求 | 各每日 100,000 次 | 百人規模預估為數個百分點 |
| D1 | 每日讀 500 萬列、寫 10 萬列，帳號合計 5GB；超過當日上限時查詢會失敗到 UTC 午夜 | 遠低於上限；避免無條件掃描大表 |

數值以 [Cloudflare 官方文件](https://developers.cloudflare.com/workers/platform/limits/)為準（2026/12 查詢）。
