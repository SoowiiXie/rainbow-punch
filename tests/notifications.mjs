// 2.0 第 5.5 階段：站內通知與即時事件。使用合成資料，以記憶體內的假 Durable Object 執行正式的 AccountRealtime 程式。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';
import { browserI18n } from './i18n-context.mjs';

const root = new URL('../', import.meta.url);
const { default: worker, AccountRealtime } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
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
const files = new Map();
const ATTACHMENTS = { put: async (key, value) => files.set(key, value), get: async key => files.has(key) ? { body: files.get(key) } : null, delete: async key => files.delete(key) };

// ---- 假 Durable Object 環境 ----
const NativeResponse = globalThis.Response;
globalThis.Response = class extends NativeResponse {
  constructor(body, init = {}) {
    super(body, init.status === 101 ? { ...init, status: 200 } : init);
    if (init.status === 101) { Object.defineProperty(this, 'status', { value: 101 }); this.webSocket = init.webSocket; }
  }
  static json(data, init) { return NativeResponse.json(data, init); }
};
class FakeSocket {
  received = []; closedWith = null;
  send(message) { if (this.closedWith !== null) throw new Error('closed'); this.peer.received.push(message); }
  close(code) { if (this.closedWith === null) this.closedWith = this.peer.closedWith = code; }
  serializeAttachment(value) { this.attachment = structuredClone(value); }
  deserializeAttachment() { return this.attachment; }
}
globalThis.WebSocketPair = function () { const a = new FakeSocket(), b = new FakeSocket(); a.peer = b; b.peer = a; return { 0: a, 1: b }; };
globalThis.WebSocketRequestResponsePair = class { constructor(request, response) { Object.assign(this, { request, response }); } };
const objects = new Map();
let realtimeCalls = 0;
let realtimeDown = false;
const REALTIME = { idFromName: name => name, get: name => ({ fetch: async (url, init) => {
  realtimeCalls++;
  if (realtimeDown) throw new Error('synthetic outage');
  if (!objects.has(name)) {
    const sockets = [];
    objects.set(name, { sockets, object: new AccountRealtime({ setWebSocketAutoResponse() {}, acceptWebSocket: socket => sockets.push(socket), getWebSockets: () => sockets.filter(socket => socket.closedWith === null) }, env) });
  }
  return objects.get(name).object.fetch(new Request(url, init));
} }) };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, REALTIME, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };

const origin = 'https://test.invalid';
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => db.prepare(query).get(...args);
for (const n of [1, 2, 3]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',1,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, n);
const people = { owner: ['super', null, 1], one: ['member', 'm1', 2], two: ['member', 'm2', 3], finance: ['admin', null, 4] };
for (const [name, [role, member, n]] of Object.entries(people)) db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(n), 'user-' + name, role, passwordHashOf('synthetic-pass'), member);
db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES (?,'finance')").run(uuid(4));

async function call(cookie, path, { method, body, form, status, headers: extra } = {}) {
  const headers = new Headers({ Origin: origin, ...extra });
  if (cookie) headers.set('Cookie', cookie);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request(origin + path, { headers, method: method ?? (body === undefined && !form ? 'GET' : 'POST'), body: form ?? (body === undefined ? undefined : JSON.stringify(body)) }), env);
  if (status !== undefined) assert.equal(response.status, status, path + ' ' + (response.status === 101 ? '' : await response.clone().text()).slice(0, 200));
  return response;
}
const data = async (...args) => (await call(...args)).json();
const signIn = async (name, password = 'synthetic-pass') => (await call(null, '/api/session', { body: { username: 'user-' + name, password }, status: 200 })).headers.get('Set-Cookie').split(';')[0];
const open = async (cookie, status = 101, headers = {}) => (await call(cookie, '/ws', { status, headers: { Upgrade: 'websocket', ...headers } })).webSocket;
const list = (cookie, query = '') => data(cookie, '/api/notifications' + query, { status: 200 });
const revoked = JSON.stringify({ type: 'realtime.revoked' });
const changed = JSON.stringify({ type: 'notifications.changed' });

