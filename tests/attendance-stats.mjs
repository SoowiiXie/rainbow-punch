// 2.0 第七階段 7-6：兩種出席率、期間選擇、更正與取消後的即時結果、權限隔離、財務介面相容與首頁摘要。全部使用合成資料與固定時鐘。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-03-10T00:30:00+08:00'); // 台灣 3/10，UTC 仍是 3/9
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { trainingAttendanceForFinance, memberAttendanceStats, attendanceStats };';
const { default: worker, trainingAttendanceForFinance, memberAttendanceStats, attendanceStats } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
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
const env = { DB: { prepare: statement, batch: statements => { db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } } } };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => ({ ...db.prepare(query).get(...args) });

// m1 綜合、m2 全勤、m3 只有臨時出席、m4 沒有任何紀錄、m5 已停用但有紀錄、m6 停用且沒有紀錄。
for (let n = 1; n <= 6; n++) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,61.5,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, Number(n < 5), n);
const people = { a1: ['member', 'm1'], a2: ['member', 'm2'], a3: ['member', 'm3'], a4: ['member', 'm4'], coach: ['admin', null, 'training'], dispatch: ['admin', null, 'dispatch'], finance: ['admin', null, 'finance'], plain: ['admin', null], owner: ['super', null] };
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
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies.last = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
for (const name of Object.keys(people)) { await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies.last; }

// ---- 沒有任何賽季時的空狀態 ----
const mine = (name, query = '') => call(name, '/api/me/training/stats' + (query && '?' + query));
let view = await mine('a1');
assert.deepEqual([view.period, view.stats, view.seasons, view.history], [null, null, [], []]);
// 本人在目前賽季的摘要（網站出席頁的預設期間）；沒有進行中的賽季時沒有期間。
const memberSeasonAttendance = async id => { const { seasons, period, days, stats, live } = await memberAttendanceStats(env.DB, id, new URLSearchParams()); return period && { season: seasons.find(season => season.id === period.season_ids[0]), days, ...stats, live, provisional: true }; };
assert.equal(await memberSeasonAttendance('m1'), null);

// ---- 三個賽季（A 與 B 期間重疊） ----
const season = (n, name, from, to, status) => { db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES (?,?,?,?,?,'{\"mode\":\"weekly\",\"weekday\":3,\"time\":\"23:59\"}','t','t')").run(uuid(90 + n), name, from, to, status); return uuid(90 + n); };
const A = season(1, '冬季', '2027-01-01', '2027-02-28', 'closed'), B = season(2, '春季', '2027-02-15', '2027-05-31', 'active'), D = season(3, '已結束季', '2027-03-01', '2027-04-30', 'closed');
let serial = 0;
// marks：{ 隊員: [expected, status] }；finalized 為 false 代表尚未完成。
function day(seasonId, date, marks, { finalized = true, status = 'scheduled' } = {}) {
  const id = uuid(200 + ++serial);
  db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,status,closes_at,created_at,updated_at,attendance_finalized_at) VALUES (?,?,?,'合成碼頭',?,?,'2027-01-01T00:00:00.000Z','2027-01-01T00:00:00.000Z',?)").run(id, seasonId, date, status, date + 'T00:00:00.000Z', finalized ? date + 'T12:00:00.000Z' : null);
  for (const [member, [expected, state]] of Object.entries(marks)) db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,note,source,created_at,updated_at) VALUES (?,?,?,?,'請假理由',?,'t',?)").run(id, member, expected, state, expected ? 'roster' : 'manual', date + 'T12:00:00.000Z');
  return id;
}
const yes = [1, 'present'], extra = [0, 'present'];
day(A, '2027-01-02', { m1: yes, m2: yes, m5: yes });
day(A, '2027-01-03', { m1: [1, 'no_show'], m2: yes, m3: extra, m5: [1, 'excused'] });
day(B, '2027-02-20', { m1: yes, m2: yes });
day(B, '2027-02-21', { m1: [1, 'excused'], m2: yes });
const third = day(B, '2027-02-27', { m1: extra, m2: yes });
day(B, '2027-02-28', { m1: [0, 'not_expected'], m2: yes });
day(B, '2027-03-06', { m1: [1, 'no_show'] }, { finalized: false }); // 已到但未完成
day(B, '2027-03-07', { m1: [1, 'present'] }, { status: 'cancelled' }); // 完成後取消
day(B, '2027-03-13', { m1: [1, 'excused'] }, { finalized: false }); // 未來
day(D, '2027-03-08', {}, { finalized: false });

