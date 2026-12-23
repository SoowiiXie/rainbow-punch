// 2.0 第七階段 7-13：多人同時操作與免費方案查詢上限。全部是合成資料，只在本機執行。
// 每個查詢之間隨機讓出執行權，讓多個請求交錯，模擬同時報名、重複送出、多人編輯與撤權的競態。
// 預設 100 人；RP_PEOPLE=300 或 1000 可放大。單人行為、通知分批與翻譯失敗各由所屬測試、load.mjs 與 translation.mjs 負責。
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { completeRaceData } from './race-ready.mjs';

const people = Number(process.env.RP_PEOPLE ?? 100);
const queryLimit = 50; // Workers 免費方案每次請求的 D1 查詢上限，batch 算一次
const RealDate = Date, started = performance.now();
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-04T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));

const scope = new AsyncLocalStorage();
const pause = async () => { if (Math.random() < 0.3) await new Promise(setImmediate); };
let beforeBatch = null;
const statement = (query, args = []) => {
  const exec = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  const run = async () => { scope.getStore().queries++; await pause(); return exec(); };
  return { bind: (...values) => statement(query, values), exec, run, all: run, first: async () => (await run()).results[0] ?? null };
};
const batch = async statements => {
  scope.getStore().queries++; await pause();
  const hook = beforeBatch; beforeBatch = null; hook?.();
  db.exec('BEGIN'); try { const result = statements.map(s => s.exec()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const files = new Map();
let storageDown = false;
const ATTACHMENTS = { put: async (key, value) => { files.set(key, value); }, get: async key => files.has(key) ? { body: files.get(key) } : null,
  delete: async keys => { if (storageDown) throw new Error('synthetic R2 outage'); for (const key of [keys].flat()) files.delete(key); } };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const logged = [];
console.error = (...args) => { if (!/ExperimentalWarning|trace-warnings/.test(args[0])) logged.push(args.join(' ')); };

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const staff = { owner: ['super'], coachA: ['admin', 'training', 'dispatch'], coachB: ['admin', 'training', 'dispatch'], events: ['admin', 'activity', 'race'], finance: ['admin', 'finance'], members: ['admin', 'member_management'] };
const members = Array.from({ length: people }, (_, index) => 'm' + (index + 1));
const token = name => createHash('sha256').update('synthetic ' + name).digest('hex');
const ids = new Map();
db.exec('BEGIN');
for (const [index, id] of members.entries()) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',1,'',?)").run(id, '合成真名' + (index + 1), '合成' + (index + 1), index + 1);
for (const [index, name] of [...Object.keys(staff), ...members].entries()) {
  const [role, ...codes] = staff[name] ?? ['member'];
  ids.set(name, uuid(index + 1));
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,'x',0,?)").run(uuid(index + 1), 'u-' + name.toLowerCase(), role, staff[name] ? null : name);
  for (const code of codes) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(uuid(index + 1), code);
  db.prepare('INSERT INTO sessions(token_hash,account_id,auth_version,expires_at) VALUES (?,?,0,9999999999999)').run(createHash('sha256').update(token(name)).digest('hex'), uuid(index + 1));
}
db.exec('COMMIT');
completeRaceData(db);

const peaks = new Map();
async function request(actor, path, { method, body } = {}) {
  const usage = { queries: 0 };
  method ??= body === undefined ? 'GET' : 'POST';
  const response = await scope.run(usage, () => worker.fetch(new Request('https://test.invalid' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { 'Sec-Fetch-Site': 'same-origin', Cookie: '__Host-rp_session=' + token(actor), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) } }), env));
  const text = await response.text();
  const label = method + ' ' + path.split('?')[0].replace(/[a-f0-9]{8}-[a-f0-9-]{27}/g, ':id');
  assert.ok(usage.queries <= queryLimit, `${label} 用了 ${usage.queries} 個查詢，超過免費方案上限`);
  peaks.set(label, Math.max(peaks.get(label) ?? 0, usage.queries));
  assert.notEqual(response.status, 500, label + ' ' + logged.at(-1));
  return { status: response.status, data: text.startsWith('{') ? JSON.parse(text) : text };
}
async function ok(actor, path, body, method) {
  const { status, data } = await request(actor, path, { body, method });
  assert.ok(status < 300, [actor, method, path, status, JSON.stringify(data).slice(0, 300)].join(' '));
  return data;
}
const row = (query, ...args) => ({ ...db.prepare(query).get(...args) });
const count = (table, where = '1', ...args) => row(`SELECT count(*) n FROM ${table} WHERE ${where}`, ...args).n;
const tally = results => results.reduce((sum, { status }) => ({ ...sum, [status]: (sum[status] ?? 0) + 1 }), {});
const all = (list, run) => Promise.all(list.map(run));
const timings = [];
const timed = async (label, run) => { const from = performance.now(); const result = await run(); timings.push(label + ' ' + Math.round(performance.now() - from) + 'ms'); return result; };

