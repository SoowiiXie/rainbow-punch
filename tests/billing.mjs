// 2.0 第七階段 7-10：活動收費方案、報名與意願連動的應收、登記後的差額與取消、權限，以及首頁／繳費頁／LINE 金額一致。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-04T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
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

// ---- 活動：建立、設定費用 ----
const admin = '/api/admin/activities';
async function event(actor, kind, title, fees) {
  let { activity } = await call(actor, admin, 201, { kind, title, start_date: '2027-02-20', registration_closes_at: '2027-02-01T12:00', modification_closes_at: '2027-02-10T12:00' });
  if (fees) ({ activity } = await call(actor, admin + '/' + activity.id + '/fees', 200, { version: 0, ...fees }, 'PUT'));
  return (await call(actor, admin + '/' + activity.id + '/status', 200, { status: 'published', version: activity.version, notify: false })).activity;
}
const view = async (name, id) => (await call(name, '/api/activities/' + id)).activity;
async function register(name, id, next, { status = 200, option, amount } = {}) {
  const item = await view(name, id);
  const chosen = item.fee?.options.find(entry => entry.name === option) ?? (item.fee?.options.length === 1 ? item.fee.options[0] : null);
  return call(name, '/api/me/activities/' + id + '/registration', status, { status: next, version: item.my_version, ...(next === 'joined' && chosen ? { fee_option_id: chosen.id, fee_amount: amount ?? chosen.amount } : {}) }, 'PUT');
}
const plain = await event('events', 'general', '沒設定費用');
const free = await event('events', 'general', '免費講座', { mode: 'free' });
const pending = await event('events', 'general', '費用待定', { mode: 'pending' });
const single = await event('events', 'general', '春酒', { mode: 'priced', options: [{ name: '報名費', amount: 600 }] });
const trip = await event('events', 'general', '兩天一夜', { mode: 'priced', options: [{ name: '雙人房', amount: 3000 }, { name: '四人房', amount: 2400 }, { name: '僅白天', amount: 800 }] });
assert.equal(count('fee_items'), 2, '只有收費活動才建立收費項目');
assert.equal((await view('one', plain.id)).fee, null);
for (const item of [plain, free, pending]) await register('one', item.id, 'joined');
assert.deepEqual([await owed('one'), count('fee_entries')], [0, 0], '未設定、免費與待定都不產生應收');

// 固定費用與多方案；必須自己選、金額要與畫面一致
await register('one', single.id, 'joined');
assert.equal(await owed('one'), 600);
await register('one', trip.id, 'joined', { status: 400 });
await register('one', trip.id, 'joined', { status: 409, option: '四人房', amount: 1 });
await register('one', trip.id, 'joined', { option: '四人房' });
assert.equal(await owed('one'), 3000);
assert.deepEqual((await view('one', trip.id)).my_fee, { name: '四人房', amount: 2400 });
assert.equal((await feeOf('one', '兩天一夜')).note, '四人房');
// 重複送出不重複計費；換方案要先取消
await register('one', trip.id, 'joined', { option: '四人房' });
await register('one', trip.id, 'joined', { status: 409, option: '雙人房' });
assert.deepEqual([await owed('one'), count('fee_entry_changes')], [3000, 2]);

// 改價與移除方案不影響已成立的應收；舊畫面的價格不能再用
const settings = async (actor, id, body, status = 200) => { const { activity } = await call('owner', admin + '/' + id); return call(actor, admin + '/' + id + '/fees', status, { version: activity.fee?.version ?? 0, ...body }, 'PUT'); };
const old = (await view('two', trip.id)).fee.options;
await settings('events', trip.id, { mode: 'priced', options: [{ id: old[0].id, name: '雙人房', amount: 3500 }, { name: '露營', amount: 1000 }] });
assert.equal(await owed('one'), 3000);
for (const [option, amount] of [[old[0].id, 3000], [old[1].id, 2400]]) await call('two', '/api/me/activities/' + trip.id + '/registration', 409, { status: 'joined', version: 0, fee_option_id: option, fee_amount: amount }, 'PUT');
await register('two', trip.id, 'joined', { option: '雙人房' });
assert.equal(await owed('two'), 3500);

