// 2.0 第七階段 7-5：應到名單、例外登記、結案、更正、取消、本人紀錄、權限，以及給統計、財務與 LINE Bot 的介面。全部使用合成資料與固定時鐘。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-10T00:30'); // 台灣已是 1/10，UTC 仍是 1/9
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { attendanceRecords, trainingAttendanceForFinance, markAttendance, saveAttendance, getSession };';
const { default: worker, attendanceRecords, trainingAttendanceForFinance, markAttendance } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
let beforeBatch = null;
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null, writes: /^(UPDATE|INSERT|DELETE)/.test(query) };
};
const batch = statements => {
  if (beforeBatch && statements[0].writes) { const hook = beforeBatch; beforeBatch = null; hook(); }
  db.exec('BEGIN');
  try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const env = { DB: { prepare: statement, batch } };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => { const found = db.prepare(query).get(...args); return found && { ...found }; };

// m1–m5 槳手、m6 舵手、m7 教練、m8 臨時、m9 陸訓、m10 停用、m11 無關隊員。
for (let n = 1; n <= 11; n++) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,61.5,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, Number(n !== 10), n);
const people = { a1: ['member', 'm1'], a2: ['member', 'm2'], a8: ['member', 'm8'], a11: ['member', 'm11'], paused: ['member', 'm10'],
  coach: ['admin', 'm7', 'training'], coach2: ['admin', null, 'training'], dispatch: ['admin', null, 'dispatch'], finance: ['admin', null, 'finance'], plain: ['admin', null], owner: ['super', null], members: ['admin', null, 'member_management'] };
const hash = passwordHashOf('synthetic-pass');
Object.entries(people).forEach(([name, [role, member, code]], index) => {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), 'user-' + name, role, hash, member);
  if (code) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(uuid(index + 1), code);
});
const cookies = {};
async function call(actor, path, status = 200, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 400)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies.last = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
const signIn = async () => { for (const name of Object.keys(people)) { await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies.last; } };
await signIn();

// ---- 練習日與船次：1/9 兩艘（m1 二刷、m6 舵手、m7 教練）、1/10 沒有船、1/3 已取消、1/16 未來、1/2 過去未登記、草稿賽季 1/8 ----
for (const [id, status] of [['s1', 'active'], ['s2', 'draft']]) db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES (?,?,'2027-01-01','2027-03-31',?,'{\"mode\":\"weekly\",\"weekday\":3,\"time\":\"23:59\"}','t','t')").run(uuid(id === 's1' ? 90 : 91), '合成賽季' + id, status);
const addDay = (n, date, { status = 'scheduled', season = 90 } = {}) => db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,status,closes_at,created_at,updated_at) VALUES (?,?,?,'合成碼頭',?,?,'2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z')").run(uuid(100 + n), uuid(season), date, status, date + 'T00:00:00.000Z');
addDay(1, '2027-01-09'); addDay(2, '2027-01-10'); addDay(3, '2027-01-03', { status: 'cancelled' }); addDay(4, '2027-01-16'); addDay(5, '2027-01-02'); addDay(6, '2027-01-08', { season: 91 });
const seat = (side, rowNumber, n) => ({ side, row: rowNumber, name: '暱稱' + n, nameKey: '暱稱' + n, memberId: 'm' + n, weight: 60, preference: side, other: false, notes: '' });
let publication = 0;
function boat(id, date, starts, seats, details = {}) {
  const practice = 'p-' + date + starts;
  db.prepare("INSERT OR IGNORE INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES (?,?,'合成碼頭','合成碼頭',?,?,'')").run(practice, date, starts, String(Number(starts.slice(0, 2)) + 1).padStart(2, '0') + ':00');
  const data = { name: id, rows: 5, coach: '', helm: '', ...details };
  db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats) VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET seats=excluded.seats,details=excluded.details,version=version+1").run(id, practice, id, JSON.stringify(data), JSON.stringify(seats));
  const snapshot = 'snap-' + String(++publication).padStart(3, '0');
  db.prepare("INSERT INTO dispatch_publications VALUES (?,?,'t',1,?)").run(snapshot, id, JSON.stringify({ boat: { id, ...data, seats }, practice: { id: practice, date, venue: '合成碼頭', starts, ends: '23:00', notes: '' } }));
  db.prepare('UPDATE dispatch_boats SET snapshot_id=? WHERE id=?').run(snapshot, id);
}
boat('甲船', '2027-01-09', '08:00', [seat('L', 1, 1), seat('R', 1, 2), seat('L', 2, 3), { ...seat('R', 2, 4), name: '臨時來客', memberId: null }], { coach: '暱稱7', coachId: 'm7', helm: '暱稱6', helmId: 'm6' });
boat('乙船', '2027-01-09', '10:00', [seat('L', 1, 1), seat('R', 1, 4)], { coach: '外聘教練' });
boat('未來船', '2027-01-16', '08:00', [seat('L', 1, 1), seat('R', 1, 2)]);
db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,responded_at,updated_at) VALUES (?,'m5','yes','t','t')").run(uuid(101)); // 意願參加但沒有排船

