// 划船路線：權限、檢查規則、距離與最快 500 公尺、重複與取代、船次對應、公里數、刪除。軌跡全部由程式產生，沒有真實位置。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-01-10T12:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock])); } static now() { return clock; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(item => ({ ...item })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = async statements => { db.exec('BEGIN'); try { const result = statements.map(item => item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const env = { DB: { prepare: statement, batch }, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const one = (query, ...args) => ({ ...db.prepare(query).get(...args) });

const hash = passwordHashOf('synthetic-pass');
// 代號 → [角色, 權限, 是否連結隊員, 隊員啟用]
const people = { rower: ['member', [], 1, 1], other: ['member', [], 1, 1], coach: ['admin', ['training'], 1, 1], finance: ['admin', ['finance'], 1, 1], captain: ['super', [], 0, 1], retired: ['member', [], 1, 0] };
const accountId = {};
Object.entries(people).forEach(([name, [role, codes, linked, active]], index) => {
  accountId[name] = '00000000-0000-4000-8000-00000000000' + (index + 1);
  if (linked) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'',?,'',?)").run('m-' + name, '真名' + name, '暱稱' + name, active, index + 1);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(accountId[name], 'user-' + name, role, hash, linked ? 'm-' + name : null);
  for (const code of codes) db.prepare("INSERT INTO account_roles VALUES (?,?)").run(accountId[name], code);
});
const cookies = {};
async function call(who, path, status = 200, body, method = body === undefined ? 'GET' : 'POST', headers = {}) {
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers: { Origin: 'https://test.invalid', 'Sec-Fetch-Site': 'same-origin', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookies[who] ? { Cookie: cookies[who] } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [who, method, path, text.slice(0, 300)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies[who] = response.headers.get('Set-Cookie').split(';')[0];
  return JSON.parse(text);
}
for (const name of Object.keys(people)) await call(name, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' });
db.exec('UPDATE sessions SET expires_at=9999999999999');

// 往正北直線前進：每段 [公尺, 秒]，由 (25, 121.5) 開始。
const perDegree = 6371008.8 * Math.PI / 180;
const track = (...legs) => {
  let north = 0, seconds = 0;
  return [[25, 121.5, 0], ...legs.map(([meters, time]) => [Number((25 + (north += meters) / perDegree).toFixed(5)), 121.5, seconds += time])];
};
const steady = (legs, meters = 30, time = 10) => track(...Array(legs).fill([meters, time]));
const route = (extra = {}) => ({ date: '2027-01-09', label: '合成一號', started_at: '2027-01-08T22:30:00Z', points: steady(40), ...extra });
const near = (actual, expected, slack, note) => assert.ok(Math.abs(actual - expected) <= slack, `${note}：${actual}，應接近 ${expected}`);
const clearLimits = () => db.exec('DELETE FROM login_limits');

// ---- 權限 ----
await call(null, '/api/routes', 401);
await call(null, '/api/routes', 401, route());
await call('retired', '/api/routes', 403);
await call('retired', '/api/routes', 403, route());
assert.deepEqual(await call('rower', '/api/routes'), { season: null, total: { distance_m: 0, count: 0 }, own: { season_m: null, total_m: 0 }, routes: [] }, '沒有進行中賽季');
await call('rower', '/api/routes', 403, route(), 'POST', { Origin: 'https://evil.invalid', 'Sec-Fetch-Site': 'cross-site' });

// ---- 上傳與讀取 ----
const created = await call('rower', '/api/routes', 201, route({ label: '  合成\n一號 ', distance_m: 999999, best_500_s: 1, duration_s: 1, uploader: '別人' }));
assert.deepEqual(Object.keys(created), ['id', 'date', 'started_at', 'label', 'distance_m', 'duration_s', 'best_500_s', 'uploader', 'uploaded_at', 'mine']);
assert.equal(created.uploaded_at, '2027-01-10T04:00:00.000Z', '上傳時間');
near(created.distance_m, 1200, 3, '距離由伺服器計算');
near(created.best_500_s, 167, 1, '每秒 3 公尺，500 公尺約 166.7 秒');
assert.equal(created.started_at, '2027-01-08T22:30:00.000Z');
assert.deepEqual([created.date, created.label, created.duration_s, created.uploader, created.mine], ['2027-01-09', '合成 一號', 400, '暱稱rower', true]);
const detail = await call('other', '/api/routes/' + created.id);
assert.deepEqual(detail, { ...created, mine: false, points: route().points });
assert.deepEqual((await call('captain', '/api/routes')).routes, [{ ...created, mine: false }], '清單不含點位');
await call('other', '/api/routes', 409, route({ label: '合成 一號' })).then(result => assert.deepEqual([result.code, result.error, result.existing], ['routes.already_uploaded', '這趟已經有人傳過了。', { id: created.id, uploader: '暱稱rower', distance_m: created.distance_m, duration_s: 400 }]));
await call('captain', '/api/routes', 201, route({ label: 'Boat A', started_at: '2027-01-09T07:00:00+08:00' })).then(result => assert.equal(result.uploader, null, '沒有連結隊員就沒有暱稱'));
await call('other', '/api/routes', 409, route({ label: 'boat a', started_at: '2027-01-09T07:05:00+08:00' }));
await call('other', '/api/routes', 201, route({ date: '2027-01-08', started_at: '2027-01-08T06:30:00+08:00' }));
assert.deepEqual((await call('rower', '/api/routes')).routes.map(item => [item.date, item.label]), [['2027-01-09', 'Boat A'], ['2027-01-09', '合成 一號'], ['2027-01-08', '合成一號']], '新的在前');

// ---- 檢查規則 ----
const refuse = async (extra, code, status = 400) => assert.equal((await call('rower', '/api/routes', status, route({ label: '檢查', ...extra }))).code, code, JSON.stringify(extra).slice(0, 120));
const total = one('SELECT count(*) n FROM row_routes').n;
await refuse({ date: '2027-01-08' }, 'routes.date_must_match');
await refuse({ date: '2027-01-11', started_at: '2027-01-11T06:00:00+08:00' }, 'routes.in_future');
await refuse({ date: '2027-01-10', started_at: '2027-01-10T12:00:01+08:00' }, 'routes.in_future');
await refuse({ date: '2027-02-30' }, 'common.check_label');
for (const started_at of ['2027-01-09T06:30', '昨天', 1, null, '2027-13-09T06:30:00Z']) await refuse({ started_at }, 'common.invalid_data_format');
for (const label of ['', ' \n ', 5, null, '船'.repeat(21)]) await refuse({ label }, 'routes.label_length');
await refuse({ points: steady(8) }, 'routes.point_count');
await refuse({ points: steady(2000, 1, 1) }, 'routes.point_count');
const broken = (index, point) => steady(40).map((item, at) => at === index ? point : item);
for (const points of [null, {}, broken(3, [25, 121.5]), broken(3, [25, 121.5, '30']), broken(3, [25, 121.5, null]), broken(3, [25, 121.5, 30, 99])]) await refuse({ points }, 'common.invalid_data_format');
for (const point of [[35.6, 139.7, 30], [121.5, 25, 30], [0, 0, 30], [25, 117.9, 30]]) await refuse({ points: broken(3, point) }, 'routes.outside_taiwan');
for (const points of [broken(0, [25, 121.5, 1]), broken(3, [25, 121.5, 20]), broken(3, [25, 121.5, 5]), broken(0, [25, 121.5, -5])]) await refuse({ points }, 'routes.times_must_increase');
await refuse({ points: steady(10, 100, 2161) }, 'routes.too_long');
await refuse({ notes: 'x'.repeat(150000) }, 'common.content_too_long', 413);
assert.equal(one('SELECT count(*) n FROM row_routes').n, total, '不合格的都沒有寫入');
clearLimits();
// 上限值可以：2,000 點、剛好 6 小時；多餘小數縮成 5 位；台灣日期跨日。
const longest = Array.from({ length: 2000 }, (_, index) => [25 + index * 1.23456789e-6, 121.5123456789, index * 21600 / 1999]);
const full = await call('rower', '/api/routes', 201, route({ label: '船'.repeat(20), points: longest, started_at: '2027-01-09T00:00:00+08:00' }));
assert.equal(full.duration_s, 21600);
assert.ok((await call('rower', '/api/routes/' + full.id)).points.every(point => point.slice(0, 2).every(number => Number(number.toFixed(5)) === number)));

// ---- 距離與最快 500 公尺 ----
let number = 0;
const measure = async points => { clearLimits(); return call('rower', '/api/routes', 201, route({ label: '計算' + ++number, points })); };
// 慢 600 公尺（每秒 2 公尺）、快 600 公尺（每秒 5 公尺）、慢 600 公尺：最快 500 公尺在中段，100 秒。
const middle = await measure(track(...Array(12).fill([50, 25]), ...Array(12).fill([50, 10]), ...Array(12).fill([50, 25])));
near(middle.distance_m, 1800, 4, '分段距離'); near(middle.best_500_s, 100, 1, '最快的一段在中間');
// 點距 170 公尺，500 公尺不會剛好落在點上，要用內插：每秒 4 公尺，125 秒。
near((await measure(steady(12, 170, 42.5))).best_500_s, 125, 1, '內插');
// 中途停 300 秒：全程時間照算，最快 500 公尺避開停留。
const rest = await measure(track(...Array(20).fill([30, 10]), [0, 300], ...Array(20).fill([30, 10])));
near(rest.distance_m, 1200, 3, '停留不增加距離'); near(rest.best_500_s, 167, 1, '停留不影響最快的一段'); assert.equal(rest.duration_s, 700);
// GPS 跳到 1 公里外再跳回：兩段都不列入，也不會讓最快 500 公尺變快。
const jumped = steady(40); jumped[20] = [jumped[20][0] + 0.01, 121.5, jumped[20][2]];
const jump = await measure(jumped);
near(jump.distance_m, 1140, 3, '跳動不列入距離'); assert.ok(jump.best_500_s >= 166, '跳動不會變快：' + jump.best_500_s);
near((await measure(steady(20, 110, 10))).distance_m, 2200, 4, '每小時 39.6 公里照算');
assert.equal((await measure(steady(20, 113, 10))).distance_m, 0, '每小時 40.7 公里視為跳動');
assert.equal((await measure(steady(16, 31, 10))).best_500_s, null, '496 公尺，不滿 500');
assert.ok((await measure(steady(17, 31, 10))).best_500_s > 0);

db.exec('DELETE FROM row_routes'); clearLimits();
// ---- 同一趟與取代：同一天、同船名、時間重疊才算 ----
const day1 = '2027-01-09', at = (time, legs = 40, label = '取代號', extra = {}) => ({ date: day1, label, started_at: day1 + 'T' + time + '+08:00', points: steady(legs), ...extra }); // 每 6 段 1 分鐘
const ids = async () => (await call('rower', '/api/routes')).routes.map(item => item.id).sort();
const one1 = await call('rower', '/api/routes', 201, at('06:30:00')); // 06:30:00～06:36:40
const two = await call('other', '/api/routes', 201, at('06:36:40')); // 前後相接不算重疊；二刷直接新增
const simultaneous = await call('captain', '/api/routes', 201, at('06:30:00', 40, '別艘'));
for (const time of ['06:30:00', '06:33:00', '06:29:00']) assert.equal((await call('other', '/api/routes', 409, at(time, 20))).existing.id, one1.id, time);
clearLimits();
// 任何隊員都可以取代；刪舊存新，紀錄誰取代誰的。
clock += 60000;
const next = await call('finance', '/api/routes', 201, at('06:30:30', 30, '取代號', { replace: one1.id }));
for (const item of [next, await call('other', '/api/routes/' + next.id), (await call('other', '/api/routes')).routes.find(item => item.id === next.id)]) assert.deepEqual([item.uploader, item.uploaded_at], ['暱稱finance', new Date(clock).toISOString()], '取代後是新的上傳者與時間');
assert.deepEqual([(await ids()).includes(one1.id), next.uploader, (await ids()).length], [false, '暱稱finance', 3]);
assert.deepEqual((await call('rower', '/api/routes')).total, { distance_m: next.distance_m + two.distance_m + simultaneous.distance_m, count: 3 }, '取代後只算新路線，同日其他船和二刷照算');
const replacedLog = one("SELECT actor,target,detail FROM audit_log WHERE action='route.replaced'");
assert.deepEqual([replacedLog.actor, replacedLog.target, JSON.parse(replacedLog.detail)], ['user-finance', day1 + ' 取代號', { previous: 'user-rower', distance_m: one1.distance_m }]);
const shown = await call('captain', '/api/admin/audit');
assert.deepEqual([shown.names['user-rower'], shown.names['user-finance']], ['#001 暱稱rower', '#004 暱稱finance'], '後台看得到名稱');
// 那一筆已經被別人換掉：仍重疊就再回 409，附目前的那筆；不重疊就直接新增。
const stale = await call('other', '/api/routes', 409, at('06:31:00', 20, '取代號', { replace: one1.id }));
assert.equal(stale.existing.id, next.id);
await call('other', '/api/routes', 201, at('09:00:00', 20, '取代號', { replace: one1.id }));
// 不是同一趟的不會被刪：別艘船、不重疊的時間。
const before = await ids();
const another = (await call('rower', '/api/routes')).routes.find(item => item.label === '別艘');
await call('other', '/api/routes', 409, at('06:31:00', 20, '取代號', { replace: another.id }));
const third = await call('other', '/api/routes', 201, at('10:00:00', 20, '取代號', { replace: two.id }));
assert.deepEqual(await ids(), [...before, third.id].sort(), '沒有重疊的 replace 不刪除任何路線');
clearLimits();
// 一趟同時跨到兩筆：只取代其中一筆不夠，兩筆都不動；兩個 id 都給才取代。
const long = at('06:32:00', 60);
const both = await call('rower', '/api/routes', 409, { ...long, replace: next.id });
assert.equal(both.existing.id, two.id, '回還沒列入取代的那一筆');
assert.ok([next.id, two.id].every(id => db.prepare('SELECT 1 FROM row_routes WHERE id=?').get(id)), '不能只刪不存');
await call('rower', '/api/routes', 201, { ...long, replace: [next.id, two.id] });
assert.ok([next.id, two.id].every(id => !db.prepare('SELECT 1 FROM row_routes WHERE id=?').get(id)));
for (const replace of [5, [5], {}, Array(11).fill(next.id), 'x'.repeat(37)]) await call('rower', '/api/routes', 400, at('11:00:00', 20, '取代號', { replace }));
await call('retired', '/api/routes', 403, { ...long, replace: next.id });
clearLimits();
// 同時上傳同一趟只會留一筆。
const together = await Promise.all(['rower', 'other'].map(who => worker.fetch(new Request('https://test.invalid/api/routes', { method: 'POST', headers: { Origin: 'https://test.invalid', 'Content-Type': 'application/json', Cookie: cookies[who] }, body: JSON.stringify(at('13:00:00', 20, '同時')) }), env).then(response => response.status)));
assert.deepEqual(together.sort(), [201, 409]);

// ---- 自動對應船次：當天已公布、船名完全相同 ----
db.exec("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES ('p1','2027-01-08','碼頭','碼頭','06:00','08:00',''),('p2','2027-01-08','碼頭','碼頭','08:00','10:00','')");
const boat = (id, practice, name, starts, ends, visible = 1) => {
  db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES (?,?,?,?,'[]',?)").run(id, practice, name + id, JSON.stringify({ name }), 's-' + id);
  db.prepare("INSERT INTO dispatch_publications(id,boat_id,created_at,visible,data) VALUES (?,?,'t',?,?)").run('s-' + id, id, visible, JSON.stringify({ boat: { id, name, coach: '', helm: '', seats: [] }, practice: { id: practice, date: '2027-01-08', starts, ends, venue: '碼頭' } }));
};
boat('b1', 'p1', '單艘', '06:00', '08:00'); boat('b2', 'p1', '雙趟', '06:00', '08:00'); boat('b3', 'p2', '雙趟', '08:00', '10:00'); boat('b4', 'p1', '未公布', '06:00', '08:00', 0);
const linked = async (label, time) => one('SELECT boat_id FROM row_routes WHERE id=?', (await call('rower', '/api/routes', 201, { date: '2027-01-08', label, started_at: `2027-01-08T${time}:00+08:00`, points: steady(40) })).id).boat_id;
assert.deepEqual([await linked('單艘', '06:30'), await linked('單艘', '15:00'), await linked('雙趟', '07:58'), await linked('雙趟', '06:30'), await linked('雙趟', '15:00'), await linked('未公布', '06:30'), await linked('單艘號', '06:30')],
  ['b1', 'b1', 'b3', 'b2', null, null, null], '同名多艘取時間重疊最久的；未公布、名稱不同或都沒重疊則留空');
// 選船：當天已公布的船，不含名單；mine 只看自己。
const boatsOf = (who, date = '2027-01-08') => call(who, '/api/routes/boats?date=' + date).then(result => result.boats);
db.prepare("UPDATE dispatch_publications SET data=json_set(data,'$.boat.helmId','m-rower','$.boat.helm','真名rower') WHERE id='s-b3'").run();
assert.deepEqual(await boatsOf('rower'), [['b1', '單艘', '06:00', '08:00', false], ['b2', '雙趟', '06:00', '08:00', false], ['b3', '雙趟', '08:00', '10:00', true]].map(([id, name, starts, ends, mine]) => ({ id, name, starts, ends, mine })));
for (const who of ['other', 'captain']) assert.ok((await boatsOf(who)).every(item => !item.mine), who);
assert.deepEqual(await boatsOf('rower', '2027-01-07'), []);
await call(null, '/api/routes/boats?date=2027-01-08', 401); await call('retired', '/api/routes/boats?date=2027-01-08', 403);
for (const query of ['', '?date=', '?date=2027-02-30']) await call('rower', '/api/routes/boats' + query, 400);
await call('rower', '/api/routes/boats', 405, {});
clearLimits(); db.exec("DELETE FROM row_routes WHERE route_date='2027-01-08'");
const pick = (who, boat_id, time, status = 201, extra = {}) => call(who, '/api/routes', status, { date: '2027-01-08', boat_id, started_at: `2027-01-08T${time}:00+08:00`, points: steady(40), ...extra });
const chosen = await pick('rower', 'b3', '07:00', 201, { label: '亂填的' });
assert.deepEqual([chosen.label, one('SELECT boat_id FROM row_routes WHERE id=?', chosen.id).boat_id], ['雙趟', 'b3'], '船名由伺服器帶，不看時間也不看前端的船名');
for (const boat_id of ['b4', 'nope', '']) assert.equal((await pick('rower', boat_id, '07:30', 400)).code, boat_id ? 'routes.boat_not_available' : 'routes.label_length', '未公布、不存在');
await pick('rower', 'b3', '07:30', 400, { date: '2027-01-07', started_at: '2027-01-07T07:30:00+08:00' }); // 別天的船
for (const boat_id of [5, {}, ['b3']]) assert.equal((await pick('rower', boat_id, '07:30', 400)).code, 'common.invalid_data_format');
// 同一趟：兩邊都有船次就比船次，同名不同船不算；有一邊沒有船次才比船名。
await pick('other', 'b2', '07:00');
assert.equal((await pick('other', 'b3', '07:03', 409)).existing.id, chosen.id);
db.prepare('UPDATE row_routes SET boat_id=NULL WHERE id=?').run(chosen.id);
assert.equal((await pick('other', 'b3', '07:03', 409)).existing.id, chosen.id, '既有路線沒有船次時比船名');
assert.equal((await pick('other', 'b3', '07:03', 201, { replace: chosen.id })).label, '雙趟');
const plainBoat = await pick('rower', null, '09:00', 201, { label: '臨時船' });
assert.equal(one('SELECT boat_id FROM row_routes WHERE id=?', plainBoat.id).boat_id, null, 'boat_id 為 null 時照舊用船名');
// 排船的船名可以比 20 字長。
boat('b5', 'p2', '很長的船名'.repeat(6), '08:00', '10:00');
assert.equal((await pick('rower', 'b5', '09:00')).label, '很長的船名'.repeat(4));
db.exec("DELETE FROM row_routes WHERE route_date='2027-01-08'");
for (const time of ['06:30', '15:00']) await linked('雙趟', time);
db.exec("DELETE FROM dispatch_boats WHERE id='b2'");
assert.equal(one("SELECT count(*) n FROM row_routes WHERE label='雙趟' AND boat_id IS NULL").n, 2, '船次刪除時設為空，路線保留');
assert.ok(!JSON.stringify(await call('rower', '/api/routes')).includes('boat_id'));

// ---- 本季與累計公里數：同日所有船各趟加總 ----
db.exec('DELETE FROM row_routes'); clearLimits();
const season = (id, name, from, to, status) => db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES (?,?,?,?,?,'{}','t','t')").run(id, name, from, to, status);
const day = (seasonId, date, status = 'scheduled') => db.prepare("INSERT INTO practice_days(id,season_id,practice_date,status,closes_at,created_at,updated_at) VALUES (?,?,?,?,'t','t','t')").run('day-' + date, seasonId, date, status);
season('old', '合成上一季', '2026-11-01', '2026-12-31', 'closed'); season('now', '合成本季', '2027-01-01', '2027-03-31', 'active'); season('draft', '合成已結束', '2027-01-01', '2027-06-30', 'closed');
day('old', '2026-12-27'); day('now', '2027-01-02'); day('now', '2027-01-03', 'cancelled'); day('now', '2027-01-09');
const row = async (date, label, legs, time = '06:30') => (await call('rower', '/api/routes', 201, { date, label, started_at: `${date}T${time}:00+08:00`, points: steady(legs) })).distance_m;
assert.deepEqual((await call('other', '/api/routes')).season, { name: '合成本季', distance_m: 0 });
const first = await row('2027-01-09', '一號', 60) + await row('2027-01-09', '一號', 60, '09:00'); // 二刷共 3.6 公里
const otherBoat = await row('2027-01-09', '二號', 100); // 同日另一艘也計入
const second = await row('2027-01-02', '一號', 50);
// 不看是不是練習日：取消後自行下水、加練、比賽日都算。
db.exec("INSERT INTO activities(id,kind,title,start_date,status,created_at,updated_at) VALUES ('race','race','合成賽事','2027-01-06','draft','t','t')");
const extra = await row('2027-01-03', '一號', 200) + await row('2027-01-05', '一號', 200) + await row('2027-01-06', '一號', 30);
// 賽季頭尾以台灣日期為準：開始日 00:10 算，前一天 23:50 不算，即使 UTC 都是 12/31；上一季也不算。
const opening = await row('2027-01-01', '一號', 20, '00:10');
const outside = await row('2026-12-31', '一號', 20, '23:50') + await row('2026-12-27', '一號', 200);
const mileage = await call('other', '/api/routes');
assert.deepEqual(mileage.season, { name: '合成本季', distance_m: first + otherBoat + second + extra + opening }, '同日兩艘船和二刷都計入');
assert.deepEqual(mileage.total, { distance_m: first + otherBoat + second + extra + opening + outside, count: 10 }, '累計不限賽季');
clock = RealDate.parse('2027-01-06T12:00:00+08:00');
const ending = async date => { db.prepare("UPDATE seasons SET end_date=? WHERE id='now'").run(date); return (await call('other', '/api/routes')).season.distance_m; };
assert.equal(await ending('2027-01-09'), first + otherBoat + second + extra + opening, '結束日當天算');
assert.equal(await ending('2027-01-08'), second + extra + opening, '結束日的後一天不算');
await ending('2027-03-31');
clock = RealDate.parse('2027-04-01T12:00:00+08:00');
assert.deepEqual(await call('other', '/api/routes').then(({ season: none, total }) => [none, total.count]), [null, 10], '賽季結束後為 null，累計照舊');
clock = RealDate.parse('2027-01-10T12:00:00+08:00');

// ---- 個人里程：在已公布的船上、那艘船有路線、沒被標未到或請假；同一時間只算一趟 ----
clearLimits();
const kept = one('SELECT count(*) n FROM row_routes').n;
let trips = 0;
// 船上的人以 { coach, helm, seats } 指定；路線直接連到船次。
const ride = (date, starts, ends, crew, legs, { visible = 1, routes = [starts] } = {}) => {
  const id = 'own-' + (trips += 1);
  db.prepare("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES (?,?,?,?,?,?,'')").run('p-' + id, date, id, id, starts, ends);
  db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES (?,?,?,?,'[]',?)").run(id, 'p-' + id, id, JSON.stringify({ name: id }), 's-' + id);
  const boat = { id, name: id, coach: '', helm: '', coachId: crew.coach ?? null, helmId: crew.helm ?? null, seats: (crew.seats ?? []).map((memberId, index) => ({ side: index % 2 ? 'R' : 'L', row: 1, name: '', memberId })) };
  db.prepare("INSERT INTO dispatch_publications(id,boat_id,created_at,visible,data) VALUES (?,?,'t',?,?)").run('s-' + id, id, visible, JSON.stringify({ boat, practice: { id: 'p-' + id, date, starts, ends, venue: '碼頭' } }));
  routes.forEach((time, index) => {
    const from = RealDate.parse(`${date}T${time}:00+08:00`);
    db.prepare("INSERT INTO row_routes(id,route_date,label,started_at,ended_at,points_json,distance_m,duration_s,boat_id,uploaded_by_account_id,created_at) VALUES (?,?,?,?,?,'[]',?,3600,?,NULL,'t')").run(id + '-' + index, date, id, new RealDate(from).toISOString(), new RealDate(from + 3600000).toISOString(), legs, id);
  });
};
const own = who => call(who, '/api/routes').then(result => result.own);
assert.deepEqual(await own('other'), { season_m: 0, total_m: 0 }, '自己填船名、沒連到船次的路線不算個人');
assert.equal(await own('captain'), null, '沒有連結隊員就沒有個人里程');
ride('2027-01-09', '06:00', '07:00', { seats: ['m-other'] }, 5000);
ride('2027-01-09', '07:00', '08:00', { helm: 'm-other' }, 3000); // 前後相接的二刷，舵手也算
ride('2026-12-27', '06:00', '07:00', { seats: ['m-other', 'm-finance'] }, 1000); // 上一季
assert.deepEqual(await own('other'), { season_m: 8000, total_m: 9000 });
assert.deepEqual(await own('finance'), { season_m: 0, total_m: 1000 });
assert.deepEqual(await own('rower'), { season_m: 0, total_m: 0 }, '不在船上，上傳過也不算');
ride('2027-01-02', '06:00', '07:00', { coach: 'm-coach', seats: ['m-coach'] }, 4000);
assert.deepEqual(await own('coach'), { season_m: 4000, total_m: 4000 }, '教練算；同時是槳手也只算一趟');
ride('2027-01-02', '06:30', '07:30', { coach: 'm-coach', seats: ['m-other'] }, 6000);
assert.deepEqual(await own('coach'), { season_m: 6000, total_m: 6000 }, '同時帶兩艘只算較長的那趟');
ride('2027-01-08', '06:00', '07:00', { seats: ['m-other'] }, 7000, { visible: 0 }); ride('2027-01-03', '06:00', '07:00', { seats: ['m-other'] }, 7000);
assert.deepEqual(await own('other'), { season_m: 14000, total_m: 15000 }, '未公布的船與取消的練習不算');
for (const [status, season_m] of [['pending', 14000], ['present', 14000], ['no_show', 6000], ['excused', 6000], ['not_expected', 6000]]) {
  db.prepare("INSERT OR REPLACE INTO practice_attendance(practice_day_id,member_id,expected,status,source,version,created_at,updated_at) VALUES ('day-2027-01-09','m-other',?,?,'roster',1,'t','t')").run(status === 'not_expected' ? 0 : 1, status);
  assert.equal((await own('other')).season_m, season_m, status);
}
assert.ok(!/member_id|m-other/.test(JSON.stringify(await call('finance', '/api/routes'))), '不帶船員');
db.exec("DELETE FROM practice_attendance; DELETE FROM row_routes WHERE id LIKE 'own-%'; DELETE FROM dispatch_boats WHERE id LIKE 'own-%'; DELETE FROM dispatch_practices WHERE id LIKE 'p-own-%'");
assert.equal(one('SELECT count(*) n FROM row_routes').n, kept);

// ---- 刪除 ----
const list = (await call('rower', '/api/routes')).routes;
const drop = (who, id, status = 200) => call(who, '/api/routes/' + id, status, undefined, 'DELETE');
for (const who of ['other', 'finance']) assert.equal((await drop(who, list[0].id, 403)).code, 'routes.only_uploader_can_delete');
await drop('retired', list[0].id, 403); await call(null, '/api/routes/' + list[0].id, 401, undefined, 'DELETE');
await call('rower', '/api/routes/' + list[0].id, 403, undefined, 'DELETE', { Origin: 'https://evil.invalid', 'Sec-Fetch-Site': 'cross-site' });
await drop('rower', list[0].id); await drop('coach', list[1].id); await drop('captain', list[2].id);
await drop('rower', list[0].id, 404);
assert.equal((await call('rower', '/api/routes')).routes.length, list.length - 3);
await row('2027-01-09', '一號', 20); // 刪除後可以重新上傳
for (const path of ['/api/routes/abc', '/api/routes/' + list[0].id + '/x']) await call('rower', path, 404);
await call('rower', '/api/routes', 405, {}, 'PUT');

// ---- 帳號刪除後路線保留 ----
db.prepare('DELETE FROM accounts WHERE id=?').run(accountId.rower);
const left = (await call('other', '/api/routes')).routes;
assert.equal(left.length, list.length - 2);
assert.ok(left.every(item => item.uploader === null && item.mine === false), '上傳者變成空');

// ---- 操作紀錄：有上傳與刪除，沒有座標 ----
const logs = db.prepare("SELECT action,target,detail FROM audit_log WHERE action LIKE 'route.%'").all().map(item => ({ ...item }));
assert.equal(logs.filter(item => item.action === 'route.deleted').length, 3);
assert.equal(logs.filter(item => item.action === 'route.replaced').length, 4);
assert.deepEqual(logs[0], { action: 'route.created', target: '2027-01-09 合成 一號', detail: logs[0].detail });
assert.doesNotMatch(JSON.stringify(logs), /121\.5|25\.0|\[\[/, '不記座標');

// ---- 上傳頻率 ----
clearLimits();
for (let index = 0; index < 20; index++) await call('other', '/api/routes', 201, route({ label: '頻率' + index }));
await call('other', '/api/routes', 429, route({ label: '頻率20' }));
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
console.log('通過：划船路線的權限、檢查規則、距離與最快 500 公尺、重複與取代、船次對應、全隊與個人公里數、刪除、操作紀錄與上傳頻率。');