// 未繳取消：應收取消並留下異動；重新報名依目前方案成立
await register('one', trip.id, 'declined');
assert.equal(await owed('one'), 600);
await register('one', trip.id, 'joined', { option: '露營' });
assert.equal(await owed('one'), 1600);
assert.deepEqual(db.prepare("SELECT previous_amount,next_amount,reason,detail,paid FROM fee_entry_changes WHERE member_id='m1' AND next_amount<>600 ORDER BY id").all().map(item => Object.values(item)),
  [[0, 2400, 'registration', '四人房', 0], [2400, 0, 'registration', '四人房', 0], [0, 1000, 'registration', '露營', 0]]);
assert.deepEqual(db.prepare("SELECT next_status,fee_option_name,fee_amount FROM activity_registration_changes WHERE member_id='m1' AND activity_id=? ORDER BY id").all(trip.id).map(item => Object.values(item)),
  [['joined', '四人房', 2400], ['declined', '四人房', 2400], ['joined', '露營', 1000]]);

// 已繳取消：金額、方式、時間與證明都保留，標記待財務處理；同價重新報名即恢復
const springFee = (await feeOf('one', '春酒')).id;
await pay('one', springFee, 600);
const paidColumns = "SELECT paid_at,paid_amount,payment_method_id,proof_key,proof_size,updated_at FROM fee_entries WHERE fee_id=? AND member_id='m1'";
const receipt = row(paidColumns, springFee);
assert.ok(receipt.paid_at && objects.has(receipt.proof_key));
await register('one', single.id, 'declined');
assert.deepEqual([row(paidColumns, springFee), objects.has(receipt.proof_key)], [receipt, true]);
assert.deepEqual(row("SELECT amount_override,review_reason FROM fee_entries WHERE fee_id=? AND member_id='m1'", springFee), { amount_override: 0, review_reason: 'cancelled' });
assert.equal(await owed('one'), 1000);
await register('one', single.id, 'joined');
assert.deepEqual([row("SELECT amount_override,review_reason FROM fee_entries WHERE fee_id=? AND member_id='m1'", springFee), row(paidColumns, springFee)], [{ amount_override: 600, review_reason: null }, receipt], '不重複入帳');
await pay('one', springFee, 600, 600, 409); // 登記後變動過，不能由本人重新上傳蓋掉證明
assert.deepEqual(row(paidColumns, springFee), receipt);

// 整場取消與恢復
await register('two', single.id, 'joined');
const status = async (id, next) => { const { activity } = await call('owner', admin + '/' + id); return call('events', admin + '/' + id + '/status', 200, { status: next, version: activity.version, notify: false }); };
await status(single.id, 'cancelled');
assert.deepEqual([await owed('two'), row("SELECT review_reason FROM fee_entries WHERE fee_id=? AND member_id='m1'", springFee).review_reason, count('fee_entries', `fee_id='${springFee}' AND member_id='m2'`)], [3500, 'cancelled', 0]);
await status(single.id, 'published');
assert.deepEqual([await owed('two'), await owed('one')], [4100, 1000]);

// 費用待定：定案後不自動追溯，明確建立後才有應收，重複建立會被擋下
await settings('events', pending.id, { mode: 'priced', options: [{ name: '報名費', amount: 200 }] });
assert.equal(await owed('one'), 1000);
const charge = async (members, code = 200) => { const { activity } = await call('events', admin + '/' + pending.id); return call('events', admin + '/' + pending.id + '/charges', code, { version: activity.fee.version, member_ids: members }); };
await charge(['m1', 'm2'], 409); // m2 沒有報名：整批不成立
assert.equal(await owed('one'), 1000);
await charge(['m1']);
await charge(['m1'], 409);
assert.equal(await owed('one'), 1200);

// 收費改免費：既有應收同步清掉並留異動；改回收費依原快照恢復
await settings('events', pending.id, { mode: 'free' });
assert.equal(await owed('one'), 1000, '改免費後待繳消失');
const myFee = async () => (await call('one', '/api/activities')).activities.find(item => item.id === pending.id).my_fee;
assert.equal(await myFee(), null, '改免費後不再顯示報名時的費用');
assert.equal((await call('events', admin + '/' + pending.id)).members.find(item => item.member_id === 'm1').fee_amount, null, '幹部名單也不顯示');
assert.equal(count('fee_entries', "fee_id=(SELECT fee_id FROM fee_activities WHERE activity_id='" + pending.id + "')"), 0, '未繳應收被刪除');
assert.deepEqual(db.prepare("SELECT previous_amount,next_amount,reason FROM fee_entry_changes WHERE member_id='m1' AND reason='fee_mode' ORDER BY id").all().map(item => Object.values(item)), [[200, 0, 'fee_mode']]);
await settings('events', pending.id, { mode: 'priced', options: [{ name: '報名費', amount: 200 }] });
assert.equal(await owed('one'), 1200, '改回收費依原快照恢復應收');
assert.equal((await myFee()).amount, 200);