// ---- 預設為進行中的賽季；兩種公式 ----
view = await mine('a1');
assert.deepEqual([view.period.season_ids, view.is_default, view.provisional, view.today], [[B], true, true, '2027-03-10']);
assert.deepEqual(view.seasons.map(item => item.name), ['已結束季', '春季', '冬季']);
assert.deepEqual(view.days, { held: 4, pending: 1, cancelled: 1 }, '未完成另列，取消與未來不計');
assert.deepEqual(view.stats, { present: 2, extra: 1, expected: 2, no_show: 0, excused: 1, season_rate: { count: 2, days: 4, percent: 50 }, expected_rate: { count: 1, days: 2, percent: 50 } });
assert.deepEqual(view.history.map(item => [item.practice_date, item.confirmed, item.status]), [['2027-03-07', false, null], ['2027-03-06', false, null], ['2027-02-28', true, 'not_expected'], ['2027-02-27', true, 'present'], ['2027-02-21', true, 'excused'], ['2027-02-20', true, 'present']]);
assert.doesNotMatch(JSON.stringify(view), /請假理由|note|暱稱|m2/);

// ---- 單季、多季、自訂期間、交集與邊界 ----
const rates = ({ stats }) => [stats.season_rate, stats.expected_rate].map(rate => [rate.count, rate.days, rate.percent]);
assert.deepEqual(rates(await mine('a1', 'season=' + A)), [[1, 2, 50], [1, 2, 50]]);
assert.deepEqual(rates(await mine('a1', 'season=' + A + '&season=' + B)), [[3, 6, 50], [2, 4, 50]]);
assert.deepEqual(rates(await mine('a1', 'season=' + A + '&season=' + B + '&season=' + A)), [[3, 6, 50], [2, 4, 50]], '重複指定不重複計算');
assert.deepEqual(rates(await mine('a1', 'from=2027-01-01&to=2027-12-31')), [[3, 6, 50], [2, 4, 50]], '期間重疊的賽季，同一日期只算一次');
assert.deepEqual(rates(await mine('a1', 'from=2027-01-03&to=2027-02-20')), [[1, 2, 50], [1, 2, 50]], '含起訖日');
assert.deepEqual(rates(await mine('a1', 'season=' + B + '&from=2027-02-01&to=2027-02-20')), [[1, 1, 100], [1, 1, 100]], '賽季與日期取交集');
for (const [query, status] of [['from=2027-01-01', 400], ['to=2027-01-01', 400], ['from=2027-02-30&to=2027-03-01', 400], ['from=2027-03-02&to=2027-03-01', 400], ['from=2020-01-01&to=2027-01-01', 400], ['season=nope', 404]]) await call('a1', '/api/me/training/stats?' + query, status);

// ---- 零分母、臨時出席、沒有紀錄 ----
assert.deepEqual(rates(await mine('a3', 'season=' + A)), [[1, 2, 50], [0, 0, null]], '只有臨時出席：應到分母為零');
assert.deepEqual(rates(await mine('a4')), [[0, 4, 0], [0, 0, null]], '有練習但沒出席是 0%，沒有應到是 —');
assert.deepEqual(rates(await mine('a1', 'from=2026-01-01&to=2026-01-31')), [[0, 0, null], [0, 0, null]]);

