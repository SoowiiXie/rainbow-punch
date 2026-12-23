// 測試通知：讓使用者自己確認這台手機收不收得到背景推播。收件人只會是按下按鈕的登入帳號。
// 由該帳號的 Durable Object 以 alarm 延遲送出，因此關閉 App 也會送達，不需要 Cron，也不占用等待時間。
// 儲存空間只有 { account, at, sent } 一筆，滿一分鐘就刪除；物件逐一處理請求，同時按多次也只會成立一次。
const pushTestDelay = 10 * 1000;
const pushTestInterval = 60 * 1000;
const pushTestKey = 'push-test';

// POST /api/push/test：帳號取自 session，不接受任何欄位。
async function pushTest(env, account) {
  requireValue(await vapid(env) && env.REALTIME, 503, msg('notifications.background_push_isnt_set_up_yet'));
  requireValue(await pushDeviceCount(env.DB, account.id), 409, msg('notifications.push_test_needs_enabled_device'));
  const response = await realtimeStub(env, account.id).fetch('https://realtime.internal/push-test', { method: 'POST', headers: { 'X-RP-Account': account.id } });
  const { wait } = await response.json();
  requireValue(!wait, 429, msg('notifications.push_test_wait_seconds', { seconds: wait }));
  return json({ ok: true, delay: pushTestDelay / 1000 }, 202);
}

// 以下在 Durable Object 內執行。
async function pushTestRequest(storage, account) {
  const now = Date.now();
  const last = await storage.get(pushTestKey);
  const wait = last ? Math.ceil((last.at + pushTestInterval - now) / 1000) : 0;
  if (wait > 0) return Response.json({ wait });
  await Promise.all([storage.put(pushTestKey, { account, at: now, sent: false }), storage.setAlarm(now + pushTestDelay)]);
  return Response.json({ wait: 0 });
}

async function pushTestAlarm(storage, env) {
  const item = await storage.get(pushTestKey);
  if (!item) return;
  if (item.sent) { await storage.delete(pushTestKey); return; }
  // 先記為已送再送：發生錯誤時寧可少一則，不重複打擾。
  await Promise.all([storage.put(pushTestKey, { ...item, sent: true }), storage.setAlarm(item.at + pushTestInterval)]);
  // 等待期間登出、停用帳號或關閉推播的，不再送出。
  if (!await pushDeviceCount(env.DB, item.account)) return;
  await notify(env, { accounts: [item.account], type: 'push.test', title: '測試通知',
    body: '這是你自己傳送的測試。手機沒有跳出「隊務通知」時，請檢查手機的通知設定。', key: 'push.test:' + item.at });
}