const path = n => '/api/admin/training/days/' + uuid(100 + n) + '/attendance';
const detail = (n, actor = 'coach') => call(actor, path(n));
const entryOf = (view, id) => view.entries.find(entry => entry.member_id === id);
async function mark(n, id, change, { status = 200, actor = 'coach', correction, version } = {}) {
  const view = await detail(n);
  return call(actor, path(n), status, 'PUT', { items: [{ member_id: id, version: version ?? entryOf(view, id)?.version ?? 0, ...change }], ...(correction ? { correction } : {}) });
}
const finalize = async (n, status = 200, override = {}) => { const view = await detail(n); return call('coach', path(n) + '/finalize', status, 'POST', { version: view.day.version, roster_key: view.roster_key, ...override }); };

// ---- 權限：只有 training 與超管；dispatch 不能讀也不能寫 ----
for (const actor of ['a1', 'dispatch', 'finance', 'plain', 'members']) {
  await call(actor, path(1), 403);
  await call(actor, path(1), 403, 'PUT', { items: [{ member_id: 'm1', status: 'no_show', version: 0 }] });
  await call(actor, path(1) + '/finalize', 403, 'POST', { version: 0, roster_key: '' });
}
await call(null, path(1), 401);
await call('owner', path(1));

// ---- 應到名單：填參加或在船次上；依隊員 id 去重；角色正確；沒有 id 的人只提示 ----
let view = await detail(1);
assert.deepEqual([entryOf(view, 'm5').status, entryOf(view, 'm5').expected, entryOf(view, 'm5').on_roster, entryOf(view, 'm5').places], ['pending', true, true, []], '填參加、沒有船位（例如鼓手）也預設有到');
await mark(1, 'm5', { status: null }, { status: 409 }); // 填參加的人不能移出，改標未到或不需出席
db.prepare("UPDATE practice_intentions SET response='no' WHERE member_id='m5'").run();
await call('coach', path(1) + '/finalize', 409, 'POST', { version: view.day.version, roster_key: view.roster_key }); // 名單因意願改變，須重新確認
view = await detail(1);
assert.deepEqual(view.entries.map(entry => entry.member_id), ['m1', 'm2', 'm3', 'm4', 'm6', 'm7']);
assert.ok(view.entries.every(entry => entry.expected && entry.status === 'pending' && entry.version === 0));
assert.deepEqual(entryOf(view, 'm1').places.map(place => [place.boat, place.role]), [['甲船', 'paddler'], ['乙船', 'paddler']], '二刷只有一人');
assert.deepEqual([entryOf(view, 'm6').places[0].role, entryOf(view, 'm7').places[0].role], ['helm', 'coach']);
assert.deepEqual(view.boats.flatMap(item => item.unlinked.map(person => person.name)), ['臨時來客', '外聘教練']);
assert.equal(row('SELECT count(*) n FROM practice_attendance').n, 0, '讀取名單不會產生紀錄');
assert.ok(view.others.some(member => member.member_id === 'm5') && !view.others.some(member => member.member_id === 'm10'));
assert.doesNotMatch(JSON.stringify(view), /合成真名|61\.5/);

