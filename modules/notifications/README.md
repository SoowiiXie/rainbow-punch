# 通知中心與背景推播

2.0 共用基礎設施。各業務模組只負責三件事：**事件何時成立、通知誰、文字與連結和去重識別**；紀錄、未讀、即時更新、背景推播、訂閱與隱私都由這裡處理。

| 機制 | 用途 | 費用 | 由誰處理 |
|---|---|---|---|
| 站內通知 | 歷史紀錄與已讀狀態，唯一的正式紀錄 | 免費（D1） | `notify()` |
| WebSocket | 網站開著時即時更新 | 免費（[realtime](../realtime/README.md)） | `notify()` 自動 |
| Web Push 背景推播 | 網站關閉時，由系統提醒「有新通知」 | 免費（瀏覽器廠商的推播服務） | `notify()` 自動，使用者自行啟用 |
| LINE Bot 推播 | **未使用**。官方帳號主動推播會計入訊息額度、可能收費 | 可能收費 | 不做，Bot 只被動回覆 |

「待辦提醒」（未繳款、缺件）是另一件事，由 [home](../home/README.md) 的 `selfReminders()` 即時計算，不要轉存成通知。

- server.js：`notify()` 與通知 API；recipients.js：收件人輔助函式；push.js：推播訂閱與傳送。
- client.js：頁首鈴鐺；push-client.js：這台裝置的推播設定；service-worker.js：輸出 /sw.js。
- 資料表 `notifications`（0031）：以帳號為對象，`(account_id, event_key)` 唯一。`push_subscriptions`（0032）：一列為一台裝置的一個瀏覽器。
- 測試 npm run test:notifications、npm run test:push。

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

### 範例：日後的練習意願（第七階段，尚未實作）

```js
// 開放填寫：狀態由未開放變成開放的那一次才呼叫
await notify(env, { accounts: await activeMemberAccounts(env.DB), type: 'practice.signup_opened',
  title: '練習意願開放填寫', body: '「12/27 早上練習」。', url: '/home', key: 'practice.signup_opened:' + practiceId });

// 時間異動：key 帶入版本，每次異動各通知一次；只通知已填意願的人
await notify(env, { members: signedUpMemberIds, type: 'practice.rescheduled',
  title: '練習時間異動', body: '「12/27 早上練習」改為 08:00。', url: '/home', key: 'practice.rescheduled:' + practiceId + ':' + version });
```

新增練習頁面後，先把路徑加入 `shared/return-path.js`，才能當作 `url`。「即將截止」需要定時觸發，目前沒有排程，屆時由練習模組另行評估。

## 已接入

| type | 時機 | 位置 |
|---|---|---|
| `race.enrolled` | 幹部或站主 MCP 將隊員加入賽事名單 | modules/races/server.js |
| `fee.registered` | 繳費由未登記變成已登記（本人或財務）；更換證明、財務更正不通知 | modules/fees/server.js |

待各模組接入（觸發條件由負責人決定）：

| 模組 | 預計事件 |
|---|---|
| 練習 | 意願填寫開放、即將截止、時間異動、取消 |
| 排船 | 個人座位公布、完整船次公布、座位或船次異動 |
| 出席 | 出席紀錄及相關提醒 |
| 賽事 | 缺件、比賽異動（加入名單已完成） |
| 財務 | 入帳確認、適當催繳（繳費登記已完成） |
| 行政 | 重要公告、幹部事項 |
| 活動 | 報名開放、異動及取消 |

## API（須登入，收件人一律取自 session）

- `GET /api/notifications/count`：`{ signed_in, unread, realtime }`；未登入回 200 與 `signed_in: false`。
- `GET /api/notifications?before=<id>`：由新到舊每頁 20 筆，`next` 為下一頁的 `before`。
- `POST /api/notifications/read`：`{ id }` 單筆，或 `{ through }` 將該筆以前全部標為已讀。
- `GET /api/push`、`POST /api/push/subscribe`、`check`、`unsubscribe`：這台裝置的推播訂閱，只處理本人的裝置。

## 背景推播

- **內容固定**：標題「隊務通知」、內文「您有一則新通知，請登入查看。」寫死在 service-worker.js。推播本身沒有內容，隊名、事件與個資不會傳給推播服務，也不會出現在鎖定畫面。不要為了「方便」把標題或內文放進推播。
- 訂閱預設關閉；使用者在鈴鐺清單下方按「啟用這台裝置」才要求權限並安裝 Service Worker。每帳號最多 10 台，可停用單一或全部裝置。
- 登出即移除該裝置；同一瀏覽器換帳號登入時，舊帳號的訂閱會移除，新帳號須自己啟用。登入逾時不影響推播。
- 帳號停用、改密碼、權限移除後立即停止推播；同一人在該裝置重新登入即恢復。推播服務回覆 404／410 時自動刪除該筆。
- 只接受 Chrome／Edge／Firefox／Safari 的推播服務網址，避免伺服器被指使連線到任意網址。不自動重試；裝置離線時只保留最新一則，最多一天。
- 由各帳號的 Durable Object 傳送，因此全隊通知不會撞到單次請求的 CPU 與對外連線上限。
- Service Worker 沒有 `fetch` 事件、不使用 Cache，不會快取頁面、程式或私人資料。日後不要加入離線快取。

### PWA

`/manifest.webmanifest`（shared/page-shell.js）：名稱「隊務」、灰藍色清單圖示（web/app/），由 `/home` 開啟。網站內的品牌不受影響。Samsung Internet（Galaxy S23 Ultra）安裝已於 2026/12/22 由阿水實機確認；背景推播與其他裝置的驗收狀態見 [驗收清單](../../docs/v2-acceptance-checklist.md)。iPhone／iPad 需 iOS 16.4 以上，並從主畫面圖示開啟才能啟用推播。

**無法完全隱藏網站身分**：未安裝成主畫面 App 而直接在瀏覽器啟用時，系統可能在通知上顯示網址 `rainbow-punch…workers.dev`；手機的通知設定、瀏覽器紀錄與多工畫面也可能看得到網址或網站畫面。要徹底避免，需改用不含隊名的網域。

### 金鑰

Secret `VAPID_PRIVATE_KEY`：P-256 私鑰的 JWK（JSON），公鑰由它導出，不需另外設定。未設定時推播停用，其他功能照常。

- 不得寫入 GitHub、文件或紀錄。Cloudflare 無法讀回，也不需要備份：遺失就重新產生一把。
- 更換後舊訂閱全部失效：請同時清空 `push_subscriptions`，使用者需重新啟用。
