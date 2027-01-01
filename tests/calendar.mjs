// 2.0 第七階段 7-3：個人行事曆的來源合併、本人隔離、日期與時區、外部行事曆匯出、未來船次來源。全部使用合成資料與固定時鐘。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-05T00:30'); // 台灣已是 1/5，UTC 仍是 1/4
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } };
const utc = local => new RealDate(local + ':00+08:00').toISOString();

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { calendarProviders, calendarFile, calendarExport, translator };';
const { default: worker, calendarProviders, calendarFile, calendarExport, translator } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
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
const env = { DB: { prepare: statement, batch } };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const n of [1, 2, 3]) {
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,61.5,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, Number(n !== 3), n);
  db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,emergency_contact_name,emergency_contact_phone,created_at,updated_at) VALUES (?,'0900','1990-01-01','人','0900','t','t')").run('m' + n);
}
const people = { one: ['member', 'm1'], two: ['member', 'm2'], paused: ['member', 'm3'], plain: ['admin', null] };
const hash = passwordHashOf('synthetic-pass');
Object.entries(people).forEach(([name, [role, member]], index) => db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), 'user-' + name, role, hash, member));

// 練習：1/9 開放、1/10 已由幹部關閉、1/16 尚未開放、1/3 已過、2/6 開放；另有已結束賽季 1/23。
const day = (n, date, closes, { opens = null, status = 'scheduled', mode = 'auto', season = 's1' } = {}) => db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,notes,status,registration_mode,opens_at,closes_at,created_at,updated_at) VALUES (?,?,?,'大佳','帶水',?,?,?,?,'t','t')").run(uuid(100 + n), season, date, status, mode, opens && utc(opens), utc(closes));
for (const [id, status] of [['s1', 'active'], ['s2', 'closed']]) db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES (?,?,'2027-01-01','2027-03-31',?,'{}','t','t')").run(id, '合成賽季' + id, status);
day(1, '2027-01-03', '2027-01-01T00:00'); day(2, '2027-01-09', '2027-01-06T23:59'); day(3, '2027-01-10', '2027-01-06T23:59', { mode: 'closed' }); day(4, '2027-01-16', '2027-01-13T23:59', { opens: '2027-01-10T09:00' });
day(5, '2027-02-06', '2027-02-03T23:59'); day(6, '2027-01-17', '2027-01-13T23:59', { status: 'cancelled' }); day(7, '2027-01-23', '2027-01-20T23:59', { season: 's2' });
const activity = (n, kind, title, fields) => { const row = { id: uuid(200 + n), kind, title, venue: '集合,地點;甲\\乙', status: 'published', registration_closes_at: utc('2027-01-08T23:59'), created_at: 't', updated_at: 't', ...fields };
  db.prepare(`INSERT INTO activities(${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row)); return row.id; };
const party = activity(1, 'general', '彩虹重擊春酒', { start_date: '2027-01-09', start_time: '18:00', end_time: '21:00' });
const camp = activity(2, 'general', '跨月集訓', { start_date: '2027-01-30', end_date: '2027-02-02' });
const race = activity(3, 'race', '春季賽', { start_date: '2027-01-09', start_time: '08:00' });
activity(4, 'general', '沒有日期', {});
db.prepare("INSERT INTO race_events(id,name,activity_id,created_at,updated_at) VALUES (?,'春季賽',?,'t','t'),(?,'未連結舊賽事',NULL,'t','t')").run(uuid(300), race, uuid(301));
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m1','t','t')").run(uuid(400), uuid(301));

const cookies = {};
async function call(actor, path, status, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  return { ...(response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : { text }), headers: response.headers };
}
const signIn = async () => { for (const name of Object.keys(people)) cookies[name] = (await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' })).headers.get('Set-Cookie').split(';')[0]; };
await signIn();
const range = (from, to) => '/api/me/calendar?from=' + from + '&to=' + to;
const january = range('2026-12-27', '2027-02-06');
const calendar = async (name, path = january) => call(name, path, 200);
const reply = (name, id, status, version, code = 200) => call(name, '/api/me/activities/' + id + '/registration', code, 'PUT', { status, version });

// ---- 權限與範圍 ----
await call(null, january, 401);
for (const path of ['/api/me/calendar', range('2027-01-01', '2026-01-01'), range('2027-01-01', '2027-12-31'), range('2027-02-30', '2027-03-01')]) await call('one', path, 400);
await call('one', '/api/me/calendar/nope', 404);

// 沒有連結隊員主檔：公開的練習日都看得到、不能填寫，沒有任何人的意願、船次、活動與賽事；內容與隊員看到的日期相同。
const visitor = await calendar('plain');
assert.deepEqual(visitor.member, { active: false, linked: false });
assert.ok(visitor.entries.length > 0 && visitor.entries.every(entry => entry.source === 'practice' && !entry.canEdit && entry.intention.response === null && entry.intention.note === '' && !entry.intention.by_staff));
assert.deepEqual(visitor.entries.map(entry => entry.date), (await calendar('one')).entries.filter(entry => entry.source === 'practice').map(entry => entry.date));
await call('plain', '/api/me/training/intentions', 403, 'PUT', { items: [{ day_id: visitor.entries[0].intention.day_id, response: 'yes', version: 0 }] });

// ---- 合併：未報名、沒有日期與未連結舊賽事都不出現 ----
let view = await calendar('one');
assert.equal(view.today, '2027-01-05', '以台灣日期為今天');
assert.deepEqual(view.entries.map(entry => [entry.date, entry.source, entry.intention.state, entry.canEdit]), [['2027-01-03', 'practice', 'expired', false], ['2027-01-09', 'practice', 'open', true], ['2027-01-10', 'practice', 'closed', false],
  ['2027-01-16', 'practice', 'not_open', false], ['2027-01-17', 'practice', 'cancelled', false], ['2027-01-23', 'practice', 'season_closed', false], ['2027-02-06', 'practice', 'open', true]]);
completeRaceData(db, "id='m1'");
for (const [id, version] of [[party, 0], [camp, 0], [race, 0]]) await reply('one', id, 'joined', version);
view = await calendar('one');
const on = date => view.entries.filter(entry => entry.date <= date && entry.endDate >= date);
assert.deepEqual(on('2027-01-09').map(entry => [entry.source, entry.title, entry.startsAt, entry.timePending]), [['practice', '練習', null, true], ['race', '春季賽', '08:00', false], ['activity', '彩虹重擊春酒', '18:00', false]], '同日多事件，依時間排序');
assert.equal(view.entries.filter(entry => entry.title === '春季賽').length, 1, '活動主檔與賽事主檔不重複');
assert.equal(new Set(view.entries.map(entry => entry.key)).size, view.entries.length);
assert.ok(on('2027-02-01').some(entry => entry.title === '跨月集訓'));
assert.ok((await calendar('one', range('2027-02-01', '2027-02-28'))).entries.some(entry => entry.title === '跨月集訓'), '只重疊一天的跨月活動也要出現');
assert.ok(!(await calendar('one', range('2027-02-03', '2027-02-28'))).entries.some(entry => entry.title === '跨月集訓'));

// ---- 本人隔離 ----
const other = await calendar('two');
assert.ok(other.entries.every(entry => entry.source === 'practice' && entry.intention.response === null));
assert.deepEqual((await call('two', january + '&member_id=m1', 200)).entries, other.entries);
await call('two', '/api/me/calendar/event.ics?key=activity:' + party + '&date=2027-01-09', 404);
assert.doesNotMatch(JSON.stringify(view), /暱稱|合成真名|61\.5|0900|m1"/);

// ---- 四種意願；修改沿用 7-1 的 API 與規則 ----
const fill = (name, n, response, version, code = 200) => call(name, '/api/me/training/intentions', code, 'PUT', { items: [{ day_id: uuid(100 + n), response, version, note: response ? '備註' : '' }] });
const intention = async (name, date) => (await calendar(name)).entries.find(entry => entry.source === 'practice' && entry.date === date).intention;
let version = 0;
for (const response of ['yes', 'no', 'maybe', null]) {
  await fill('one', 2, response, version);
  const saved = await intention('one', '2027-01-09');
  assert.deepEqual([saved.response, saved.note], [response, response ? '備註' : '']);
  version = saved.version;
}
await fill('one', 3, 'yes', 0, 409);
await fill('paused', 2, 'yes', 0, 403);
assert.equal((await calendar('paused')).member.active, false);
db.prepare("INSERT INTO practice_intention_exceptions(practice_day_id,member_id,expires_at,created_at) VALUES (?,'m1',?,'t')").run(uuid(103), utc('2027-01-08T12:00'));
let entry = (await calendar('one')).entries.find(item => item.date === '2027-01-10');
assert.deepEqual([entry.canEdit, entry.intention.extended, entry.intention.closes_at], [true, true, utc('2027-01-08T12:00')], '個別限時開放');
assert.equal((await calendar('two')).entries.find(item => item.date === '2027-01-10').canEdit, false);
await fill('one', 3, 'yes', 0);

// ---- 來源異動立即反映；取消報名即消失，重新報名再出現 ----
await reply('one', party, 'declined', 1);
assert.ok(!(await calendar('one')).entries.some(item => item.key === 'activity:' + party));
await reply('one', party, 'joined', 2);
db.prepare("UPDATE activities SET start_date='2027-01-08',version=version+1 WHERE id=?").run(party);
db.prepare("UPDATE activities SET status='cancelled',cancelled_at='t',version=version+1 WHERE id=?").run(race);
view = await calendar('one');
assert.equal(view.entries.find(item => item.key === 'activity:' + party).date, '2027-01-08');
entry = view.entries.find(item => item.key === 'activity:' + race);
assert.deepEqual([entry.status, entry.canEdit, entry.export], ['cancelled', false, null], '整場取消仍顯示為已取消，不提供匯出');

// ---- 外部行事曆 ----
const exported = date => view.entries.filter(item => item.date === date && item.export).map(item => item.export);
assert.deepEqual([exported('2027-01-03'), exported('2027-01-17')], [[], []], '過去與取消的不提供');
const google = links => Object.fromEntries(new URL(links.google).searchParams);
const [partyLinks] = exported('2027-01-08');
assert.equal(new URL(partyLinks.google).origin, 'https://calendar.google.com');
assert.deepEqual(google(partyLinks), { action: 'TEMPLATE', text: '活動', dates: '20270108T180000/20270108T210000', ctz: 'Asia/Taipei', details: '單次加入，日後的異動不會自動更新。', location: '集合,地點;甲\\乙' });
const [practiceLinks] = exported('2027-01-09');
assert.deepEqual([google(practiceLinks).text, google(practiceLinks).dates], ['練習（時間待公布）', '20270109/20270110'], '時段未公布為全天，不編造時間');
assert.equal(google(exported('2027-01-30')[0]).dates, '20270130/20270203', '跨日全天的結束日不含當天');
const ics = async links => call('one', links.ics, 200);
let file = await ics(partyLinks);
assert.equal(file.headers.get('Content-Type'), 'text/calendar; charset=utf-8');
assert.match(file.headers.get('Content-Disposition'), /^inline; filename="event-20270108\.ics"$/);
assert.match(file.headers.get('Cache-Control'), /no-store/);
const unfold = text => text.replace(/\r\n /g, '').split('\r\n');
assert.deepEqual(unfold(file.text), ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Calendar Export//ZH-TW', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'BEGIN:VTIMEZONE', 'TZID:Asia/Taipei', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0800', 'TZOFFSETTO:+0800', 'TZNAME:CST', 'END:STANDARD', 'END:VTIMEZONE',
  'BEGIN:VEVENT', 'UID:activity-' + party + '@calendar.invalid', 'DTSTAMP:20270104T163000Z', 'DTSTART;TZID=Asia/Taipei:20270108T180000', 'DTEND;TZID=Asia/Taipei:20270108T210000', 'SUMMARY:活動', 'LOCATION:集合\\,地點\\;甲\\\\乙', 'DESCRIPTION:單次加入，日後的異動不會自動更新。', 'END:VEVENT', 'END:VCALENDAR', '']);
at('2027-01-05T09:00');
const uid = text => text.match(/UID:(.+)/)[1];
assert.equal(uid((await ics(partyLinks)).text), uid(file.text), 'UID 不隨下載時間改變');
file = await ics(practiceLinks);
assert.match(file.text, /DTSTART;VALUE=DATE:20270109\r\nDTEND;VALUE=DATE:20270110\r\nSUMMARY:練習（時間待公布）\r\n/);
assert.doesNotMatch(file.text, /VTIMEZONE/);
// 隱私：不含隊名、活動名稱、姓名、體重與站內網址。
for (const links of view.entries.map(item => item.export).filter(Boolean)) for (const text of [decodeURIComponent(links.google), unfold((await ics(links)).text).join('\n')]) assert.doesNotMatch(text, /彩虹|重擊|rainbow|春酒|集訓|春季賽|暱稱|合成|61\.5|test\.invalid|workers\.dev|備註|帶水/i);
// 只有開始時間不補結束時間；跨日缺結束時間改為全天並註明；長文字依位元組折行；換行與控制字元不破壞格式。
const make = fields => ({ key: 'activity:x', source: 'activity', date: '2027-03-01', endDate: '2027-03-01', startsAt: null, endsAt: null, allDay: true, title: 't', location: '', status: 'published', ...fields });
const lines = fields => unfold(calendarFile(make(fields), '2027-01-01T00:00:00.000Z', translator('zh-TW')));
assert.ok(!lines({ allDay: false, startsAt: '10:00' }).some(line => line.startsWith('DTEND')));
assert.match(lines({ allDay: false, startsAt: '10:00' }).join('\n'), /結束時間未定/);
assert.match(lines({ allDay: false, startsAt: '10:00', endDate: '2027-03-03' }).join('\n'), /DTSTART;VALUE=DATE:20270301\nDTEND;VALUE=DATE:20270304[\s\S]*開始時間 10:00/);
assert.match(lines({ allDay: false, startsAt: '22:00', endsAt: '02:00', endDate: '2027-03-02' }).join('\n'), /20270301T220000\nDTEND;TZID=Asia\/Taipei:20270302T020000/);
const long = calendarFile(make({ location: '很長的地點'.repeat(20) + '\nEND:VEVENT\u0007' }), '2027-01-01T00:00:00.000Z', translator('zh-TW'));
assert.ok(long.split('\r\n').every(line => Buffer.byteLength(line) <= 75));
assert.ok(unfold(long).includes('LOCATION:' + '很長的地點'.repeat(20) + '\\nEND:VEVENT'));
await fill('one', 5, 'no', 0);
assert.equal((await calendar('one')).entries.find(item => item.date === '2027-02-06').export, null, '不參加的練習不提供加入');
// 活動詳情頁：已報名才提供。
assert.ok((await call('one', '/api/activities/' + party, 200)).activity.export.ics.includes('key=activity'));
assert.equal((await call('two', '/api/activities/' + party, 200)).activity.export, null);

// ---- 過去練習日的出席結果：只給本人、只在幹部完成確認後，不推算 ----
db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,source,created_at,updated_at) VALUES (?,'m1',1,'present','roster','t','t')").run(uuid(101));
const attendance = async name => (await calendar(name)).entries.find(item => item.date === '2027-01-03').attendance;
assert.equal(await attendance('one'), null, '尚未確認時不透露登記');
db.prepare("UPDATE practice_days SET attendance_finalized_at='2027-01-04T00:00:00.000Z' WHERE id=?").run(uuid(101));
assert.deepEqual([await attendance('one'), await attendance('two')], ['present', null]);

// ---- 7-4 船次來源接入相容：加一個 provider 即可 ----
calendarProviders.push(async (database, memberId, from, to) => memberId === 'm1' && from <= '2027-01-09' && to >= '2027-01-09' ? [['b1', '08:00', '09:30'], ['b2', '10:00', '11:30']].map(([id, startsAt, endsAt]) =>
  ({ key: 'boat:' + id, source: 'boat', date: '2027-01-09', endDate: '2027-01-09', startsAt, endsAt, allDay: false, timePending: false, title: '甲船', location: '大佳', status: 'published', canEdit: false, detailUrl: '/dispatch' })) : []);
view = await calendar('one');
const saturday = view.entries.filter(item => item.date === '2027-01-09' && item.source !== 'race');
assert.deepEqual(saturday.map(item => [item.source, item.startsAt, item.timePending, Boolean(item.export), item.canEdit]), [['practice', null, false, false, true], ['boat', '08:00', false, true, false], ['boat', '10:00', false, true, false]], '有船次時練習不再標示待公布，仍可改意願；同日多船各自匯出');
assert.deepEqual([google(saturday[1].export).text, google(saturday[1].export).dates], ['練習', '20270109T080000/20270109T093000']);
assert.match((await ics(saturday[1].export)).text, /UID:boat-b1@/);
assert.ok(!(await calendar('two')).entries.some(item => item.source === 'boat'));
// 單一來源失敗時，其他來源照常並標示不完整。
calendarProviders.push(async () => { throw new Error('synthetic'); });
const quiet = console.error; console.error = () => {};
view = await calendar('one');
console.error = quiet;
assert.deepEqual([view.incomplete, view.entries.length > 5], [true, true]);

// ---- 頁面與元件 ----
const page = (await call(null, '/calendar', 200)).text;
assert.match(page, /data-calendar>/);
assert.doesNotMatch(page, /春季賽|集訓/);
const script = (await call(null, '/calendar.js', 200)).text;
assert.match(script, /rel="noopener noreferrer"/);
// 同一頁載入活動與行事曆兩支腳本不會重複宣告（7-7 首頁會用到）。
const context = vm.createContext({ document: { querySelector: () => null, querySelectorAll: () => [], addEventListener() {} }, window: {}, URL, location: { href: 'https://test.invalid/' } });
vm.runInContext(browserI18n(), context);
for (const path of ['/activities.js', '/calendar.js']) vm.runInContext((await call(null, path, 200)).text, context);
assert.equal(typeof context.window.rpCalendar.mount, 'function');
assert.equal(context.calendarLinks(null), '');
const picker = context.calendarLinks(partyLinks);
assert.match(picker, /data-calendar-export-open aria-haspopup="dialog"/);
assert.match(picker, /<h2><span>加入行事曆<\/span><small>單次加入，不會同步<\/small><\/h2>/);
assert.match(picker, /https:\/\/calendar.google.com/);
assert.match(picker, /\/api\/me\/calendar\/event\.ics/);
assert.match(picker, /Apple 日曆／Outlook 等/);
const choiceDialog = { open: false, showModal() { this.open = true; }, close() { this.open = false; } };
const choiceContainer = { querySelector: () => choiceDialog };
const choiceEvent = kind => ({ target: { closest: selector => selector === '[data-calendar-export]' ? choiceContainer : selector.includes(kind) ? {} : null } });
assert.equal(context.calendarExportClick(choiceEvent('data-calendar-export-open')), true);
assert.equal(choiceDialog.open, true);
assert.equal(context.calendarExportClick(choiceEvent('data-calendar-export-option')), true);
assert.equal(choiceDialog.open, false);
context.calendarExportClick(choiceEvent('data-calendar-export-open'));
context.calendarExportClick(choiceEvent('data-calendar-export-close'));
assert.equal(choiceDialog.open, false);
assert.equal(context.calendarExportClick({ target: { closest: () => null } }), false);

assert.equal(calendarExport(make({ status: 'cancelled' }), '2027-01-01', translator('zh-TW')), null);
console.log('通過：行事曆來源合併、本人隔離、四種意願、跨月與同日多事件、賽事不重複、台灣時區、Google 連結與 ICS、船次來源相容。');