const owner = await signIn('owner');
const one = await signIn('one');
const oneOther = await signIn('one');
const two = await signIn('two');

// ---- 未登入 ----
assert.deepEqual(await data(null, '/api/notifications/count', { status: 200 }), { signed_in: false });
await call(null, '/api/notifications', { status: 401 });
await call(null, '/api/notifications/read', { body: { id: 1 }, status: 401 });
await open(null, 401);
await open('__Host-rp_session=' + 'a'.repeat(64), 401);
assert.equal(realtimeCalls, 0, '未登入不會建立物件');
const guestHeader = await (await call(null, '/official')).text();
assert.match(guestHeader, /data-notifications hidden/);
assert.doesNotMatch(guestHeader, /data-header-session=|page-transition\.css|data-header-preview/);

// ---- 連線條件 ----
await call(one, '/ws', { status: 426 });
await open(one, 403, { Origin: 'https://evil.invalid' });
await open(one, 403, { Origin: 'null' });
const phone = await open(one);
const laptop = await open(oneOther);
const others = await open(two);
assert.deepEqual([...objects.keys()], [uuid(2), uuid(3)], '以 session 帳號分派');
await open(two, 101, { 'X-RP-Account': uuid(2), 'X-RP-Session': 'forged' });
assert.equal(objects.get(uuid(2)).sockets.length, 2, '不能自行指定接收身分');

// ---- 加入賽事名單 ----
completeRaceData(db);
const race = await data(owner, '/api/admin/races', { body: { name: '合成賽事' }, status: 201 });
const entries = '/api/admin/races/' + race.id + '/entries';
const roster = member_ids => call(owner, entries, { body: { member_ids }, status: 200 });
await roster(['m1', 'm3']);
let mine = await list(one);
assert.deepEqual([mine.unread, mine.items.length, mine.next], [1, 1, null]);
const { id: firstId, created_at, ...first } = mine.items[0];
assert.deepEqual(first, { type: 'race.enrolled', title: '你已被加入賽事名單', body: '「合成賽事」。請確認自己的賽事資料是否齊全。', target_url: '/race-entry', read_at: null });
assert.equal(row('SELECT count(*) n FROM notifications').n, 1, '沒有帳號的隊員略過');
assert.deepEqual([phone.received, laptop.received, others.received], [[changed], [changed], []], '同帳號各裝置都收到，其他帳號收不到');
await roster(['m1', 'm3']);
await roster(['m1', 'm2', 'm3']);
assert.deepEqual([(await list(one)).unread, (await list(two)).unread], [1, 1], '重複儲存名單不重複通知');
await call(owner, entries, { body: { member_ids: ['m1', 'missing'] }, status: 400 });
await call(two, entries, { body: { member_ids: [] }, status: 403 });
assert.equal(row('SELECT count(*) n FROM notifications').n, 2, '失敗的操作不通知');

// ---- 本人隔離與已讀 ----
await call(two, '/api/notifications/read', { body: { id: firstId }, status: 200 });
await call(two, '/api/notifications/read', { body: { through: firstId }, status: 200 });
assert.equal((await list(one)).unread, 1, '不能標記別人的通知');
for (const body of [{}, { id: '1' }, { id: firstId, account_id: uuid(2) }, { account_id: uuid(2) }, { id: -1 }]) await call(one, '/api/notifications/read', { body, status: 400 });
await call(one, '/api/notifications?before=abc', { status: 400 });
await call(one, '/api/notifications/read', { body: { id: firstId }, status: 403, headers: { Origin: 'https://evil.invalid' } });
phone.received.length = laptop.received.length = 0;
assert.equal((await data(one, '/api/notifications/read', { body: { id: firstId } })).unread, 0);
assert.deepEqual([phone.received, laptop.received], [[changed], [changed]], '已讀狀態同步到其他裝置');
await call(one, '/api/notifications/read', { body: { id: firstId } });
assert.equal(phone.received.length, 1, '重複標記不再發事件');
assert.ok((await list(one)).items[0].read_at, '已讀仍保留在歷史');