// ---- 例外、臨時出席、陸訓、不需出席 ----
await mark(1, 'm2', { status: 'no_show' });
await mark(1, 'm3', { status: 'excused', note: '感冒' });
await mark(1, 'm7', { status: 'not_expected' });
await mark(1, 'm8', { status: 'present', expected: false });
await mark(1, 'm9', { status: 'pending', expected: true });
await mark(1, 'm11', { status: 'no_show' }, { status: 409 }); // 不在名單上不能記未到
await mark(1, 'm10', { status: 'present' }, { status: 409 }); // 停用不能新加入
await mark(1, 'nobody', { status: 'present' }, { status: 404 });
await mark(1, 'm1', { status: null }, { status: 409 }); // 船次上的人不能移出
view = await detail(1);
assert.deepEqual(view.counts, { expected: 6, pending: 4, present: 0, no_show: 1, excused: 1, not_expected: 1, extra: 1 });
assert.deepEqual([entryOf(view, 'm8').expected, entryOf(view, 'm9').source, entryOf(view, 'm7').expected], [false, 'manual', false]);
await mark(1, 'm11', { status: 'pending', expected: true }); // 加錯後移出
assert.equal(entryOf(await mark(1, 'm11', { status: null }), 'm11'), undefined);
await mark(1, 'm4', { status: 'no_show' });
view = await mark(1, 'm4', { status: 'pending', note: '' });
assert.deepEqual([entryOf(view, 'm4').status, entryOf(view, 'm4').version], ['pending', 0], '恢復後不留例外');
for (const bad of [{ status: 'late' }, { status: 'present', expected: 1 }, { status: 'excused', note: 'x'.repeat(201) }]) await mark(1, 'm1', bad, { status: 400 });

// ---- 同時登記：不同人互不影響；同一人以版本擋下 ----
beforeBatch = () => db.exec(`UPDATE practice_days SET attendance_version=attendance_version+1 WHERE id='${uuid(101)}'`);
await mark(1, 'm4', { status: 'excused' });
await mark(1, 'm4', { status: 'no_show' }, { status: 409, version: 0 });
await mark(1, 'm4', { status: 'pending', note: '' });

// ---- 改船後重新公布：名單跟著更新，已登記的例外不變 ----
view = await detail(1);
const seen = { version: view.day.version, roster_key: view.roster_key };
boat('甲船', '2027-01-09', '08:00', [seat('L', 1, 1), seat('R', 1, 5)], { coach: '暱稱7', coachId: 'm7', helm: '暱稱6', helmId: 'm6' }); // m2、m3 移出，m5 加入
view = await detail(1);
assert.deepEqual([entryOf(view, 'm2').status, entryOf(view, 'm2').on_roster, entryOf(view, 'm3').note, entryOf(view, 'm5').status], ['no_show', false, '感冒', 'pending']);
await call('coach', path(1) + '/finalize', 409, 'POST', seen); // 以改船前看到的名單結案

// ---- 未完成前不是正式出席 ----
const mine = async name => new Map((await call(name, '/api/me/training/attendance')).days.map(item => [item.practice_date, item]));
assert.deepEqual([(await mine('a2')).get('2027-01-09').confirmed, (await mine('a2')).get('2027-01-09').status], [false, null], '暫時登記不顯示給本人');
assert.deepEqual((await attendanceRecords(env.DB)).records, []);
assert.deepEqual(await trainingAttendanceForFinance(env.DB), []);

// ---- 結案限制 ----
await finalize(3, 409); // 已取消
await finalize(4, 409); // 未來
await finalize(6, 409); // 草稿賽季
await finalize(2, 409); // 沒有任何人
await mark(3, 'm1', { status: 'present' }, { status: 409 });
await mark(6, 'm1', { status: 'present' }, { status: 409 });
await mark(4, 'm1', { status: 'no_show' }, { status: 409 });
await mark(4, 'm2', { status: 'excused', note: '出國' }); // 未來可預先請假
beforeBatch = () => boat('乙船', '2027-01-09', '10:00', [seat('L', 1, 1), seat('R', 1, 4)], { coach: '外聘教練' }); // 讀取後、寫入前重新公布
await finalize(1, 409);
assert.equal(row('SELECT attendance_finalized_at at FROM practice_days WHERE id=?', uuid(101)).at, null, '條件不符時完全不變');
assert.equal(row("SELECT count(*) n FROM practice_attendance WHERE practice_day_id=? AND status='present' AND expected=1", uuid(101)).n, 0);

