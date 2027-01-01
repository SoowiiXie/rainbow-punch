// 意見信箱：匿名送出後整個資料庫與記錄檔都對不回本人、具名只留暱稱、權限、通知、標記處理、頁面與不外流。全部使用合成資料。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(read('drizzle/' + name));
const statement = (query, args = []) => {
  const run = () => { const handle = db.prepare(query); return handle.columns().length ? { results: handle.all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } }; };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const env = { DB: { prepare: statement, batch: async list => list.map(item => item.run()) }, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const rows = (query, ...args) => db.prepare(query).all(...args).map(item => ({ ...item }));

const people = { owner: ['super', 1], reader: ['admin', 2], other: ['admin', 3], one: ['member', 4], two: ['member', 5] };
const hash = passwordHashOf('synthetic-pass');
for (const [name, [role, n]] of Object.entries(people)) {
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,notes,active) VALUES (?,?,?,'','',1)").run('m-' + name, '合成姓名' + n, '合成暱稱' + n);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(n), 'user-' + name, role, hash, 'm-' + name);
}
db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES (?,'feedback'),(?,'administration')").run(uuid(2), uuid(3));
const cookies = {};
async function call(actor, path, { method, body, status = 200 } = {}) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin', 'CF-Connecting-IP': '192.0.2.77' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { headers, method: method ?? (body === undefined ? 'GET' : 'POST'), body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, `${actor} ${path} ${text.slice(0, 160)}`);
  return { text, data: response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : null, cookie: response.headers.get('Set-Cookie') };
}
for (const name of Object.keys(people)) cookies[name] = (await call(null, '/api/session', { body: { username: 'user-' + name, password: 'synthetic-pass' } })).cookie.split(';')[0];

// 整個資料庫的內容；送出前後相減，就是送出這個動作留下的所有東西。
const tables = rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(item => item.name);
const snapshot = () => new Map(tables.map(name => [name, rows(`SELECT * FROM "${name}"`).map(item => JSON.stringify(item))]));
const added = (before, after) => Object.fromEntries(tables.map(name => [name, after.get(name).filter(item => !before.get(name).includes(item))]).filter(([, list]) => list.length));
const logs = [];
for (const level of ['log', 'warn', 'error']) console[level] = (original => (...args) => { logs.push(args.join(' ')); if (!mute) original(...args); })(console[level]);
let mute = true;
const send = (actor, text, anonymous, status = 201) => call(actor, '/api/feedback', { body: { text, anonymous }, status });

// ---- 匿名：兩個人送出留下的東西一模一樣，找不到任何身分 ----
const identity = name => [uuid(people[name][1]), 'm-' + name, 'user-' + name, '合成姓名' + people[name][1], '合成暱稱' + people[name][1], '192.0.2.77'];
const traces = [];
for (const name of ['one', 'two', 'reader']) {
  const before = snapshot();
  assert.deepEqual((await send(name, '  合成匿名意見\r\n第二行  ', true)).data, { ok: true }, '回應不帶編號');
  const change = added(before, snapshot());
  assert.deepEqual(Object.keys(change).sort(), ['feedback', 'notifications'], '只多了意見與通知，沒有操作紀錄與頻率紀錄');
  const [item] = change.feedback.map(JSON.parse);
  assert.deepEqual([change.feedback.length, item.body, item.nickname, item.handled], [1, '合成匿名意見\n第二行', null, 0]);
  assert.match(item.feedback_date, /^\d{4}-\d{2}-\d{2}$/, '只有日期');
  assert.doesNotMatch(change.feedback[0], /T\d{2}:/);
  const notices = change.notifications.map(JSON.parse);
  assert.deepEqual(notices.map(entry => entry.account_id).sort(), [uuid(1), uuid(2)], '具權限的人都收到，送出的人自己有權限也一樣');
  for (const entry of notices) {
    assert.deepEqual([entry.type, entry.title, entry.body, entry.target_url], ['feedback.received', '收到一則新意見', '', '/central?admin=feedback']);
    assert.match(entry.created_at, /T\d{2}:00:00\.000Z$/, '通知只到整點');
    assert.ok(!JSON.stringify(entry).includes(item.id), '通知對不回是哪一則');
  }
  if (name !== 'reader') for (const value of identity(name)) assert.ok(!JSON.stringify(change).includes(value), name + ' ' + value);
  traces.push(JSON.stringify([Object.keys(item), notices.map(entry => Object.keys(entry))]));
}
assert.equal(new Set(traces).size, 1, '誰送的，留下的欄位都一樣');
assert.deepEqual(rows('PRAGMA table_info(feedback)').map(column => column.name), ['id', 'body', 'nickname', 'feedback_date', 'handled'], '新增欄位前先看模組 README 的匿名規則');
assert.throws(() => db.prepare('SELECT rowid FROM feedback').all(), /rowid/, '沒有寫入順序');