// ---- 多人同時報名收費活動：同一人連按三次，只成立一次、只計一次費用 ----
const admin = '/api/admin/activities';
async function publishEvent(kind, title, fees) {
  let { activity } = await ok('events', admin, { kind, title, start_date: '2027-02-20', registration_closes_at: '2027-02-01T12:00', modification_closes_at: '2027-02-01T12:00' });
  if (fees) ({ activity } = await ok('events', admin + '/' + activity.id + '/fees', { version: 0, ...fees }, 'PUT'));
  return (await ok('events', admin + '/' + activity.id + '/status', { status: 'published', version: activity.version, notify: false })).activity;
}
const trip = await publishEvent('general', '兩天一夜', { mode: 'priced', options: [{ name: '雙人房', amount: 3000 }, { name: '四人房', amount: 2400 }] });
const [double] = (await ok(members[0], '/api/activities/' + trip.id)).activity.fee.options;
const register = (id, activity, status, version, extra = {}) => request(id, '/api/me/activities/' + activity.id + '/registration', { method: 'PUT', body: { status, version, ...extra } });
const join = { fee_option_id: double.id, fee_amount: double.amount };
const joined = await timed(`${people} 人各送 3 次報名`, () => all([...members, ...members, ...members], id => register(id, trip, 'joined', 0, join)));
assert.ok(joined.every(({ status }) => [200, 409].includes(status)), JSON.stringify(tally(joined)));
assert.deepEqual([count('activity_registrations', "status='joined'"), count('activity_registration_changes'), count('fee_entries'), row('SELECT sum(amount_override) n FROM fee_entries').n], [people, people, people, people * 3000]);

// ---- 同時取消又重新報名：最後狀態與應收一致，沒有殘留或重複 ----
await all(members, id => register(id, trip, 'declined', 1));
assert.deepEqual([count('activity_registrations', "status='joined'"), count('fee_entries')], [0, 0], '取消後沒有未繳的應收');
await all([...members, ...members], id => register(id, trip, 'joined', 2, join));
assert.deepEqual([count('activity_registrations', "status='joined'"), count('fee_entries'), row('SELECT sum(amount_override) n FROM fee_entries').n], [people, people, people * 3000]);
const mixed = await all(members, async id => tally(await Promise.all([register(id, trip, 'declined', 3), register(id, trip, 'joined', 3, join)])));
assert.ok(mixed.every(result => result[200] >= 1), '兩個畫面同時送出相反操作時，至少一個成立');
assert.equal(count('activity_registrations g', "g.activity_id=? AND (g.status='joined')<>EXISTS(SELECT 1 FROM fee_entries e WHERE e.member_id=g.member_id AND e.amount_override=3000)", trip.id), 0, '報名狀態與應收永遠一致');

// ---- 截止前後 ----
at('2027-02-01T12:01');
const late = await all(members, id => { const { status, version } = row('SELECT status,version FROM activity_registrations WHERE member_id=?', id); return status === 'joined' ? register(id, trip, 'declined', version) : register(id, trip, 'joined', version, join); });
assert.ok(late.every(({ status }) => status >= 400 && status < 500), '截止後全部拒絕');
at('2027-01-04T10:00');

