// 採買登記（0043）：多商品多尺寸、改數量、停售、上限、改價、截止、重複與同時送出、已繳款後修改、統計與 CSV，以及首頁／繳費頁／後台金額一致。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-04T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { activityRegistrationChanges };';
const { default: worker, activityRegistrationChanges } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => { db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const objects = new Map();
const ATTACHMENTS = { put: async (key, value) => { objects.set(key, value); }, get: async key => objects.has(key) ? { body: objects.get(key) } : null, delete: async key => { objects.delete(key); } };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, LINE_CHANNEL_SECRET: 'synthetic', LINE_CHANNEL_ACCESS_TOKEN: 'synthetic', RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
let replies = [];
globalThis.fetch = async (url, init) => { assert.equal(String(url), 'https://api.line.me/v2/bot/message/reply'); replies.push(...JSON.parse(init.body).messages); return new Response('{}'); };

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (let n = 1; n <= 6; n++) {
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',1,'',?)").run('m' + n, '合成真名' + n, '合成' + n, n);
  db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,emergency_contact_name,emergency_contact_phone,created_at,updated_at) VALUES (?,'0900111222','1990-01-01','聯絡人','0900333444','t','t')").run('m' + n);
}
const people = { one: ['member', 'm1'], two: ['member', 'm2'], three: ['member', 'm3'], four: ['member', 'm4'], coach: ['admin', null, 'training'], events: ['admin', null, 'activity'], race: ['admin', null, 'race'], officer: ['admin', null], finance: ['admin', null, 'finance'], owner: ['super', null] };
const hash = passwordHashOf('synthetic-pass');
const accountId = name => uuid(Object.keys(people).indexOf(name) + 1);
for (const [name, [role, member, ...codes]] of Object.entries(people)) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(accountId(name), 'user-' + name, role, hash, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(accountId(name), 'U-' + name);
  for (const code of codes) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(accountId(name), code);
}
db.exec("INSERT INTO site_settings(key,value) VALUES ('fee_registration_enabled','1')");
const cookies = {};
async function call(actor, path, status = 200, body, method = body === undefined ? 'GET' : 'POST') {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies['#'] = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
for (const name of Object.keys(people)) { await call(null, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies['#']; }
db.exec('UPDATE sessions SET expires_at=9999999999999');
async function line(name) {
  const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source: { type: 'user', userId: 'U-' + name }, message: { type: 'text', text: '我的繳費' } }] });
  replies = [];
  await worker.fetch(new Request('https://test.invalid/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': createHmac('sha256', 'synthetic').update(body).digest('base64') } }), env);
  return JSON.stringify(replies);
}
// 同一位隊員在首頁、繳費頁、LINE 與提醒看到的待繳金額必須相同。
async function owed(name) {
  const [home, fees, chat] = [await call(name, '/api/me/home'), await call(name, '/api/fees'), await line(name)];
  assert.deepEqual(home.fees, fees.summary);
  assert.equal(fees.items.reduce((sum, item) => sum + item.due, 0), fees.summary.total);
  if (fees.items.length) assert.match(chat, fees.summary.total ? new RegExp(fees.summary.count + ' 項待繳，共 NT\\$' + fees.summary.total + '[^0-9]') : /沒有待繳款項/);
  assert.equal(home.reminders.some(item => item.key === 'fees'), fees.summary.total > 0);
  return fees.summary.total;
}
const row = (query, ...args) => { const value = db.prepare(query).get(...args); return value && { ...value }; };
const count = (table, where = '1') => row(`SELECT count(*) n FROM ${table} WHERE ${where}`).n;
const proof = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])], 'p.png', { type: 'image/png' });
async function pay(name, feeId, amount, paid = amount, status = 201) {
  const form = new FormData();
  for (const [key, value] of Object.entries({ fee_id: feeId, method_id: 'line_pay', amount, paid_amount: paid })) form.set(key, String(value));
  form.set('file', proof());
  return call(name, '/api/fees', status, form);
}
const feeOf = async (name, title) => (await call(name, '/api/fees')).items.find(item => item.name === title);

