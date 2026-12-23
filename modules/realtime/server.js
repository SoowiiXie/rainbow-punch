// 共用即時事件：每個帳號一個 Durable Object，保管該帳號所有分頁與裝置的 WebSocket。
// 只傳「有東西更新了」的信號，內容一律由前端向已驗權的 API 取得。
// 綁定 REALTIME 不存在或服務異常時，只是少了即時更新，其他功能照常。
const realtimePath = '/ws';
const realtimeSocketLimit = 10;
const realtimeClosed = { revoked: 4401, replaced: 4429 };

const realtimeStub = (env, accountId) => env.REALTIME.get(env.REALTIME.idFromName(accountId));

// 不讓回應等待的附帶工作；失敗只記錄。沒有 waitUntil 時（測試）由呼叫端 await。
function background(env, promise) {
  const task = promise.catch(error => { console.error('Background task failed', error?.name, error?.message); });
  if (!env.waitUntil) return task;
  env.waitUntil(task);
}

// GET /ws：驗證網站 session 後交給該帳號的物件。接收身分只取自 session，網址與訊息都不能指定。
async function realtimeConnect(request, env, url) {
  requireValue(request.headers.get('Upgrade')?.toLowerCase() === 'websocket', 426, msg('realtime.websocket_connection_required'));
  // WebSocket 不受 CORS 保護，瀏覽器一定會帶 Origin，缺少或不同站都拒絕。
  let originHost = null;
  try { originHost = new URL(request.headers.get('Origin')).host; } catch { /* 視為不同站 */ }
  requireValue(originHost === url.host, 403, msg('realtime.connect_from_website'));
  const account = await getSession(env.DB, request);
  requireValue(account, 401, msg('common.log_in_first'));
  requireValue(!account.must_change, 403, msg('common.change_initial_password_first'));
  requireValue(env.REALTIME, 503, msg('realtime.live_updates_arent_available_right_now'));
  return realtimeStub(env, account.id).fetch('https://realtime.internal/connect', { headers: { Upgrade: 'websocket', 'X-RP-Session': account.token_hash } });
}

// 各模組共用：通知這些帳號的已連線頁面「某類資料更新了」。
// type 如 'notifications.changed'；ref 選填，只放業務資料的識別碼，不放內容。
// push 只供 notify() 使用：同時推播到該帳號已啟用的裝置。
async function realtimePublish(env, accountIds, type, { ref, push = false } = {}) {
  if (!/^[a-z]+(?:[._][a-z]+)+$/.test(type) || (ref !== undefined && !/^[\w:-]{1,100}$/.test(ref))) throw new TypeError('Invalid realtime event');
  // 沒有 Durable Object 時少了即時更新，推播改由 Worker 直接送；免費方案每次最多 50 個對外請求，故限制人數。
  if (!env.REALTIME) { if (push) for (const id of accountIds.slice(0, 4)) await pushToAccount(env, id); return; }
  await realtimeSend(env, accountIds, JSON.stringify({ type, ...(ref === undefined ? {} : { ref }) }), push);
}

// 登出、改密碼、停用或權限變更後，關閉已失效的連線。漏接也不會洩漏：每次送出事件前都會重新驗證。
async function realtimeRecheck(env, accountId) {
  if (env.REALTIME) await realtimeSend(env, [accountId], '');
}

// 免費方案的 Worker 每次只有 10ms CPU，逐一呼叫上百個物件會超過而漏送；人數多時只呼叫一次轉送物件，
// 由它逐一送出（Durable Object 每次請求有 30 秒 CPU）。轉送物件不屬於任何帳號，也不保存資料。
const realtimeDirectLimit = 20;
async function realtimeSend(env, accountIds, message, push = false, direct = false) {
  const ids = [...new Set(accountIds)];
  const headers = push ? { 'X-RP-Push': '1' } : {};
  const requests = direct || ids.length <= realtimeDirectLimit
    ? ids.map(id => realtimeStub(env, id).fetch('https://realtime.internal/publish', { method: 'POST', headers: { 'X-RP-Account': id, ...headers }, body: message }))
    : [realtimeStub(env, 'relay').fetch('https://realtime.internal/relay', { method: 'POST', headers, body: JSON.stringify({ accounts: ids, message }) })];
  const results = await Promise.allSettled(requests);
  const failed = results.filter(result => result.status === 'rejected' || !result.value.ok).length;
  if (failed) console.error('Realtime publish failed', failed);
}