// ---- 繳費登記 ----
db.exec("INSERT INTO site_settings(key,value) VALUES ('fee_registration_enabled','1')");
const feeId = uuid(80);
db.prepare("INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES (?,'合成隊費',500,'t','t')").run(feeId);
for (const member of ['m1', 'm2']) db.prepare("INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at) VALUES (?,?,'t','t')").run(feeId, member);
const payment = fields => {
  const form = new FormData();
  for (const [key, value] of Object.entries({ method_id: 'bank_transfer', bank_last5: '54321', ...fields })) form.set(key, value);
  form.set('file', new File([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1])], 'secret-proof.png', { type: 'image/png' }));
  return form;
};
await call(one, '/api/fees', { form: payment({ fee_id: feeId, amount: '499' }), status: 409 });
assert.equal((await list(one)).items.length, 1, '登記失敗不通知');
await call(one, '/api/fees', { form: payment({ fee_id: feeId, amount: '500' }), status: 201 });
mine = await list(one);
assert.deepEqual([mine.items[0].type, mine.items[0].title, mine.items[0].target_url], ['fee.registered', '繳費登記已完成', '/fees?fee=' + feeId]);
assert.match(mine.items[0].body, /合成隊費.*不代表財務已核對入帳/);
await call(one, '/api/fees', { form: payment({ fee_id: feeId, amount: '500' }), status: 200 });
assert.equal((await list(one)).items.length, 2, '重新上傳證明不重複通知');
const finance = await signIn('finance');
await call(finance, '/api/admin/fees/' + feeId + '/entries/m2/payment', { form: payment({ version: '1', paid_amount: '500' }), status: 201 });
assert.equal((await list(two)).items[0].title, '財務已為你登記繳費');
assert.doesNotMatch(JSON.stringify(db.prepare('SELECT * FROM notifications').all()), /54321|secret-proof|合成真名|fee-proofs/, '不含繳費明細與個資');

// ---- 分頁、全部已讀 ----
const add = db.prepare("INSERT INTO notifications(account_id,type,title,event_key,created_at) VALUES (?,'test.synthetic',?,?,'2026-01-01T00:00:00Z')");
for (let i = 1; i <= 45; i++) add.run(uuid(2), '合成' + i, 'k' + i);
const seen = [];
for (let query = ''; query !== null;) { const page = await list(one, query); assert.ok(page.items.length <= 20); seen.push(...page.items.map(item => item.id)); query = page.next ? '?before=' + page.next : null; }
assert.equal(seen.length, 47);
assert.deepEqual(seen, [...new Set(seen)].sort((a, b) => b - a), '由新到舊、不重複');
add.run(uuid(2), '開啟清單之後才到', 'late');
assert.equal((await data(one, '/api/notifications/read', { body: { through: seen[0] } })).unread, 1, '全部已讀不含尚未看到的新通知');
assert.throws(() => add.run(uuid(2), '重複', 'late'), /UNIQUE/);
assert.throws(() => db.prepare("INSERT INTO notifications(account_id,type,title,event_key,created_at,target_url) VALUES (?,'x','x','x','t','//evil.invalid')").run(uuid(2)), /CHECK/);

