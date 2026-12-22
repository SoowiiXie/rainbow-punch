# 站內通知

記錄曾經發生的業務事件，有歷史與已讀狀態。「待辦提醒」（未繳款、缺件）是另一件事，由 [home](../home/README.md) 的 `selfReminders()` 即時計算，不要轉存成通知。

- server.js：共用函式 `notify()`、通知 API。client.js：共用頁首的鈴鐺與清單（與 realtime 前端合併輸出 /notifications.js，全站載入）。
- 資料表 `notifications`（0031）：以帳號為接收對象；`(account_id, event_key)` 唯一，同一事件不重複通知。
- 測試 npm run test:notifications。

## 新增通知事件

在業務資料**確定寫入成功之後**呼叫，一行即可；會存進歷史、更新未讀數並即時推到已開啟的頁面：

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

## 已接入

| type | 時機 | 位置 |
|---|---|---|
| `race.enrolled` | 幹部或站主 MCP 將隊員加入賽事名單 | modules/races/server.js |
| `fee.registered` | 繳費由未登記變成已登記（本人或財務）；更換證明、財務更正不通知 | modules/fees/server.js |

待各模組開發時接入：公告發布、練習意願開放、個人座位、完整船次與異動、出席狀況。

## API（須登入，收件人一律取自 session）

- `GET /api/notifications/count`：`{ signed_in, unread, realtime }`；未登入回 200 與 `signed_in: false`。
- `GET /api/notifications?before=<id>`：由新到舊每頁 20 筆，`next` 為下一頁的 `before`。
- `POST /api/notifications/read`：`{ id }` 單筆，或 `{ through }` 將該筆以前全部標為已讀。