// ---- 更正、補登、取消與恢復立即反映 ----
const correct = async (id, member, change) => { const detail = await call('coach', '/api/admin/training/days/' + id + '/attendance'); await call('coach', '/api/admin/training/days/' + id + '/attendance', 200, 'PUT', { correction: true, items: [{ member_id: member, version: detail.entries.find(entry => entry.member_id === member)?.version ?? 0, ...change }] }); };
await correct(third, 'm1', { status: 'no_show' });
view = await mine('a1');
assert.deepEqual([...rates(view), view.stats.no_show], [[1, 4, 25], [1, 3, 33.3], 1]);
assert.equal(view.history.find(item => item.practice_date === '2027-02-27').corrected, true);
await correct(third, 'm4', { status: 'present', expected: true }); // 補登
assert.deepEqual(rates(await mine('a4')), [[1, 4, 25], [1, 1, 100]]);
const setDay = status => call('coach', '/api/admin/training/seasons/' + B + '/days', 200, 'PATCH', { items: [{ id: third, version: row('SELECT version FROM practice_days WHERE id=?', third).version }], change: { status }, notify: false, confirm_finalized: true });
await setDay('cancelled');
assert.deepEqual(rates(await mine('a1')), [[1, 3, 33.3], [1, 2, 50]], '取消後退出分子與分母');
assert.ok((await trainingAttendanceForFinance(env.DB, { seasonId: B })).filter(item => item.practice_day_id === third).every(item => item.cancelled && !item.countable));
await setDay('scheduled');
assert.deepEqual(rates(await mine('a1')), [[1, 4, 25], [1, 3, 33.3]], '恢復後還原');
const before = row('SELECT attendance_finalized_at at FROM practice_days WHERE practice_date=?', '2027-03-06').at;
const pending = row('SELECT id FROM practice_days WHERE practice_date=?', '2027-03-06').id;
const detail = await call('coach', '/api/admin/training/days/' + pending + '/attendance');
await call('coach', '/api/admin/training/days/' + pending + '/attendance/finalize', 200, 'POST', { version: detail.day.version, roster_key: detail.roster_key });
view = await mine('a1');
assert.deepEqual([before, view.days.held, view.days.pending, view.stats.no_show], [null, 5, 0, 2], '完成後才列入');

// ---- 幹部統計與權限 ----
const stats = '/api/admin/training/stats';
for (const actor of ['a1', 'dispatch', 'finance', 'plain']) for (const path of [stats, stats + '/members/m1']) await call(actor, path, 403);
for (const path of [stats, '/api/me/training/stats']) { await call(null, path, 401); if (path === stats) await call('coach', path, 405, 'POST', {}); }
assert.deepEqual(await mine('coach').then(({ linked, days, stats: own, history }) => [linked, days, own, history]), [false, null, null, []], '沒有連結主檔不會看到任何人的統計');
await call('a1', '/api/me/training/stats', 405, 'PUT', {});
assert.deepEqual((await mine('a2', 'member_id=m1')).stats, (await mine('a2')).stats, '不接受指定其他隊員');
let team = await call('coach', stats);
assert.deepEqual(team.members.map(member => member.member_id), ['m1', 'm2', 'm3', 'm4'], '停用且期間內沒有紀錄者不列');
assert.deepEqual((await call('owner', stats + '?season=' + A)).members.map(member => [member.member_id, member.active]), [['m1', true], ['m2', true], ['m3', true], ['m4', true], ['m5', false]], '停用隊員的歷史保留');
team = await call('coach', stats + '?from=2027-01-01&to=2027-12-31');
for (const member of team.members) for (const rate of [member.season_rate, member.expected_rate]) assert.ok(rate.count <= rate.days && (rate.percent === null || rate.percent <= 100));
assert.deepEqual(team.members.find(member => member.member_id === 'm1').season_rate, (await mine('a1', 'from=2027-01-01&to=2027-12-31')).stats.season_rate, '本人與幹部看到相同結果');
assert.doesNotMatch(JSON.stringify(team), /合成真名|請假理由|61\.5/);
const single = await call('coach', stats + '/members/m1');
assert.deepEqual([single.member.nickname, single.stats, single.history.length], ['暱稱1', (await mine('a1')).stats, 6]);
assert.doesNotMatch(JSON.stringify(single), /請假理由/);
await call('coach', stats + '/members/nobody', 404);