// ---- 結案 ----
view = await finalize(1);
assert.deepEqual(view.entries.map(entry => [entry.member_id, entry.expected, entry.status]), [['m1', true, 'present'], ['m2', true, 'no_show'], ['m3', true, 'excused'], ['m4', true, 'present'], ['m5', true, 'present'], ['m6', true, 'present'], ['m7', false, 'not_expected'], ['m8', false, 'present'], ['m9', true, 'present']]);
assert.deepEqual([view.day.state, view.day.finalized_by, entryOf(view, 'm3').note, view.counts.pending], ['finalized', 'user-coach', '感冒', 0]);
assert.ok(view.entries.every(entry => !entry.corrected));
await finalize(1, 409); // 只能完成一次
const saved = JSON.stringify(view.entries.map(({ member_id, expected, status, version }) => [member_id, expected, status, version]));
const unchanged = async () => assert.equal(JSON.stringify((await detail(1)).entries.map(({ member_id, expected, status, version }) => [member_id, expected, status, version])), saved);
// 結案後改船、取消公布、體重變動、停用隊員都不改寫紀錄。
boat('甲船', '2027-01-09', '08:00', [seat('L', 1, 11)]);
db.exec("UPDATE dispatch_boats SET snapshot_id=NULL WHERE id='乙船'; UPDATE dispatch_members SET active=0,weight=99 WHERE id='m1'");
await unchanged();
assert.equal(entryOf(await detail(1), 'm1').active, false, '停用隊員的歷史保留');

// ---- 本人紀錄 ----
let own = (await mine('a2')).get('2027-01-09');
assert.deepEqual([own.confirmed, own.status, own.expected], [true, 'no_show', true]);
assert.deepEqual([(await mine('a8')).get('2027-01-09').status, (await mine('a8')).get('2027-01-09').expected], ['present', false], '臨時出席');
assert.deepEqual([(await mine('a11')).get('2027-01-09').status, (await mine('a11')).get('2027-01-09').confirmed], [null, true], '未安排不算缺席');
assert.deepEqual([...(await mine('a1')).keys()], ['2027-01-10', '2027-01-09', '2027-01-03', '2027-01-02'], '不含未來與草稿賽季');
assert.equal((await mine('a1')).get('2027-01-02').confirmed, false, '過去未完成的日期不自動算出席或缺席');
const ownText = JSON.stringify([...(await mine('a2')).values()]) + JSON.stringify(await call('a11', '/api/me/training/attendance?member_id=m3'));
assert.doesNotMatch(ownText, /感冒|出國|note|暱稱|m3|excused/, '不含備註與其他人');
await call(null, '/api/me/training/attendance', 401);
await call('plain', '/api/me/training/attendance', 403);
await call('a1', '/api/me/training/attendance?from=2020-01-01&to=2027-01-01', 400);
await call('a1', '/api/me/training/attendance', 405, 'PUT', {});

// ---- 更正與補登 ----
await mark(1, 'm2', { status: 'present' }, { status: 409 }); // 舊畫面不能直接改正式紀錄
const marker = new RealDate(clock).toISOString();
view = await mark(1, 'm2', { status: 'present' }, { correction: true });
assert.deepEqual([entryOf(view, 'm2').status, entryOf(view, 'm2').expected, entryOf(view, 'm2').corrected], ['present', true, true]);
await mark(1, 'm2', { status: 'excused' }, { correction: true, version: 1, status: 409 });
await mark(1, 'm2', { status: 'pending' }, { correction: true, status: 409 });
await mark(1, 'm2', { status: null }, { correction: true, status: 409 });
await mark(1, 'm7', { status: 'present' }, { correction: true }); // 原應到名單上的人更正為已到，仍算應到
await mark(1, 'm11', { status: 'present', expected: true }, { correction: true }); // 補登
view = await detail(1);
assert.deepEqual([entryOf(view, 'm7').expected, entryOf(view, 'm11').source, view.day.finalized_at === (await detail(1)).day.finalized_at], [true, 'manual', true]);
const audits = db.prepare("SELECT action,actor,target,detail FROM audit_log WHERE action LIKE 'training.attendance%' ORDER BY id").all();
assert.equal(audits.filter(item => item.action === 'training.attendance_finalized').length, 1);
const corrected = audits.filter(item => item.action === 'training.attendance_corrected');
assert.equal(corrected.length, 3);
assert.deepEqual(JSON.parse(corrected[0].detail), { via: 'web', changes: [{ member_id: 'm2', before: { expected: true, status: 'no_show' }, after: { expected: true, status: 'present' } }] });
assert.doesNotMatch(audits.map(item => item.detail).join(), /感冒|出國/, '請假理由不進操作紀錄');