// ---- 斷線期間與服務異常 ----
phone.peer.close(1006);
laptop.peer.close(1006);
realtimeDown = true;
const errorLog = console.error; console.error = () => {};
const secondRace = await data(owner, '/api/admin/races', { body: { name: '斷線賽事' }, status: 201 });
await call(owner, '/api/admin/races/' + secondRace.id + '/entries', { body: { member_ids: ['m1'] }, status: 200 });
console.error = errorLog;
assert.equal((await list(one)).items[0].body.slice(0, 6), '「斷線賽事」', '即時服務異常時業務與通知照常');
realtimeDown = false;
const again = await open(one);
const status = await data(one, '/api/notifications/count');
assert.match(status.session, /^[a-f0-9]{16}$/);
for (const path of ['/home', '/central', '/river']) {
  const response = await call(one, path);
  const header = await response.text();
  assert.match(header, new RegExp('data-header-session="' + status.session + '"'));
  assert.match(header, /data-notifications><button/, '登入時鈴鐺直接顯示');
  const prepaint = header.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(prepaint, '首次繪製前用行內腳本還原快取');
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256').update(prepaint).digest('base64');
  assert.ok(response.headers.get('Content-Security-Policy').includes("'sha256-" + hash + "'"), '固定腳本有相符 CSP 雜湊');
  assert.doesNotMatch(response.headers.get('Content-Security-Policy'), /unsafe-inline/);
  assert.match(header, /href="\/page-transition\.css\?v=[a-f0-9]{12}"/);
}
const otherHeader = await (await call(two, '/home')).text();
assert.doesNotMatch(otherHeader, new RegExp('data-header-session="' + status.session + '"'), '不同登入不共用快取代號');

assert.deepEqual(status, { signed_in: true, viewer: 'member', name: '暱稱1', unread: 2, realtime: true, session: status.session }, '重新連線後未讀正確');
delete env.REALTIME;
await open(one, 503);
assert.deepEqual(await data(one, '/api/notifications/count'), { signed_in: true, viewer: 'member', name: '暱稱1', unread: 2, realtime: false, session: status.session });
assert.equal((await data(one, '/api/notifications/read', { body: { through: 999999 } })).unread, 0, '沒有即時服務仍可標為已讀');
env.REALTIME = REALTIME;
// 通知寫入失敗不影響業務。
db.exec('ALTER TABLE notifications RENAME TO notifications_x');
console.error = () => {};
await call(owner, '/api/admin/races/' + secondRace.id + '/entries', { body: { member_ids: ['m1', 'm2'] }, status: 200 });
console.error = errorLog;
assert.equal(row('SELECT count(*) n FROM race_entries WHERE race_id=?', secondRace.id).n, 2);
db.exec('ALTER TABLE notifications_x RENAME TO notifications');

// ---- 前端不能送出操作；連線數上限 ----
objects.get(uuid(2)).object.webSocketMessage(again.peer, '{"type":"notifications.changed"}');
assert.equal(again.closedWith, 1008);
const many = [];
for (let i = 0; i < 12; i++) many.push(await open(one));
assert.equal(many.filter(socket => socket.closedWith === null).length, 10);
assert.equal(many.filter(socket => socket.closedWith === 4429).length, 2);

// ---- 失效的登入 ----
const publish = async () => { db.prepare("DELETE FROM race_entries WHERE member_id='m1' AND race_id=?").run(secondRace.id); await call(owner, '/api/admin/races/' + secondRace.id + '/entries', { body: { member_ids: ['m1', 'm2'] }, status: 200 }); };
const sessionA = await signIn('one'), sessionB = await signIn('one');
const [a, b] = [await open(sessionA), await open(sessionB)];
await call(sessionA, '/api/logout', { body: {}, status: 200 });
assert.deepEqual([a.closedWith, b.closedWith], [4401, null], '登出只關閉該次登入的連線');
await publish();
assert.deepEqual([a.received, b.received], [[revoked], [changed]]);
// 沒有經過網站流程的失效（例如 MCP 或直接改資料庫）：送出前重新驗證，仍收不到。
for (const [breakIt, restore] of [["UPDATE accounts SET active=0", "UPDATE accounts SET active=1"], ["UPDATE accounts SET auth_version=auth_version+1", null], ["UPDATE sessions SET expires_at=1", null]]) {
  const cookie = await signIn('one');
  const socket = await open(cookie);
  db.exec(breakIt + (breakIt.includes('sessions') ? " WHERE account_id='" : " WHERE id='") + uuid(2) + "'");
  await publish();
  assert.ok(!socket.received.includes(changed), breakIt);
  await objects.get(uuid(2)).object.deliver(uuid(2), changed);
  assert.deepEqual([socket.closedWith, socket.received], [4401, [revoked]], breakIt);
  await call(cookie, '/api/notifications', { status: 401 });
  await open(cookie, 401);
  if (restore) db.exec(restore + " WHERE id='" + uuid(2) + "'");
}
const beforeDisable = row('SELECT count(*) n FROM notifications WHERE account_id=?', uuid(2)).n;
const live = await open(await signIn('one'));
await call(owner, '/api/admin/accounts/' + uuid(2), { method: 'PATCH', body: { version: row('SELECT version FROM accounts WHERE id=?', uuid(2)).version, active: false }, status: 200 });
assert.equal(live.closedWith, 4401, '後台停用立即關閉連線');
await publish();
assert.equal(row('SELECT count(*) n FROM notifications WHERE account_id=?', uuid(2)).n, beforeDisable, '停用帳號不新增通知');
db.prepare('UPDATE accounts SET active=1,must_change=1 WHERE id=?').run(uuid(2));
const pending = await signIn('one');
await open(pending, 403);
await call(pending, '/api/notifications', { status: 403 });
assert.deepEqual(await data(pending, '/api/notifications/count'), { signed_in: false });