// ---- 首頁摘要、賽季結束後的空狀態、財務契約 ----
const summary = await memberSeasonAttendance('m1');
assert.deepEqual([summary.season.name, summary.season_rate, summary.provisional], ['春季', (await mine('a1')).stats.season_rate, true]);
db.exec(`UPDATE seasons SET status='closed' WHERE id='${B}'`);
view = await mine('a1');
assert.deepEqual([view.period, view.stats, view.seasons.length], [null, null, 3], '沒有進行中的賽季時可自行選擇');
const finance = await trainingAttendanceForFinance(env.DB, { seasonId: B });
assert.deepEqual(Object.keys(finance[0]).sort(), ['cancelled', 'corrected', 'countable', 'day_version', 'expected', 'finalized', 'finalized_at', 'member_id', 'practice_date', 'practice_day_id', 'season_id', 'status', 'updated_at', 'version'], '欄位不變');
assert.ok(finance.every(item => item.season_id === B && item.finalized));
assert.equal(new Set(finance.map(item => item.practice_day_id + item.member_id)).size, finance.length);
assert.equal(finance.filter(item => item.countable && item.member_id === 'm1' && item.status === 'present').length, (await mine('a1', 'season=' + B)).stats.present, '財務與統計的出席日數一致');
assert.equal(row('SELECT count(*) n FROM fee_entries').n, 0);
assert.equal(db.prepare("SELECT count(*) n FROM sqlite_master WHERE type='table' AND name LIKE '%stat%' AND name NOT LIKE 'sqlite%'").get().n, 0, '沒有另存統計結果');

// ---- 畫面：— 與 0% 分開；沒有分母者排序在最後 ----
const page = vm.runInNewContext(browserI18n() + readFileSync(new URL('modules/training/stats-view.js', root), 'utf8') + readFileSync(new URL('modules/training/stats-admin.js', root), 'utf8') + '\n({ attendancePercent, sortAttendanceMembers, attendanceStatCards, attendanceBasis });', {});
assert.deepEqual([null, 0, 33.3].map(percent => page.attendancePercent({ percent })), ['—', '0%', '33.3%']);
const list = [[1, null], [2, 0], [3, 80], [4, 80]].map(([serial_no, percent]) => ({ serial_no, season_rate: { percent } }));
assert.deepEqual(['season_high', 'season_low', 'serial'].map(sort => [...page.sortAttendanceMembers(list, sort)].map(member => member.serial_no).join('')), ['3421', '2341', '1234']);
const cards = page.attendanceStatCards({ stats: attendanceStats([], 0), days: { held: 0, pending: 0 } });
assert.match(cards, /—/); assert.doesNotMatch(cards, /0%/);
assert.match(page.attendanceBasis(), /暫定口徑/);
assert.doesNotMatch(await call(null, '/attendance'), /暱稱|合成/);