// ---- 批次意願、截止與個別開放、練習費上限 ----
const seasons = '/api/admin/training/seasons';
const dates = ['2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17', '2027-01-23', '2027-01-24', '2027-01-30'];
let plan = await ok('coachA', seasons, { name: '冬季', start_date: '2027-01-01', end_date: '2027-01-31', deadline_rule: { mode: 'weekly', weekday: 3, time: '23:59' } });
plan = await ok('coachA', seasons + '/' + plan.season.id + '/days', { version: plan.season.version, dates, venue: '碼頭' });
plan = await ok('coachA', seasons + '/' + plan.season.id + '/status', { status: 'active', version: plan.season.version, notify: false });
await ok('finance', '/api/admin/fees/seasons/' + plan.season.id, { version: 0, active: true, daily_rate: 200, season_cap: 1000 }, 'PUT');
const dayOf = date => plan.days.find(day => day.practice_date === date);
const answer = (id, items) => request(id, '/api/me/training/intentions', { method: 'PUT', body: { items: items.map(([date, response, version = 0]) => ({ day_id: dayOf(date).id, response, version, note: '' })) } });
const answered = await timed(`${people} 人各送 2 次 7 日意願`, () => all([...members, ...members], id => answer(id, dates.map(date => [date, 'yes']))));
assert.ok(answered.every(({ status }) => [200, 409].includes(status)), JSON.stringify(tally(answered)));
const seasonFee = "fee_id=(SELECT fee_id FROM fee_seasons)";
assert.deepEqual([count('practice_intentions'), count('fee_entries', seasonFee), row('SELECT min(amount_override) a,max(amount_override) b FROM fee_entries WHERE ' + seasonFee)], [people * 7, people, { a: 1000, b: 1000 }], '7 天只收 5 天的上限，不重複計費');
at('2027-01-07T00:30');
assert.deepEqual(tally(await all(members, id => answer(id, [['2027-01-09', 'no', 1]]))), { 409: people }, '截止後不可自行修改');
await ok('coachA', '/api/admin/training/days/' + dayOf('2027-01-09').id + '/exceptions', { member_id: members[0], expires_at: '2027-01-08T12:00' }, 'PUT');
assert.deepEqual([(await answer(members[0], [['2027-01-09', 'no', 1]])).status, (await answer(members[1], [['2027-01-09', 'no', 1]])).status], [200, 409], '個別開放只影響本人');

// ---- 多教練同時編排、同日二刷、重疊時段與公布 ----
const dispatch = '/api/admin/dispatch/';
const seat = (side, line, id) => ({ side, row: line, name: '合成' + id.slice(1), memberId: id, weight: 60, preference: side });
const crew = start => Array.from({ length: 20 }, (_, index) => seat(index % 2 ? 'R' : 'L', Math.floor(index / 2) + 1, members[start + index]));
const boat = (name, starts, ends, seats, extra = {}) => ({ name, rows: 10, practice: { date: '2027-01-09', venue: '碼頭', starts, ends }, seats, ...extra });
const crews = Math.min(4, Math.floor(people / 20));
for (let index = 0; index < crews; index++) await ok('coachA', dispatch + 'boat', boat('一刷' + index, '08:00', '09:00', crew(index * 20)));
for (let index = 0; index < crews; index++) await ok('coachB', dispatch + 'boat', boat('二刷' + index, '09:00', '10:00', crew(index * 20)));
assert.equal((await request('coachB', dispatch + 'boat', { body: boat('重疊', '08:30', '09:30', crew(0)) })).status, 409, '同一人不能在重疊時段的兩艘船');
let state = await ok('coachA', dispatch + 'state');
const first = state.boats.find(item => item.name === '一刷0');
const edits = await all(Array.from({ length: 10 }, (_, index) => index), index => request(index % 2 ? 'coachA' : 'coachB', dispatch + 'boats', { body: { items: [{ id: first.id, version: first.version, warmup: '版本' + index }] } }));
assert.deepEqual(tally(edits), { 200: 1, 409: 9 }, '同一版本同時存檔只有一人成功，其餘收到衝突');
const release = async () => { state = await ok('coachA', dispatch + 'state'); return state.boats.map(item => ({ id: item.id, version: item.version, practiceVersion: state.practices.find(p => p.id === item.practiceId).version })); };
const items = await release();
const publishing = await timed(`兩位教練同時公布 ${items.length} 艘船`, () => all(['coachA', 'coachB'], actor => request(actor, dispatch + 'publish', { body: { items } })));
assert.equal(publishing.flatMap(({ data }) => data.results).filter(item => item.snapshotId).length, items.length, '只有一次公布成立');
assert.deepEqual([count('dispatch_publications'), count('notifications', "type='dispatch.published'")], [items.length, crews * 20], '每位船員只收到一則通知');
const swap = state.boats.find(item => item.name === '一刷0');
await ok('coachA', dispatch + 'boat', { ...boat('一刷0', '08:00', '09:00', crew(0).slice(1)), id: swap.id, version: (await release()).find(item => item.id === swap.id).version });
await ok('coachA', dispatch + 'publish', { items: await release() });
assert.equal(count('notifications', "type='dispatch.changed'"), 1, '公布後只通知受影響的人');
assert.deepEqual([(await ok(members[0], '/api/me/boats')).boats.map(item => item.name), (await ok(members[1], '/api/me/boats')).boats.length], [['二刷0'], 2]);