const admin = '/api/admin/activities';
const view = async (name, id) => (await call(name, '/api/activities/' + id)).activity;
const detail = id => call('events', admin + '/' + id);

// ---- 建立：只有截止時間；沒有商品不能發布 ----
const base = { kind: 'general', collect: 'order', title: '新人裝備採買', registration_closes_at: '2027-01-20T23:59' };
await call('race', admin, 403, base);
await call('finance', admin, 403, base);
for (const extra of [{ start_date: '2027-02-01' }, { venue: '碼頭' }, { kind: 'race' }, { collect: 'dues' }, { collect: 'x' }]) await call('events', admin, 400, { ...base, ...extra });
let { activity: buy } = await call('events', admin, 201, base);
const path = admin + '/' + buy.id;
assert.equal(buy.collect, 'order');
await call('events', path, 400, { ...base, version: 1, collect: null }, 'PATCH');
await call('events', path + '/status', 400, { status: 'published', version: buy.version, notify: false });
const shirt = { name: '隊服上衣', amount: 600, sizes: ['S', 'M', 'L', '2XL'].map(name => ({ name, sold_out: name === '2XL' })) };
const paddle = { name: '碳纖維槳', amount: 2500, max: 1, sizes: [{ name: '46 吋' }, { name: '47 吋' }] };
const vest = { name: '救生衣', amount: 900 };
const setItems = (items, version, status = 200) => call('events', path + '/fees', status, { items, version }, 'PUT');
for (const items of [[], [{ ...vest, amount: 1.5 }], [{ ...vest, amount: -1 }], [{ ...vest, name: ' ' }], [{ ...vest, max: 0 }], [vest, vest], [{ ...shirt, sizes: [{ name: 'S' }, { name: 'S' }] }], [{ ...vest, sold_out: 'yes' }]]) await setItems(items, 0, 400);
({ activity: buy } = await setItems([shirt, paddle, vest], 0));
await setItems([vest], 0, 409);
assert.deepEqual(buy.fee.items.map(item => [item.name, item.amount, item.max, item.sizes.map(size => size.name + (size.sold_out ? 'x' : ''))]), [['隊服上衣', 600, null, ['S', 'M', 'L', '2XLx']], ['碳纖維槳', 2500, 1, ['46 吋', '47 吋']], ['救生衣', 900, null, []]]);
({ activity: buy } = await call('events', path + '/status', 200, { status: 'published', version: buy.version, notify: true }));
assert.match(row("SELECT title||body AS text FROM notifications WHERE type='activity.published' LIMIT 1").text, /採買開放登記「新人裝備採買」。1\/20（三）23:59 登記截止。/);

const pick = (item, name, size, quantity) => { const found = item.fee.items.find(entry => entry.name === name); return { item_id: found.id, size_id: size ? found.sizes.find(entry => entry.name === size).id : null, quantity }; };
const price = (item, lines) => lines.reduce((sum, line) => sum + item.fee.items.find(entry => entry.id === line.item_id).amount * line.quantity, 0);
async function order(name, list, { status = 200, total, version, next = 'joined' } = {}) {
  const item = await view(name, buy.id);
  const lines = next === 'joined' ? list.map(([product, size, quantity]) => pick(item, product, size, quantity)) : undefined;
  return call(name, '/api/me/activities/' + buy.id + '/registration', status, { status: next, version: version ?? item.my_version, ...(lines ? { lines, fee_amount: total ?? price(item, lines) } : {}) }, 'PUT');
}
const mine = async name => (await view(name, buy.id)).my_order.map(line => [line.item_name, line.size_name, line.unit_price, line.quantity]);

