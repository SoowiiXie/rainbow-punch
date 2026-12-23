# 即時事件（WebSocket）

只在網站開著時有用。網站關閉後的提醒是 Web Push，歷史紀錄是站內通知，兩者都在 [notifications](../notifications/README.md)；LINE Bot 不主動推播。

全站共用一條 `/ws`，各模組不要另建 WebSocket。只傳「某類資料更新了」的信號，資料一律由前端再向已驗權的 API 取得。

- server.js：`/ws` 驗證、`realtimePublish()`、`realtimeRecheck()` 與 Durable Object `AccountRealtime`。client.js：連線、重連與事件分派。
- 收件帳號超過 20 個時（`realtimeDirectLimit`），Worker 只呼叫一次名為 `relay` 的轉送物件，由它逐一送出，避免超過免費方案每次 10ms 的 CPU。
- 綁定 `REALTIME` 在 wrangler.jsonc。沒有綁定或服務異常時，網站與通知照常以 HTTP 運作。
- 測試 npm run test:notifications（假 Durable Object）；改動連線行為時，另用 `npx wrangler dev` 在本機確認。

## 架構

1. 瀏覽器連 `wss://<本站>/ws`，Worker 檢查 Origin 與登入 session，未登入 401、未改初始密碼 403。
2. 每個帳號對應一個 Durable Object（以 `accounts.id` 命名），同帳號的分頁與裝置都連到同一個。最多 10 條，超過時關閉最舊的。
3. 使用 WebSocket Hibernation API：閒置時物件移出記憶體，連線保留。不要在 `AccountRealtime` 加入計時器、常駐狀態或長時間的對外連線，會使它無法休眠而持續計費。背景推播是單次請求內的短連線（逾時 5 秒），送完即可休眠；未啟用推播的帳號不會對外連線。需要延遲時用 alarm，等待期間不計費；目前只有[測試通知](../notifications/README.md#測試通知)使用，一個物件同時只有一個 alarm，另有用途時須先合併。
4. 每次送出事件前，都重新查詢各連線的 session；登出、逾時、改密碼、停用或權限變更的連線會被關閉，不會收到事件。登出、改密碼與後台修改帳號時另外立即檢查一次。
5. 單向通道：前端除了確認連線用的 `ping`（平台自動回 `pong`，不喚醒物件）之外，送任何訊息都會被關閉。

前端沒有定時心跳或輪詢：斷線後約 2 秒起加倍退避，最長 5 分鐘；分頁在背景時不重連，回到畫面或恢復網路時才檢查。

## 接入其他功能

伺服器：業務寫入成功後送出信號。若要留下歷史，改用 [notify()](../notifications/README.md)，它已包含即時更新與背景推播。

```js
await background(env, realtimePublish(env, accountIds, 'dispatch.changed', { ref: practiceId })); // ref 選填，只放識別碼
```

前端：任何頁面監聽同一個事件，收到後重新讀取自己的 API。

```js
document.addEventListener('rp:realtime', ({ detail }) => {
  if (detail.type === 'dispatch.changed' || detail.type === 'realtime.open') reload();
});
```

`realtime.open` 代表剛連上或重新連上，斷線期間的事件不會補送，所以要在這時重新讀取。

登入狀態在頁面內改變時（不換頁的登入、登出），發出 `document.dispatchEvent(new Event('rp:session'))`，共用元件會重新確認；`modules/members/client.js` 與 `shared/admin-core.js` 的 `api()` 已處理。

## 資源與限制

以 [Durable Objects 免費方案](https://developers.cloudflare.com/durable-objects/platform/pricing/)（2026/12 查詢）為準：每日 100,000 次請求、13,000 GB-s，只能用 SQLite 型物件（目前採用）。

- 每次開頁建立連線算 1 次請求，每則通知對每位收件帳號算 1 次（超過 20 人另加 1 次轉送）；送往瀏覽器的訊息不計費，休眠中不計時間。
- 已啟用推播者，每則通知另對每台裝置送出 1 個對外請求，由該帳號的物件執行，計入同一次請求的時間。
- 估算：100 人每天各開 30 頁約 3,000 次連線，加上通知仍約為額度的數個百分點。
- 每次開頁另有 1 次 `/api/notifications/count`，登入者再加 1 次連上後的補查，計入 Workers 每日 100,000 次請求。
- 超過額度時即時更新會失敗，通知仍可由 HTTP 讀取。物件儲存空間只在測試通知期間暫存一筆，一分鐘內刪除。

## 部署

- wrangler.jsonc 以 `exports` 宣告 SQLite 型物件，與舊的 `migrations` 寫法不能並用，也不能改回去。
- 不要刪除或改名 `AccountRealtime`；確定停用時依[官方流程](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)處理。
- **不能在 Cloudflare 後台回復到加入此物件之前的版本**；要退回功能請用 git revert 重新部署，並保留物件宣告。
- `wrangler versions upload`（分支預覽）不支援這種宣告；目前只有 `main` 會建置，不受影響。