// ---- 統計與財務契約 ----
let { days, records } = await attendanceRecords(env.DB, { from: '2027-01-01', to: '2027-01-31' });
assert.deepEqual(days.map(item => [item.practice_date, item.finalized, item.cancelled, item.countable]), [['2027-01-02', false, false, false], ['2027-01-03', false, true, false], ['2027-01-09', true, false, true], ['2027-01-10', false, false, false], ['2027-01-16', false, false, false]]);
assert.equal(records.length, 10);
assert.equal(new Set(records.map(item => item.practice_day_id + item.member_id)).size, 10);
assert.deepEqual((await attendanceRecords(env.DB, { memberId: 'm2' })).records.map(item => [item.member_id, item.status, item.corrected]), [['m2', 'present', true]]);
let finance = await trainingAttendanceForFinance(env.DB, { seasonId: uuid(90) });
assert.deepEqual(Object.keys(finance[0]).sort(), ['cancelled', 'corrected', 'countable', 'day_version', 'expected', 'finalized', 'finalized_at', 'member_id', 'practice_date', 'practice_day_id', 'season_id', 'status', 'updated_at', 'version']);
assert.deepEqual((await trainingAttendanceForFinance(env.DB, { changedSince: marker })).map(item => item.member_id).sort(), ['m11', 'm2', 'm7'], '更正可由更新時間辨識');
assert.equal((await trainingAttendanceForFinance(env.DB, { seasonId: uuid(91) })).length, 0);
assert.equal(row('SELECT count(*) n FROM fee_entries').n, 0);

// ---- 取消已結案的日期：須確認；紀錄保留、退出統計；恢復後還原 ----
const setDay = (n, status, options = {}, code = 200) => call('coach', '/api/admin/training/seasons/' + uuid(90) + '/days', code, 'PATCH', { items: [{ id: uuid(100 + n), version: row('SELECT version FROM practice_days WHERE id=?', uuid(100 + n)).version }], change: { status }, ...options });
assert.equal((await setDay(1, 'cancelled', { preview: true })).changes[0].finalized, true);
await setDay(1, 'cancelled', {}, 409);
const beforeCancel = new RealDate(clock).toISOString();
await setDay(1, 'cancelled', { confirm_finalized: true });
assert.equal(row('SELECT count(*) n FROM practice_attendance WHERE practice_day_id=?', uuid(101)).n, 10);
finance = await trainingAttendanceForFinance(env.DB, { changedSince: beforeCancel });
assert.ok(finance.length === 10 && finance.every(item => item.cancelled && !item.countable), '取消會再次出現在異動中');
assert.deepEqual([(await mine('a2')).get('2027-01-09').cancelled, (await mine('a2')).get('2027-01-09').status], [true, null]);
await mark(1, 'm2', { status: 'excused' }, { correction: true, status: 409 });
await setDay(1, 'scheduled', { confirm_finalized: true });
assert.equal((await trainingAttendanceForFinance(env.DB)).every(item => item.countable), true);

// ---- 沒有排船的陸訓 ----
await mark(2, 'm9', { status: 'pending', expected: true });
await mark(2, 'm8', { status: 'present' });
view = await finalize(2);
assert.deepEqual(view.entries.map(entry => [entry.member_id, entry.expected, entry.status]), [['m8', false, 'present'], ['m9', true, 'present']]);