// ---- 多商品、多尺寸，三處金額一致 ----
const first = await order('one', [['隊服上衣', 'M', 2], ['隊服上衣', 'L', 1], ['碳纖維槳', '47 吋', 1]]);
assert.equal(first.owed.total, 4300);
assert.deepEqual(await mine('one'), [['隊服上衣', 'M', 600, 2], ['隊服上衣', 'L', 600, 1], ['碳纖維槳', '47 吋', 2500, 1]]);
assert.equal(await owed('one'), 4300);
assert.equal((await feeOf('one', '新人裝備採買')).note, '隊服上衣 M×2、隊服上衣 L×1、碳纖維槳 47 吋×1');
let report = await detail(buy.id);
assert.deepEqual([report.orders.people, report.orders.count, report.orders.total], [1, 4, 4300]);
const home = (await call('one', '/api/me/home')).activities.items.find(item => item.id === buy.id);
assert.deepEqual([home.collect, home.my_status, home.list_date, home.ended], ['order', 'joined', '2027-01-20', false]);
assert.deepEqual((await call('one', '/api/me/calendar?from=2027-01-01&to=2027-02-28')).entries.filter(entry => entry.source !== 'practice'), [], '採買不進行事曆');

// ---- 送出內容檢查：金額由伺服器重算 ----
for (const list of [[], [['隊服上衣', 'M', 0]], [['隊服上衣', 'M', 100]], [['隊服上衣', 'M', 1.5]], [['碳纖維槳', '46 吋', 1], ['碳纖維槳', '47 吋', 1]]]) await order('two', list, { status: 400 });
await order('two', [['隊服上衣', '2XL', 1]], { status: 409 });
await order('two', [['救生衣', null, 1]], { status: 409, total: 1 });
await order('two', [['隊服上衣', null, 1]], { status: 409 });
await order('two', [['救生衣', null, 1], ['救生衣', null, 1]], { status: 400 });
await call('two', '/api/me/activities/' + buy.id + '/registration', 400, { status: 'joined', version: 0 }, 'PUT');
assert.equal(count('activity_registrations'), 1);
assert.equal(count('activity_order_lines'), 3);

// ---- 改數量：不是重新報名；重複送出不留紀錄 ----
const changes = member => db.prepare('SELECT registration_version v,previous_status p,next_status n,change_type c,fee_amount a FROM activity_registration_changes WHERE activity_id=? AND member_id=? ORDER BY id').all(buy.id, member).map(item => Object.values(item));
await order('one', [['隊服上衣', 'M', 2], ['隊服上衣', 'L', 1], ['碳纖維槳', '47 吋', 1]], { version: 0 });
assert.equal(changes('m1').length, 1, '重複送出不產生異動');
await order('one', [['隊服上衣', 'M', 1], ['救生衣', null, 1]], { version: 0, status: 409 });
await order('one', [['隊服上衣', 'M', 1], ['救生衣', null, 1]]);
assert.deepEqual(changes('m1'), [[1, null, 'joined', 'status', 4300], [2, 'joined', 'joined', 'items', 1500]]);
assert.deepEqual(await mine('one'), [['隊服上衣', 'M', 600, 1], ['救生衣', null, 900, 1]]);
assert.equal(count('activity_order_lines'), 2, '只留目前版本的明細');
assert.equal(JSON.parse(row('SELECT items_json j FROM activity_registration_changes WHERE member_id=? ORDER BY id LIMIT 1', 'm1').j).length, 3, '歷史明細保留');
assert.equal(await owed('one'), 1500);
assert.deepEqual((await activityRegistrationChanges(env.DB, { activityId: buy.id })).map(item => item.next_status), ['joined'], '財務預設讀不到改數量，不會誤判為重新報名');
assert.deepEqual((await activityRegistrationChanges(env.DB, { activityId: buy.id, orderChanges: true })).map(item => item.change_type), ['status', 'items']);