// ---- 站主 MCP 加入名單同樣會通知；外部不能直接呼叫物件 ----
const twoBefore = (await list(two)).items.length;
const mcpRace = await data(owner, '/api/admin/races', { body: { name: 'MCP 賽事' }, status: 201 });
const response = await worker.fetch(new Request(origin + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'race_manage', arguments: { action: 'add_member', race_id: mcpRace.id, member_id: 'm2' } } }) }), env);
assert.ok(!(await response.json()).result.isError);
assert.equal((await list(two)).items.length, twoBefore + 1);
assert.equal((await call(null, '/publish', { method: 'POST', body: {} })).status, 404);
assert.match((await call(null, '/connect')).headers.get('Content-Type'), /text\/html/, '是連接 AI 的頁面，不會轉到即時連線物件');
assert.ok(!JSON.stringify([...objects.values()].map(({ sockets }) => sockets.map(socket => socket.attachment))).includes('__Host'), '連線不保存 Cookie');

// ---- 頁首快取：只在同一次登入還原；尚未確認通知 API 時就帶出頭像 ----
{
  const source = readFileSync(new URL('shared/navigation.js', root), 'utf8');
  const snippet = source.slice(source.indexOf('// 頁首快取'), source.indexOf('// 其他畫面的 LINE 頭像'));
  const prepaint = readFileSync(new URL('shared/header-prepaint.js', root), 'utf8');
  const store = new Map();
  const thumbnail = 'data:image/jpeg;base64,AAAA';
  const profile = { session: 'a', name: '合成甲', picture: '/api/me/photo/p1?inline=1', unread: 5 };
  const seed = () => {
    store.set('rp-header', JSON.stringify(profile));
    store.set('rp-avatar', JSON.stringify({ url: profile.picture, data: thumbnail }));
  };
  function visit(session) {
    const handlers = {};
    const avatar = { get textContent() { return this.text ?? ''; }, set textContent(value) { this.text = value; this.replaceChildren(); },
      childNodes: [], replaceChildren(...nodes) { this.childNodes = nodes; this.image = nodes[0]; },
      querySelector: () => avatar.image?.preview ? avatar.image : null, contains: image => avatar.image === image };
    const badge = { hidden: true }, name = {}, summary = { setAttribute() {} }, logout = { addEventListener() {} };
    const menu = { querySelector: selector => ({ '[data-account-initial]': avatar, '[data-account-name]': name, summary, '[data-account-logout]': logout })[selector] };
    const emit = (type, detail) => { for (const run of handlers[type] ?? []) run({ detail }); };
    class FakeImage {
      set src(url) { this.url = url; this.onload?.(); }
      setAttribute(name) { if (name === 'data-header-preview') this.preview = true; }
      addEventListener() {}
      complete = true;
      naturalWidth = 108;
    }
    const header = { dataset: { headerSession: session }, querySelector: selector => selector === '[data-unread]' ? badge : menu.querySelector(selector) };
    const context = vm.createContext({
      document: { querySelector: selector => selector === '.top' ? header : menu, createElement: () => new FakeImage(),
        querySelectorAll: () => [], addEventListener: (type, run) => (handlers[type] ??= []).push(run) },
      sessionStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value), removeItem: key => store.delete(key) },
      Image: FakeImage, t: key => key
    });
    vm.runInContext(prepaint, context);
    const firstImage = avatar.image, firstUnread = badge.textContent;
    vm.runInContext(snippet, context);
    return { cache: context.rpHeader, avatar, name, emit, firstImage, firstUnread };
  }
  seed();
  let view = visit('a');
  assert.equal(view.name.textContent, profile.name);
  assert.equal(view.firstImage.url, thumbnail, '不等共用 JS 就顯示原本的縮圖');
  assert.equal(view.firstUnread, 5, '不等共用 JS 就顯示未讀數');
  assert.equal(view.avatar.image, view.firstImage, '後續 JS 接手同一張照片');
  assert.equal(view.cache.current().unread, 5);
  view.cache.patch({ unread: 2 });
  assert.equal(JSON.parse(store.get('rp-header')).unread, 2);
  view.cache.update({ ...profile, picture: null, unread: 0 });
  view.emit('rp:picture', null);
  assert.equal(JSON.parse(store.get('rp-header')).picture, null);
  assert.equal(store.has('rp-avatar'), false, '照片移除時丟掉縮圖');
  seed();
  view = visit('b');
  assert.equal(view.cache.current(), null);
  assert.equal(view.avatar.image, undefined, '切換帳號不顯示先前照片');
  assert.equal(store.has('rp-avatar'), false);
  seed();
  view = visit('');
  assert.equal(view.cache.current(), null, '訪客不還原快取');
  seed();
  view = visit('a');
  view.emit('rp:session', '/logout');
  view.emit('rp:viewer', 'guest');
  assert.equal(store.size, 0, '登出清除頁首及照片快取');
}