// ---- 每艘船內容不同時，通知仍在一次請求的查詢上限內 ----
const extra = Array.from({ length: Math.min(40, people) }, (_, index) => ({ ...boat('單人船' + index, '08:00', '09:00', [seat('L', 1, members[index])]), practice: { date: '2027-01-10', venue: '碼頭', starts: '08:00', ends: '09:00' } }));
let queue = extra, rounds = 0;
while (queue.length) { const { results } = await ok('coachA', dispatch + 'import', { items: queue }); queue = results.filter(item => item.unprocessed).map(item => queue[item.index]); assert.ok(++rounds < 20); }
assert.ok(rounds > 1, '超過單次處理量的部分明確回報未處理');
const sent = count('notifications');
const solo = (await release()).filter(item => state.boats.find(b => b.id === item.id).name.startsWith('單人船'));
assert.ok((await ok('coachA', dispatch + 'publish', { items: solo })).results.every(item => item.snapshotId));
assert.equal(count('notifications') - sent, solo.length, '每艘船各一則，沒有遺漏');
const removal = (await release()).filter(item => solo.some(entry => entry.id === item.id)).map(item => ({ ...item, unpublish: true }));
assert.ok((await ok('coachA', dispatch + 'publish', { items: removal })).results.every(item => !item.error));
assert.equal(count('dispatch_boats', 'name_key LIKE ? AND snapshot_id IS NOT NULL', '單人船%'), 0);
let guests = Array.from({ length: 80 }, (_, index) => ({ nickname: '匯入' + index, weight: 60, preference: 'L' }));
const total = count('dispatch_members');
for (rounds = 0; guests.length; rounds++) { const { results } = await ok('members', dispatch + 'members/import', { items: guests }); guests = results.filter(item => item.unprocessed).map(item => guests[item.index]); assert.ok(rounds < 20); }
assert.deepEqual([count('dispatch_members') - total, rounds > 1], [80, true], '80 位分批匯入，不遺漏也不重複');

// ---- 出席結案與更正 ----
at('2027-01-09T12:00');
const attendance = '/api/admin/training/days/' + dayOf('2027-01-09').id + '/attendance';
const sheet = await ok('coachA', attendance);
const closing = await all(['coachA', 'coachB', 'coachA'], actor => request(actor, attendance + '/finalize', { body: { version: sheet.day.version, roster_key: sheet.roster_key } }));
assert.equal(tally(closing)[200], 1, '同時結案只成立一次：' + JSON.stringify(tally(closing)));
const fees = JSON.stringify(db.prepare('SELECT * FROM fee_entries ORDER BY fee_id,member_id').all());
await all([1, 2, 3], () => request('coachB', attendance + '/finalize', { body: { version: sheet.day.version, roster_key: sheet.roster_key } }));
assert.equal(JSON.stringify(db.prepare('SELECT * FROM fee_entries ORDER BY fee_id,member_id').all()), fees, '重複結案不改變應收');
await timed('全隊出席統計', () => ok('coachA', '/api/admin/training/stats'));

