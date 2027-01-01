// 2.0 第 5.6 階段：Web Push、訂閱隔離、收件人與中性 PWA。推播服務為模擬，不連外、不使用真實裝置。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';
import { browserI18n } from './i18n-context.mjs';

const root = new URL('../', import.meta.url);
const bundle = readFileSync(new URL('dist/server/index.js', root), 'utf8');
// 收件人輔助函式與 notify() 沒有對外 API，測試時另外匯出。
const { default: worker, AccountRealtime, notify, activeMemberAccounts, staffAccounts, permissionAccounts } = await import('data:text/javascript;base64,' + Buffer.from(bundle + '\nexport { notify, activeMemberAccounts, staffAccounts, permissionAccounts };').toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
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

// ---- 模擬推播服務 ----
const vapidPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const privateJwk = await crypto.subtle.exportKey('jwk', vapidPair.privateKey);
const publicKey = Buffer.from(await crypto.subtle.exportKey('raw', vapidPair.publicKey)).toString('base64url');
const sent = [];
const answers = new Map();
globalThis.fetch = async (url, init) => {
  sent.push({ url: String(url), init });
  const answer = answers.get(String(url)) ?? 201;
  if (answer === 'down') throw new TypeError('synthetic outage');
  return new Response(null, { status: answer });
};
const pushed = () => sent.splice(0).map(({ url }) => url.split('/').at(-1)).sort();

globalThis.WebSocketRequestResponsePair = class {};
const objects = new Map();
// 物件儲存空間與 alarm：每個物件各自一份，alarm 由 ring() 觸發。
const storages = new Map();
const storageOf = name => {
  if (!storages.has(name)) { const values = new Map(); storages.set(name, { values, alarm: null, get: async key => structuredClone(values.get(key)), put: async (key, value) => { values.set(key, structuredClone(value)); }, delete: async key => values.delete(key), async setAlarm(at) { this.alarm = at; } }); }
  return storages.get(name);
};
const ring = async name => { const storage = storageOf(name), at = storage.alarm; storage.alarm = null; await objects.get(name).alarm(); return at; };
const REALTIME = { idFromName: name => name, get: name => ({ fetch: async (url, init) => {
  if (!objects.has(name)) objects.set(name, new AccountRealtime({ setWebSocketAutoResponse() {}, getWebSockets: () => [], storage: storageOf(name) }, env));
  return objects.get(name).fetch(new Request(url, init));
} }) };
const env = { DB: { prepare: statement, batch }, REALTIME, VAPID_PRIVATE_KEY: JSON.stringify(privateJwk), RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };

const origin = 'https://test.invalid';
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => db.prepare(query).get(...args);
const count = (table, where = '1') => row('SELECT count(*) n FROM ' + table + ' WHERE ' + where).n;
for (const n of [1, 2, 3, 4]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, Number(n !== 4), n);
const people = { owner: ['super', null, 1], one: ['member', 'm1', 1], two: ['member', 'm2', 1], race: ['admin', null, 1], plain: ['admin', 'm3', 1], paused: ['member', 'm4', 1], former: ['admin', null, 0] };
const id = Object.fromEntries(Object.keys(people).map((name, index) => [name, uuid(index + 1)]));
for (const [name, [role, member, active]] of Object.entries(people)) db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'財務長',?,?,?,0,?)").run(id[name], 'user-' + name, role, active, passwordHashOf('synthetic-pass'), member);
for (const name of ['race', 'former']) db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES (?,'race')").run(id[name]);

async function call(cookie, path, { method, body, status, from = origin } = {}) {
  const headers = new Headers({ Origin: from });
  if (cookie) headers.set('Cookie', cookie);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request(origin + path, { headers, method: method ?? (body === undefined ? 'GET' : 'POST'), body: body === undefined ? undefined : JSON.stringify(body) }), env);
  if (status !== undefined) assert.equal(response.status, status, path + ' ' + (await response.clone().text()).slice(0, 200));
  return response;
}
const data = async (...args) => (await call(...args)).json();
const signIn = async (name, password = 'synthetic-pass') => (await call(null, '/api/session', { body: { username: 'user-' + name, password }, status: 200 })).headers.get('Set-Cookie').split(';')[0];
const deviceKeys = async () => ({ p256dh: Buffer.from(await crypto.subtle.exportKey('raw', (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])).publicKey)).toString('base64url'),
  auth: Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url') });
const device = async (name, host = 'fcm.googleapis.com') => ({ endpoint: 'https://' + host + '/send/' + name, keys: await deviceKeys() });
const subscribe = (cookie, subscription, status = 201) => data(cookie, '/api/push/subscribe', { body: subscription, status });
const check = async (cookie, { endpoint }) => (await data(cookie, '/api/push/check', { body: { endpoint }, status: 200 })).enabled;
let event = 0;
const send = (names, extra = {}) => notify(env, { accounts: names.map(name => id[name]), type: 'test.synthetic', title: '合成事件', body: '「合成賽事」合成真名1', url: '/race-entry', key: 'k' + event++, ...extra });