// 寫入或通知失敗時，記錄檔也沒有身分與內容。
const { DB } = env;
for (const pattern of [/INTO notifications/, /INTO feedback/]) {
  env.DB = { ...DB, prepare: query => { if (pattern.test(query)) throw new Error('合成故障'); return DB.prepare(query); } };
  await send('one', '合成故障時的意見', true, pattern.source.includes('feedback') ? 500 : 201);
}
env.DB = DB;
assert.ok(logs.length >= 2);
for (const value of [...identity('one'), '合成故障時的意見']) assert.ok(!logs.join('\n').includes(value), '記錄檔出現 ' + value);
mute = false;
const wrangler = JSON.parse(read('wrangler.jsonc').replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'));
assert.equal(wrangler.observability.logs.invocation_logs, false, '請求紀錄有 IP 與毫秒時間，打開後匿名就對得回本人');

// ---- 具名與輸入檢查 ----
await send('two', '合成具名意見', false);
assert.deepEqual(rows("SELECT nickname FROM feedback WHERE body='合成具名意見'"), [{ nickname: '合成暱稱5' }]);
await send('one', '字'.repeat(2000), true);
await send('one', '😀'.repeat(2000), true);
await send('one', '字'.repeat(2001), true, 400);
await send('one', ' \n ', true, 400);
for (const anonymous of [undefined, 'true', null]) await send('one', '沒說匿名或具名', anonymous, 400);
await call(null, '/api/feedback', { body: { text: 'x', anonymous: true }, status: 401 });
await call('one', '/api/feedback', { status: 405 });

// ---- 幹部：權限、排序、篩選、標記 ----
for (const [name, status] of [['owner', 200], ['reader', 200], ['other', 403], ['one', 403], [null, 401]]) await call(name, '/api/admin/feedback', { status });
db.exec("INSERT INTO feedback VALUES ('" + uuid(900) + "','較早的合成意見',NULL,'2020-01-01',0)");
const first = (await call('reader', '/api/admin/feedback')).data;
assert.deepEqual([first.open, first.total, first.page, first.pages, first.items.at(-1).body], [first.items.length, first.items.length, 1, 1, '較早的合成意見'], '新的在前');
assert.deepEqual(Object.keys(first.items[0]).sort(), ['body', 'date', 'handled', 'id', 'nickname']);
const path = '/api/admin/feedback/' + uuid(900);
for (const [name, status] of [['other', 403], ['one', 403], [null, 401]]) await call(name, path, { method: 'PATCH', body: { handled: true }, status });
await call('reader', path, { method: 'PATCH', body: { handled: true } });
assert.ok(!(await call('reader', '/api/admin/feedback?status=open')).data.items.some(item => item.id === uuid(900)));
const all = (await call('owner', '/api/admin/feedback?status=all')).data;
assert.deepEqual([all.items.at(-1).handled, all.total - all.open], [true, 1]);
await call('owner', path, { method: 'PATCH', body: { handled: false } });
assert.equal((await call('owner', '/api/admin/feedback')).data.open, first.open);
await call('owner', path, { method: 'PATCH', body: { handled: 1 }, status: 400 });
await call('owner', '/api/admin/feedback/' + uuid(901), { method: 'PATCH', body: { handled: true }, status: 404 });
for (let n = 0; n < 40; n++) db.prepare("INSERT INTO feedback VALUES (?,'分頁',NULL,'2019-01-01',0)").run(uuid(1000 + n));
const second = (await call('owner', '/api/admin/feedback?page=2')).data;
assert.deepEqual([second.pages, second.items.length], [2, first.open + 40 - 30]);
const webFirst = (await call('owner', '/api/admin/feedback?page_size=10')).data;
const webSecond = (await call('owner', '/api/admin/feedback?page_size=10&page=2')).data;
assert.deepEqual([webFirst.pages, webFirst.items.length, webSecond.items.length], [Math.ceil((first.open + 40) / 10), 10, 10]);
assert.equal(webFirst.open, first.open + 40);
assert.ok(webSecond.items.every(item => !webFirst.items.some(previous => previous.id === item.id)));
assert.ok(!rows("SELECT action FROM audit_log").some(item => /feedback/.test(item.action)));

// ---- 頁面與入口 ----
const guest = (await call(null, '/feedback')).text;
assert.match(guest, /next=\/feedback/); assert.doesNotMatch(guest, /feedback\.js/);
const page = (await call('one', '/feedback')).text;
assert.match(page, /id="feedback-app"/); assert.match(page, /\/feedback\.js/);
const accountMenu = page.match(/data-account-menu[\s\S]*?<div class="account-panel">([\s\S]*?)<\/header>/)[1];
assert.match(accountMenu, /<a href="\/feedback"[^>]*>/, "個人選單保留意見信箱入口");
assert.match(accountMenu, /class="language-links"/, "仍可切換語言");
assert.match(page, /<button[^>]*data-account-logout/, "仍可登出");
const client = (await call(null, '/feedback.js')).text;
const texts = JSON.parse(read('i18n/feedback.json'));
for (const [key, text] of [['anonymous_text', '系統不會記錄是誰寫的，幹部和管理員都查不到。'], ['named_text', '幹部會看到你的暱稱。'], ['send_anonymous', '匿名送出'], ['send_named', '具名送出'], ['ai_note', '負責的幹部可能用自己的 AI 助理整理意見，內容會傳給該 AI 公司。請不要寫電話、證號這類個人資料。']]) {
  assert.equal(texts['feedback.' + key][0], text);
  assert.ok(client.includes("t('feedback." + key + "')"), key);
}
assert.doesNotMatch(client, /localStorage|sessionStorage/, '不留草稿');
assert.match((await call(null, '/feedback.css')).text, /feedback-choice/);

// 推播點了直接打開後台意見信箱。
const listeners = {}, opened = [], shown = [];
vm.runInNewContext((await call(null, '/sw.js')).text, { setTimeout: () => {}, fetch: async () => ({ ok: true, json: async () => ({ items: [{ type: 'feedback.received', read_at: null }] }) }),
  self: { addEventListener: (name, handler) => { listeners[name] = handler; }, registration: { showNotification: async (...args) => { shown.push(args); } }, clients: { matchAll: async () => [], openWindow: async url => { opened.push(url); } } } });
let work;
listeners.push({ waitUntil: promise => { work = promise; } }); await work;
assert.equal(shown[0][1].body, '收到一則新意見。');
listeners.notificationclick({ notification: { close() {}, data: shown[0][1].data }, waitUntil: promise => { work = promise; } }); await work;
assert.deepEqual(opened, ['/central?admin=feedback']);

// ---- 不進匯出與 LINE Bot；AI 只有具權限的人能用，見 tests/connect.mjs ----
assert.doesNotMatch((await call('owner', '/api/admin/export')).text, /合成匿名意見|合成具名意見|較早的合成意見|"feedback"/);
for (const folder of ['modules/line', 'modules/export'])
  for (const file of readdirSync(new URL(folder + '/', root), { recursive: true }).filter(name => name.endsWith('.js'))) assert.doesNotMatch(read(folder + '/' + file), /feedback/, folder + '/' + file);

console.log('通過：匿名不留任何身分與時刻、具名只留暱稱、權限與標記、通知與推播、頁面入口、不進匯出與 LINE。');