// ---- 改價：不影響已送出的人；本人修改時才用新價格 ----
const items = async () => (await detail(buy.id)).activity.fee;
let fee = await items();
const stale = await view('two', buy.id);
await setItems(fee.items.map(item => item.name === '救生衣' ? { ...item, amount: 1000 } : item), fee.version);
assert.equal(await owed('one'), 1500);
assert.equal((await detail(buy.id)).orders.total, 1500);
await order('two', [['救生衣', null, 1]], { status: 409, total: price(stale, [pick(stale, '救生衣', null, 1)]) });
await order('one', [['隊服上衣', 'M', 1], ['救生衣', null, 1]], { total: 1500 });
assert.equal(await owed('one'), 1500, '數量與原合計都沒變＝重複送出，維持原價');
await order('one', [['隊服上衣', 'M', 2], ['救生衣', null, 1]], { status: 409, total: 2100 });
await order('one', [['隊服上衣', 'M', 2], ['救生衣', null, 1]]);
assert.equal(await owed('one'), 2200);

// ---- 停售：看得到、不能增加，原本登記的可以保留或減少；有人登記的不能移除 ----
fee = await items();
await setItems(fee.items.filter(item => item.name !== '救生衣'), fee.version, 409);
await setItems(fee.items.map(item => item.name === '隊服上衣' ? { ...item, sizes: item.sizes.filter(size => size.name !== 'M') } : item), fee.version, 409);
await setItems(fee.items.map(item => item.name === '救生衣' ? { ...item, sizes: [{ name: '大' }] } : item), fee.version, 409);
await setItems(fee.items.map(item => item.name === '隊服上衣' ? { ...item, sizes: item.sizes.map(size => size.name === 'M' ? { ...size, sold_out: true } : size) } : item).filter(item => item.name !== '碳纖維槳'), fee.version);
assert.deepEqual((await items()).items.map(item => item.name), ['隊服上衣', '救生衣'], '沒人登記的可以移除');
await order('two', [['隊服上衣', 'M', 1]], { status: 409 });
await order('one', [['隊服上衣', 'M', 3]], { status: 409 });
await order('one', [['隊服上衣', 'M', 1], ['隊服上衣', 'S', 1]]);
assert.equal(await owed('one'), 1200);

// ---- 兩人同時、同一人兩台裝置同時 ----
const [two, three, again] = [await view('two', buy.id), await view('three', buy.id), await view('one', buy.id)];
const send = (name, item, list) => { const lines = list.map(([product, size, quantity]) => pick(item, product, size, quantity)); return worker.fetch(new Request('https://test.invalid/api/me/activities/' + buy.id + '/registration', { method: 'PUT', headers: { Cookie: cookies[name], 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ status: 'joined', version: item.my_version, lines, fee_amount: price(item, lines) }) }), env).then(response => response.status); };
assert.deepEqual(await Promise.all([send('two', two, [['救生衣', null, 2]]), send('three', three, [['隊服上衣', 'L', 1]])]), [200, 200]);
assert.deepEqual((await Promise.all([send('one', again, [['隊服上衣', 'S', 1]]), send('one', again, [['隊服上衣', 'S', 2]])])).sort(), [200, 409], '同一人同時送出只成立一筆');
assert.equal(count('activity_order_lines', "member_id='m1'"), 1);
assert.equal(count('fee_entries', "member_id='m1'"), 1);

// ---- 取消後重新登記 ----
await order('three', null, { next: 'declined' });
assert.equal(await owed('three'), 0);
assert.deepEqual(await mine('three'), []);
assert.equal(count('activity_order_lines', "member_id='m3'"), 0);
await order('three', null, { next: 'declined' });
await order('three', [['隊服上衣', 'L', 2]]);
assert.equal(await owed('three'), 1200);
assert.deepEqual(changes('m3').map(item => item[2] + item[3]), ['joinedstatus', 'declinedstatus', 'joinedstatus']);