// ---- 後台清單：分頁只影響目前畫面，篩選及排序依全體資料；現場點名直接操作，歷史更正收合 ----
const uiRead = path => readFileSync(new URL(path, root), 'utf8');
const adminUI = uiRead('shared/admin-core.js');
const memberUI = uiRead('modules/members/admin.js');
const targets = Object.fromEntries(['#attendance-entries', '#attendance-others', '#attendance-stats-list', '#attendance-stats-history'].map(id => [id, { innerHTML: '', scrollIntoView() {} }]));
const attendanceUI = vm.runInNewContext(browserI18n() + adminUI.slice(adminUI.indexOf('const esc ='), adminUI.indexOf('const today =')) +
  memberUI.match(/const memberListPageSize = \d+;/)[0] +
  memberUI.slice(memberUI.indexOf('function paginateMembers('), memberUI.indexOf('// 只寫例外')) +
  uiRead('modules/training/stats-view.js') + uiRead('modules/training/attendance-admin.js') + uiRead('modules/training/stats-admin.js') +
  '\n({attendanceView, attendanceStatsView, renderAttendanceEntries, renderAttendanceOthers, attendanceAdminClick, attendanceAdminInput, attendanceAdminChange, renderAttendanceStatsList, renderAttendanceStatsHistory, attendanceStatsClick, attendanceStatsInput, attendanceStatsChange, adminFoldState});',
  { document: { querySelector: id => targets[id] || null } });
const roster = Array.from({ length: 23 }, (_, i) => ({ serial_no: i + 1, member_id: 'm' + (i + 1), nickname: '合成' + (i + 1), name: '姓名' + (i + 1), active: i !== 22, status: 'present', expected: true, on_roster: true, places: [], note: '', source: 'roster', season_rate: { percent: i, count: 1, days: 2 }, expected_rate: { percent: i, count: 1, days: 2 }, present: 1, no_show: 0, excused: 0, extra: 0 }));
const htmlAt = id => targets[id].innerHTML;
const occurrences = (id, pattern) => (htmlAt(id).match(pattern) || []).length;
// 當日意願：同列摘要與代填、唯讀不提供編輯；再次點擊收合，搜尋及分頁清除開啟的編輯器。
const intentTarget = { innerHTML: '' }, intentPanel = { innerHTML: '' };
let canEditIntent = true;
const intentUI = vm.runInNewContext(browserI18n() + adminUI.slice(adminUI.indexOf('const esc ='), adminUI.indexOf('const today =')) +
  memberUI.match(/const memberListPageSize = \d+;/)[0] +
  memberUI.slice(memberUI.indexOf('function paginateMembers('), memberUI.indexOf('// 只寫例外')) +
  uiRead('modules/training/admin.js') + uiRead('modules/training/admin-actions.js') +
  '\n({trainingState, renderTrainingDay, renderTrainingMembers, trainingAdminClick, trainingAdminInput});',
  { document: { querySelector: id => id === '#panel' ? intentPanel : intentTarget }, can: () => canEditIntent, practiceVenueLabel: String });
