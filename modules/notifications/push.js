// Web Push：網站關閉時，由瀏覽器廠商的推播服務喚醒裝置。
// 推播不帶任何內容（沒有 payload），手機收到後由 service-worker.js 向本站問是哪一類，只顯示中性的分類文字，因此隊名、事件與個資都不會離開本站。
// 需要 Secret VAPID_PRIVATE_KEY（P-256 私鑰的 JWK，公鑰由此導出）；未設定時推播停用，其他功能照常。
const pushDeviceLimit = 10;
const pushTimeout = 5000;
// 只接受已知瀏覽器推播服務，避免伺服器被指使去連任意網址。
const pushHosts = /^(?:(?:fcm|android)\.googleapis\.com|jmt17\.google\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:notify\.windows|push\.apple)\.com)$/;

const base64Url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64Url = value => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));

// 同一執行個體內重複使用金鑰與授權，避免每則推播都重新簽章。
let vapidCache = null;
async function vapid(env) {
  if (!env.VAPID_PRIVATE_KEY) return null;
  if (vapidCache?.secret !== env.VAPID_PRIVATE_KEY) {
    const { kty, crv, x, y, d } = JSON.parse(env.VAPID_PRIVATE_KEY);
    const key = await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    vapidCache = { secret: env.VAPID_PRIVATE_KEY, key, publicKey: base64Url(new Uint8Array([4, ...fromBase64Url(x), ...fromBase64Url(y)])), tokens: new Map() };
  }
  return vapidCache;
}

async function vapidHeader(keys, audience) {
  const now = Math.floor(Date.now() / 1000);
  let token = keys.tokens.get(audience);
  if (!token || token.expires < now + 3600) {
    const expires = now + 12 * 3600;
    const input = [{ typ: 'JWT', alg: 'ES256' }, { aud: audience, exp: expires, sub: publicSiteOrigin }].map(part => base64Url(encoder.encode(JSON.stringify(part)))).join('.');
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.key, encoder.encode(input));
    token = { expires, value: input + '.' + base64Url(signature) };
    keys.tokens.set(audience, token);
  }
  return 'vapid t=' + token.value + ', k=' + keys.publicKey;
}

// 目前真的送得到的裝置：帳號啟用，且訂閱屬於現行登入世代。
const pushDevicesFrom = ' FROM push_subscriptions p JOIN accounts a ON a.id=p.account_id WHERE p.account_id=? AND a.active=1 AND a.must_change=0 AND a.auth_version=p.auth_version';
const pushDeviceCount = async (db, accountId) => (await sql(db, 'SELECT count(*) AS n' + pushDevicesFrom, accountId).first()).n;

// 送給一個帳號目前有效的所有裝置。由該帳號的 Durable Object 呼叫，每個帳號各自計算請求與 CPU 上限。
async function pushToAccount(env, accountId) {
  const keys = await vapid(env);
  if (!keys) return;
  const { results } = await sql(env.DB, 'SELECT p.id,p.endpoint' + pushDevicesFrom + ' ORDER BY p.id DESC LIMIT ?', accountId, pushDeviceLimit).all();
  await Promise.all(results.map(async ({ id, endpoint }) => {
    const { origin, host } = new URL(endpoint);
    try {
      const response = await fetch(endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(pushTimeout),
        // Topic：裝置離線時只保留最新一則，恢復連線後不會連續跳出。
        headers: { Authorization: await vapidHeader(keys, origin), TTL: '86400', Urgency: 'normal', Topic: 'notice' } });
      if ([404, 410].includes(response.status)) await sql(env.DB, 'DELETE FROM push_subscriptions WHERE id=?', id).run();
      else if (!response.ok) console.error('Push rejected', host, response.status);
    } catch (error) { console.error('Push failed', host, error?.name); }
  }));
}

function pushEndpoint(value) {
  let url = null;
  try { url = new URL(value); } catch { /* 格式錯誤 */ }
  requireValue(typeof value === 'string' && value.length <= 2048 && url?.protocol === 'https:' && !url.port && !url.username && !url.password && pushHosts.test(url.hostname), 400, msg('notifications.unsupported_push_service'));
  return url.href;
}