// ---- 通知面板：先列 10 則，未讀數與鈴鐺一致 ----
async function openPanel({ total, unread, pages = [[...Array(Math.min(total, 20)).keys()]], initialUnread }) {
  const element = () => { const handlers = {}; return { hidden: true, innerHTML: '', textContent: '', attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, addEventListener(name, handler) { handlers[name] = handler; }, querySelectorAll: () => [], handlers }; };
  const button = element(), badge = element(), panel = element();
  panel.querySelector = () => null;
  const bell = { ...element(), querySelector: selector => ({ button, '[data-unread]': badge, '[data-notification-panel]': panel })[selector] };
  const item = n => ({ id: total - n, type: 'test.synthetic', title: '第' + (n + 1) + '則', body: '', target_url: null, created_at: '2026-12-23T06:00:00.000Z', read_at: unread.includes(n) ? null : 'x' });
  const replies = { '/api/notifications/count': { signed_in: true, viewer: 'member', name: 'x', unread: unread.length, session: 's' }, '/api/notifications': { items: pages[0].map(item), next: pages[1] ? 5 : null, unread: unread.length }, '/api/notifications?before=5': { items: (pages[1] ?? []).map(item), next: null, unread: unread.length } };
  replies['/api/notifications/read'] = { unread: 0 };
  const result = {};
  const context = vm.createContext({ document: { querySelector: () => bell, addEventListener() {}, dispatchEvent() {}, hidden: false }, location: { href: 'https://test.invalid/home' }, URL, CustomEvent: class {}, navigator: {}, siteRealtime: { start() {}, stop() {} },
    window: { addEventListener() {} }, rpHeader: initialUnread === undefined ? undefined : { current: () => ({ session: 's', unread: initialUnread }), patch() {}, update() {} },
    devicePush: { reset() {}, reminder: () => '', sync: async () => {}, load: async () => {}, clear() {}, view: () => '', notice: () => '', toggle: () => '<button data-push="enable">' }, fetch: async (path, init) => { if (init?.body) result.marked = JSON.parse(init.body); return { ok: true, json: async () => structuredClone(replies[path]) }; } });
  vm.runInContext(browserI18n() + readFileSync(new URL('modules/notifications/client.js', root), 'utf8'), context);
  if (initialUnread !== undefined) assert.equal(badge.textContent, initialUnread, '不等通知 API 就顯示快取未讀數');
  const settle = () => new Promise(resolve => setTimeout(resolve, 5));
  await settle(); button.handlers.click(); await settle();
  const press = async (name, dataset = {}) => { const target = { dataset, hasAttribute: attribute => attribute === name, closest: selector => selector === 'button' ? target : null }; await panel.handlers.click({ target }); await settle(); };
  return Object.assign(result, { badge, panel, press, toggle: async () => { button.handlers.click(); await settle(); }, rows: () => (panel.innerHTML.match(/<li/g) ?? []).length });
}
let view = await openPanel({ total: 10, unread: [0], initialUnread: 8 });
assert.deepEqual([view.rows(), view.badge.textContent, view.badge.hidden], [10, 1, false]); assert.match(view.panel.innerHTML, /data-read-all>全部已讀<[\s\S]*<ul>/, '在標題右側'); assert.doesNotMatch(view.panel.innerHTML, /data-more|data-older/);
view = await openPanel({ total: 12, unread: [] });
assert.deepEqual([view.rows(), view.badge.hidden], [10, true]); assert.match(view.panel.innerHTML, /data-more>顯示更多</); assert.doesNotMatch(view.panel.innerHTML, /data-read-all/, '沒有未讀就不顯示'); assert.match(view.panel.innerHTML, /notification-head">[^\n]*data-push="enable"[^\n]*<\/div>/, '沒有未讀時，推播鈴鐺照樣在標題列');
view = await openPanel({ total: 25, unread: [0, 1, 10, 11, 22], pages: [[...Array(20).keys()], [20, 21, 22, 23, 24]] });
assert.deepEqual([view.rows(), view.badge.textContent], [10, 5]);
assert.match(view.panel.innerHTML, /還有 3 則未讀/, '看得到 2 則＋其餘 3 則＝鈴鐺的 5 則，含尚未載入的'); assert.doesNotMatch(view.panel.innerHTML, /data-older/);
await view.press('data-more'); assert.equal(view.rows(), 20); assert.match(view.panel.innerHTML, /data-older/); assert.doesNotMatch(view.panel.innerHTML, /data-more/);
await view.press('data-older'); assert.equal(view.rows(), 25);
await view.toggle(); await view.toggle(); assert.equal(view.rows(), 10, '重新打開恢復為 10 則');
await view.press('data-read-all'); assert.deepEqual([view.badge.hidden, view.rows(), view.marked], [true, 10, { through: 25 }], '一次標記全部，含沒列出的'); assert.doesNotMatch(view.panel.innerHTML, /data-read-all|還有/);
view = await openPanel({ total: 25, unread: [22], pages: [[...Array(20).keys()], [20, 21, 22, 23, 24]] });
await view.press('data-notification-filter', { notificationFilter: 'unread' });
assert.equal(view.rows(), 0); assert.match(view.panel.innerHTML, /data-older/, '即使首批沒有未讀，仍能載入較舊未讀');
await view.press('data-older'); assert.equal(view.rows(), 1);
await view.press('data-read-all'); assert.equal(view.rows(), 0); assert.match(view.panel.innerHTML, /沒有未讀通知/);
await view.press('data-notification-filter', { notificationFilter: 'all' }); assert.equal(view.rows(), 10);
console.log('通過：站內通知、防重複、本人隔離、已讀同步、分頁、即時連線、失效身分與服務異常，以及面板先列 10 則與未讀數一致。');
