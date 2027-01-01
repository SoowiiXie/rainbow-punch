# 通知中心與背景推播

2.0 共用基礎設施。各業務模組只負責三件事：**事件何時成立、通知誰、文字與連結和去重識別**；紀錄、未讀、即時更新、背景推播、訂閱與隱私都由這裡處理。

| 機制 | 用途 | 費用 | 由誰處理 |
|---|---|---|---|
| 站內通知 | 歷史紀錄與已讀狀態，唯一的正式紀錄 | 免費（D1） | `notify()` |
| WebSocket | 網站開著時即時更新 | 免費（[realtime](../realtime/README.md)） | `notify()` 自動 |
| Web Push 背景推播 | 網站關閉時，由系統提醒「有新通知」 | 免費（瀏覽器廠商的推播服務） | `notify()` 自動，使用者自行啟用 |
| LINE Bot 推播 | **未使用**。官方帳號主動推播會計入訊息額度、可能收費 | 可能收費 | 不做，Bot 只被動回覆 |

「待辦提醒」（未繳款、缺件）是另一件事，由 [home](../home/README.md) 的 `selfReminders()` 即時計算，不要轉存成通知。

- server.js：`notify()` 與通知 API；recipients.js：收件人輔助函式；push.js：推播訂閱與傳送；push-test.js：[測試通知](#測試通知)。
- client.js：頁首鈴鐺；預設顯示全部，可切換未讀篩選，較舊的未讀通知仍可透過載入更多查閱；`/api/notifications/count` 另回傳 `name`，以 `rp:account` 事件供個人選單顯示暱稱；push-client.js：這台裝置的推播設定；service-worker.js：輸出 /sw.js。
- 資料表 `notifications`（0031）：以帳號為對象，`(account_id, event_key)` 唯一。`push_subscriptions`（0032）：一列為一台裝置的一個瀏覽器。
- schedule.js：共用排程通知與設定 API；admin.js：後台「排程通知」（超管），先顯示目前模式及執行狀態，再顯示修改設定。見[排程通知](#排程通知)。
- 同一個 Cron 也執行 members 的 `runRaceDataClears()`（中斷的賽務資料清除與檔案刪除重試）與 training 的 `autoFinalizeAttendance()`（練習隔天中午自動完成出席），與排程通知是否啟用無關。
- retention.js：[通知保留期限](#通知保留期限)。
- 測試 npm run test:notifications、npm run test:push、npm run test:schedule。

## 新增通知事件

在業務資料**確定寫入成功之後**呼叫一次即可；會存進歷史、更新已開啟的頁面，並推播到已啟用的裝置：

```js
await notify(env, {
  members: [memberId],              // 隊員主檔 id 清單；沒有帳號或帳號停用者自動略過。也可改用 accounts: [accountId]
  type: 'dispatch.seat_published',  // 模組.事件
  title: '你的座位已公布',           // 120 字內
  body: '「12/27 早上練習」。',      // 選填，300 字內
  url: '/dispatch?date=2026-12-27', // 選填，只接受 shared/return-path.js 列出的站內頁面
  key: 'dispatch.seat:' + publicationId, // 事件識別：同一帳號相同 key 只通知一次
});
```

- 同一件事可能重做時，`key` 用該次事件的識別（發布編號、寫入時間）；同一件事只該通知一次時，用固定的業務識別。
- 只在狀態真的改變時呼叫，不要在每次儲存時呼叫。
- 內容不得放證號、聯絡方式、附件、LINE user ID、繳費明細；也不要承諾業務上還沒發生的事（例如登記不等於入帳）。
- `notify()` 不會拋出錯誤，失敗只寫入記錄，不影響原本的操作。需要 `env`，不是只有 `db`。
- 一次通知很多人時，每位收件帳號會用掉一次 Durable Object 請求；全隊通知請合併成一次呼叫。

### 指定收件人

| 對象 | 寫法 |
|---|---|
| 單一或多名隊員 | `members: ['隊員主檔 id', …]` |
| 指定帳號 | `accounts: ['帳號 id', …]` |
| 具特定功能權限的幹部 | `accounts: await permissionAccounts(env.DB, 'finance')`，可傳多個代碼，具備任一項即可 |
| 全體幹部 | `accounts: await staffAccounts(env.DB)` |
| 全體啟用隊員 | `accounts: await activeMemberAccounts(env.DB)` |

- 權限代碼見 [權限說明](../../docs/permissions.md)。不要用職稱（`accounts.position`）判斷。
- 停用帳號與未註冊隊員一律不會收到。隊員主檔停用、帳號仍啟用者：`members` 會通知，`activeMemberAccounts()` 不含，由各模組依規則選用。
- 每位收件人各有自己的紀錄與已讀狀態；通知不會賦予任何資料權限，連結打開後仍由該功能驗權。
- 公告、座位、船次等通知不得早於業務本身的公布時間，收件範圍也不得超出該資料的可見範圍（例如幹部公告只通知幹部）。
- 沒有、也不要新增可任意群發的 API 或介面。

### 範例：練習意願

實作見 [training](../training/README.md) 的 `notifyTrainingOpened()` 與 `notifyTrainingDayChanges()`：整季開放只通知一次、`key` 帶操作前的版本、取消只通知填了參加或尚未確定的人。

## 排程通知

需要「時間到了才通知」的事件都接這裡，不要另建 Cron、Worker 或通知中心。開關只管理練習意願及活動／賽事報名的開放與截止提醒，不影響公告、活動發布等即時通知。排程只決定時間與收件人，寫入、去重、即時更新與推播仍由 `notify()` 處理，也不使用 LINE 主動推播。

**架構**：`wrangler.jsonc` 的 Cron Trigger 每 15 分鐘呼叫同一個 Worker 的 `scheduled()` → `runScheduledNotices()` → 各模組的來源函式 → `notify()`。

| 規則 | 說明 |
|---|---|
| 開關 | 後台「排程通知」，限超管，存 `site_settings` 的 `schedule.notifications`。`off`（預設）、`test` 只通知按下啟用的超管並寫出正式人數、`on` |
| 不補發歷史 | 只處理「切換到目前模式之後」才到期的事件 |
| 補償範圍 | 排程中斷時，只補最近 3 小時內到期、而且仍有效的事件 |
| 去重 | 固定的 `key`；補償期間每次都會掃到同一事件，靠 `(account_id, event_key)` 只寫入一次 |
| 截止提醒 | 截止前 24 小時一次（`reminderLeadHours`）；報名期間不足 24 小時就不提醒 |
| 單次上限 | 一次最多新增約 300 則，其餘下一次處理，避免超過免費方案的單次限制 |
| 執行摘要 | `schedule.last_run`：最近一次有新增通知的時間，每個事件的名稱、練習日期、類型、實際新增的站內通知人數（測試時另記正式預估人數）、不保存收件人名單及手機推播送達數；舊紀錄僅有類型和筆數，仍可顯示；空執行最多每小時寫一次。每次執行的紀錄在 Cloudflare 的 Cron 記錄 |

### 百人規模與免費方案

`npm run test:load` 以 150 人、每人 3 台裝置、同時到期的 3 個事件（450 人次）執行，推播為模擬：

| 項目 | 結果 | 免費方案上限 |
|---|---|---|
| 排程單次的 D1 查詢 | 9～10 次，不隨人數增加 | 每次 1,000 個 Cloudflare 服務子請求 |
| 排程直接呼叫的 Durable Object | 每個事件 1 次（由轉送物件送出） | 同上 |
| 轉送物件喚醒的帳號物件 | 每個事件等於收件人數，單次執行合計約 300 | 同上，各物件自己計算 |
| 每個帳號物件的推播 | 最多 10 台裝置 | 每次 50 個對外請求 |
| 分批 | 第一次 300 則、15 分鐘後 150 則，沒有重複 | — |

- 7-9 前由 Worker 逐一呼叫物件：本機 workerd 量測 300 人次約 30～37ms，超過免費方案每次 10ms CPU，可能只寫入通知而漏送部分推播。改為轉送後不再隨人數增加，本機約 10～13ms（含模擬器本身的開銷，空執行約 3.5ms）。
- **本機數字不等於正式環境**。啟用排程通知或第一次發布給全隊後，請到 Cloudflare 的 Worker Metrics 看 CPU 與 `exceededCpu`；若仍偶爾超過，先調低 `scheduleRecipientLimit`。
- 單一事件不拆批：收件人超過 300 時仍會一次處理完該事件。隊伍約 100 人，尚有餘裕。
- 每日用量：全隊 100 人、一天 10 則通知約 1,000 次 Durable Object 請求，遠低於每日 100,000 次。

### 接入新的來源

1. 在自己的模組寫一個函式，回傳**這次到期**的事件：

```js
// 示意：繳費截止提醒。催繳對象、天數與文字由財務決定，目前沒有接入。
async function feeScheduledNotices(db, window) {
  const { results } = await sql(db, 'SELECT …'); // 每次都讀最新資料，排除停用、取消與已截止的項目
  return results.filter(item => scheduleDue(reminderDue(item.closes_at), window)).map(item => ({
    due: reminderDue(item.closes_at),       // 到期時間（UTC ISO）
    members: item.unpaid_member_ids,        // 或 accounts，用法同 notify()
    type: 'fee.closing', title: '繳費即將截止', body: '「' + item.name + '」。', url: '/fees',
    summary: { name: item.name },         // 超管執行摘要，僅業務識別文字，不含收件人、內文
    key: 'fee.closing:' + item.id + ':' + taipeiToday(item.closes_at), // 固定識別，不可用目前時間
  }));
}
```

2. 加進 schedule.js 的 `scheduledNotices`，在 `scripts/source-manifest.json` 登記新檔。
3. 測試仿照 `tests/schedule.mjs`：未到期、到期、重複執行、改期、取消、收件人差異。

注意：

- 查詢數要固定，不要逐人或逐筆查詢；同一批事件合併成一則。
- 收件人只放現在仍需要處理的人；停用帳號與停用隊員要排除。
- 操作當下已立即通知的事，不要讓排程再發一次；幹部取消勾選「通知隊員」時也不可發送。練習與活動用 `auto_notify_from` 欄位記錄（`NULL` 不通知；有值時只通知之後到期的事件），可參考 `modules/training/scheduled.js`、`modules/activities/scheduled.js`。
- 單一來源拋出錯誤只影響自己，下一次會再試。

## 通知保留期限

全部通知保留 365 天到期刪除（阿水 2026/12/26），測試通知 7 天。清單在 retention.js 的 `notificationRetention`，已讀、未讀都一樣，刪除後無法復原。意見信箱同樣保留 365 天，同一支排程以 `feedback_date` 刪除。

| 通知 | 保留 | 判斷方式 |
|---|---|---|
| 使用者按「傳送測試通知」 | 7 天 | `type` 為 `push.test` |
| 後台「排程通知」的測試模式 | 7 天 | `event_key` 以 `schedule.test:` 開頭 |
| 其餘全部通知 | 365 天 | 全部 |
| 意見信箱 | 365 天 | `feedback_date` |

- 沿用每 15 分鐘的 Cron，只在台灣時間 04:00 那一次執行，與排程通知是否啟用無關。
- 其他業務需要期限時，由負責人決定天數，在清單加一筆並更新上表，例如 `{ days: 90, where: "type='dispatch.published'" }`。條件請用 `type` 或 `event_key`，不要用標題文字。

## 已接入

| type | 時機 | 位置 |
|---|---|---|
| `race.enrolled` | 幹部或站主 MCP 將隊員加入賽事名單 | modules/races/server.js |
| `practice.*` | 練習意願開放、重新開放、截止異動、取消、恢復、地點異動；一次操作合併一則 | modules/training/server.js |
| `activity.*` | 活動發布、異動、取消、恢復，幹部代為報名或取消 | modules/activities/ |
| `practice.opening`、`practice.closing` | 排程：到達預設開放時間；截止前 24 小時提醒未填寫與尚未確定者。同一時間開放、同一天截止的日期各合併一則 | modules/training/scheduled.js |
| `activity.opening`、`activity.closing` | 排程：到達報名開放時間；截止前 24 小時提醒未回覆者。賽事與活動共用，只發一次 | modules/activities/scheduled.js |
| `dispatch.published`、`dispatch.changed` | 船次公布、異動或取消公布，只通知該船已對應的隊員 | modules/dispatch/published.js |
| `notice.published` | 新增或編輯公告時勾選發送，通知看得到該公告的人 | modules/notices/server.js |
| `feedback.received` | 收到新意見，只通知負責意見信箱的人，不含內容與姓名 | modules/feedback/server.js |
| `member.registered` | 有人註冊完成，只通知超級管理員；點通知直接打開那個帳號加權限（阿水 12/28） | auth/registration.js |
| `message.new` | Ginder 配對成立；站內本人顯示配對成功並連至清單，其他通道維持中性，見 [match](../match/README.md) | modules/match/server.js |
| `fee.registered` | 繳費由未登記變成已登記（本人或財務）；更換證明、財務更正不通知 | modules/fees/server.js |
| `push.test` | 使用者在通知面板按「傳送測試通知」，只通知本人 | modules/notifications/push-test.js |

待各模組接入（觸發條件由負責人決定）：

| 模組 | 預計事件 |
|---|---|
| 出席 | 出席紀錄及相關提醒 |
| 賽事 | 缺件、比賽異動（加入名單已完成） |
| 財務 | 入帳確認、適當催繳（繳費登記已完成；依時間觸發的接[排程通知](#排程通知)） |
| 行政 | 幹部事項（公告已完成） |

## API（須登入，收件人一律取自 session）

- `GET /api/notifications/count`：`{ signed_in, unread, realtime }`；未登入回 200 與 `signed_in: false`。
- `GET /api/notifications?before=<id>`：由新到舊每頁 20 筆，`next` 為下一頁的 `before`。面板每次打開先列 10 則（`previewCount`），按「顯示更多」展開這 20 筆，再往前才載入下一頁；按鈕上的未讀數含尚未載入的，與看得到的未讀相加等於鈴鐺數字。「全部已讀」在標題右側，有未讀才顯示，範圍包含沒列出的。
- `POST /api/notifications/read`：`{ id }` 單筆，或 `{ through }` 將該筆以前全部標為已讀。
- `GET /api/push`、`POST /api/push/subscribe`、`check`、`unsubscribe`：這台裝置的推播訂閱，只處理本人的裝置。GET 另回本人 `account_id`，用於瀏覽器內的提醒偏好隔離。
- `POST /api/push/test`：傳測試通知給自己，內容固定為 `{}`；回 202 `{ ok, delay }`、409 沒有啟用推播的裝置、429 一分鐘內已測試過。

## 背景推播

- **開關是面板標題列最右邊的鈴鐺**（阿水，2026/12/28）：灰底加斜線是關著，藍底白色振鈴是開著，按一下切換；不論有沒有「全部已讀」，位置都固定。切換成功時在畫面中央顯示「已開啟通知／已關閉通知」，約 2 秒消失（client.js 的 `showPushChange()`）。
- 鈴鐺只在能開的時候出現；不支援、LINE 內開啟、權限被封鎖或讀不到狀態時不放，由清單下方說明怎麼處理。
- 進度、失敗與等不到權限的指引寫在鈴鐺正下方（`notice()`）；「傳送測試通知」與「全部停用」仍在清單下方，結果也寫在那裡（`view()`）。
- 用瀏覽器直接開啟時，按下鈴鐺會同時顯示「通知可能露出含隊名的網址」。這句原本就在按鈕旁邊，移動按鈕時不要漏掉。
- **只寫是哪一類**（阿水，2026/12/24）：標題「Punch 通知：您有新消息」（Android 同一行仍會露出一小段網址，標題加長也擠不掉，2026/12/24 實測），內文例如「練習意願快截止了，記得填。」「繳費紀錄有更新，點開看看。」，五種語言在 `i18n/notifications.json` 的 `push_*`，由 push-texts.js 帶入 `/sw.js`。推播本身仍沒有內容，推播服務什麼都收不到；手機收到後由 service-worker.js 以登入身分讀 `/api/notifications`，只取最新一則的 `type`。已登出、連不到或超過 3 秒就顯示共用的「有一則新通知，點開看看。」，不會漏。
- 點推播會打開通知清單；`service-worker.js` 的 `targets` 可讓某一類直接開固定頁面，目前只有意見信箱（`/central?admin=feedback`）。
- 文字不得有隊名、姓名、金額、活動名稱或船名。新增事件時，`type` 的前半不在 `pushTexts().kinds` 就會用共用那句。
- 首頁推播提醒（2027/01/01）：這台裝置可啟用且確認未啟用才顯示，非彈窗。「不再提醒」以瀏覽器 localStorage 按帳號記住；手動成功啟用後清除拒絕偏好，登出仍解除推播訂閱，下一次登入提醒重新開啟。手動停用當頁不再跳出提醒。權限被封鎖、不支援、未設定或狀態讀取失敗時不顯示。
- 訂閱預設關閉；使用者按下通知面板右上角的鈴鐺或首頁「開啟通知」才要求權限並安裝 Service Worker。每帳號最多 10 台，可停用單一或全部裝置。
- **瀏覽器可能完全不回覆**：已安裝的 App 有時不跳權限詢問，`requestPermission()` 也不結束（2026/12/23，Samsung Internet）。push-client.js 的每一步都有期限：權限 8 秒後顯示指引並可再試，其餘 20 秒後顯示失敗代碼。新增步驟時請包在 `limited()` 內，不要直接等待。
- 啟用流程的狀態由 push-client.js 的 `view()` 顯示；進行中時 `load()` 與 `sync()` 不動作，避免把剛建立、還沒存到伺服器的訂閱取消。
- 失敗代碼：`service-worker-timeout`、`service-worker-ready-timeout`、`subscription-timeout`、`subscribe-timeout`、`server-timeout`，或瀏覽器的錯誤名稱（例如 `AbortError` 表示連不上推播服務）。
- 登出即移除該裝置；同一瀏覽器換帳號登入時，舊帳號的訂閱會移除，新帳號須自己啟用。登入逾時不影響推播。
- 帳號停用、改密碼、權限移除後立即停止推播；同一人在該裝置重新登入即恢復。推播服務回覆 404／410 時自動刪除該筆。
- 只接受 Chrome／Edge／Firefox／Safari 的推播服務網址，避免伺服器被指使連線到任意網址。不自動重試；裝置離線時只保留最新一則，最多一天。
- 由各帳號的 Durable Object 傳送，人數多時再由轉送物件逐一喚醒，因此全隊通知不會撞到單次請求的 CPU 與對外連線上限。
- Service Worker 沒有 `fetch` 事件、不使用 Cache，不會快取頁面、程式或私人資料。日後不要加入離線快取。

### 測試通知

通知面板的「傳送測試通知」，讓使用者自己確認手機收不收得到，也用於實機驗收。所有登入帳號都能用，不限幹部，也不需要連結隊員主檔；這台裝置已啟用推播時才會顯示。

- **收件人只取自 session**：請求帶任何欄位（例如 `account_id`）一律回 400。會送到本人所有已啟用的裝置。
- **延遲約 10 秒**，讓使用者有時間關閉 App、鎖定螢幕。由該帳號的 `AccountRealtime` 物件設定一次 alarm，等待時照常休眠，關閉 App 也會送出；不使用 Cron 或計時器。
- **每帳號每分鐘一次**：由同一個物件判斷，換裝置、重新登入或同時連按都算同一次。
- 送出時走一般的 `notify()`：留下站內通知、更新已開啟的頁面並推播；鎖定畫面顯示「測試成功，這台裝置收得到通知。」。等待期間登出、停用帳號或關閉推播就不送。
- 物件儲存空間只暫存帳號 id、時間與是否已送，滿一分鐘由第二次 alarm 刪除。
- 用量：每次測試約 1 次請求、2 次 alarm 與少量讀寫，加上一則通知，都在免費方案內。

收到站內通知但手機沒有跳出，問題在手機端（通知設定、省電或瀏覽器限制）；兩者都沒有，看 Worker 紀錄的 `Push rejected`、`Push failed`。

### PWA

`/manifest.webmanifest`（shared/page-shell.js）：名稱「Punch」（阿水，2026/12/24；原為「隊務」）、隊徽拳頭的單色輪廓（web/app/，沒有彩虹與隊名），由 `/home` 開啟。換圖時把網址的 `?v=` 加一；Android 的 App 圖示由 Chrome 自行更新，可能要一天以上，iPhone 要刪除後重新加入主畫面。網站內的品牌不受影響。Samsung Internet（Galaxy S23 Ultra）安裝已於 2026/12/22 由阿水實機確認；**Android 建議用 Chrome 安裝**：2026/12/23 在同一支 Galaxy S23 Ultra 上，Samsung Internet 安裝的 App 即使在手機設定允許通知，仍無法啟用推播；Chrome 安裝的可以啟用並實際收到。還沒在真機確認過的項目見[實機驗收單](../../docs/phone-check.md)。iPhone／iPad 需 iOS 16.4 以上，並從主畫面圖示開啟才能啟用推播。

**無法完全隱藏網站身分**：未安裝成主畫面 App 而直接在瀏覽器啟用時，系統可能在通知上顯示網址 `rainbow-punch…workers.dev`；手機的通知設定、瀏覽器紀錄與多工畫面也可能看得到網址或網站畫面。要徹底避免，需改用不含隊名的網域。

### 金鑰

Secret `VAPID_PRIVATE_KEY`：P-256 私鑰的 JWK（JSON），公鑰由它導出，不需另外設定。未設定時推播停用，其他功能照常。

- 不得寫入 GitHub、文件或紀錄。Cloudflare 無法讀回，也不需要備份：遺失就重新產生一把。
- 更換後舊訂閱全部失效：請同時清空 `push_subscriptions`，使用者需重新啟用。

## 語言（7-11）

`notify()` 存入的標題與內文固定是繁體中文，不回頭翻譯。介面為其他語言時，client.js 依 `type` 另外顯示事件名稱；新增通知類型時，在 `kinds` 與 `i18n/notifications.json` 各補一筆。推播只顯示中性文字，不受語言影響。