// Durable Object。只使用 Hibernation API：閒置時可移出記憶體，連線仍保留，因此不可放計時器或常駐狀態。
// 帳號與 session 存在各連線的 attachment；物件儲存空間只在測試通知期間暫存一筆（見 modules/notifications/push-test.js）。
class AccountRealtime {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    // 前端回到畫面時用來確認連線，由平台直接回覆，不喚醒物件。
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  // 只能經由 Worker 內的綁定呼叫，外部無法直接連到這裡。
  async fetch(request) {
    const account = request.headers.get('X-RP-Account');
    const { pathname } = new URL(request.url);
    if (pathname === '/relay') {
      const { accounts, message } = await request.json();
      await realtimeSend(this.env, accounts, message, request.headers.has('X-RP-Push'), true);
      return new Response(null, { status: 204 });
    }
    if (pathname === '/publish') {
      // 兩種送達方式互不影響；推播是這次請求內的一次性連線，完成後物件照常休眠。
      const results = await Promise.allSettled([this.deliver(account, await request.text()),
        ...(request.headers.has('X-RP-Push') ? [pushToAccount(this.env, account)] : [])]);
      for (const { reason } of results) if (reason) console.error('Realtime delivery failed', reason.name, reason.message);
      return new Response(null, { status: 204 });
    }
    if (pathname === '/push-test') return pushTestRequest(this.state.storage, account);
    const sockets = this.state.getWebSockets();
    if (sockets.length >= realtimeSocketLimit) {
      sockets.sort((a, b) => (a.deserializeAttachment()?.at ?? 0) - (b.deserializeAttachment()?.at ?? 0));
      for (const socket of sockets.slice(0, sockets.length - realtimeSocketLimit + 1)) this.close(socket, realtimeClosed.replaced);
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.state.acceptWebSocket(server);
    server.serializeAttachment({ session: request.headers.get('X-RP-Session'), at: Date.now() });
    return new Response(null, { status: 101, webSocket: client });
  }

  // 平台在設定的時間喚醒物件，等待期間照常休眠。目前只有測試通知使用；一個物件同時只有一個 alarm，另有用途時須先合併。
  async alarm() { await pushTestAlarm(this.state.storage, this.env); }

  // 送出前重新確認每條連線的 session；帳號停用、登出、改密碼、權限變更或逾時者一律關閉，不會收到事件。
  async deliver(account, message) {
    const sockets = this.state.getWebSockets();
    if (!sockets.length) return;
    const { results } = await sql(this.env.DB, 'SELECT s.token_hash FROM sessions s JOIN accounts a ON a.id=s.account_id ' +
      'WHERE a.id=? AND a.active=1 AND a.must_change=0 AND a.auth_version=s.auth_version AND s.expires_at>?', account, Date.now()).all();
    const valid = new Set(results.map(row => row.token_hash));
    for (const socket of sockets) {
      const live = valid.has(socket.deserializeAttachment()?.session);
      // 瀏覽器要等底層連線拆除才會收到 close 事件，所以先告知登入已失效（不含任何資料）。
      const text = live ? message : JSON.stringify({ type: 'realtime.revoked' });
      if (text) try { socket.send(text); } catch { /* 已中斷，前端重連後會補查 */ }
      if (!live) this.close(socket, realtimeClosed.revoked);
    }
  }

  close(socket, code) {
    try { socket.close(code); } catch { /* 已關閉 */ }
  }

  // 這是單向通道：不接受任何來自前端的操作。
  webSocketMessage(socket) { this.close(socket, 1008); }
  webSocketClose(socket) { this.close(socket, 1000); }
  webSocketError() {}
}
export { AccountRealtime };