Object.assign(intentUI.trainingState, { day: { day: { id: 'practice', status: 'scheduled', state: 'open', practice_date: '2027-01-09', season_name: '合成', closes_at: '2027-01-07T04:00:00.000Z' }, members: roster.map((member, i) => ({...member, registered: true, response: 'yes', weight: 70, preference: 'L', note: i === 0 ? '<b>備註</b>' : ''})) } });
intentUI.renderTrainingDay();
assert.match(intentPanel.innerHTML, /training-intent-filters/);
assert.equal((intentTarget.innerHTML.match(/data-action="training-edit"/g) || []).length, 10);
assert.doesNotMatch(intentTarget.innerHTML, /data-form="training-intention"/);
assert.match(intentTarget.innerHTML, /&lt;b&gt;備註&lt;\/b&gt;/);
await intentUI.trainingAdminClick('training-edit', 'm1');
assert.match(intentTarget.innerHTML, /aria-expanded="true"/);
assert.match(intentTarget.innerHTML, /data-form="training-intention"/);
assert.match(intentTarget.innerHTML, /data-form="training-exception"/);
await intentUI.trainingAdminClick('training-edit', 'm1');
assert.doesNotMatch(intentTarget.innerHTML, /data-form="training-intention"/);
await intentUI.trainingAdminClick('training-edit', 'm1');
intentUI.trainingAdminInput({id: 'training-query', value: '姓名1'});
assert.equal(intentUI.trainingState.editing, null);
canEditIntent = false;
intentUI.renderTrainingMembers();
assert.doesNotMatch(intentTarget.innerHTML, /data-action="training-edit"/);
Object.assign(attendanceUI.attendanceView, { detail: { day: { id: 'practice', state: 'open' }, entries: roster, others: roster }, page: 1 });
attendanceUI.renderAttendanceEntries();
assert.equal(occurrences('#attendance-entries', /data-status="no_show"/g), 10);
assert.match(htmlAt('#attendance-entries'), /23 人/);
assert.doesNotMatch(htmlAt('#attendance-entries'), /<details/);
await attendanceUI.attendanceAdminClick('attendance-page', '', { dataset: { group: 'entries', page: '3' } });
assert.equal(occurrences('#attendance-entries', /data-status="no_show"/g), 3);
attendanceUI.attendanceAdminInput({ id: 'attendance-query', value: '姓名23' });
assert.equal(attendanceUI.attendanceView.page, 1);
assert.match(htmlAt('#attendance-entries'), /合成23/);
attendanceUI.attendanceView.detail.day.state = 'finalized';
attendanceUI.attendanceAdminInput({ id: 'attendance-query', value: '' });
assert.equal(occurrences('#attendance-entries', /<details class="admin-fold-row"/g), 10);
assert.doesNotMatch(htmlAt('#attendance-entries'), /<details[^>]*\bopen\b/);
assert.equal(occurrences('#attendance-entries', /data-form="attendance-edit"/g), 10);
attendanceUI.adminFoldState.set('attendance:practice:m1', true);
attendanceUI.renderAttendanceEntries();
assert.match(htmlAt('#attendance-entries'), /data-admin-fold="attendance:practice:m1" open/);
attendanceUI.attendanceAdminInput({ id: 'attendance-add-query', value: '合成' });
await attendanceUI.attendanceAdminClick('attendance-page', '', { dataset: { group: 'others', page: '3' } });
assert.equal(occurrences('#attendance-others', /data-kind="extra"/g), 2);
assert.doesNotMatch(htmlAt('#attendance-others'), /合成23/);
Object.assign(attendanceUI.attendanceStatsView, { data: { members: roster, history: Array.from({ length: 23 }, (_, i) => ({ practice_date: '2027-01-' + String(i + 1).padStart(2, '0'), confirmed: true, expected: true, status: 'present', season_name: '合成' })) }, active: false });
attendanceUI.renderAttendanceStatsList();
assert.equal(occurrences('#attendance-stats-list', /data-action="attendance-stats-member"/g), 10);
await attendanceUI.attendanceStatsClick('attendance-stats-page', '', { dataset: { group: 'members', page: '3' } });
assert.equal(occurrences('#attendance-stats-list', /data-action="attendance-stats-member"/g), 3);
await attendanceUI.attendanceStatsChange({ id: 'attendance-stats-sort', value: 'season_high' });
assert.equal(attendanceUI.attendanceStatsView.page, 1);
assert.ok(htmlAt('#attendance-stats-list').indexOf('data-id="m23"') < htmlAt('#attendance-stats-list').indexOf('data-id="m22"'));
attendanceUI.attendanceStatsInput({ id: 'attendance-stats-query', value: '姓名1' });
assert.match(htmlAt('#attendance-stats-list'), /11 人/);
await attendanceUI.attendanceStatsChange({ id: 'attendance-stats-active', checked: true });
attendanceUI.renderAttendanceStatsHistory();
assert.equal(occurrences('#attendance-stats-history', /<li>/g), 10);
await attendanceUI.attendanceStatsClick('attendance-stats-page', '', { dataset: { group: 'history', page: '3' } });
assert.equal(occurrences('#attendance-stats-history', /<li>/g), 3);