// 幹部代為報名、取消：多方案時一定要選
const staffRegister = async (member, next, option, code = 200) => { const { members, activity } = await call('events', admin + '/' + trip.id); return call('events', admin + '/' + trip.id + '/registrations', code, { member_id: member, status: next, version: members.find(item => item.member_id === member).version, fee_option_id: activity.fee.options.find(item => item.name === option)?.id }, 'PUT'); };
await staffRegister('m3', 'joined', undefined, 400);
await staffRegister('m3', 'joined', '露營');
assert.equal(await owed('three'), 1000);
await staffRegister('m3', 'declined');
assert.equal(await owed('three'), 0);

// ---- 賽事：既有名單連結不追溯；自主報名、賽務名單與 MCP 使用同一規則 ----
const raceId = uuid(900);
db.prepare("INSERT INTO race_events(id,name,groups_json,created_at,updated_at) VALUES (?,'既有賽事','[]','t','t')").run(raceId);
db.prepare("INSERT INTO race_entries(id,race_id,member_id,interest_status,created_at,updated_at) VALUES (?,?,'m1','interested','t','t')").run(uuid(901), raceId);
db.prepare("INSERT INTO race_officers(race_id,account_id,assigned_by,created_at) VALUES (?,?,'t','t')").run(raceId, accountId('officer'));
// 資料不齊：本人、幹部、後台名單與 MCP 都不能成立，也不產生應收；見 tests/race-data.mjs。
completeRaceData(db);
let { activity: cup } = await call('race', admin, 201, { kind: 'race', title: '合成盃', race_id: raceId, start_date: '2027-03-20', registration_closes_at: '2027-02-01T12:00' });
await settings('events', cup.id, { mode: 'free' }, 403);
await settings('officer', cup.id, { mode: 'priced', options: [{ name: 'A 組', amount: 500 }, { name: 'B 組', amount: 700 }] });
({ activity: cup } = await call('race', admin + '/' + cup.id + '/status', 200, { status: 'published', version: cup.version, notify: false }));
assert.deepEqual([await owed('one'), count('fee_entries', `fee_id=(SELECT fee_id FROM fee_activities WHERE activity_id='${cup.id}')`)], [1200, 0], '舊名單不產生欠費');
await register('three', cup.id, 'joined', { option: 'A 組' });
assert.equal(await owed('three'), 500);
const optionB = (await view('four', cup.id)).fee.options[1].id;
const roster = (body, code = 200) => call('race', '/api/admin/races/' + raceId + '/entries', code, body);
await roster({ member_ids: ['m1', 'm3', 'm4'], known_ids: ['m1', 'm3'] }, 400);
await roster({ member_ids: ['m1', 'm3', 'm4'], known_ids: ['m1', 'm3'], fee_option_id: optionB });
assert.equal(await owed('four'), 700);
await roster({ member_ids: ['m1', 'm3'], known_ids: ['m1', 'm3', 'm4'] });
assert.deepEqual([await owed('four'), await owed('three')], [0, 500]);
assert.deepEqual((await call('race', '/api/admin/races')).races.find(item => item.id === raceId).fee.options.map(item => item.amount), [500, 700], 'MCP race_query 與名單畫面共用');