// ---- 訂閱資料驗證 ----
const phone = await device('one-phone'), laptop = await device('one-laptop', 'updates.push.services.mozilla.com');
let one = await signIn('one');
const two = await signIn('two');
for (const path of ['/api/push', '/api/push/subscribe', '/api/push/check', '/api/push/unsubscribe']) await call(null, path, { body: path === '/api/push' ? undefined : phone, status: 401 });
assert.deepEqual(await data(one, '/api/push', { status: 200 }), { key: publicKey, devices: 0, account_id: id.one }, '預設不啟用');
for (const endpoint of ['http://fcm.googleapis.com/x', 'https://evil.invalid/x', 'https://fcm.googleapis.com.evil.invalid/x', 'https://evil-push.apple.com.invalid/x', 'https://xnotify.windows.com/x', 'https://fcm.googleapis.com:8443/x', 'https://user@fcm.googleapis.com/x', 'https://127.0.0.1/x', 'https://fcm.googleapis.com/' + 'x'.repeat(2100), 'x', 5, null]) await subscribe(one, { ...phone, endpoint }, 400);
for (const keys of [undefined, {}, { ...phone.keys, auth: 'short' }, { ...phone.keys, p256dh: Buffer.from(new Uint8Array(65).fill(4)).toString('base64url') }]) await subscribe(one, { ...phone, keys }, 400);
for (const extra of [{ account_id: id.two }, { session_hash: 'x' }]) await subscribe(one, { ...phone, ...extra }, 400);
await call(one, '/api/push/subscribe', { body: phone, from: 'https://evil.invalid', status: 403 });
for (const host of ['wns2-sg2p.notify.windows.com', 'web.push.apple.com', 'jmt17.google.com']) await subscribe(two, await device('host-check', host));
await data(two, '/api/push/unsubscribe', { body: { all: true }, status: 200 });
assert.equal(count('push_subscriptions'), 0);

// ---- 多裝置與送出 ----
const oneLaptop = await signIn('one');
assert.equal((await subscribe(one, phone)).devices, 1);
assert.equal((await subscribe(one, phone)).devices, 1, '重複訂閱只有一筆');
assert.equal((await subscribe(oneLaptop, laptop)).devices, 2);
assert.equal(await send(['one', 'two']), 2);
assert.equal(sent.length, 2, '只送給有啟用的帳號，未啟用者仍有站內通知');
for (const { url, init } of sent) {
  assert.deepEqual([init.method, init.body, init.redirect], ['POST', undefined, 'manual'], '推播不帶任何內容');
  assert.deepEqual([init.headers.TTL, init.headers.Topic], ['86400', 'notice']);
  const [, token, key] = init.headers.Authorization.match(/^vapid t=([^,]+), k=(.+)$/);
  assert.equal(key, publicKey);
  const [head, claims, signature] = token.split('.');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vapidPair.publicKey, Buffer.from(signature, 'base64url'), Buffer.from(head + '.' + claims)));
  const { aud, exp, sub } = JSON.parse(Buffer.from(claims, 'base64url'));
  assert.equal(aud, new URL(url).origin);
  assert.ok(exp > Date.now() / 1000 && exp <= Date.now() / 1000 + 86400 && sub.startsWith('https://'));
  assert.doesNotMatch(JSON.stringify(init), /合成|race-entry|user-/);
}
assert.deepEqual(pushed(), ['one-laptop', 'one-phone']);

// 重複事件不再推播、已讀同步不推播。
await send(['one'], { key: 'same' }); pushed();
assert.equal(await send(['one'], { key: 'same' }), 0);
assert.deepEqual(pushed(), []);
const inbox = await data(one, '/api/notifications');
await data(one, '/api/notifications/read', { body: { through: inbox.items[0].id }, status: 200 });
assert.deepEqual(pushed(), []);

// ---- 跨帳號隔離 ----
await data(two, '/api/push/unsubscribe', { body: { endpoint: phone.endpoint }, status: 200 });
assert.equal(count('push_subscriptions', "account_id='" + id.one + "'"), 2, '不能取消別人的裝置');
await subscribe(two, { endpoint: phone.endpoint, keys: await deviceKeys() }, 409);
assert.equal(row('SELECT account_id FROM push_subscriptions WHERE endpoint=?', phone.endpoint).account_id, id.one, '只知道網址不能接管');
assert.deepEqual(await data(two, '/api/push'), { key: publicKey, devices: 0, account_id: id.two });