// ---- 即時出席率：填參加或在船次上先算有到，教練改了才扣；有沒有船位、練習前後都一樣 ----
const live = async (name = 'a1') => { const { live: value } = await mine(name, 'from=2027-03-20&to=2027-04-30'); return [value.count, value.days, value.percent, value.present, value.planned]; };
assert.deepEqual(await live(), [0, 0, null, 0, 0]);
const answer = (id, response, member = 'm1') => db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,responded_at,updated_at) VALUES (?,?,?,'t','t') ON CONFLICT(practice_day_id,member_id) DO UPDATE SET response=excluded.response").run(id, member, response);
const later = ['2027-03-20', '2027-03-21', '2027-03-27', '2027-03-28', '2027-04-03'].map(date => day(B, date, {}, { finalized: false }));
answer(later[0], 'maybe'); assert.deepEqual(await live(), [0, 0, null, 0, 0], '沒填與尚未確定不計');
answer(later[0], 'yes'); answer(later[1], 'yes'); assert.deepEqual(await live(), [2, 2, 100, 0, 2]);
answer(later[2], 'no'); assert.deepEqual(await live(), [2, 3, 66.7, 0, 2], '不參加只算分母');
assert.deepEqual(await live('a2'), [0, 0, null, 0, 0], '別人的意願不影響我');
// 同一天兩艘船只算一次；沒填但排上船也算。
for (const [id, starts] of [['b1', '08:00'], ['b2', '10:00']]) {
  db.prepare("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES (?,'2027-03-28','碼頭','碼頭',?,'12:00','')").run('p' + id, starts);
  db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats) VALUES (?,?,?,'{}','[]')").run(id, 'p' + id, id);
  db.prepare("INSERT INTO dispatch_publications VALUES (?,?,'t',1,?)").run('s' + id, id, JSON.stringify({ boat: { id, name: id, seats: [{ side: 'L', row: 1, name: '暱稱1', memberId: 'm1' }] }, practice: { id: 'p' + id, date: '2027-03-28', starts, ends: '12:00' } }));
  db.prepare('UPDATE dispatch_boats SET snapshot_id=? WHERE id=?').run('s' + id, id);
}
assert.deepEqual(await live(), [3, 4, 75, 0, 3]);
const mark = (id, status, expected = 1) => db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,note,source,created_at,updated_at) VALUES (?,'m1',?,?,'請假理由','roster','t','t') ON CONFLICT(practice_day_id,member_id) DO UPDATE SET expected=excluded.expected,status=excluded.status").run(id, expected, status);
mark(later[0], 'no_show'); assert.deepEqual(await live(), [2, 4, 50, 0, 2], '教練標未到立刻扣');
mark(later[0], 'excused'); assert.deepEqual(await live(), [2, 4, 50, 0, 2], '請假同樣算分母');
mark(later[0], 'present'); assert.deepEqual(await live(), [3, 4, 75, 0, 3], '更正為到了');
mark(later[0], 'not_expected', 0); assert.deepEqual(await live(), [2, 3, 66.7, 0, 2], '不需出席不計');
db.prepare("UPDATE practice_days SET status='cancelled' WHERE id=?").run(later[1]); assert.deepEqual(await live(), [1, 2, 50, 0, 1], '取消的練習不計');
db.prepare("UPDATE practice_days SET attendance_finalized_at='2027-03-29T04:00:00.000Z' WHERE id IN (?,?)").run(later[3], later[4]);
db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,note,source,created_at,updated_at) VALUES (?,'m1',1,'present','','roster','t','t')").run(later[3]);
assert.deepEqual(await live(), [1, 3, 33.3, 1, 0], '完成後照正式紀錄，沒有紀錄的日子算分母');
assert.doesNotMatch(JSON.stringify(await mine('a1', 'from=2027-03-20&to=2027-04-30')), /請假理由/);
assert.equal(await mine('coach').then(value => value.live), null, '沒有連結主檔');

console.log('通過：即時出席率、兩種出席率、單季多季與自訂期間、零分母、更正補登、取消與恢復、待確認、權限隔離、首頁摘要、財務相容與排序。');