// ---- 已登記繳費後改數量：繳款紀錄不動，標記待財務處理 ----
const bought = await feeOf('two', '新人裝備採買');
assert.equal(bought.due, 2000);
await pay('two', bought.id, 2000);
const entry = member => row('SELECT amount_override a,paid_amount p,review_reason r,paid_at IS NOT NULL ok FROM fee_entries WHERE member_id=? AND fee_id=?', member, bought.id);
await order('two', [['救生衣', null, 1]]);
assert.deepEqual(entry('m2'), { a: 1000, p: 2000, r: 'amount_changed', ok: 1 });
assert.equal(await owed('two'), 0);
await order('two', [['救生衣', null, 3]]);
assert.deepEqual(entry('m2'), { a: 3000, p: 2000, r: 'amount_changed', ok: 1 });
assert.equal(await owed('two'), 1000);
await order('two', null, { next: 'declined' });
assert.deepEqual(entry('m2'), { a: 0, p: 2000, r: 'cancelled', ok: 1 });
await order('two', [['救生衣', null, 2]]);
assert.deepEqual(entry('m2'), { a: 2000, p: 2000, r: null, ok: 1 });

// ---- 幹部：統計、代為登記、CSV、權限 ----
report = await detail(buy.id);
assert.deepEqual(report.orders.items.map(line => [line.name, line.size, line.quantity]).slice(-2), [['隊服上衣', 'L', 2], ['救生衣', null, 2]]);
assert.equal(report.orders.total, report.members.reduce((sum, member) => sum + (member.status === 'joined' ? member.fee_amount : 0), 0));
assert.equal(report.orders.total, (await call('finance', '/api/admin/fees')).items.find(item => item.name === '新人裝備採買').total_amount, '後台與財務一致');
assert.deepEqual(report.members.filter(member => member.lines.length).map(member => [member.member_id, member.paid]), [['m1', false], ['m2', true], ['m3', false]]);
assert.doesNotMatch(JSON.stringify(report), /payment_method|bank_last5|proof/, '活動幹部看不到繳款方式與證明');
const staff = async (member, list, { status = 200, next = 'joined', total } = {}) => {
  const { activity, members } = await detail(buy.id);
  const lines = list?.map(([product, size, quantity]) => pick(activity, product, size, quantity));
  return call('events', path + '/registrations', status, { member_id: member, status: next, version: members.find(item => item.member_id === member).version, ...(lines ? { lines, fee_amount: total ?? price(activity, lines) } : {}) }, 'PUT');
};
await staff('m4', undefined, { status: 400 });
await staff('m4', [['救生衣', null, 1]], { status: 409, total: 0 });
await staff('m4', [['救生衣', null, 1]]);
await staff('m4', [['救生衣', null, 2]]);
assert.deepEqual(db.prepare("SELECT title FROM notifications n JOIN accounts a ON a.id=n.account_id WHERE a.member_id='m4' AND n.type='activity.registration_changed' ORDER BY n.id").all().map(item => item.title), ['幹部已為你登記採買', '幹部已修改你的採買登記']);
const csv = await call('events', path + '/orders');
assert.match(csv, /"流水號","綽號","品項","尺寸","單價","數量","小計"/);
assert.match(csv, /"4","合成4","救生衣","","1000","2","2000","2000","未繳"/);
assert.match(csv, /"2","合成2","救生衣","","1000","2","2000","2000","已登記繳費"/);
assert.doesNotMatch(csv, /合成真名|0900/);
for (const name of ['one', 'coach', 'race']) { await call(name, path, 403); await call(name, path + '/orders', 403); }
const ordinary = (await call('events', admin, 201, { kind: 'general', title: '一般', registration_closes_at: '2027-01-20T23:59' })).activity;
await call('events', admin + '/' + ordinary.id + '/orders', 404);
assert.equal(ordinary.collect, null);