// ---- 賽事報名、分批送件、清除與 R2 失敗重試 ----
const cup = await publishEvent('race', '合成盃');
await ok('events', admin + '/' + (await publishEvent('race', '另一場')).id);
const race = row('SELECT id FROM race_events WHERE activity_id=?', cup.id).id;
await all([...members, ...members], id => register(id, cup, 'joined', 0));
assert.equal(count('race_entries', 'race_id=?', race), people);
db.exec("UPDATE member_profiles SET race_data_retention='all'");
for (const { object_key } of db.prepare('SELECT object_key FROM member_race_attachments').all()) files.set(object_key, 1);
const { entries } = await timed(`${people} 人賽事名單`, () => ok('events', '/api/admin/races/' + race + '/entries'));
const half = entries.slice(0, Math.min(200, Math.floor(people / 2))).map(({ id, version }) => ({ id, version }));
storageDown = true;
const submitted = await timed(`${half.length} 人送件並清除`, () => all(['events', 'events'], actor => request(actor, '/api/admin/races/' + race + '/submissions', { method: 'PUT', body: { submitted: true, entries: half } })));
assert.equal(count('race_entries', "race_id=? AND processing_status='confirmed'", race), half.length, JSON.stringify(submitted.map(({ status, data }) => [status, data.error])));
assert.deepEqual([count('race_file_deletions'), files.size, count('member_profiles', 'birthday IS NULL')], [half.length, people, half.length], 'R2 失敗時留下待刪紀錄，尚未送件的人不受影響');
storageDown = false;
const jobs = [], cron = { queries: 0 };
await scope.run(cron, async () => { await worker.scheduled({}, env, { waitUntil: job => jobs.push(job) }); await Promise.all(jobs); });
assert.ok(cron.queries <= queryLimit);
assert.deepEqual([count('race_file_deletions'), files.size], [0, people - half.length], '排程補刪，不留下私人檔案');

// ---- 撤權競態：讀取後、寫入前失去權限，寫入不成立 ----
const revoke = name => { db.prepare('UPDATE accounts SET auth_version=auth_version+1 WHERE id=?').run(ids.get(name)); };
const trace = () => ['fee_items', 'activities', 'seasons', 'dispatch_boats', 'race_officers', 'fee_entries', 'dispatch_members', 'notices', 'audit_log'].map(table => count(table)).join();
for (const [actor, path, body, method] of [['finance', '/api/admin/fees', { name: '競態', default_amount: 1, active: true }], ['events', admin, { kind: 'general', title: '競態' }],
  ['coachB', seasons, { name: '競態', start_date: '2027-03-01', end_date: '2027-03-31', deadline_rule: { mode: 'weekly', weekday: 3, time: '23:59' } }], ['coachB', dispatch + 'boat', boat('競態', '11:00', '12:00', crew(0))],
  ['members', dispatch + 'member', { nickname: '競態', weight: 60, preference: 'L' }], ['owner', '/api/admin/races/' + race + '/officers', { account_ids: [ids.get('finance')] }, 'PUT']]) {
  const before = trace();
  beforeBatch = () => revoke(actor);
  const { status } = await request(actor, path, { body, method });
  assert.ok(status >= 400 && status < 500, actor + ' ' + path + ' ' + status);
  assert.equal(trace(), before, path + ' 撤權後不應寫入');
  assert.equal((await request(actor, '/api/session')).status, 401, '既有登入立即失效');
}

// 依人數成長的查詢都用得到索引。
for (const [query, args] of [['SELECT 1 FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id WHERE e.member_id=?', ['m1']], ['SELECT 1 FROM sessions WHERE account_id=?', ['x']]]) {
  assert.ok(db.prepare('EXPLAIN QUERY PLAN ' + query).all(...args).every(step => !/^SCAN/.test(step.detail)), query);
}
assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
assert.ok(logged.every(text => /^Race file deletion failed/.test(text)), logged.find(text => !/^Race file deletion failed/.test(text)));
const top = [...peaks].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([label, queries]) => label + ' ' + queries);
console.log(`通過：${people} 人同時操作（${Math.round((performance.now() - started) / 1000)} 秒）。\n  ${timings.join('、')}\n  單次請求最多查詢：${top.join('、')}`);