async function pushKeys(keys) {
  const valid = /^[A-Za-z0-9_-]{87}$/.test(keys?.p256dh) && /^[A-Za-z0-9_-]{22}$/.test(keys?.auth) &&
    await crypto.subtle.importKey('raw', fromBase64Url(keys.p256dh), { name: 'ECDH', namedCurve: 'P-256' }, false, []).then(() => true, () => false);
  requireValue(valid, 400, msg('notifications.invalid_push_subscription'));
  return keys;
}

// 登出時移除這次登入所在裝置的訂閱；失敗不擋登出。
async function pushRemoveSession(db, account) {
  try { await sql(db, 'DELETE FROM push_subscriptions WHERE account_id=? AND session_hash=?', account.id, account.token_hash).run(); }
  catch (error) { console.error('Push cleanup failed', error?.name); }
}

// /api/push：帳號一律取自 session，不回傳任何 endpoint 或金鑰。
async function pushApi(request, env, path, method, account) {
  const db = env.DB;
  const devices = async () => (await sql(db, 'SELECT count(*) AS n FROM push_subscriptions WHERE account_id=? AND auth_version=?', account.id, account.auth_version).first()).n;
  if (path === '/api/push') {
    requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
    return json({ key: (await vapid(env))?.publicKey ?? null, devices: await devices(), account_id: account.id });
  }
  const action = path.slice('/api/push/'.length);
  requireValue(['subscribe', 'check', 'unsubscribe', 'test'].includes(action), 404, msg('common.feature_wasnt_found'));
  requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request);
  const allowed = { subscribe: ['endpoint', 'keys'], check: ['endpoint'], unsubscribe: ['endpoint', 'all'], test: [] }[action];
  requireValue(Object.keys(body).every(key => allowed.includes(key)), 400, msg('notifications.push_data_includes_fields_dont_apply'));
  if (action === 'test') return pushTest(env, account);
  if (action === 'unsubscribe') {
    if (body.all === true) await sql(db, 'DELETE FROM push_subscriptions WHERE account_id=?', account.id).run();
    else await sql(db, 'DELETE FROM push_subscriptions WHERE account_id=? AND endpoint=?', account.id, pushEndpoint(body.endpoint)).run();
    return json({ ok: true, devices: await devices() });
  }
  const endpoint = pushEndpoint(body.endpoint);
  const now = timestamp();
  if (action === 'check') {
    // 這台裝置目前的瀏覽器訂閱：屬於別的帳號就移除（換人登入），屬於本人就更新為這次登入。
    const [, updated] = await db.batch([
      sql(db, 'DELETE FROM push_subscriptions WHERE endpoint=? AND account_id<>?', endpoint, account.id),
      sql(db, 'UPDATE push_subscriptions SET auth_version=?,session_hash=?,updated_at=? WHERE endpoint=? AND account_id=?', account.auth_version, account.token_hash, now, endpoint, account.id),
    ]);
    return json({ enabled: updated.meta.changes === 1 });
  }
  requireValue(await vapid(env), 503, msg('notifications.background_push_isnt_set_up_yet'));
  await rateLimit(db, [['push:' + account.id, 30]]);
  const { p256dh, auth } = await pushKeys(body.keys);
  // endpoint 已屬其他帳號時，金鑰相同才視為同一個瀏覽器換人使用。
  const [saved] = await db.batch([
    sql(db, 'INSERT INTO push_subscriptions (account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?) ' +
      'ON CONFLICT(endpoint) DO UPDATE SET account_id=excluded.account_id,auth_version=excluded.auth_version,session_hash=excluded.session_hash,updated_at=excluded.updated_at ' +
      'WHERE push_subscriptions.p256dh=excluded.p256dh AND push_subscriptions.auth=excluded.auth',
      account.id, endpoint, p256dh, auth, account.auth_version, account.token_hash, now, now),
    // 每個帳號最多 10 台，超過時移除最久沒使用的。
    sql(db, 'DELETE FROM push_subscriptions WHERE account_id=? AND id NOT IN (SELECT id FROM push_subscriptions WHERE account_id=? ORDER BY updated_at DESC,id DESC LIMIT ?)', account.id, account.id, pushDeviceLimit),
  ]);
  requireValue(saved.meta.changes === 1, 409, msg('notifications.push_subscription_already_in_use_enable'));
  return json({ ok: true, devices: await devices() }, 201);
}