// ---- LINE Bot 共用服務 ----
const coach = { ...row("SELECT a.*,'[\"training\"]' AS role_codes FROM accounts a WHERE username='user-coach'") };
const dispatchOnly = { ...row("SELECT a.*,'[\"dispatch\"]' AS role_codes FROM accounts a WHERE username='user-dispatch'") };
boat('丙船', '2027-01-02', '08:00', [seat('L', 1, 2), seat('R', 1, 3)]);
assert.deepEqual(await markAttendance(env.DB, coach, { date: '2027-01-02', memberId: 'm2', status: 'no_show' }), { practice_day_id: uuid(105), practice_date: '2027-01-02', finalized: false, changed: true });
assert.equal((await markAttendance(env.DB, coach, { date: '2027-01-02', memberId: 'm2', status: 'no_show' })).changed, false, '重複傳送不會重複異動');
await markAttendance(env.DB, coach, { date: '2027-01-02', memberId: 'm2', status: 'present' });
assert.deepEqual([entryOf(await detail(5), 'm2').status, entryOf(await detail(5), 'm2').expected], ['present', true], '「到了」更正先前的未到');
assert.equal((await markAttendance(env.DB, coach, { date: '2027-01-09', memberId: 'm4', status: 'excused' })).finalized, true, '已結案時視為更正');
assert.equal(JSON.parse(row('SELECT detail FROM audit_log ORDER BY id DESC').detail).via, 'line');
const refused = (promise, status) => assert.rejects(promise, error => error.status === status);
await refused(markAttendance(env.DB, dispatchOnly, { date: '2027-01-02', memberId: 'm2', status: 'no_show' }), 403);
await refused(markAttendance(env.DB, coach, { date: '2027-01-05', memberId: 'm2', status: 'no_show' }), 404);
await refused(markAttendance(env.DB, coach, { date: '2027-01-03', memberId: 'm2', status: 'no_show' }), 409);
await refused(markAttendance(env.DB, coach, { date: '2027-01-16', memberId: 'm1', status: 'no_show' }), 409);
await refused(markAttendance(env.DB, coach, { date: '2027-01-02', memberId: 'm11', status: 'no_show' }), 409);

// ---- 關聯保護、通知與後台狀態 ----
db.exec("DELETE FROM practice_intentions; UPDATE accounts SET member_id=NULL WHERE member_id='m8'");
await call('members', '/api/admin/dispatch/delete', 409, 'POST', { type: 'member', id: 'm8', version: 1 });
await call('coach', '/api/admin/training/days/' + uuid(102), 409, 'DELETE', { version: row('SELECT version FROM practice_days WHERE id=?', uuid(102)).version });
const season = await call('dispatch', '/api/admin/training/seasons/' + uuid(90));
assert.deepEqual(season.days.map(item => item.attendance_state), ['open', 'cancelled', 'finalized', 'finalized', 'upcoming']);
assert.doesNotMatch(JSON.stringify(season), /attendance_finalized_by/);
assert.equal(row("SELECT count(*) n FROM notifications WHERE type NOT LIKE 'practice.%'").n, 0, '出席不發通知');
// 操作者帳號刪除後紀錄仍在。
db.exec("DELETE FROM accounts WHERE username='user-coach'");
assert.deepEqual([(await call('coach2', path(1))).day.finalized_by, row('SELECT count(*) n FROM practice_attendance WHERE practice_day_id=?', uuid(101)).n], [null, 10]);
for (const [expected, status] of [[0, 'no_show'], [0, 'pending'], [1, 'not_expected']]) assert.throws(() => db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,source,created_at,updated_at) VALUES (?,'m5',?,?,'manual','t','t')").run(uuid(105), expected, status), /CHECK/);

// ---- 隔天中午自動完成：預設有到，教練只標例外 ----
addDay(7, '2027-01-17'); addDay(8, '2027-01-18', { status: 'cancelled' }); addDay(9, '2027-01-19'); addDay(10, '2027-01-01'); addDay(11, '2027-01-15'); addDay(12, '2027-01-14');
db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,responded_at,updated_at) VALUES (?,'m5','yes','t','t'),(?,'m4','no','t','t'),(?,'m10','yes','t','t')").run(uuid(112), uuid(112), uuid(112)); // 陸訓：沒有船次；m10 已停用

