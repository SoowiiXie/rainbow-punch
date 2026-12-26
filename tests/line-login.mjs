import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const source = readFileSync(new URL('../dist/server/index.js', import.meta.url));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('../drizzle/', import.meta.url)).sort()) {
  db.exec(readFileSync(new URL('../drizzle/' + name, import.meta.url), 'utf8'));
}
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args) };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => {
  db.exec('BEGIN');
  try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const DB = { prepare: statement, batch };
const privacyVersion = readFileSync(new URL('../modules/members/privacy-notice.js', import.meta.url), 'utf8').match(/privacyVersion = '([^']+)'/)[1];
const env = { RP_PRIVACY_NOTICE: privacyVersion, RP_REGISTRATION: 'open', DB, BOOTSTRAP_CODE: 'SYNTHETIC_ONLY', LINE_LOGIN_CHANNEL_ID: '1234567890', LINE_LOGIN_CHANNEL_SECRET: 'synthetic-secret' };
const origin = 'https://test.invalid';

// 合成 LINE 端點：依授權碼決定身分，並檢查 PKCE、憑證與 nonce。
let subject = 'U-owner';
let pending;
let tokenFails = false;
let wrongNonce = false;
let picture = 'https://evil.example/x.png';
const lineCalls = [];
globalThis.fetch = async (url, init) => {
  const fields = Object.fromEntries(init.body);
  lineCalls.push(String(url));
  if (String(url) === 'https://api.line.me/oauth2/v2.1/token') {
    if (tokenFails) return new Response('x', { status: 400 });
    assert.equal(fields.client_id, '1234567890');
    assert.equal(fields.client_secret, 'synthetic-secret');
    assert.equal(fields.redirect_uri, origin + '/line/login/callback');
    assert.equal(createHash('sha256').update(fields.code_verifier).digest('base64url'), pending.get('code_challenge'));
    return Response.json({ id_token: 'synthetic-id-token', access_token: 'unused' });
  }
  assert.equal(String(url), 'https://api.line.me/oauth2/v2.1/verify');
  assert.equal(fields.nonce, pending.get('nonce'));
  return Response.json({ sub: subject, aud: '1234567890', nonce: wrongNonce ? 'other' : fields.nonce, name: ' 合成 LINE ', picture });
};