// ---- 停用單一裝置、登出、換帳號 ----
await data(one, '/api/push/unsubscribe', { body: { endpoint: phone.endpoint }, status: 200 });
await send(['one']);
assert.deepEqual(pushed(), ['one-laptop']);
await subscribe(one, phone);
await call(oneLaptop, '/api/logout', { body: {}, status: 200 });
await send(['one']);
assert.deepEqual(pushed(), ['one-phone'], '登出只移除該裝置');
// 沒有登出（登入逾時）就換人使用同一個瀏覽器。
db.exec("UPDATE sessions SET expires_at=1 WHERE account_id='" + id.one + "'");
await send(['one']);
assert.deepEqual(pushed(), ['one-phone'], '登入逾時不影響已啟用的推播');
const twoOnPhone = await signIn('two');
assert.equal(await check(twoOnPhone, phone), false, '換帳號後不會自動替新帳號啟用');
await send(['one', 'two']);
assert.deepEqual(pushed(), [], '舊帳號的通知不再送到這台裝置');
await subscribe(twoOnPhone, phone);
await send(['one', 'two']);
assert.deepEqual(pushed(), ['one-phone']);
assert.equal(row('SELECT account_id FROM push_subscriptions').account_id, id.two);
// 同一人重新登入：沿用，並改綁到新的登入，之後登出仍會移除。
const twoAgain = await signIn('two');
assert.equal(await check(twoAgain, phone), true);
await call(twoOnPhone, '/api/logout', { body: {}, status: 200 });
assert.equal(count('push_subscriptions'), 1);
await call(twoAgain, '/api/logout', { body: {}, status: 200 });
assert.equal(count('push_subscriptions'), 0);

// ---- 授權撤銷與停用 ----
one = await signIn('one');
await subscribe(one, phone);
for (const change of ['active=0', 'must_change=1', 'auth_version=auth_version+1']) {
  db.exec("UPDATE accounts SET " + change + " WHERE id='" + id.one + "'");
  await send(['one'], { accounts: [id.one] });
  await objects.get(id.one).fetch(new Request('https://realtime.internal/publish', { method: 'POST', headers: { 'X-RP-Account': id.one, 'X-RP-Push': '1' }, body: '' }));
  assert.deepEqual(pushed(), [], change);
  db.exec("UPDATE accounts SET active=1,must_change=0 WHERE id='" + id.one + "'");
}
one = await signIn('one');
assert.equal((await data(one, '/api/push')).devices, 0, '改密碼後舊裝置停止使用');
assert.equal(await check(one, phone), true, '本人在該裝置重新登入後恢復');
await send(['one']);
assert.deepEqual(pushed(), ['one-phone']);
const owner = await signIn('owner');
await call(owner, '/api/admin/accounts/' + id.one, { method: 'PATCH', body: { active: false }, status: 200 });
await call(owner, '/api/admin/accounts/' + id.one, { method: 'PATCH', body: { active: true }, status: 200 });
await send(['one']);
assert.deepEqual(pushed(), [], '停用後即使重新啟用，也要本人重新登入才恢復');