for (const [id, date] of [['庚船', '2027-01-01'], ['丁船', '2027-01-17'], ['戊船', '2027-01-18'], ['己船', '2027-01-19']]) boat(id, date, '07:00', [seat('L', 1, 1), seat('R', 1, 2), seat('L', 2, 3)]);
const coach2SignIn = async () => { await call(null, '/api/session', 200, 'POST', { username: 'user-coach2', password: 'synthetic-pass' }); cookies.coach2 = cookies.last; }; // 時鐘跳日後 session 已到期
const cron = () => worker.scheduled({}, env, { waitUntil: () => {} });
const finalizedOf = n => row('SELECT attendance_finalized_at IS NOT NULL AS done FROM practice_days WHERE id=?', uuid(100 + n)).done;
const notices = row('SELECT count(*) n FROM notifications').n;
at('2027-01-17T09:00');
db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,note,source,created_at,updated_at) VALUES (?,'m2',1,'no_show','睡過頭','roster','t','t')").run(uuid(107));
at('2027-01-18T11:40'); await cron();
assert.equal(finalizedOf(7), 0, '隔天中午前不完成');
at('2027-01-18T12:00');
beforeBatch = () => db.prepare('UPDATE practice_days SET attendance_version=attendance_version+1 WHERE id=?').run(uuid(107));
await cron();
assert.deepEqual([finalizedOf(7), row('SELECT count(*) n FROM practice_attendance WHERE practice_day_id=?', uuid(107)).n], [0, 1], '同時有人登記時不寫入');
at('2027-01-18T12:15'); await cron();
await coach2SignIn();
view = await call('coach2', path(7));
assert.deepEqual([view.day.state, view.day.auto_finalized, view.day.finalized_by], ['finalized', true, null]);
assert.deepEqual(view.entries.map(entry => [entry.member_id, entry.status, entry.note, entry.corrected]), [['m1', 'present', '', false], ['m2', 'no_show', '睡過頭', false], ['m3', 'present', '', false]]);
const auto = row("SELECT actor,target,detail FROM audit_log WHERE action='training.attendance_finalized' ORDER BY id DESC");
assert.deepEqual([auto.actor, auto.target, JSON.parse(auto.detail).auto, JSON.parse(auto.detail).present], ['system', '2027-01-17', true, 2]);
assert.deepEqual([finalizedOf(10), finalizedOf(11), finalizedOf(6)], [0, 0, 0], '超過 14 天、沒有名單、草稿賽季都不自動完成');
assert.deepEqual((await call('coach2', path(12))).entries.map(entry => [entry.member_id, entry.status]), [['m5', 'present']], '沒有船次時，填參加的人照樣自動算有到');
const closedDay = JSON.stringify(row('SELECT * FROM practice_days WHERE id=?', uuid(107)));
at('2027-01-19T12:15'); await cron();
assert.equal(JSON.stringify(row('SELECT * FROM practice_days WHERE id=?', uuid(107))), closedDay, '只完成一次');
assert.deepEqual([finalizedOf(8), finalizedOf(9)], [0, 0], '已取消與當天的練習不完成');
// 自動完成後照常更正，幹部仍可提早自己完成。
await coach2SignIn();
await call('coach2', path(7), 200, 'PUT', { correction: true, items: [{ member_id: 'm2', status: 'present', version: view.entries[1].version }] });
assert.equal((await call('coach2', path(7))).entries[1].corrected, true);
view = await call('coach2', path(9));
await call('coach2', path(9) + '/finalize', 200, 'POST', { version: view.day.version, roster_key: view.roster_key });
view = await call('coach2', path(9));
assert.deepEqual([view.day.auto_finalized, view.day.finalized_by], [false, 'user-coach2']);
assert.equal(row('SELECT count(*) n FROM notifications').n, notices, '自動完成不發通知');
console.log('通過：應到名單去重與角色、例外與臨時出席、改船更新、結案原子性、更正與稽核、取消與未來限制、停用保留、本人隔離、權限、財務與 LINE Bot 契約、隔天中午自動完成。');
