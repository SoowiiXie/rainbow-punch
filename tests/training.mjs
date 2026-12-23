// 2.0 第七階段 7-1：賽季、練習日、練習意願、個別開放、權限、提醒與通知。全部使用合成資料與固定時鐘。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

// 固定時鐘：所有時間以台灣時間指定。
const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-05T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } };
const utc = local => new RealDate(local + ':00+08:00').toISOString();

const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
let beforeBatch = null; // 在驗證後、寫入前插入其他人的操作，模擬同時修改。
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args) };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => {
  if (beforeBatch) { const action = beforeBatch; beforeBatch = null; action(); }
  db.exec('BEGIN');
  try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const env = { DB: { prepare: statement, batch }, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const row = (query, ...args) => db.prepare(query).get(...args);
const count = (table, where = '1', ...args) => row(`SELECT count(*) n FROM ${table} WHERE ${where}`, ...args).n;
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');

// m1、m2 一般隊員；m3 停用；m4 未註冊；m5 教練本人。
for (const n of [1, 2, 3, 4, 5]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,?,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, 60 + n, Number(n !== 3), n);
const people = { owner: ['super', null, []], one: ['member', 'm1', []], two: ['member', 'm2', []], paused: ['member', 'm3', []], coach: ['admin', 'm5', ['training']], dispatch: ['admin', null, ['dispatch']],
  both: ['admin', null, ['training', 'dispatch']], race: ['admin', null, ['race']], plain: ['admin', null, []] };
const hash = passwordHashOf('synthetic-pass');
Object.entries(people).forEach(([name, [role, member, codes]], index) => {
  db.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,?,?,1,?,0,?)').run(uuid(index + 1), 'user-' + name, '', role, hash, member);
  for (const code of codes) db.prepare('INSERT INTO account_roles VALUES (?,?)').run(uuid(index + 1), code);
});
const accountId = name => uuid(Object.keys(people).indexOf(name) + 1);
const cookies = {};
async function call(actor, path, status, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  return { ...(response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : { text }), cookie: response.headers.get('Set-Cookie') };
}
const login = async name => { cookies[name] = (await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' })).cookie.split(';')[0]; };
for (const name of Object.keys(people)) await login(name);
const admin = '/api/admin/training/';
const notices = name => db.prepare('SELECT type,title,body,target_url FROM notifications WHERE account_id=? ORDER BY id').all(accountId(name)).map(item => ({ ...item }));

// ---- 賽季設定 ----
const settings = { name: '2027 春季', start_date: '2027-01-01', end_date: '2027-03-31', default_open_at: null, deadline_rule: { mode: 'weekly', weekday: 3, time: '23:59' }, notes: '幹部備註' };
for (const bad of [{ name: '' }, { start_date: '2027-02-30' }, { end_date: '2026-12-31' }, { end_date: '2037-03-31' }, { deadline_rule: { mode: 'cron', time: '10:00' } }, { deadline_rule: { mode: 'weekly', weekday: 9, time: '10:00' } },
  { deadline_rule: { mode: 'days_before', days: -1, time: '10:00' } }, { deadline_rule: { mode: 'days_before', days: 1, time: '25:00' } }, { default_open_at: '2027-01-01' }]) await call('coach', admin + 'seasons', 400, 'POST', { ...settings, ...bad });
let detail = await call('coach', admin + 'seasons', 201, 'POST', settings);
const seasonPath = admin + 'seasons/' + detail.season.id;
assert.deepEqual([detail.season.status, detail.season.deadline_rule, detail.days, detail.unchecked_years], ['draft', settings.deadline_rule, [], []]);

// ---- 日期產生：週六日、排除、加開、補班資料、截止試算 ----
let plan = await call('coach', seasonPath + '/preview', 200, 'POST', {});
assert.equal(plan.days.length, 26, '2027/1/1–3/31 的週六日');
assert.ok(plan.days.every(day => [0, 6].includes(new RealDate(day.date).getUTCDay())));
const closes = date => plan.days.find(day => day.date === date).closes_at;
assert.deepEqual([closes('2027-01-09'), closes('2027-01-10')], [utc('2027-01-06T23:59'), utc('2027-01-06T23:59')], '週六與週日都是同一週的週三截止');
assert.equal(plan.days.find(day => day.date === '2027-01-02').expired, true, '已過截止的日期在預覽標示');
plan = await call('coach', seasonPath + '/preview', 200, 'POST', { weekdays: [6], skip: ['2027-02-06', '2027-02-13'], add: ['2027-03-01', '2027-01-09'] });
assert.deepEqual([plan.days.length, plan.days.some(day => day.date === '2027-02-06'), plan.days.filter(day => day.date === '2027-01-09').length], [12, false, 1], '排除、加開且不重複');
assert.equal(closes('2027-03-01'), utc('2027-02-24T23:59'), '加開的週一取前一個週三，不會晚於練習');
await call('coach', seasonPath + '/preview', 400, 'POST', { add: ['2027-04-01'] });
await call('coach', seasonPath + '/preview', 400, 'POST', { weekdays: [7] });
const far = await call('coach', admin + 'seasons', 201, 'POST', { ...settings, name: '未來', start_date: '2027-12-01', end_date: '2028-02-28', deadline_rule: { mode: 'days_before', days: 2, time: '20:00' } });
assert.deepEqual(far.unchecked_years, [2028], '未核對補班日的年度須明示');
assert.equal((await call('coach', admin + 'seasons/' + far.season.id + '/preview', 200, 'POST', {})).days[0].closes_at, utc('2027-12-02T20:00'), '練習日前 N 天');

const dates = ['2027-01-02', '2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17', '2027-01-23'];
await call('coach', seasonPath + '/days', 409, 'POST', { version: 99, dates });
detail = await call('coach', seasonPath + '/days', 200, 'POST', { version: 1, dates, venue: '大佳' });
assert.deepEqual([detail.days.map(day => day.practice_date), detail.season.version, detail.days[0].venue], [dates, 2, '大佳']);
await call('coach', seasonPath + '/days', 409, 'POST', { version: 1, dates: ['2027-01-24'] }); // 重複送出舊版本
assert.match((await call('coach', seasonPath + '/days', 409, 'POST', { version: 2, dates: ['2027-01-09', '2027-01-24'] })).error, /已在「2027 春季」/);
assert.equal(count('practice_days'), 6, '衝突時整批不寫入');
const overlap = await call('coach', admin + 'seasons', 201, 'POST', { ...settings, name: '重疊賽季' });
assert.equal((await call('coach', admin + 'seasons/' + overlap.season.id + '/preview', 200, 'POST', { weekdays: [6] })).days[1].used_by, '2027 春季', '跨賽季重複日期會提示');
await call('coach', admin + 'seasons/' + overlap.season.id + '/days', 409, 'POST', { version: 1, dates: ['2027-01-09'] });
beforeBatch = () => db.prepare("INSERT INTO practice_days(id,season_id,practice_date,closes_at,created_at,updated_at) VALUES ('race-day',?,'2027-03-06','2027-03-01','t','t')").run(overlap.season.id);
await call('coach', admin + 'seasons/' + overlap.season.id + '/days', 409, 'POST', { version: 1, dates: ['2027-03-06', '2027-03-07'] });
assert.equal(count('practice_days', "practice_date='2027-03-07'"), 0, '同時建立時由唯一鍵擋下並整批還原');
db.exec("DELETE FROM practice_days WHERE id='race-day'");
await call('coach', admin + 'seasons/' + overlap.season.id, 200, 'DELETE', { version: 1 });
await call('coach', seasonPath, 409, 'DELETE', { version: 2 });
await call('coach', seasonPath, 400, 'PATCH', { ...settings, version: 2, start_date: '2027-01-05' });
detail = await call('coach', seasonPath, 200, 'PATCH', { ...settings, version: 2, deadline_rule: { mode: 'days_before', days: 1, time: '12:00' } });
assert.equal(detail.days[1].closes_at, utc('2027-01-06T23:59'), '修改賽季規則不影響已建立的日期');
await call('coach', seasonPath, 409, 'PATCH', { ...settings, version: 2 });
const idOf = date => row('SELECT id FROM practice_days WHERE practice_date=?', date).id;
const versionOf = date => row('SELECT version FROM practice_days WHERE practice_date=?', date).version;
const item = (date, response, version = 0, note = '') => ({ day_id: idOf(date), response, version, note });
const fill = (name, status, items) => call(name, '/api/me/training/intentions', status, 'PUT', { items });
const patch = (status, list, change, extra = {}) => call('coach', seasonPath + '/days', status, 'PATCH', { items: list.map(date => ({ id: idOf(date), version: versionOf(date) })), change, ...extra });

// ---- 草稿不開放；啟用時合併成一則通知 ----
assert.deepEqual((await call('one', '/api/me/training', 200)).days, []);
await fill('one', 404, [item('2027-01-09', 'yes')]);
assert.deepEqual((await call('one', '/api/me/reminders', 200)).reminders, []);
assert.equal(count('notifications'), 0);
await call('coach', seasonPath + '/status', 409, 'POST', { status: 'closed', version: 3 });
await call('coach', seasonPath + '/status', 409, 'POST', { status: 'active', version: 1 });
await call('coach', seasonPath + '/status', 200, 'POST', { status: 'active', version: 3 });
assert.deepEqual(notices('one'), [{ type: 'practice.signup_opened', title: '練習意願開放填寫', body: '「2027 春季」1/9（六）、1/10（日）、1/16（六）、1/17（日）等 5 日。最早於 1/6（三）23:59 截止。', target_url: '/training' }], '整季只通知一次');
assert.deepEqual([notices('paused').length, notices('coach').length, notices('owner').length], [0, 1, 0], '停用隊員與沒有主檔的帳號不通知');
await call('coach', seasonPath + '/status', 409, 'POST', { status: 'active', version: 3 });
assert.equal(count('notifications'), 3, '重送不重複通知');

// ---- 本人填寫 ----
let mine = await call('one', '/api/me/training', 200);
assert.deepEqual(mine.member, { serial_no: 1, nickname: '暱稱1', active: true, linked: true });
assert.deepEqual(mine.days.map(day => [day.practice_date, day.state, day.response, day.version]).slice(0, 2), [['2027-01-02', 'expired', null, 0], ['2027-01-09', 'open', null, 0]]);
let reminder = (await call('one', '/api/me/reminders', 200)).reminders[0];
assert.deepEqual([reminder.key, reminder.title, reminder.items[0], reminder.action.url], ['training', '練習意願待填（5 日）', '1/9（六）：1/6（三）23:59 截止', '/training']);
mine = await fill('one', 200, [item('2027-01-09', 'yes', 0, '10 點前'), item('2027-01-10', 'no'), item('2027-01-16', 'maybe')]);
assert.deepEqual(mine.days.map(day => day.response), [null, 'yes', 'no', 'maybe', null, null], '沒送出的日期維持未填寫');
assert.deepEqual([mine.days[1].note, mine.days[1].by_staff], ['10 點前', false]);
assert.equal((await call('one', '/api/me/reminders', 200)).reminders[0].title, '練習意願待填（2 日）');
assert.equal(row("SELECT responded_at,updated_by_account_id a FROM practice_intentions WHERE member_id='m1'").a, accountId('one'));
for (const [status, items] of [[409, [item('2027-01-09', 'no', 0)]], [409, [item('2027-01-02', 'yes')]], [400, [item('2027-01-17', 'maybe_yes')]], [400, []], [400, [item('2027-01-17', null)]],
  [400, [item('2027-01-17', 'yes'), item('2027-01-17', 'no')]], [404, [{ day_id: 'nope', response: 'yes', version: 0 }]], [400, [item('2027-01-17', 'yes', 0, 'x'.repeat(201))]]]) await fill('one', status, items);
await fill('one', 409, [item('2027-01-17', 'yes'), item('2027-01-02', 'yes')]);
assert.equal(count('practice_intentions', "member_id='m1'"), 3, '批次中有一日不能填時全部不寫入');
await call('one', '/api/me/training/intentions', 400, 'PUT', { items: [item('2027-01-17', 'yes')], member_id: 'm2' });
// 修改、清除與稽核
mine = await fill('one', 200, [item('2027-01-09', 'maybe', 1), item('2027-01-10', null, 1), item('2027-01-17', 'yes')]);
assert.deepEqual(mine.days.map(day => [day.response, day.version]), [[null, 0], ['maybe', 2], [null, 0], ['maybe', 1], ['yes', 1], [null, 0]]);
const audit = action => db.prepare('SELECT actor,target,detail FROM audit_log WHERE action=? ORDER BY id').all(action).map(log => ({ ...log, detail: log.detail && JSON.parse(log.detail) }));
assert.deepEqual(audit('training.intention_updated').at(-1), { actor: 'user-one', target: 'm1', detail: { staff: false, days: [{ date: '2027-01-09', before: 'yes', after: 'maybe' }, { date: '2027-01-10', before: 'no', after: null }, { date: '2027-01-17', before: null, after: 'yes' }] } });
await fill('one', 200, [item('2027-01-17', null, 1)]);
assert.doesNotMatch(JSON.stringify(audit('training.intention_updated')), /10 點前/, '備註不寫入稽核');
// 驗證之後、寫入之前狀態改變：同一交易內再次檢查。
beforeBatch = () => db.prepare("UPDATE practice_days SET registration_mode='closed' WHERE practice_date='2027-01-16'").run();
await fill('one', 409, [item('2027-01-16', 'yes', 1), item('2027-01-17', 'yes')]);
db.exec("UPDATE practice_days SET registration_mode='auto'");
beforeBatch = () => db.prepare("UPDATE practice_intentions SET version=9 WHERE member_id='m1' AND practice_day_id=?").run(idOf('2027-01-16'));
await fill('one', 409, [item('2027-01-16', null, 1), item('2027-01-17', 'yes')]);
db.exec("UPDATE practice_intentions SET version=1 WHERE version=9");
beforeBatch = () => db.exec("UPDATE dispatch_members SET active=0 WHERE id='m1'");
await fill('one', 409, [item('2027-01-17', 'yes')]);
db.exec("UPDATE dispatch_members SET active=1 WHERE id='m1'");
assert.equal(count('practice_intentions', "member_id='m1'"), 2);

// ---- 各自獨立、不互看；停用、未連主檔、未登入 ----
const other = await call('two', '/api/me/training', 200);
assert.ok(other.days.every(day => day.response === null));
assert.doesNotMatch(JSON.stringify(other), /暱稱1|m1|exception|updated_by/);
for (const query of ['?member_id=m1', '?member=1']) assert.ok((await call('two', '/api/me/training' + query, 200)).days.every(day => !day.response));
await fill('paused', 403, [item('2027-01-09', 'yes')]);
assert.equal((await call('paused', '/api/me/training', 200)).member.active, false, '停用隊員仍可查看');
assert.deepEqual((await call('paused', '/api/me/reminders', 200)).reminders, []);
const visitor = await call('plain', '/api/me/training', 200);
assert.deepEqual([visitor.member, visitor.fees], [{ serial_no: null, nickname: 'user-plain', active: false, linked: false }, []], '沒有連結主檔只能看公開的練習日');
assert.ok(visitor.days.length && visitor.days.every(day => day.response === null && day.note === '' && !day.by_staff));
await call('plain', '/api/me/training/attendance', 403);
await fill('plain', 403, [item('2027-01-09', 'yes')]);
await call(null, '/api/me/training', 401);
await call(null, '/api/me/training/intentions', 401, 'PUT', { items: [] });
await call('one', '/api/me/training?from=2020-01-01&to=2027-01-01', 400);
assert.doesNotMatch((await call('one', '/training', 200)).text, /暱稱|2027/, '頁面 HTML 不含個人資料');
assert.match((await call(null, '/home?next=/training', 200)).text, /member-app/);

// ---- 權限：training 寫、dispatch 只讀、其他一律 403 ----
const dayPath = admin + 'days/' + idOf('2027-01-09');
for (const path of [admin + 'seasons', seasonPath, dayPath]) {
  for (const name of ['owner', 'coach', 'both', 'dispatch']) await call(name, path, 200);
  for (const name of ['one', 'race', 'plain']) await call(name, path, 403);
  await call(null, path, 401);
}
const writes = [[admin + 'seasons', 'POST', settings], [seasonPath, 'PATCH', {}], [seasonPath, 'DELETE', {}], [seasonPath + '/status', 'POST', {}], [seasonPath + '/preview', 'POST', {}], [seasonPath + '/days', 'POST', {}], [seasonPath + '/days', 'PATCH', {}],
  [dayPath, 'DELETE', {}], [dayPath + '/intentions', 'PUT', {}], [dayPath + '/exceptions', 'PUT', {}], [dayPath + '/exceptions', 'DELETE', {}]];
for (const [path, method, body] of writes) for (const name of ['dispatch', 'race', 'plain', 'one']) await call(name, path, 403, method, body);
const roster = async name => (await call(name, dayPath, 200)).members;
let [seenByCoach, seenByDispatch, seenByBoth] = [await roster('coach'), await roster('dispatch'), await roster('both')];
assert.deepEqual(seenByCoach.map(member => [member.member_id, member.response, member.registered]), [['m1', 'maybe', true], ['m2', null, true], ['m4', null, false], ['m5', null, true]], '區分未填寫與未註冊；停用且沒有回覆者不列');
assert.ok(!('weight' in seenByCoach[0]) && 'exception_expires_at' in seenByCoach[0]);
assert.ok(seenByDispatch[0].weight === 61 && !('exception_expires_at' in seenByDispatch[0]) && seenByBoth[0].weight === 61);
for (const list of [seenByCoach, seenByDispatch]) assert.doesNotMatch(JSON.stringify(list), /合成真名/, '有暱稱者不提供真實姓名');
assert.deepEqual((await call('coach', seasonPath, 200)).days[1].counts, { yes: 0, no: 0, maybe: 1, none: 3 });

// ---- 截止、代填、個別開放 ----
// 時間前進後登入階段（12 小時）已過期，重新登入。
const advance = async local => { at(local); for (const name of Object.keys(people)) await login(name); };
await advance('2027-01-07T09:00');
await fill('two', 409, [item('2027-01-09', 'yes')]);
await fill('one', 409, [item('2027-01-09', 'yes', 2)]);
const proxy = (status, member, response, version, date = '2027-01-09', note = '') => call('coach', admin + 'days/' + idOf(date) + '/intentions', status, 'PUT', { member_id: member, response, version, note });
await proxy(200, 'm4', 'yes', 0);
const proxied = await proxy(200, 'm1', 'no', 2, '2027-01-09', '電話告知');
assert.deepEqual(proxied.members.filter(member => member.response).map(member => [member.member_id, member.response, member.by_staff]), [['m1', 'no', true], ['m4', 'yes', true]]);
assert.equal((await call('one', '/api/me/training', 200)).days[1].by_staff, true, '本人看得出是幹部代填');
await proxy(409, 'm1', 'yes', 2);
await proxy(403, 'm3', 'yes', 0);
await proxy(404, 'none', 'yes', 0);
assert.equal(audit('training.intention_proxied').length, 2);
const except = (status, member, expires_at, method = 'PUT', date = '2027-01-09') => call('coach', admin + 'days/' + idOf(date) + '/exceptions', status, method, { member_id: member, expires_at });
await except(400, 'm2', '2027-01-07T08:00');
await except(400, 'm2', '2027-01-10T08:00');
await except(400, 'm4', '2027-01-08T12:00');
await except(400, 'm3', '2027-01-08T12:00');
await except(200, 'm2', '2027-01-08T12:00');
assert.deepEqual([notices('two').at(-1).title, notices('one').length], ['練習意願已為你重新開放', 1], '只通知本人');
let extended = (await call('two', '/api/me/training', 200)).days[1];
assert.deepEqual([extended.state, extended.extended, extended.closes_at], ['open', true, utc('2027-01-08T12:00')]);
assert.equal((await call('one', '/api/me/training', 200)).days[1].state, 'expired', '其他隊員不受影響也看不到');
assert.equal((await call('two', '/api/me/reminders', 200)).reminders[0].items[0], '1/9（六）：1/8（五）12:00 截止');
await fill('two', 200, [item('2027-01-09', 'yes')]);
await fill('two', 409, [item('2027-01-10', 'yes')]);
await except(200, 'm2', undefined, 'DELETE');
await except(409, 'm2', undefined, 'DELETE');
await fill('two', 409, [item('2027-01-09', 'no', 1)]);
await except(200, 'm2', '2027-01-08T12:00');
await advance('2027-01-08T12:00');
await fill('two', 409, [item('2027-01-09', 'no', 1)]);
await except(200, 'm2', '2027-01-08T20:00');

// ---- 練習日調整：預覽、規則、覆寫、關閉、取消 ----
let result = await patch(200, dates, { deadline: 'rule' }, { preview: true });
assert.deepEqual([result.changes.map(day => day.date), result.skipped.map(day => [day.date, day.reason])], [['2027-01-16', '2027-01-17', '2027-01-23'], [['2027-01-02', 'past'], ['2027-01-09', 'expired'], ['2027-01-10', 'expired']]], '規則不會重新開放已截止的日期');
assert.equal(row("SELECT closes_at FROM practice_days WHERE practice_date='2027-01-16'").closes_at, utc('2027-01-13T23:59'), '預覽不寫入');
let sent = notices('one').length;
result = await patch(200, dates, { deadline: 'rule' });
assert.deepEqual([result.changed, result.days.find(day => day.practice_date === '2027-01-16').closes_at, notices('one').length], [3, utc('2027-01-15T12:00'), sent + 1]);
assert.equal(notices('one').at(-1).type, 'practice.deadline_changed');
await patch(400, ['2027-01-16'], { deadline: '2027-01-17T08:00' });
await patch(400, ['2027-01-16'], { opens: '2027-01-16T08:00' });
await patch(400, ['2027-01-16'], { status: 'gone' });
await patch(400, ['2027-01-16'], { practice_date: '2027-01-18' });
await patch(400, ['2027-01-16'], {});
await call('coach', seasonPath + '/days', 409, 'PATCH', { items: [{ id: idOf('2027-01-16'), version: 1 }], change: { venue: 'x' } });
sent = notices('one').length;
await patch(200, ['2027-01-10'], { deadline: '2027-01-09T18:00' });
assert.deepEqual([notices('one').at(-1).type, notices('one').length], ['practice.signup_reopened', sent + 1], '單日重開');
await fill('one', 200, [item('2027-01-10', 'yes')]);
await patch(200, ['2027-01-16', '2027-01-17'], { mode: 'closed' }, { notify: false });
await fill('one', 409, [item('2027-01-16', 'yes', 1)]);
await patch(200, ['2027-01-16', '2027-01-17'], { opens: '2027-01-12T09:00', mode: 'auto' }, { notify: false });
assert.equal((await call('one', '/api/me/training', 200)).days[3].state, 'not_open');
await patch(200, ['2027-01-16', '2027-01-17'], { opens: 'now' }, { notify: false });
assert.equal(notices('one').length, sent + 1, '取消勾選時不通知');
await patch(200, ['2027-01-16'], { venue: '三腳渡' });
assert.deepEqual([notices('one').at(-1).type, notices('two').at(-1).type], ['practice.changed', 'practice.signup_reopened'], '地點異動只通知填了參加或未定的人');
await patch(200, ['2027-01-16'], { status: 'cancelled' });
assert.deepEqual([notices('one').at(-1).type, notices('one').at(-1).body, notices('two').at(-1).type], ['practice.cancelled', '「2027 春季」1/16（六）。', 'practice.signup_reopened']);
assert.deepEqual([count('practice_intentions', 'practice_day_id=?', idOf('2027-01-16')), (await call('one', '/api/me/training', 200)).days[3].state], [1, 'cancelled'], '取消保留既有意願');
for (const attempt of [() => fill('one', 409, [item('2027-01-16', 'yes', 1)]), () => proxy(409, 'm2', 'yes', 0, '2027-01-16'), () => except(409, 'm2', '2027-01-15T12:00', 'PUT', '2027-01-16')]) await attempt();
assert.equal((await patch(200, ['2027-01-16'], { mode: 'closed' })).skipped[0].reason, 'cancelled');
await patch(200, ['2027-01-16'], { status: 'scheduled' });
assert.equal(notices('two').at(-1).type, 'practice.restored');

// ---- 刪除與歷史保留；隊員主檔 ----
const removeDay = (status, date) => call('coach', admin + 'days/' + idOf(date), status, 'DELETE', { version: versionOf(date) });
await removeDay(409, '2027-01-09');
await removeDay(200, '2027-01-23');
await call('owner', '/api/admin/dispatch/delete', 409, 'POST', { type: 'member', id: 'm4', version: 1 });
assert.throws(() => db.exec("DELETE FROM dispatch_members WHERE id='m4'"), /FOREIGN KEY/);

// ---- 新增日期到進行中的賽季、結束賽季、權限撤銷 ----
sent = notices('one').length;
const version = () => row('SELECT version FROM seasons WHERE id=?', detail.season.id).version;
await call('coach', seasonPath + '/days', 200, 'POST', { version: version(), dates: ['2027-02-20', '2027-02-21'] });
assert.deepEqual([notices('one').length, notices('one').at(-1).title], [sent + 1, '新增練習日，請填寫意願']);
await call('coach', seasonPath, 200, 'PATCH', { ...settings, version: version(), default_open_at: '2027-02-25T00:00' });
await call('coach', seasonPath + '/days', 400, 'POST', { version: version(), dates: ['2027-02-27'] }); // 開放晚於截止
await call('coach', seasonPath + '/days', 200, 'POST', { version: version(), dates: ['2027-03-06'] });
assert.match(JSON.stringify(notices('one').at(-1)), /即將開放填寫.*2\/25（四）00:00 開始填寫/);
await call('coach', seasonPath + '/status', 200, 'POST', { status: 'closed', version: version() });
await fill('one', 409, [item('2027-02-20', 'yes')]);
assert.equal((await call('one', '/api/me/training', 200)).days.find(day => day.practice_date === '2027-01-10').response, 'yes', '結束後仍可查看');
assert.deepEqual((await call('one', '/api/me/reminders', 200)).reminders, []);
await call('coach', seasonPath + '/days', 409, 'POST', { version: version(), dates: ['2027-03-07'] });
db.prepare('DELETE FROM account_roles WHERE account_id=?').run(accountId('coach'));
await call('coach', admin + 'seasons', 403);
await call('coach', '/api/me/training', 200); // 本人功能不受影響

// ---- 既有介面不外洩意願；通知不含個人意願內容 ----
await call(null, '/api/dispatch', 401);
for (const path of ['/', '/dispatch', '/training']) assert.doesNotMatch((JSON.stringify(await call(null, path, 200))), /電話告知|2027 春季|暱稱1/, path);
assert.doesNotMatch(JSON.stringify(db.prepare('SELECT title,body FROM notifications').all()), /暱稱|電話告知|不參加/);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
console.log('通過：賽季與日期產生、截止規則、本人意願、批次一致性、代填與個別開放、練習日調整、權限、提醒、通知去重與歷史保留。');
