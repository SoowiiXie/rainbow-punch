// 2.0 第七階段 7-8.5：共用排程通知。經正式 API 建立資料，以固定時鐘逐次執行 Cron 入口，不連外部服務。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-05T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const utc = local => new RealDate(local + ':00+08:00').toISOString();
const root = new URL('../', import.meta.url);
assert.match(readFileSync(new URL('wrangler.jsonc', root), 'utf8'), /"preview_urls": false/); // 歷史版本的預覽網址會連到正式 D1
assert.match(readFileSync(new URL('wrangler.jsonc', root), 'utf8'), /"crons": \["\*\/15 \* \* \* \*"\]/);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
let queries = 0;
let writes = 0;
let broken = null;
const statement = (query, args = [], counted = true) => {
  const run = () => {
    if (counted) queries++;
    if (broken?.test(query)) throw new Error('synthetic failure');
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    writes++;
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => { db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
let published = [];
const REALTIME = { idFromName: name => name, get: id => ({ fetch: async (url, init) => { published.push([id, init.headers['X-RP-Push'], init.body]); return new Response(null, { status: 204 }); } }) };
const env = { DB: { prepare: statement, batch }, REALTIME, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => ({ ...db.prepare(query).get(...args) });

// m1–m3 一般隊員；m4 隊員停用、帳號仍啟用；m5 帳號停用；m6 未註冊。
for (const n of [1, 2, 3, 4, 5, 6]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, Number(n !== 4), n);
const people = { one: ['member', 'm1'], two: ['member', 'm2'], three: ['member', 'm3'], paused: ['member', 'm4'], off: ['member', 'm5'], owner: ['super', null], coach: ['admin', null, ['training', 'activity', 'race']] };
const names = Object.keys(people);
const hash = passwordHashOf('synthetic-pass');
names.forEach((name, index) => { const [role, member, codes = []] = people[name];
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), 'user-' + name, role, hash, member);
  for (const code of codes) db.prepare('INSERT INTO account_roles VALUES (?,?)').run(uuid(index + 1), code); });
const cookies = {};
async function call(actor, path, status = 200, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies.last = response.headers.get('Set-Cookie').split(';')[0];
  return JSON.parse(text);
}
for (const name of names) { await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies.last; }
db.exec("UPDATE accounts SET active=0 WHERE username='user-off'");
db.exec("UPDATE sessions SET expires_at=9999999999999"); // 測試橫跨數月，不讓登入逾時
// 執行一次 Cron，回傳這次新增的通知：[收件人, type]。
async function tick(local) {
  if (local) at(local);
  const last = row('SELECT COALESCE(max(id),0) n FROM notifications').n;
  queries = 0; writes = 0; published = [];
  const pending = [];
  await worker.scheduled({ cron: '*/15 * * * *' }, env, { waitUntil: promise => pending.push(promise) });
  await Promise.all(pending);
  return db.prepare('SELECT a.username,n.type FROM notifications n JOIN accounts a ON a.id=n.account_id WHERE n.id>? ORDER BY n.type,a.username').all(last).map(item => item.username.slice(5) + ' ' + item.type);
}
const total = () => row('SELECT count(*) n FROM notifications').n;
const setMode = async mode => call('owner', '/api/admin/schedule', 200, 'PUT', { mode, version: (await call('owner', '/api/admin/schedule')).version });

// ---- 開關與權限；預設停用 ----
const initial = await call('owner', '/api/admin/schedule');
assert.deepEqual([initial.mode, initial.version, initial.last_run, initial.every_minutes, initial.reminder_hours], ['off', 0, null, 15, 24]);
await call(null, '/api/admin/schedule', 401);
for (const name of ['one', 'coach']) { await call(name, '/api/admin/schedule', 403); await call(name, '/api/admin/schedule', 403, 'PUT', { mode: 'on', version: 0 }); }
for (const bad of [{ mode: 'loud', version: 0 }, { mode: 'on' }]) await call('owner', '/api/admin/schedule', 400, 'PUT', bad);
await call('owner', '/api/admin/schedule', 409, 'PUT', { mode: 'on', version: 3 });

// ---- 賽季：1/9–1/31 週六日，週三 23:59 截止，1/6 20:00 開放 ----
const training = '/api/admin/training/seasons';
async function season(name, start, end, opens, { notify = true } = {}) {
  let detail = await call('coach', training, 201, 'POST', { name, start_date: start, end_date: end, default_open_at: opens, deadline_rule: { mode: 'weekly', weekday: 3, time: '23:59' } });
  const path = training + '/' + detail.season.id;
  const plan = await call('coach', path + '/preview', 200, 'POST', { weekdays: [6, 0] });
  detail = await call('coach', path + '/days', 200, 'POST', { version: plan.version, dates: plan.days.filter(day => !day.used_by).map(day => day.date), venue: '合成碼頭', notify });
  return { path, detail };
}
const spring = await season('春季', '2027-01-09', '2027-01-31', '2027-01-06T20:00');
const change = async (target, dates, body) => { const detail = await call('coach', target.path); return call('coach', target.path + '/days', 200, 'PATCH', { items: detail.days.filter(day => dates.includes(day.practice_date)).map(({ id, version }) => ({ id, version })), ...body }); };
assert.equal(db.prepare("SELECT title FROM notifications WHERE type='practice.signup_opened' LIMIT 1").get().title, '練習意願即將開放填寫');
const before = total();
assert.deepEqual(await tick('2027-01-06T20:00'), [], '停用時不發送');
assert.deepEqual([queries, writes], [4, 0], '停用時只讀一次設定，另三次確認沒有待清除的賽務資料、待自動完成的出席與待刪除的照片；沒有 AI 綁定時不查翻譯');

// ---- 到達開放時間：合併為一則、只通知啟用中的隊員、不重複、不補發啟用前的事件 ----
assert.equal((await setMode('on')).mode, 'on');
assert.deepEqual({ ...row("SELECT actor,target FROM audit_log WHERE action='schedule.updated'") }, { actor: 'user-owner', target: '正式啟用' });
assert.deepEqual(await tick('2027-01-06T20:15'), [], '啟用前就到期的事件不補發');
assert.equal(total(), before);
db.exec("UPDATE site_settings SET value=json_set(value,'$.since','2027-01-05T00:00:00.000Z') WHERE key='schedule.notifications'");
assert.deepEqual(await tick('2027-01-06T19:59'), [], '尚未到達開放時間');
assert.deepEqual(await tick('2027-01-06T20:00'), ['one practice.opening', 'three practice.opening', 'two practice.opening'], '整季合併為每人一則');
assert.ok(queries <= 9, '查詢數固定，不隨練習日增加：' + queries);
assert.deepEqual(published.map(([id, push, body]) => [names[Number(id.slice(-2)) - 1], push, body]).sort(), ['one', 'three', 'two'].map(name => [name, '1', '{"type":"notifications.changed"}']), '即時更新與推播沿用 notify()，不含內容');
assert.deepEqual({ ...row("SELECT title,body,target_url FROM notifications WHERE type='practice.opening' LIMIT 1") }, { title: '練習意願開放填寫', body: '「春季」1/9（六）、1/10（日）、1/16（六）、1/17（日）等 8 日。最早於 1/6（三）23:59 截止。', target_url: '/training' });
for (const time of ['20:15', '20:30', '22:45']) assert.deepEqual(await tick('2027-01-06T' + time), [], '重複掃描不重發');
let run = (await call('owner', '/api/admin/schedule')).last_run;
assert.deepEqual(run.sent.items, [{ type: 'practice.opening', count: 3, summary: { name: '春季', practice_dates: ['2027-01-09', '2027-01-10', '2027-01-16', '2027-01-17', '2027-01-23', '2027-01-24', '2027-01-30', '2027-01-31'] } }]);
assert.doesNotMatch(JSON.stringify(run), /m1|user-|暱稱/, '執行摘要不含個資');

// ---- 截止前 24 小時：只提醒未填寫與尚未確定的人 ----
const days = Object.fromEntries(spring.detail.days.map(day => [day.practice_date, day.id]));
const answer = (member, date, response) => db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,responded_at,updated_at) VALUES (?,?,?,'t','t') ON CONFLICT DO UPDATE SET response=excluded.response").run(days[date], member, response);
answer('m1', '2027-01-16', 'yes'); answer('m1', '2027-01-17', 'no'); answer('m2', '2027-01-16', 'yes'); answer('m2', '2027-01-17', 'maybe');
assert.deepEqual(await tick('2027-01-12T23:58'), []);
assert.deepEqual(await tick('2027-01-13T00:00'), ['three practice.closing', 'two practice.closing'], '六日同一截止時間合併');
assert.deepEqual((await call('owner', '/api/admin/schedule')).last_run.sent.items, [{ type: 'practice.closing', count: 2, summary: { name: '春季', practice_dates: ['2027-01-16', '2027-01-17'] } }]);
assert.match(row("SELECT body FROM notifications WHERE type='practice.closing'").body, /「春季」1\/16（六）、1\/17（日），1\/13（三）23:59 截止/);
answer('m1', '2027-01-17', 'maybe');
assert.deepEqual(await tick('2027-01-13T00:15'), ['one practice.closing'], '期間內改成尚未確定的人仍會收到一次');
assert.deepEqual(await tick('2027-01-13T00:30'), []);
// 同一天內微調截止時間不再提醒；延到另一天才是新的提醒。
at('2027-01-13T10:00'); await change(spring, ['2027-01-16'], { change: { deadline: '2027-01-13T23:00' }, notify: false });
assert.deepEqual(await tick('2027-01-13T10:15'), []);
await change(spring, ['2027-01-16', '2027-01-17'], { change: { deadline: '2027-01-15T12:00' }, notify: true });
assert.deepEqual(await tick('2027-01-13T10:30'), [], '改期本身不觸發排程');
assert.deepEqual(await tick('2027-01-14T12:00'), ['one practice.closing', 'three practice.closing', 'two practice.closing']);
assert.deepEqual(await tick('2027-01-14T12:15'), []);

// ---- 停機補償有限；取消、關閉、結束的不通知 ----
await tick('2027-01-19T12:00');
assert.deepEqual(await tick('2027-01-20T03:30'), [], '超過 3 小時的不補發');
at('2027-01-20T10:00');
await change(spring, ['2027-01-30'], { change: { status: 'cancelled' }, notify: false });
await change(spring, ['2027-01-31'], { change: { mode: 'closed' }, notify: false });
assert.deepEqual(await tick('2027-01-27T00:00'), []);

// ---- 取消勾選通知：開放與截止都不會自動通知；可單獨重新開啟 ----
at('2027-02-01T10:00');
const quiet = await season('安靜', '2027-02-06', '2027-02-28', '2027-02-02T20:00', { notify: false });
assert.ok(quiet.detail.days.every(day => day.auto_notify_from === null));
assert.deepEqual(await tick('2027-02-02T20:00'), []);
assert.deepEqual(await tick('2027-02-03T00:00'), []);
assert.deepEqual(await tick('2027-02-10T00:00'), []);
at('2027-02-10T10:00');
let changed = await change(quiet, ['2027-02-20', '2027-02-21'], { change: { auto_notify: true }, notify: true });
assert.equal(changed.changed, 2);
assert.equal((await change(quiet, ['2027-02-20'], { change: { auto_notify: true }, preview: true })).skipped[0].reason, 'unchanged');
const settled = total();
assert.equal(settled, total(), '單獨開關自動通知不會發送任何通知');
await change(quiet, ['2027-02-20'], { change: { venue: '新地點' }, notify: false });
assert.deepEqual(await tick('2027-02-17T00:00'), ['one practice.closing', 'three practice.closing', 'two practice.closing'], '只改地點不影響自動通知');
at('2027-02-17T10:00');
await call('coach', quiet.path + '/days', 400, 'PATCH', { items: [{ id: 'x', version: 1 }], change: { auto_notify: 'yes' } });

// ---- 手動與排程去重：立即開放由操作通知，排程不再發 ----
at('2027-03-01T10:00');
const manual = await season('手動', '2027-03-06', '2027-03-28', '2027-03-02T20:00');
at('2027-03-02T19:50');
let mark = total();
await change(manual, manual.detail.days.map(day => day.practice_date), { change: { opens: 'now', mode: 'auto' }, notify: true });
assert.equal(total() - mark, 3, '立即開放通知一次');
assert.deepEqual(await tick('2027-03-02T20:00'), []);
at('2027-03-03T10:00');
await change(manual, ['2027-03-13', '2027-03-14'], { change: { opens: '2027-03-03T09:55', mode: 'auto' }, notify: false });
assert.deepEqual(await tick('2027-03-03T10:15'), [], '開放時間設在過去，不視為到期事件');
await change(manual, ['2027-03-27', '2027-03-28'], { change: { opens: '2027-03-05T09:00', mode: 'auto' }, notify: true });
at('2027-03-04T10:00');
await change(manual, ['2027-03-27', '2027-03-28'], { change: { opens: '2027-03-06T09:00', mode: 'auto' }, notify: true });
assert.deepEqual(await tick('2027-03-05T09:00'), [], '改期後舊的開放時間不再通知');
assert.deepEqual(await tick('2027-03-06T09:00'), ['one practice.opening', 'three practice.opening', 'two practice.opening']);
at('2027-03-07T10:00');
await call('coach', manual.path + '/status', 200, 'POST', { status: 'closed', version: (await call('coach', manual.path)).season.version });
assert.deepEqual(await tick('2027-03-09T23:59'), [], '賽季結束後不提醒');

// ---- 活動與賽事 ----
const activities = '/api/admin/activities';
async function activity(kind, title, opens, closes, { notify = true, publish = true } = {}) {
  let detail = await call('coach', activities, 201, 'POST', { kind, title, venue: '集合地點', start_date: '2027-04-30', registration_opens_at: opens, registration_closes_at: closes });
  if (publish) detail = await call('coach', activities + '/' + detail.activity.id + '/status', 200, 'POST', { status: 'published', version: detail.activity.version, notify });
  return detail.activity;
}
const edit = async (id, fields) => { const { activity: item } = await call('coach', activities + '/' + id); const local = value => value && new RealDate(RealDate.parse(value) + 8 * 3600000).toISOString().slice(0, 16);
  return (await call('coach', activities + '/' + id, 200, 'PATCH', { title: item.title, venue: item.venue, start_date: item.start_date, registration_opens_at: local(item.registration_opens_at), registration_closes_at: local(item.registration_closes_at), version: item.version, ...fields })).activity; };
at('2027-04-01T10:00');
const race = await activity('race', '合成盃', '2027-04-02T12:00', '2027-04-10T12:00');
await activity('general', '草稿', '2027-04-02T12:00', '2027-04-10T12:00', { publish: false });
await activity('general', '不通知', '2027-04-02T12:00', '2027-04-10T12:00', { notify: false });
const cancelled = await activity('general', '取消', '2027-04-02T12:00', '2027-04-10T12:00');
await call('coach', activities + '/' + cancelled.id + '/status', 200, 'POST', { status: 'cancelled', version: cancelled.version, notify: false });
const reply = (id, member, status) => db.prepare("INSERT INTO activity_registrations(activity_id,member_id,status,responded_at,updated_at) VALUES (?,?,?,'t','t')").run(id, member, status);
assert.deepEqual(await tick('2027-04-02T11:59'), []);
assert.deepEqual(await tick('2027-04-02T12:00'), ['one activity.opening', 'three activity.opening', 'two activity.opening'], '連結的賽事只通知一次');
assert.deepEqual((await call('owner', '/api/admin/schedule')).last_run.sent.items, [{ type: 'activity.opening', count: 3, summary: { name: '合成盃' } }]);
assert.deepEqual({ ...row("SELECT title,target_url FROM notifications WHERE type='activity.opening'") }, { title: '賽事開放報名', target_url: '/activities?id=' + race.id });
assert.deepEqual(await tick('2027-04-02T12:15'), []);
reply(race.id, 'm1', 'joined'); reply(race.id, 'm2', 'declined');
assert.deepEqual(await tick('2027-04-09T12:00'), ['three activity.closing'], '已報名與不參加的人不提醒');
assert.deepEqual(await tick('2027-04-09T12:15'), []);
// 報名期間短於 24 小時：開放通知即足夠。立即開放的活動由發布通知。
at('2027-04-11T10:00');
await activity('general', '快閃', '2027-04-12T12:00', '2027-04-13T06:00');
await activity('general', '另一個快閃', '2027-04-12T12:00', '2027-04-13T06:00');
mark = total();
const instant = await activity('general', '立即', null, '2027-04-20T12:00');
assert.equal(total() - mark, 3);
assert.deepEqual(await tick('2027-04-11T10:15'), []);
assert.deepEqual(await tick('2027-04-12T12:00'), ['one activity.opening', 'one activity.opening', 'three activity.opening', 'three activity.opening', 'two activity.opening', 'two activity.opening']);
assert.deepEqual((await call('owner', '/api/admin/schedule')).last_run.sent.items.map(item=>[item.summary.name,item.count]).sort(), [['另一個快閃',3],['快閃',3]].sort(), '同類型同時發送的事件分別記錄');
assert.deepEqual(await tick('2027-04-12T12:15'), []);
// 變更截止時間、個別關閉與重新開啟。
at('2027-04-15T10:00');
assert.ok((await edit(instant.id, { registration_closes_at: '2027-04-22T12:00', notify: false, auto_notify: true })).auto_notify_from);
assert.deepEqual(await tick('2027-04-19T12:00'), [], '依最新的截止時間');
at('2027-04-20T10:00');
assert.equal((await edit(instant.id, { auto_notify: false })).auto_notify_from, null);
assert.deepEqual(await tick('2027-04-21T12:00'), []);
at('2027-04-21T12:10');
await edit(instant.id, { auto_notify: true });
assert.deepEqual(await tick('2027-04-21T12:15'), [], '重新開啟前已到期的不補發');
assert.equal((await edit(instant.id, { registration_closes_at: '2027-04-23T12:00', notify: false })).auto_notify_from, null, '舊介面取消通知時一併關閉');

// ---- 測試模式：只通知操作的超管 ----
await setMode('test');
at('2027-04-23T10:00');
await activity('general', '測試活動', '2027-04-24T12:00', '2027-04-28T12:00');
assert.deepEqual(await tick('2027-04-24T12:00'), ['owner activity.opening']);
assert.deepEqual((await call('owner', '/api/admin/schedule')).last_run.sent.items, [{ type: 'activity.opening', count: 1, summary: { name: '測試活動' }, test_expected: 3 }]);
assert.deepEqual({ ...row("SELECT title,body FROM notifications WHERE account_id=? ORDER BY id DESC", uuid(6)) }, { title: '測試：活動開放報名', body: '（測試，正式啟用時會通知 3 人）「測試活動」 4/30（五），集合地點。4/28（三）12:00 報名截止。' });
assert.deepEqual(await tick('2027-04-24T12:15'), []);
assert.equal(published.length, 0);
at('2027-04-24T12:20'); await setMode('on');
assert.deepEqual(await tick('2027-04-24T12:30'), [], '由測試轉正式不會補發');
assert.equal((await call('owner', '/api/admin/schedule')).last_run.sent.items[0].test_expected, 3, '歷史測試紀錄不隨當前模式改變');
// 使用實際前端摘要函式，驗證舊紀錄與多項事件、測試人數及使用者文字跳脫。
const scheduleUI = readFileSync(new URL('modules/notifications/admin.js', root), 'utf8');
const { scheduleSentSummary: format, scheduleRunTimes } = runInNewContext(browserI18n() + scheduleUI + '\nconst dateText=i18nDate,momentText=i18nMoment; ({scheduleSentSummary, scheduleRunTimes});', {
  esc: value=>String(value??'').replace(/[&<>"]/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]))
});
const when = utc('2027-04-24T12:00');
const times = scheduleRunTimes({ checked_at: when, sent: { at: when } });
assert.match(times, /<dt>最近一次紀錄：<\/dt><dd>[^<]+<small>（無事件時約每小時更新一次）<\/small><\/dd>/);
assert.match(times, /<dt>最近一次發送：<\/dt><dd>[^<]+<\/dd>/);
assert.match(scheduleRunTimes({ checked_at: when, sent: null }), /還沒有發送過/);
const rendered = format({ at: when, items: [
  { type: 'activity.opening', count: 74, summary: { name: '<新活動>' } },
  { type: 'practice.closing', count: 3, summary: { name: '春季', practice_dates: ['2027-04-25'] } },
  { type: 'activity.closing', count: 1, summary: { name: '採買', purchase: true }, test_expected: 3 }
] });
assert.match(rendered, /&lt;新活動&gt;/); assert.doesNotMatch(rendered, /<新活動>/);
assert.match(rendered, /通知 74 人/); assert.match(rendered, /4\/25/);
assert.match(rendered, /採買登記即將截止/); assert.match(rendered, /測試 1 人（正式預計 3 人）/);
const legacy = format({ at: when, items: [{ type: 'activity.opening', count: 74 }] });
assert.match(legacy, /通知 74 人/); assert.match(legacy, /舊紀錄未保存事件名稱/);

await setMode('off');
assert.deepEqual(await tick('2027-04-27T12:00'), []);

// ---- 空執行與失敗 ----
await setMode('on');
await tick('2027-05-10T10:00');
for (const time of ['10:15', '10:30', '10:45']) { assert.deepEqual(await tick('2027-05-10T' + time), []); assert.equal(writes, 0, '空執行不寫資料庫'); assert.equal(queries, 6); }
await tick('2027-05-10T11:01'); assert.equal(writes, 1, '每小時最多一次執行紀錄');
at('2027-05-11T10:00');
const log = console.error; console.error = () => {};
db.exec("UPDATE activities SET start_date='2027-05-30',registration_opens_at='" + utc('2027-05-11T12:00') + "',registration_closes_at='" + utc('2027-05-20T12:00') + "',status='published',cancelled_at=NULL,auto_notify_from='" + utc('2027-05-11T10:00') + "' WHERE title='草稿'");
broken = /FROM practice_days .*auto_notify_from/;
assert.deepEqual(await tick('2027-05-11T12:00'), ['one activity.opening', 'three activity.opening', 'two activity.opening'], '單一來源失敗不影響其他來源');
broken = /INSERT INTO notifications/; db.exec("DELETE FROM notifications WHERE type='activity.opening'");
assert.deepEqual(await tick('2027-05-11T12:15'), []);
broken = null; console.error = log;
assert.equal((await tick('2027-05-11T12:30')).length, 3, '寫入失敗會在下一次補上');
assert.equal((await call('owner', '/api/admin/schedule')).last_run.failed.sources, 1);
db.prepare('DELETE FROM site_settings WHERE key=?').run('schedule.notifications');
assert.deepEqual(await tick('2027-05-11T12:45'), []);
// ---- 通知保留期限：測試通知 7 天、全部通知與意見信箱 365 天，每天台灣時間 04:00 一次，與自動通知是否啟用無關 ----
db.exec('DELETE FROM notifications');
const old = '2027-06-02T20:00:00.000Z', recent = '2027-06-02T20:00:00.001Z';
for (const [key, type, created] of [['push.test:1', 'push.test', old], ['push.test:2', 'push.test', recent], ['schedule.test:practice.opening:s', 'practice.opening', old], ['schedule.test:practice.opening:t', 'practice.opening', recent],
  ['practice.opening:s', 'practice.opening', old], ['race.enrolled:1', 'race.enrolled', '2026-01-01T00:00:00.000Z']])
  db.prepare("INSERT INTO notifications(account_id,type,title,event_key,created_at) SELECT id,?,'測試：測試通知',?,? FROM accounts LIMIT 1").run(type, key, created);
const kept = () => db.prepare('SELECT event_key FROM notifications ORDER BY event_key').all().map(item => item.event_key);
for (const time of ['2027-06-10T03:45', '2027-06-10T04:15', '2027-06-10T20:00']) { await tick(time); assert.equal(kept().length, 6, time + ' 不執行'); }
db.exec("INSERT INTO feedback(id,body,feedback_date) VALUES ('old-feedback','舊意見','2026-06-09'),('new-feedback','新意見','2026-06-11')");
await tick('2027-06-10T04:00');
assert.deepEqual(kept(), ['practice.opening:s', 'push.test:2', 'schedule.test:practice.opening:t'], '未滿期限的不刪，也不看標題；滿 365 天的正式通知刪');
assert.deepEqual(db.prepare('SELECT id FROM feedback ORDER BY id').all().map(item => item.id), ['new-feedback'], '意見信箱滿 365 天刪');
await tick('2027-06-11T04:00');
assert.deepEqual(kept(), ['practice.opening:s']);
console.log('通過：排程開關與測試模式、開放與截止事件、收件人、批次合併、去重、取消通知、改期、補償範圍、空執行與單一來源失敗，以及測試通知到期刪除。');