const mcp = async (name, args) => { const { result } = await (await worker.fetch(new Request('https://test.invalid/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).json(); return { ok: !result.isError, text: JSON.stringify(result) }; };
assert.equal((await mcp('race_manage', { action: 'add_member', race_id: raceId, member_id: 'm4' })).ok, false, 'MCP 也必須選方案');
assert.equal((await mcp('race_manage', { action: 'add_member', race_id: raceId, member_id: 'm4', fee_option_id: optionB })).ok, true);
assert.equal(await owed('four'), 700);
const cupFee = row('SELECT fee_id FROM fee_activities WHERE activity_id=?', cup.id).fee_id;
assert.match((await mcp('fee_query', { section: 'items', fee_id: cupFee })).text, /source.{1,6}activity/);
assert.match((await mcp('race_query', { section: 'races', race_id: raceId })).text, /B 組/);
assert.equal((await mcp('fee_manage', { action: 'set_amount', fee_id: cupFee, member_id: 'm4', version: 1, amount_override: 1 })).ok, false);
const mine = row("SELECT id,version FROM race_entries WHERE race_id=? AND member_id='m4'", raceId);
assert.equal((await mcp('race_manage', { action: 'remove_member', race_id: raceId, entry_id: mine.id, version: mine.version })).ok, true);
assert.equal(await owed('four'), 0);

// ---- 賽季練習費 ----
const seasons = '/api/admin/training/seasons';
const dates = ['2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17', '2027-01-23', '2027-01-24'];
async function createSeason(name, start, end, list) {
  let season = await call('coach', seasons, 201, { name, start_date: start, end_date: end, deadline_rule: { mode: 'days_before', days: 1, time: '23:59' } });
  season = await call('coach', seasons + '/' + season.season.id + '/days', 200, { version: season.season.version, dates: list, notify: false });
  return season;
}
const winter = await createSeason('冬季', '2027-01-01', '2027-01-31', dates);
const spring = await createSeason('春季', '2027-02-01', '2027-02-28', ['2027-02-06', '2027-02-07']);
const dayId = date => [...winter.days, ...spring.days].find(day => day.practice_date === date).id;
async function answer(name, wanted, code = 200) {
  const { days } = await call(name, '/api/me/training');
  return call(name, '/api/me/training/intentions', code, { items: Object.entries(wanted).map(([date, response]) => ({ day_id: dayId(date), response, note: '', version: days.find(day => day.practice_date === date).version })) }, 'PUT');
}
await answer('four', { '2027-01-09': 'yes' });
assert.equal(await owed('four'), 0, '沒有設定練習費的賽季不計費');
const seasonFee = async (id, body, code = 200, actor = 'finance') => { const { seasons: list } = await call('finance', '/api/admin/fees/seasons'); return call(actor, '/api/admin/fees/seasons/' + id, code, { version: list.find(item => item.id === id).version, active: true, ...body }, 'PUT'); };
for (const actor of ['coach', 'events', 'race', 'officer', 'one']) { await call(actor, '/api/admin/fees/seasons', 403); await seasonFee(winter.season.id, { daily_rate: 1, season_cap: 1 }, 403, actor); }
const rates = { daily_rate: 200, season_cap: 1000 };
assert.deepEqual((await seasonFee(winter.season.id, { ...rates, preview: true })).effect, { members: 1, total: 200, changed: 1, paid_changed: 0 });
assert.equal(await owed('four'), 0, '預覽不寫入');
await seasonFee(winter.season.id, rates);
assert.equal(await owed('four'), 200, '啟用時依目前意願計算');
await answer('four', { '2027-01-09': null });
// 逐日勾選 1–6 天
const steps = [];
for (const date of dates) { await answer('four', { [date]: 'yes' }); steps.push(await owed('four')); }
assert.deepEqual(steps, [200, 400, 600, 800, 1000, 1000]);
assert.deepEqual((await answer('four', { [dates[0]]: 'yes' })).owed, { count: 1, total: 1000 }, '送出意願後回傳本人未繳合計供提醒，不影響送出');
assert.equal(count('fee_entries', "member_id='m4'"), 1, '每賽季一筆應收');
assert.equal((await feeOf('four', '冬季 練習費')).note, '6 日 × NT$ 200，本季上限 NT$ 1,000（暫定）');
const training = await answer('four', { '2027-01-24': 'maybe', '2027-01-23': 'no', '2027-01-17': null }); // 三種不計費狀態
assert.deepEqual([await owed('four'), training.fees], [600, [{ season: '冬季', daily_rate: 200, season_cap: 1000, days: 3, amount: 600 }]]);
await answer('four', { '2027-01-17': 'yes', '2027-01-23': 'yes' }); // 批次
assert.equal(await owed('four'), 1000);
// 幹部代填、取消與恢復練習、另一賽季獨立
await call('coach', '/api/admin/training/days/' + dayId('2027-01-09') + '/intentions', 200, { member_id: 'm4', response: 'no', note: '', version: row("SELECT version FROM practice_intentions WHERE member_id='m4' AND practice_day_id=?", dayId('2027-01-09')).version }, 'PUT');
assert.equal(await owed('four'), 800);
async function dayStatus(date, next) { const detail = await call('coach', seasons + '/' + winter.season.id); const day = detail.days.find(item => item.practice_date === date); return call('coach', seasons + '/' + winter.season.id + '/days', 200, { items: [{ id: day.id, version: day.version }], change: { status: next }, notify: false }, 'PATCH'); }
await dayStatus('2027-01-10', 'cancelled');
assert.equal(await owed('four'), 600);
await dayStatus('2027-01-10', 'scheduled');
assert.equal(await owed('four'), 800);
await seasonFee(spring.season.id, { daily_rate: 300, season_cap: 1000 });
await answer('four', { '2027-02-06': 'yes' });
assert.equal(await owed('four'), 1100);
await answer('four', { '2027-02-06': null });
// 二刷：同日兩個場次、兩艘船都不影響
db.exec("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES ('p1','2027-01-10','碼頭','碼頭','09:00','10:00',''),('p2','2027-01-10','碼頭','碼頭','10:00','11:00','')");
assert.equal(await owed('four'), 800);

// 登記繳款後金額增加：差額仍列為待繳，原登記與證明不變，本人不能重新上傳蓋掉
const practiceFee = (await feeOf('four', '冬季 練習費')).id;
await pay('four', practiceFee, 800);
assert.equal(await owed('four'), 0);
const practiceReceipt = row(paidColumns.replace("'m1'", "'m4'"), practiceFee);
await answer('four', { '2027-01-09': 'yes' });
const after = await feeOf('four', '冬季 練習費');
assert.deepEqual([await owed('four'), after.paid, after.due, after.adjusted, after.review], [200, true, 200, true, true]);
assert.deepEqual(row(paidColumns.replace("'m1'", "'m4'"), practiceFee), practiceReceipt);
await pay('four', practiceFee, 1000, 200, 409);
assert.match(await line('four'), /補差額[\s\S]*尚差 NT\$200/);
// 金額減少則不再待繳，溢繳交財務；財務標示已處理或更正金額後才清除標記
await answer('four', { '2027-01-09': 'no', '2027-01-10': 'no' });
assert.equal(await owed('four'), 0);
const entries = async () => call('finance', '/api/admin/fees/' + practiceFee + '/entries');
let entry = (await entries()).entries.find(item => item.member_id === 'm4');
assert.deepEqual([entry.amount, entry.paid_amount, entry.review_reason], [600, 800, 'amount_changed']);
const payment = '/api/admin/fees/' + practiceFee + '/entries/m4/payment';
await call('events', payment, 403, { version: entry.version, reviewed: true }, 'PATCH');
await call('finance', payment, 200, { version: entry.version, reviewed: true }, 'PATCH');
entry = (await entries()).entries.find(item => item.member_id === 'm4');
assert.deepEqual([entry.amount, entry.paid_amount, entry.review_reason, entry.has_proof], [600, 800, null, 1]);
await answer('four', { '2027-01-09': 'yes', '2027-01-10': 'yes' });
assert.equal(await owed('four'), 200);
const correction = new FormData();
entry = (await entries()).entries.find(item => item.member_id === 'm4');
for (const [key, value] of Object.entries({ version: entry.version, paid_amount: 1000, method_id: 'line_pay' })) correction.set(key, String(value));
await call('finance', payment, 200, correction);
assert.deepEqual([await owed('four'), row("SELECT review_reason FROM fee_entries WHERE member_id='m4' AND fee_id=?", practiceFee).review_reason, objects.has(practiceReceipt.proof_key)], [0, null, true]);
// 調整費率：未繳者重算；已登記者保留並標記
await answer('three', { '2027-01-09': 'yes' });
assert.equal(await owed('three'), 700);
assert.deepEqual((await seasonFee(winter.season.id, { daily_rate: 100, season_cap: 300 })).effect, { members: 2, total: 400, changed: 2, paid_changed: 1 });
assert.deepEqual([await owed('three'), await owed('four')], [600, 0]);
await seasonFee(winter.season.id, { daily_rate: 100, season_cap: 300, active: false });
assert.deepEqual([await owed('three'), row("SELECT paid_amount,amount_override,review_reason FROM fee_entries WHERE member_id='m4' AND fee_id=?", practiceFee)], [500, { paid_amount: 1000, amount_override: 0, review_reason: 'cancelled' }]);

// ---- 權限與邊界 ----
const items = (await call('finance', '/api/admin/fees')).items;
assert.deepEqual([...new Set(items.map(item => item.source))].sort(), ['activity', 'season']);
for (const actor of ['events', 'race', 'officer', 'coach', 'one']) for (const path of ['/api/admin/fees', '/api/admin/fees/' + springFee + '/entries', '/api/admin/fees/' + springFee + '/export']) await call(actor, path, 403);
const managed = await call('events', admin + '/' + trip.id);
assert.doesNotMatch(JSON.stringify(managed), /paid|proof|fee_id|review/, '活動幹部看不到繳款資料');
assert.doesNotMatch(JSON.stringify(await view('one', trip.id)), /fee_id|member_id/);
await call('finance', admin + '/' + trip.id + '/fees', 403, { mode: 'free', version: 1 }, 'PUT');
await call('one', admin + '/' + trip.id + '/fees', 403, { mode: 'free', version: 1 }, 'PUT');
// 自動項目不能手動改名單或金額；手動項目維持原本規則（登記過就不列差額）
const linked = '/api/admin/fees/' + springFee;
await call('finance', linked + '/entries', 409, { member_ids: ['m5'] });
await call('finance', linked + '/entries/m2', 409, { amount_override: 1, version: 1 }, 'PATCH');
await call('finance', linked, 409, { name: '改名', default_amount: 0, fee_kind: 'required', active: true, version: 1 }, 'PATCH');
const manual = await call('finance', '/api/admin/fees', 201, { name: '年度隊費', default_amount: 1200, active: true });
await call('finance', '/api/admin/fees/' + manual.id + '/entries', 201, { member_ids: ['m5', 'm2'] });
const twoBefore = await owed('two');
await pay('two', manual.id, 1200, 1000);
assert.equal(await owed('two'), twoBefore - 1200);
await pay('two', manual.id, 1200, 1200, 200); // 手動項目仍可自行更新
// 活動改名同步收費項目；草稿可連同費用刪除
const renamed = (await call('events', admin + '/' + single.id)).activity;
await call('events', admin + '/' + single.id, 200, { title: '新春聚餐', start_date: '2027-02-20', registration_closes_at: '2027-02-01T12:00', version: renamed.version, notify: false }, 'PATCH');
assert.equal(row('SELECT name FROM fee_items WHERE id=?', springFee).name, '新春聚餐');
const before = count('fee_items');
const { activity: draft } = await call('events', admin, 201, { kind: 'general', title: '草稿' });
const priced = await call('events', admin + '/' + draft.id + '/fees', 200, { version: 0, mode: 'priced', options: [{ name: 'A', amount: 1 }] }, 'PUT');
await call('events', admin + '/' + draft.id + '/fees', 409, { version: 0, mode: 'free' }, 'PUT');
await call('events', admin + '/' + draft.id, 200, { version: priced.activity.version }, 'DELETE');
assert.deepEqual([count('fee_items'), count('fee_activities', `activity_id='${draft.id}'`)], [before, 0]);
// 欠費不影響報名與填意願
await register('three', trip.id, 'joined', { option: '露營' });
await answer('three', { '2027-01-10': 'yes' });
// 全體幹部的繳費狀況：金額與本人看到的一致，不含繳款方式與證明；隊員不能看。
const feeOverview = (await call('events', '/api/admin/fees/status', 200)).items;
const owedBy = member => feeOverview.flatMap(item => item.unpaid.filter(row => row.member_id === member)).reduce((sum, row) => sum + row.due, 0);
for (const name of ['one', 'two', 'three']) { const own = await call(name, '/api/fees', 200); assert.equal(owedBy({ one: 'm1', two: 'm2', three: 'm3' }[name]), own.summary.total, name); }
assert.ok(feeOverview.some(item => item.unpaid.length));
assert.doesNotMatch(JSON.stringify(feeOverview), /method|proof|last_five|note/);
await call('one', '/api/admin/fees/status', 403);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
assert.equal(count('fee_entries', 'paid_at IS NULL AND amount_override=0'), 0);
console.log('通過：免費／固定／多方案／待定、報名與意願連動、上限與跨賽季、重複與取消、已繳款保留與差額、權限，以及首頁／繳費頁／LINE 金額一致。');