// ---- 失效訂閱與傳送失敗 ----
one = await signIn('one');
assert.equal(await check(one, phone), true);
const old = await device('one-old'), down = await device('one-down'), busy = await device('one-busy');
for (const item of [old, down, busy]) await subscribe(one, item);
answers.set(old.endpoint, 410); answers.set(down.endpoint, 'down'); answers.set(busy.endpoint, 429);
const errors = []; const errorLog = console.error; console.error = (...args) => errors.push(args.join(' '));
completeRaceData(db);
const race = await data(owner, '/api/admin/races', { body: { name: '合成賽事' }, status: 201 });
await call(owner, '/api/admin/races/' + race.id + '/entries', { body: { member_ids: ['m1'] }, status: 200 });
console.error = errorLog;
assert.equal(pushed().length, 4);
assert.equal(count('race_entries'), 1, '推播失敗不影響業務');
assert.equal((await data(one, '/api/notifications')).items[0].type, 'race.enrolled', '也不影響站內通知');
assert.equal(count('push_subscriptions', "endpoint LIKE '%one-old'"), 0, '失效訂閱自動移除');
assert.equal(count('push_subscriptions', "account_id='" + id.one + "'"), 3, '暫時失敗不移除');
assert.doesNotMatch(errors.join('\n'), /one-|send\//, '紀錄不含訂閱網址');
await call(owner, '/api/admin/races/' + race.id + '/entries', { body: { member_ids: ['m1'] }, status: 200 });
assert.deepEqual(pushed(), [], '重複儲存名單不再推播');
for (let i = 0; i < 12; i++) await subscribe(one, await device('many' + i));
assert.equal((await data(one, '/api/push')).devices, 10, '每帳號最多 10 台');
await data(one, '/api/push/unsubscribe', { body: { all: true }, status: 200 });

// ---- 測試通知：只給自己、延遲送出、每分鐘一次 ----
const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;
const test = (cookie, status, body = {}) => data(cookie, '/api/push/test', { body, status });
const testRows = () => db.prepare("SELECT account_id FROM notifications WHERE type='push.test' ORDER BY id").all().map(item => item.account_id);
await call(null, '/api/push/test', { body: {}, status: 401 });
await call(one, '/api/push/test', { status: 405 });
await call(one, '/api/push/test', { body: {}, from: 'https://evil.invalid', status: 403 });
assert.equal((await test(one, 409)).error, '還沒有啟用背景推播的裝置，請先啟用這台裝置。');
await subscribe(one, phone); await subscribe(await signIn('race'), laptop);
for (const extra of [{ account_id: id.race }, { accounts: [id.race] }, { members: ['m2'] }, { delay: 0 }, { title: 'x' }]) await test(one, 400, extra);
assert.equal(storages.get(id.one)?.values.size ?? 0, 0, '不合格的要求不會排入');
const answers1 = await Promise.all([1, 2, 3].map(() => call(one, '/api/push/test', { body: {} })));
assert.deepEqual(answers1.map(response => response.status).sort(), [202, 429, 429], '一般隊員可用；同時連按只成立一次');
assert.deepEqual(await answers1.find(response => response.status === 202).json(), { ok: true, delay: 10 });
assert.deepEqual([pushed(), testRows()], [[], []], '按下當時不送出');
clock += 10000;
assert.equal(await ring(id.one), clock, '10 秒後送出');
assert.deepEqual([pushed(), testRows()], [['one-phone'], [id.one]], '只送給本人');
clock += 49000;
assert.match((await test(await signIn('one'), 429)).error, /請 1 秒後再試/, '換一個登入仍是同一個帳號');
clock += 1000;
assert.equal(await ring(id.one), clock); assert.equal(storages.get(id.one).values.size, 0, '滿一分鐘後不留資料');
assert.deepEqual([pushed(), testRows().length], [[], 1]);
await test(await signIn('race'), 202); await test(one, 202);
clock += 10000; await ring(id.race); assert.deepEqual(pushed(), ['one-laptop'], '帳號之間互不影響');
// 等待期間關閉推播或停用帳號：不再送出。
await data(one, '/api/push/unsubscribe', { body: { all: true }, status: 200 });
await ring(id.one); assert.deepEqual([pushed(), testRows().filter(value => value === id.one).length], [[], 1]);
await subscribe(one, phone); clock += 60000; await test(one, 202);
db.exec("UPDATE accounts SET active=0 WHERE id='" + id.one + "'"); clock += 10000; await ring(id.one);
assert.deepEqual([pushed(), testRows().filter(value => value === id.one).length], [[], 1]);
db.exec("UPDATE accounts SET active=1 WHERE id='" + id.one + "'");
Date.now = realNow;
await data(one, '/api/push/unsubscribe', { body: { all: true }, status: 200 });
db.exec("DELETE FROM push_subscriptions WHERE account_id='" + id.race + "'");

// ---- 未設定金鑰、沒有 Durable Object ----
await subscribe(await signIn('two'), phone);
delete env.REALTIME;
await send(['two']);
assert.deepEqual(pushed(), ['one-phone'], '沒有即時服務時由 Worker 直接推播');
env.REALTIME = REALTIME;
const secret = env.VAPID_PRIVATE_KEY; delete env.VAPID_PRIVATE_KEY;
assert.equal((await data(one, '/api/push')).key, null);
await subscribe(one, laptop, 503);
await test(one, 503);
assert.equal(await send(['two']), 1, '站內通知照常');
assert.deepEqual(pushed(), []);
env.VAPID_PRIVATE_KEY = secret;

// ---- 收件人 ----
const names = ids => ids.map(value => Object.keys(id).find(name => id[name] === value)).sort();
assert.deepEqual(names(await activeMemberAccounts(env.DB)), ['one', 'plain', 'two'], '不含停用隊員與沒有主檔的帳號');
assert.deepEqual(names(await staffAccounts(env.DB)), ['owner', 'plain', 'race']);
assert.deepEqual(names(await permissionAccounts(env.DB, 'race')), ['owner', 'race'], '依權限而非職稱');
assert.deepEqual(names(await permissionAccounts(env.DB, 'finance')), ['owner']);
assert.throws(() => permissionAccounts(env.DB, '財務長'), TypeError);
assert.throws(() => permissionAccounts(env.DB), TypeError);
assert.equal(await send([], { accounts: await staffAccounts(env.DB) }), 3);
assert.equal(await send([], { accounts: [id.former] }), 0, '停用帳號不通知');
assert.equal(await notify(env, { members: ['m1', 'm2'], type: 'test.synthetic', title: '多人', key: 'many' }), 2);
assert.equal(await notify(env, { members: ['m1', 'm2'], type: 'test.synthetic', title: '多人', key: 'many' }), 0);
pushed();

// ---- 訂閱資料不外流 ----
const mcp = async (name, args) => (await worker.fetch(new Request(origin + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).text();
const outputs = [await mcp('site_export', { action: 'download' }), await mcp('account_query', {}), await mcp('site_query', { section: 'members' }), await (await call(owner, '/api/admin/export')).text(), await (await call(owner, '/api/admin/accounts')).text(), JSON.stringify(db.prepare('SELECT * FROM audit_log').all())];
for (const text of outputs) assert.doesNotMatch(text, /googleapis|push_subscriptions|p256dh/);
assert.doesNotMatch(bundle + JSON.stringify(await data(one, '/api/push')), new RegExp(privateJwk.d));
db.prepare('DELETE FROM sessions WHERE account_id=?').run(id.two);
db.prepare('DELETE FROM accounts WHERE id=?').run(id.two);
assert.equal(count('push_subscriptions'), 0, '刪除帳號一併清除');

// ---- Service Worker：中性內容、不快取 ----
const serviceWorker = await (await call(null, '/sw.js', { status: 200 })).text();
assert.equal((await call(null, '/sw.js')).headers.get('Cache-Control'), 'no-store');
const listeners = {};
const shown = [], opened = [];
let windows = [];
const self = { addEventListener: (name, handler) => { listeners[name] = handler; }, skipWaiting() {}, registration: { showNotification: async (...args) => { shown.push(args); } },
  clients: { claim: async () => {}, matchAll: async () => windows, openWindow: async url => { opened.push(url); } } };
// 收到推播後只問本站最新一則是哪一類；answer 是那一刻的回應。
const latest = (type, more = {}) => ({ ok: true, json: async () => ({ items: [{ type, title: '彩虹重擊 合成真名1', body: '欠費 500', read_at: null, ...more }] }) });
let answer = async () => latest('push.test');
const asked = [];
vm.runInNewContext(serviceWorker, { self, fetch: async (...args) => { asked.push(args); return answer(); }, setTimeout: (work, delay, value) => { if (delay === 3000) setTimeout(work, 20, value); } });
assert.deepEqual(Object.keys(listeners).sort(), ['activate', 'install', 'notificationclick', 'push'], '沒有 fetch 事件，不攔截也不快取任何回應');
assert.doesNotMatch(serviceWorker.replace(/^\s*\/\/.*$/gm, ''), /caches|indexedDB|彩虹|rainbow|campaign/i);
const fire = async (name, extra = {}) => { let work; listeners[name]({ waitUntil: promise => { work = promise; }, ...extra }); await work; };
await fire('push', { data: { text: () => '彩虹重擊 合成真名1 欠費 500', json: () => ({ title: '彩虹重擊' }) } });
assert.deepEqual([shown[0][0], shown[0][1].body, shown[0][1].lang], ['Punch 通知：你有新消息', '測試成功，這台裝置收得到通知。', 'zh-Hant-TW']);
assert.equal(asked[0][0], '/api/notifications');
for (const [type, body, tag] of [['practice.signup_opened', '可以填練習意願了，點開填寫。', 'notice-practice'], ['practice.closing', '練習意願快截止了，記得填。', 'notice-practice_closing'], ['practice.cancelled', '練習有取消或異動，點開看看。', 'notice-practice_changed'],
  ['dispatch.published', '練習安排有更新，點開看看。', 'notice-dispatch'], ['activity.closing', '有活動快截止了，點開看看。', 'notice-activity_closing'], ['activity.published', '活動有新消息，點開看看。', 'notice-activity'],
  ['race.enrolled', '比賽有新消息，點開看看。', 'notice-race'], ['fee.registered', '繳費紀錄有更新，點開看看。', 'notice-fee'], ['notice.published', '有新公告，點開看看。', 'notice-notice']]) {
  answer = async () => latest(type); await fire('push');
  assert.deepEqual([shown.at(-1)[1].body, shown.at(-1)[1].tag], [body, tag], type);
}
// 不認得、已讀、已登出、出錯或太慢，都還是要顯示一則共用文字。
for (const [name, next] of Object.entries({ unknown: async () => latest('constructor.x'), read: async () => latest('fee.registered', { read_at: 't' }), empty: async () => ({ ok: true, json: async () => ({ items: [] }) }), signedOut: async () => ({ ok: false }), offline: async () => { throw new Error(); }, slow: () => new Promise(() => {}) })) {
  const before = shown.length; answer = next; await fire('push');
  assert.deepEqual([shown.length - before, shown.at(-1)[1].body, shown.at(-1)[1].tag], [1, '有一則新通知，點開看看。', 'notice'], name);
}
const english = await (await worker.fetch(new Request(origin + '/sw.js', { headers: { Cookie: 'rp_lang=en' } }), env)).text();
assert.match(english, /Your payment record was updated/); assert.doesNotMatch(english, /隊務|點開/);
assert.doesNotMatch(JSON.stringify(shown), /彩虹|rainbow|合成|500|campaign/i);
await fire('notificationclick', { notification: { close() {} } });
assert.deepEqual(opened, ['/home?notifications=1']);
const messages = [];
windows = [{ postMessage: message => messages.push(message), focus: async () => {} }];
await fire('notificationclick', { notification: { close() {} } });
assert.deepEqual([opened.length, messages[0].type], [1, 'notifications.open']);

// ---- PWA ----
const manifestResponse = await call(null, '/manifest.webmanifest', { status: 200 });
assert.match(manifestResponse.headers.get('Content-Type'), /application\/manifest\+json/);
const manifest = await manifestResponse.json();
assert.deepEqual([manifest.name, manifest.short_name, manifest.display, manifest.start_url], ['Punch', 'Punch', 'standalone', '/home']);
assert.doesNotMatch(JSON.stringify(manifest), /彩虹|rainbow|campaign/i);
for (const src of [...manifest.icons.map(icon => icon.src), shown[0][1].icon, shown[0][1].badge, '/app/icon-180.png']) {
  const icon = await call(null, src, { status: 200 });
  assert.equal(icon.headers.get('Content-Type'), 'image/png', src);
}
const html = await (await call(null, '/home')).text();
assert.match(html, /rel="manifest" href="\/manifest\.webmanifest"/);
assert.match(html, /apple-mobile-web-app-title" content="Punch"/);
assert.match(html, /彩虹重擊/, '網站內原有品牌保留');
// ---- 前端啟用流程：每一步都要有進度、結果或指引，不可無聲卡住 ----
const clientSource = readFileSync(new URL('modules/notifications/push-client.js', root), 'utf8');
const never = () => new Promise(() => {});
const settle = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); await new Promise(resolve => setImmediate(resolve)); };
function browser({ permission = 'default', ask = async () => 'granted', register, ready, subscribePush, api = {}, standalone = true, language = 'zh-TW', userAgent = 'Android SamsungBrowser/31.0', supported = true, stored = new Map(), accountId = 'account-one' } = {}) {
  const calls = [], timers = new Map(), events = new Map();
  let timer = 0, subscription = null;
  const Notification = { permission, requestPermission: () => { calls.push('ask'); return ask(Notification).then(value => (Notification.permission = value)); } };
  const makeSubscription = () => ({ endpoint: 'https://fcm.googleapis.com/x', toJSON: () => ({ endpoint: 'https://fcm.googleapis.com/x', keys: {} }), unsubscribe: async () => { calls.push('browser-unsubscribe'); subscription = null; } });
  const pushManager = { getSubscription: async () => subscription, subscribe: subscribePush ?? (async () => { calls.push('subscribe'); return (subscription = makeSubscription()); }) };
  const registration = { pushManager };
  const serviceWorker = { getRegistration: async () => registration, register: register ?? (async () => { calls.push('register'); return registration; }), get ready() { return ready?.() ?? Promise.resolve(registration); } };
  const document = { hidden: false, addEventListener: (name, handler) => events.set(handler, name), removeEventListener: (_, handler) => events.delete(handler) };
  const window = supported ? { PushManager: {}, Notification } : {};
  const context = vm.createContext({ window, document, navigator: supported ? { userAgent, maxTouchPoints: 5, serviceWorker } : { userAgent, maxTouchPoints: 5 }, Notification, matchMedia: () => ({ matches: standalone }), atob, console: { warn() {} },
    localStorage: { getItem: key => stored.get(key) ?? null, setItem: (key, value) => stored.set(key, value), removeItem: key => stored.delete(key) },
    setTimeout: (work, delay) => { timers.set(++timer, { work, delay }); return timer; }, clearTimeout: key => timers.delete(key),
    fetch: async path => { calls.push(path); const answer = { '/api/push': { key: publicKey, devices: 0, account_id: accountId }, '/api/push/subscribe': { ok: true, devices: 1 }, '/api/push/check': { enabled: true }, '/api/push/unsubscribe': { ok: true, devices: 0 }, '/api/push/test': { ok: true, delay: 10 }, ...api }[path];
      if (answer === 'offline') throw new TypeError('Failed to fetch');
      return { ok: !answer.error, status: answer.error ? 503 : 200, json: async () => answer }; } });
  vm.runInContext(browserI18n(language) + clientSource + '\nglobalThis.devicePush = devicePush;', context);
  const screens = [];
  // 依畫面順序：標題列的鈴鐺、鈴鐺下的進度與結果、清單下方的說明。
  const screen = () => context.devicePush.toggle() + '\n' + context.devicePush.notice() + '\n' + context.devicePush.view();
  return { push: context.devicePush, calls, screens, timers, Notification, screen, changed: () => screens.push(screen()),
    elapse: limit => { for (const [key, { work, delay }] of [...timers]) if (delay <= limit) { timers.delete(key); work(); } },
    visible: () => { for (const [handler, name] of [...events]) if (name === 'visibilitychange') handler(); } };
}
// 首頁提醒獨立於通知面板；同裝置同帳號記住拒絕，其他帳號仍可看見。
const preferences = new Map();
let reminderPage = browser({ stored: preferences });
await reminderPage.push.load();
assert.match(reminderPage.push.reminder(), /尚未開啟手機推播/);
assert.ok(!reminderPage.calls.includes('ask'), '首頁不主動要求權限');
reminderPage.push.dismissReminder();
assert.equal(reminderPage.push.reminder(), '');
reminderPage = browser({ stored: preferences });
await reminderPage.push.load();
assert.equal(reminderPage.push.reminder(), '', '換頁仍記住不再提醒');
const anotherAccount = browser({ stored: preferences, accountId: 'account-two' });
await anotherAccount.push.load();
assert.match(anotherAccount.push.reminder(), /尚未開啟手機推播/, '帳號間隔離');
await reminderPage.push.run('enable', reminderPage.changed);
assert.equal(reminderPage.push.reminder(), '', '啟用後隱藏');
assert.equal(reminderPage.calls.filter(c => c === 'ask').length, 1, '只由點擊觸發權限');
await reminderPage.push.forget();
await reminderPage.push.load();
assert.match(reminderPage.push.reminder(), /重新啟用手機推播/, '登出保留曾開啟的偏好');
const again = browser({ stored: preferences });
await again.push.load();
assert.match(again.push.reminder(), /重新啟用手機推播/);
for (const options of [{ supported: false }, { permission: 'denied' }, { api: { '/api/push': 'offline' } }]) {
  const unavailable = browser(options);
  await unavailable.push.load();
  assert.equal(unavailable.push.reminder(), '', '不支援、封鎖或狀態未確認時不顯示提示');
}
const pressed = async options => { const page = browser(options); await page.push.load(); page.done = page.push.run('enable', page.changed); await settle(); return page; };

// 正常啟用：詢問權限前不能有其他等待，並依序顯示進度與結果。
let page = browser();
await page.push.load();
page.calls.length = 0;
const finished = page.push.run('enable', page.changed);
assert.deepEqual(page.calls, ['ask'], '點擊當下就要求權限');
assert.match(page.screens[0], /^<button[^>]*data-push="enable"[^>]*disabled aria-busy="true"[\s\S]*正在詢問通知權限[\s\S]*<section/, '進度就在鈴鐺下面');
assert.equal(await finished, true);
assert.deepEqual(page.calls, ['ask', 'register', 'subscribe', '/api/push/subscribe']);
assert.match(page.screens[1], /正在設定背景推播/);
assert.match(page.screen(), /^<button[^>]*data-push="disable" aria-pressed="true"[\s\S]*設定完成。[\s\S]*<section[\s\S]*已啟用。/); assert.equal(page.push.enabled(), true);
assert.equal(await page.push.run('test', page.changed), true);
assert.match(page.screen(), /<section[\s\S]*約 10 秒後送出，請現在關閉 App[\s\S]*data-push="test">傳送測試通知/, '測試的結果寫在下面的按鈕旁');
await page.push.load();
assert.match(page.screen(), /已啟用。/);
assert.equal(await page.push.run('disable', page.changed), true);
assert.match(page.screen(), /^<button[^>]*data-push="enable" aria-pressed="false"/); assert.equal(page.push.enabled(), false); assert.equal((page.screen().match(/data-push="enable"/g)).length, 1, '下面不重複放開啟鍵'); assert.doesNotMatch(page.screen(), /data-push="test"/, '沒有啟用的裝置看不到測試按鈕');

// 2026/12/23 實機問題（Samsung Internet 安裝的 App）：不跳詢問，requestPermission() 也永遠不回覆。
page = await pressed({ ask: never });
assert.deepEqual(page.calls, ['/api/push', 'ask'], '停在權限詢問，還沒有安裝 Service Worker');
await page.push.load(); await page.push.sync('other');
assert.deepEqual(page.calls, ['/api/push', 'ask'], '進行中重新整理清單不會干擾啟用');
page.elapse(8000);
assert.match(page.screens.at(-1), /還沒收到通知權限的回覆[\s\S]*「Punch」→「通知」[\s\S]*Chrome[\s\S]*data-push="enable">再試一次/);
assert.doesNotMatch(page.screens.at(-1), /disabled|aria-busy/, '可以再試一次');
const retry = page.push.run('enable', page.changed);
assert.equal(page.calls.filter(name => name === 'ask').length, 2);
page.Notification.permission = 'granted'; page.visible();
assert.deepEqual(await Promise.all([page.done, retry]), [false, true], '從手機設定允許後回來會自動繼續，且只完成一次');
assert.equal(page.calls.filter(name => name === 'subscribe').length, 1);
for (const [options, expected, excluded] of [[{ standalone: false }, /瀏覽器的網站通知設定/, /Safari/], [{ userAgent: 'Windows NT 10.0' }, /瀏覽器的網站通知設定/, /手機「設定」/], [{ userAgent: 'iPhone' }, /「通知」→「Punch」[\s\S]*Safari/, /Chrome/]]) {
  page = await pressed({ ask: never, ...options });
  page.elapse(8000);
  assert.match(page.screen(), expected); assert.doesNotMatch(page.screen(), excluded, '指引依裝置而不同');
}

// 拒絕、關閉詢問、已允許、不支援。
page = await pressed({ ask: async () => 'denied' });
assert.match(page.screen(), /已拒絕通知權限[\s\S]*「應用程式」/); assert.doesNotMatch(page.screen(), /data-push="(?:enable|disable)"/, '權限被封鎖就不放鈴鐺');
page = await pressed({ ask: async () => 'denied', standalone: false });
assert.match(page.screen(), /瀏覽器或手機的通知設定/);
page = await pressed({ ask: async () => 'default' });
assert.match(page.screen(), /^<button[^>]*data-push="enable"[\s\S]*尚未允許通知，所以沒有啟用。[\s\S]*<section/);
page = await pressed({ permission: 'granted' });
assert.deepEqual([page.calls.includes('ask'), await page.done], [false, true], '已允許就不再詢問');
assert.match(browser({ supported: false }).screen(), /這個瀏覽器不支援背景推播/);
assert.match(browser({ supported: false, standalone: false, userAgent: 'iPhone' }).screen(), /加入主畫面/);

assert.equal(browser({ supported: false }).push.toggle(), '', '不支援推播就不放鈴鐺');
// 用瀏覽器直接開啟時，按下鈴鐺就要在旁邊看到「通知可能露出網址」；已安裝的 App 不用。
page = await pressed({ ask: never, standalone: false });
assert.match(page.push.notice(), /通知上顯示本站網址/);
page = await pressed({ ask: never });
assert.doesNotMatch(page.screen(), /通知上顯示本站網址/);

// Service Worker、瀏覽器訂閱或伺服器沒有回應、失敗。
for (const [options, code] of [[{ register: never }, 'service-worker-timeout'], [{ ready: never }, 'service-worker-ready-timeout'], [{ subscribePush: never }, 'subscribe-timeout'],
  [{ register: async () => { throw Object.assign(new Error('x'), { name: 'SecurityError' }); } }, 'SecurityError'], [{ subscribePush: async () => { throw Object.assign(new Error('x'), { name: 'AbortError' }); } }, 'AbortError'], [{ api: { '/api/push/subscribe': 'offline' } }, 'TypeError']]) {
  page = await pressed(options);
  page.elapse(20000);
  assert.equal(await page.done, true);
  assert.match(page.screen(), new RegExp('^<button[^>]*data-push="enable"[\\s\\S]*推播設定沒有完成[\\s\\S]*代碼：' + code + '[\\s\\S]*<section'), code);
}
page = await pressed({ api: { '/api/push/subscribe': { error: '背景推播尚未設定。' } } });
assert.match(page.screen(), /背景推播尚未設定。/); assert.ok(page.calls.includes('browser-unsubscribe'), '伺服器沒有存下就取消瀏覽器訂閱');
page = browser({ api: { '/api/push': 'offline' } });
await page.push.load();
assert.match(page.screen(), /暫時讀不到這台裝置的推播狀態[\s\S]*data-push="reload">再試一次/);

// 啟用途中登出：放棄啟用，不留下訂閱。
let allow;
page = await pressed({ ask: () => new Promise(resolve => { allow = resolve; }) });
await page.push.forget(); allow('granted');
assert.equal(await page.done, false);
assert.ok(!page.calls.includes('subscribe') && page.screen().trim() === '');

// 五語：每種狀態都有文字，沒有漏譯。
for (const language of ['zh-TW', 'en', 'ja', 'th', 'ko']) for (const options of [{ ask: never }, { ask: never, standalone: false }, { ask: never, userAgent: 'iPhone' }, { ask: async () => 'denied' }, { ask: async () => 'default' }, { subscribePush: never }, {}]) {
  page = await pressed({ ...options, language });
  page.elapse(20000); await settle();
  for (const screen of [...page.screens, page.screen()]) {
    assert.doesNotMatch(screen, /<p[^>]*><\/p>|undefined|\{code\}|notifications\./, language);
    if (language !== 'zh-TW') assert.doesNotMatch(screen, /還沒收到|正在|設定完成|推播/, language);
  }
}
console.log('通過：推播訂閱隔離、多裝置、換帳號、停用、去重、失效清除、收件人、中性內容、PWA，啟用流程的進度、失敗、權限指引與五語，以及只給自己的測試通知。');