// ---- 真人（一般編號）從頭到尾：報名收費活動、改採買數量、取消，應收都正確而且只有一筆 ----
{
  const dinner = (await call('events', admin, 201, { kind: 'general', title: '一般聚餐', start_date: '2027-02-01', registration_closes_at: '2027-01-20T23:59' })).activity;
  const priced = (await call('events', admin + '/' + dinner.id + '/fees', 200, { mode: 'priced', version: 0, options: [{ name: '餐費', amount: 600 }] }, 'PUT')).activity;
  await call('events', admin + '/' + dinner.id + '/status', 200, { status: 'published', version: priced.version, notify: false });
  const [option] = priced.fee.options;
  const reply = async next => call('four', '/api/me/activities/' + dinner.id + '/registration', 200, { status: next, version: (await view('four', dinner.id)).my_version, ...(next === 'joined' ? { fee_option_id: option.id, fee_amount: option.amount } : {}) }, 'PUT');
  const entries = () => db.prepare("SELECT f.name,e.amount_override FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id WHERE e.member_id='m4' ORDER BY f.name").all().map(item => Object.values(item));
  await order('four', null, { next: 'declined' }); // 前面登記過的先取消
  const earlier = row("SELECT max(id) id FROM fee_entry_changes WHERE member_id='m4'").id;
  assert.deepEqual([await owed('four'), entries()], [0, []]);
  await reply('joined'); await reply('joined');
  assert.deepEqual([await owed('four'), entries()], [600, [['一般聚餐', 600]]]);
  await order('four', [['救生衣', null, 2]]);
  const vests = (await owed('four')) - 600;
  await order('four', [['救生衣', null, 3]]);
  assert.equal((await owed('four')) - 600, vests / 2 * 3, '加買');
  await order('four', [['救生衣', null, 1]]);
  assert.equal((await owed('four')) - 600, vests / 2, '減少');
  assert.deepEqual(entries(), [['一般聚餐', 600], ['新人裝備採買', vests / 2]]);
  await reply('declined');
  assert.equal(await owed('four'), vests / 2);
  await order('four', null, { next: 'declined' });
  assert.deepEqual([await owed('four'), entries()], [0, []]);
  const history = db.prepare("SELECT previous_amount p,next_amount n FROM fee_entry_changes WHERE member_id='m4' AND id>? ORDER BY id").all(earlier).map(item => item.n - item.p);
  assert.deepEqual([history.length, history.reduce((sum, value) => sum + value, 0)], [6, 0], '每次變動都有紀錄，加總回到 0');
}

// ---- 草稿可刪除，商品與尺寸一併移除 ----
const draft = (await call('events', admin, 201, { ...base, title: '草稿採買' })).activity;
const built = (await call('events', admin + '/' + draft.id + '/fees', 200, { items: [shirt], version: 0 }, 'PUT')).activity;
await call('events', admin + '/' + draft.id, 200, { version: built.version }, 'DELETE');
assert.equal(count('fee_activity_items', "activity_id='" + draft.id + "'"), 0);

// ---- 截止後：不能登記、修改、取消，由幹部處理；列為已結束 ----
at('2027-01-21T00:30');
await order('four', [['救生衣', null, 1]], { status: 409 });
await order('one', [['隊服上衣', 'S', 3]], { status: 409 });
await order('one', null, { next: 'declined', status: 409 });
assert.equal((await view('one', buy.id)).ended, true);
assert.ok(!(await call('one', '/api/me/home')).activities.items.some(item => item.id === buy.id));
assert.ok(await owed('one') > 0, '截止後未繳仍列在應繳');
await staff('m1', undefined, { next: 'declined' });
assert.equal(await owed('one'), 0);

// ---- 整場取消：未繳一併取消，已登記的交給財務 ----
({ activity: buy } = await detail(buy.id));
await call('events', path + '/status', 200, { status: 'cancelled', version: buy.version, notify: false });
assert.equal(await owed('three'), 0);
assert.equal(entry('m2').r, 'cancelled');
assert.equal((await detail(buy.id)).orders.total, 0);
db.exec('PRAGMA foreign_key_check');
console.log('通過：採買的多商品多尺寸、改數量、取消後重新登記、上限、停售、改價、截止、重複與同時送出、已繳款後修改、代為登記、統計與 CSV、權限，以及首頁／繳費頁／後台金額一致。');