async function call(path, { cookie, body, e = env } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return worker.fetch(new Request(origin + path, { headers, ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) }), e);
}
const cookiesOf = response => response.headers.getSetCookie();
const sessionOf = response => cookiesOf(response).find(c => c.startsWith('__Host-rp_session='))?.split(';')[0];
async function signIn(username, password) {
  const response = await call('/api/session', { body: { username, password } });
  assert.equal(response.status, 200, username);
  return sessionOf(response);
}
// 走完一次授權：回傳 callback 的回應。
async function authorize({ cookie, mode, query, state } = {}) {
  const start = await call('/line/login' + (mode ? '?mode=' + mode : ''), { cookie });
  assert.equal(start.status, 302);
  const target = new URL(start.headers.get('Location'));
  assert.equal(target.origin + target.pathname, 'https://access.line.me/oauth2/v2.1/authorize');
  pending = target.searchParams;
  const flow = cookiesOf(start)[0];
  assert.match(flow, /^__Host-rp_line=.*; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
  // 跨站導回時瀏覽器不會帶 Strict 的 session Cookie，只帶暫存 Cookie。
  return call('/line/login/callback?' + (query ?? 'code=abc') + '&state=' + (state ?? pending.get('state')), { cookie: flow.split(';')[0] });
}
const location = response => response.headers.get('Location');
const bindings = () => db.prepare('SELECT * FROM account_line_logins ORDER BY line_sub').all();

// 12/26 最低密碼長度改為 8：首次設定及幹部帳號建立都應拒絕 7 字元。
assert.equal((await call('/api/setup', { body: { code: 'SYNTHETIC_ONLY', username: 'test-owner', password: 'bad1234' } })).status, 400);
assert.equal(db.prepare('SELECT count(*) n FROM accounts').get().n, 0);
assert.equal((await call('/api/setup', { body: { code: 'SYNTHETIC_ONLY', username: 'test-owner', password: 'owner-initial' } })).status, 201);
let owner = await signIn('test-owner', 'owner-initial');
assert.equal(location(await call('/line/login?mode=link', { cookie: owner })), '/central?line=session');
await call('/api/password', { cookie: owner, body: { current: 'owner-initial', password: 'owner-changed' } });
owner = await signIn('test-owner', 'owner-changed');
assert.equal((await call('/api/admin/accounts', { cookie: owner, body: { username: 'test-staff', position: '合成職位', role: 'admin', password: 'bad1234' } })).status, 400);
assert.equal(db.prepare("SELECT count(*) n FROM accounts WHERE username='test-staff'").get().n, 0);
assert.equal((await call('/api/admin/accounts', { cookie: owner, body: { username: 'test-staff', position: '合成職位', role: 'admin', password: 'staff-initial' } })).status, 201);
let staff = await signIn('test-staff', 'staff-initial');
await call('/api/password', { cookie: staff, body: { current: 'staff-initial', password: 'staff-changed' } });
staff = await signIn('test-staff', 'staff-changed');

// 未設定憑證：不影響帳密登入，也不顯示按鈕。
const bare = { DB };
assert.deepEqual(await (await call('/api/line-login', { e: bare })).json(), { enabled: false, linked: null });
assert.equal(location(await call('/line/login', { e: bare })), '/central?line=unavailable');
assert.equal((await (await call('/api/line-login')).json()).enabled, true);
assert.equal(location(await call('/line/login?mode=link')), '/central?line=session', '未登入不能綁定');
const retry = new URL(location(await call('/line/login?retry=1')));
assert.equal(retry.searchParams.get('disable_auto_login'), 'true');
assert.equal(retry.searchParams.get('scope'), 'profile openid');
assert.equal(retry.searchParams.get('bot_prompt'), 'normal', '授權畫面提供加好友');
assert.equal(retry.searchParams.get('redirect_uri'), origin + '/line/login/callback');

// 未綁定的 LINE 不能登入，也不自動建立帳號，轉往註冊。
let response = await authorize();
assert.equal(location(response), '/register');
assert.equal(sessionOf(response), undefined);
assert.equal(db.prepare('SELECT count(*) n FROM accounts').get().n, 2);

// state 不符、缺少暫存 Cookie：不呼叫 LINE。
lineCalls.length = 0;
assert.equal(location(await authorize({ state: 'f'.repeat(32) })), '/central?line=retry');
assert.equal(location(await call('/line/login/callback?code=abc&state=' + 'a'.repeat(32))), '/central?line=retry');
assert.equal(lineCalls.length, 0);
assert.equal(location(await authorize({ query: 'error=ACCESS_DENIED&x=1' })), '/central?line=failed');
assert.equal(location(await authorize({ query: 'error=access_denied' })), '/central?line=cancelled');
tokenFails = true;
assert.equal(location(await authorize()), '/central?line=failed');
tokenFails = false;
wrongNonce = true;
assert.equal(location(await authorize({ cookie: owner, mode: 'link' })), '/central?admin=password&line=failed');
wrongNonce = false;
assert.equal(bindings().length, 0);

// 綁定後可用 LINE 登入原帳號，角色不變。
assert.equal(location(await authorize({ cookie: owner, mode: 'link' })), '/central?admin=password&line=linked');
assert.equal(bindings()[0].line_name, '合成 LINE');
assert.equal(bindings()[0].line_picture, null, '非 LINE 圖床網址不儲存');
picture = 'https://profile.line-scdn.net/abc';
assert.equal(location(await authorize()), '/central');
assert.equal(bindings()[0].line_picture, picture, 'LINE 登入時補齊頭像');
const list = (await (await call('/api/admin/accounts', { cookie: owner })).json()).accounts;
assert.deepEqual(list.find(a => a.username === 'test-owner').line, { name: '合成 LINE', picture });
assert.equal(list.find(a => a.username === 'test-staff').line, null);
assert.ok(!JSON.stringify(list).includes('U-owner'), '列表不輸出 LINE user ID');
const status = await (await call('/api/line-login', { cookie: owner })).json();
assert.equal(status.linked.name, '合成 LINE');
assert.ok(!JSON.stringify(status).includes('U-owner'), '不輸出 LINE user ID');
assert.equal(location(await authorize({ cookie: staff, mode: 'link' })), '/central?admin=password&line=taken', '一個 LINE 不能綁兩個帳號');
subject = 'U-other';
assert.equal(location(await authorize({ cookie: owner, mode: 'link' })), '/central?admin=password&line=taken', '已綁定帳號不覆蓋');
subject = 'U-staff';
assert.equal(location(await authorize({ cookie: staff, mode: 'link' })), '/central?admin=password&line=linked');

response = await authorize();
assert.equal(location(response), '/central');
const viaLine = sessionOf(response);
assert.match(cookiesOf(response).join('\n'), /rp_session=[a-f0-9]{64}; Max-Age=34560000; Path=\/; Secure; HttpOnly; SameSite=Strict/);
assert.equal((await (await call('/api/session', { cookie: viaLine })).json()).account.role, 'admin');
// 有在用就延長：同一天內不重寫，滿一天後每頁都會呼叫的 API 會延長 Cookie 與資料庫；真的到期的不會復活。
const sessionEnds = () => Math.max(...db.prepare('SELECT expires_at FROM sessions').all().map(row => row.expires_at));
for (const path of ['/api/session', '/api/notifications/count']) {
  assert.deepEqual(cookiesOf(await call(path, { cookie: viaLine })), [], '剛登入或剛延長過，不重寫');
  db.exec('UPDATE sessions SET expires_at=' + (Date.now() + 60000));
  const renewed = cookiesOf(await call(path, { cookie: viaLine })).join('\n');
  assert.ok(renewed.includes(viaLine.match(/[a-f0-9]{64}/)[0] + '; Max-Age=34560000;') && sessionEnds() > Date.now() + 399 * 86400000, path);
}
assert.equal((await call('/api/admin/accounts', { cookie: viaLine })).status, 403, 'LINE 登入不提升權限');
// App 用 Chrome 安裝、預設瀏覽器是 Samsung：LINE 跳到另一個瀏覽器時，按一下用原本的瀏覽器打開同一個網址就登入完成。
{
  const agents = { chrome: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Mobile Safari/537.36', samsung: 'Mozilla/5.0 (Linux; Android 16; K) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/29.0 Chrome/136.0.0.0 Mobile Safari/537.36',
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' };
  const visit = (path, agent, cookie) => worker.fetch(new Request(origin + path, { headers: { 'User-Agent': agents[agent], ...(cookie ? { Cookie: cookie } : {}) } }), env);
  for (const [from, other, app] of [['chrome', 'samsung', 'com.android.chrome'], ['samsung', 'chrome', 'com.sec.android.app.sbrowser']]) {
    const start = await visit('/line/login?next=/home', from);
    pending = new URL(location(start)).searchParams;
    const callback = '/line/login/callback?code=abc&state=' + pending.get('state');
    lineCalls.length = 0;
    const page = await visit(callback, other);
    const html = await page.text();
    assert.equal(page.status, 200);
    assert.ok(html.includes('href="intent://' + new URL(origin).host + callback.replace('&', '&amp;') + '#Intent;scheme=https;package=' + app + ';'), from);
    assert.deepEqual([lineCalls.length, sessionOf(page)], [0, undefined], '認證碼留給原本的瀏覽器用，這裡不登入');
    assert.equal(location(await visit(callback, from)), '/central?line=retry', '原本的瀏覽器沒有暫存 Cookie 時不登入');
    assert.ok(sessionOf(await visit(callback, from, cookiesOf(start)[0].split(';')[0])), '原本的瀏覽器登入成功');
  }
  const iphone = new URL(location(await visit('/line/login', 'iphone'))).searchParams.get('state');
  assert.match(iphone, /^[a-f0-9]{32}$/);
  assert.equal(location(await visit('/line/login/callback?code=abc&state=' + iphone, 'iphone')), '/central?line=retry');
}

// 解除與重新綁定。
assert.equal((await call('/api/line-login/unlink', { body: {} })).status, 401);
assert.equal((await call('/api/line-login/unlink', { cookie: viaLine, body: {} })).status, 200);
assert.equal(bindings().length, 1);
assert.equal(location(await authorize()), '/register');
assert.equal(location(await authorize({ cookie: viaLine, mode: 'link' })), '/central?admin=password&line=linked');

// 登出後，先前開始的綁定流程失效。
subject = 'U-owner';
await call('/api/line-login/unlink', { cookie: owner, body: {} });
const start = await call('/line/login?mode=link', { cookie: owner });
pending = new URL(location(start)).searchParams;
await call('/api/logout', { cookie: owner, body: {} });
assert.equal(location(await call('/line/login/callback?code=abc&state=' + pending.get('state'), { cookie: cookiesOf(start)[0].split(';')[0] })), '/central?admin=password&line=session');
owner = await signIn('test-owner', 'owner-changed');
assert.equal(location(await authorize({ cookie: owner, mode: 'link' })), '/central?admin=password&line=linked');

// 停用帳號不能以 LINE 登入；重設密碼會解除綁定。
const staffId = db.prepare("SELECT id FROM accounts WHERE username='test-staff'").get().id;
db.prepare('UPDATE accounts SET active=0 WHERE id=?').run(staffId);
subject = 'U-staff';
assert.equal(location(await authorize()), '/central?line=inactive');
db.prepare('UPDATE accounts SET active=1 WHERE id=?').run(staffId);
const priorStaff = db.prepare('SELECT password_hash,auth_version,version FROM accounts WHERE id=?').get(staffId);
const priorBindings = bindings();
assert.equal((await call('/api/admin/accounts/' + staffId + '/reset', { cookie: owner, body: { password: 'bad1234' } })).status, 400);
assert.deepEqual(db.prepare('SELECT password_hash,auth_version,version FROM accounts WHERE id=?').get(staffId), priorStaff);
assert.deepEqual(bindings(), priorBindings, '無效的重設不解除 LINE 綁定');
assert.equal((await call('/api/admin/accounts/' + staffId + '/reset', { cookie: owner, body: { password: 'staff-reset' } })).status, 200);
assert.deepEqual(bindings().map(b => b.line_sub), ['U-owner'], '只解除被重設的帳號');
assert.equal(location(await authorize()), '/register');
assert.ok(await signIn('test-staff', 'staff-reset'), '帳密登入保留');
for (const action of ['account.line_linked', 'account.line_unlinked', 'account.password_reset']) {
  assert.ok(db.prepare('SELECT 1 FROM audit_log WHERE action=?').get(action), action);
}
console.log('通過：LINE Login 綁定、登入、解除、state／PKCE／nonce、權限不提升、停用與重設密碼。');
