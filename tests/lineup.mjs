import { fixtureMcpHeaders } from './mcp-fixture.mjs';
// 2.0 第七階段 7-4：排船板、跨船一致儲存、重疊時段、整船公布的同船隔離、教練與舵手對應、通知、行事曆與 7-5 契約。全部使用合成資料與固定時鐘。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-01-05T12:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };

const root = new URL('../', import.meta.url);
const built = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { practiceBoatRoster, boatClash, boatOccupants };';
const { default: worker, practiceBoatRoster } = await import('data:text/javascript;base64,' + Buffer.from(built).toString('base64'));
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
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => {
  if (beforeBatch) { const hook = beforeBatch; beforeBatch = null; hook(); }
  db.exec('BEGIN');
  try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const env = { DB: { prepare: statement, batch } };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const row = (query, ...args) => db.prepare(query).get(...args);

// m1–m6 槳手、m7 舵手、m8 教練、m9 停用；m5 與 m6 同名。
const names = { 1: '小甲', 2: '小乙', 3: '小丙', 4: '小丁', 5: '同名', 6: '同名', 7: '阿舵', 8: '阿教', 9: '停用者' };
for (const [n, nickname] of Object.entries(names)) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES (?,?,?,?,?,?,?)")
  .run('m' + n, '合成真名' + n, nickname, 60 + Number(n), Number(n) % 2 ? 'L' : 'R', Number(n !== '9'), Number(n));
db.exec("INSERT INTO member_profiles(member_id,notes,created_at,updated_at) SELECT id,'PRIVATE_NOTE','t','t' FROM dispatch_members");
const people = { a1: ['member', 'm1'], a2: ['member', 'm2'], a3: ['member', 'm3'], a4: ['member', 'm4'], helm: ['member', 'm7'], coach: ['member', 'm8'], outsider: ['member', 'm5'],
  plain: ['admin', null], dispatch: ['admin', null, 'dispatch'], training: ['admin', null, 'training'], race: ['admin', null, 'race'] };
const hash = passwordHashOf('synthetic-pass');
Object.entries(people).forEach(([name, [role, member, code]], index) => {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), 'user-' + name, role, hash, member);
  if (code) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(uuid(index + 1), code);
});
const cookies = {};
async function call(actor, path, status = 200, body, method = body === undefined ? 'GET' : 'POST') {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 400)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies['#' + (body?.username ?? '')] = response.headers.get('Set-Cookie').split(';')[0];
  return response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : text;
}
for (const name of Object.keys(people)) { await call(null, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies['#user-' + name]; }
const admin = '/api/admin/dispatch/';
const post = (action, body, status = 200, actor = 'dispatch') => call(actor, admin + action, status, body);
const state = () => call('dispatch', admin + 'state');
const boats = async () => new Map((await state()).boats.map(boat => [boat.name, boat]));
const notices = name => db.prepare('SELECT type,title,body,target_url FROM notifications WHERE account_id=(SELECT id FROM accounts WHERE username=?) ORDER BY id').all('user-' + name);
const clearNotices = () => db.exec('DELETE FROM notifications');
const mine = async (name, query = '') => (await call(name, '/api/me/boats' + query)).boats;

const seat = (side, rowNumber, n, extra = {}) => ({ side, row: rowNumber, name: names[n], memberId: 'm' + n, weight: 60 + n, preference: side, ...extra });
const early = { date: '2027-01-09', venue: '合成碼頭', starts: '09:00', ends: '10:30' };
const late = { ...early, starts: '10:30', ends: '12:00' }; // 緊接，不算重疊
const clash = { ...early, starts: '10:00', ends: '11:00' };
const publish = async (list, { status, ...options } = {}) => {
  const { boats: all, practices } = await state();
  return (await post('publish', { items: list.map(name => { const boat = all.find(item => item.name === name); return { id: boat.id, version: boat.version, practiceVersion: practices.find(p => p.id === boat.practiceId).version, ...options }; }) })).results;
};

// ---- 對應：同名不自動認定；停用者不能新排；教練與舵手可對應或只留文字 ----
const make = (name, practice, seats, extra = {}) => post('boat', { name, rows: 5, practice, seats, notes: 'PRIVATE_BOAT', ...extra });
let saved = await make('A船', early, [{ side: 'L', row: 1, name: '小甲', weight: 61, preference: 'L' }, { side: 'R', row: 1, name: '同名', weight: 65 }, { side: 'L', row: 2, name: '臨時來客', weight: 70 }], { coach: '外聘教練', helm: '阿舵', helmWeight: 67 });
assert.deepEqual(saved.unlinked.map(item => [item.slot, item.candidates.map(c => c.id)]), [['L1', ['m1']], ['R1', ['m5', 'm6']], ['L2', []], ['helm', ['m7']]], '只提供建議');
let a = (await boats()).get('A船');
assert.deepEqual([a.seats.map(item => item.memberId), a.coachId, a.helmId], [[null, null, null], null, null]);
assert.deepEqual(a.links.map(item => item.slot), ['L1', 'R1', 'helm']);
await post('boat', { ...a, practiceId: a.practiceId, seats: [seat('L', 1, 9)] }, 400);
await post('boat', { ...a, seats: [seat('L', 1, 7)], helmId: 'm7' }, 400); // 舵手與槳手同一人
await post('boat', { ...a, seats: [seat('L', 1, 1, { memberId: 'nobody' })] }, 400);
await post('boat', { ...a, coach: '', coachId: 'm8', helm: '合成真名7', helmId: 'm7', helmWeight: 67, seats: [seat('L', 1, 1, { notes: 'PRIVATE_SEAT', preference: 'R' }), seat('R', 1, 2)] });
a = (await boats()).get('A船');
assert.deepEqual([a.coach, a.helm], ['阿教', '阿舵'], '已對應者以暱稱顯示');
await make('B船', early, [seat('L', 1, 3), seat('R', 1, 4)]);

// ---- 重疊時段 ----
assert.match((await post('boat', { name: '重疊船', rows: 5, practice: clash, seats: [seat('L', 1, 1)] }, 409)).error, /小甲.*A船.*09:00–10:30/);
assert.equal(row("SELECT count(*) n FROM dispatch_practices WHERE starts='10:00'").n, 0, '失敗時不留下空場次');
await post('boat', { name: '重疊船', rows: 5, practice: clash, seats: [], helm: '小甲', helmId: 'm1' }, 409); // 槳手不能同時當別船舵手
await make('教練兩船', clash, [], { coach: '阿教', coachId: 'm8' }); // 教練可同時帶兩艘
await make('C船', late, [seat('L', 1, 1), seat('R', 1, 6)]); // 不重疊可二刷
const cPractice = (await state()).practices.find(p => p.starts === '10:30');
await post('practice', { ...cPractice, starts: '10:15' }, 409); // 場次改時間造成重疊
await post('practice', { ...cPractice, ends: '12:10' });

// ---- 匿名、無關隊員與無權幹部；草稿不公開也不通知 ----
await call(null, '/api/me/boats', 401);
// 沒有連結主檔：空清單。船上有「尚未對應隊員」的座位（memberId 為 null）時也不可誤認為本人。
assert.deepEqual(await call('plain', '/api/me/boats', 200).then(({ linked, boats }) => ({ linked, boats })), { linked: false, boats: [] });
for (const actor of ['a1', 'plain', 'race', 'training']) for (const path of ['state', 'export', 'candidates?date=2027-01-09']) await call(actor, admin + path, 403);
for (const actor of ['a1', 'race', 'training']) for (const action of ['boats', 'publish', 'boat', 'practice']) await post(action, { items: [] }, 403, actor);
assert.deepEqual(await mine('a1'), []);
assert.equal(row('SELECT count(*) n FROM notifications').n, 0);

// ---- 整船公布與同船隔離 ----
assert.ok((await publish(['A船', 'C船'])).every(result => result.snapshotId));
let view = await mine('a1');
assert.deepEqual(view.map(boat => [boat.name, boat.starts, boat.roles]), [['A船', '09:00', ['L1']], ['C船', '10:30', ['L1']]], '二刷看得到兩艘');
assert.deepEqual(view[0].seats.map(item => [item.name, item.weight, item.mine]), [['小甲', 61, true], ['小乙', 62, false]]);
assert.deepEqual([view[0].coach, view[0].helm, view[0].helm_weight, view[0].weights.left, view[0].weights.right, view[0].weights.difference, view[0].weights.total], ['阿教', '阿舵', 67, 61, 62, -1, 190]);
assert.doesNotMatch(JSON.stringify(view), /PRIVATE|合成真名|"m\d"|memberId|nameKey|paddler/, '不含備註、真名與隊員 id');
assert.deepEqual((await mine('a2')).map(boat => boat.name), ['A船']);
assert.deepEqual((await mine('helm')).map(boat => boat.roles), [['helm']]);
assert.deepEqual((await mine('coach')).map(boat => boat.roles), [['coach']]);
assert.deepEqual(await mine('outsider'), [], '與船上同名但不是同一人');
assert.deepEqual(await mine('a3'), [], '別船尚未公布');
db.exec("BEGIN; UPDATE dispatch_publications SET data=json_set(data,'$.boat.seats[1].memberId',null)");
assert.deepEqual((await call('plain', '/api/me/boats', 200)).boats, [], '已公布的船有未對應座位時，沒有主檔的帳號也看不到');
db.exec('ROLLBACK');
await call('coach', admin + 'state', 403); // 教練身分不給後台權限
await call('a1', '/api/me/boats?member_id=m3&from=2027-01-09', 200);
await call('a1', '/api/me/boats?from=2027-01-01&to=2027-12-31', 400);
await publish(['B船']);
assert.deepEqual((await mine('a3')).map(boat => boat.name), ['B船']);
assert.ok(!(await mine('a1')).some(boat => boat.name === 'B船'), 'A 船看不到 B 船');
for (const actor of [null, 'a1', 'plain']) assert.doesNotMatch(await call(actor, '/dispatch?date=2027-01-09'), /小甲|A船|合成碼頭/, '頁面外框不含資料');

// ---- 通知：公布一次、每人一則、不含體重與名單；重複公布不通知 ----
assert.deepEqual(notices('a1').map(item => [item.type, item.title, item.target_url]), [['dispatch.published', '船次已公布', '/dispatch?date=2027-01-09']]);
assert.match(notices('a1')[0].body, /1\/9（六） 09:00–10:30 合成碼頭「A船」[\s\S]*「C船」/);
assert.equal(notices('outsider').length, 0);
assert.doesNotMatch(db.prepare('SELECT body FROM notifications').all().map(item => item.body).join(), /小[甲乙丙丁]|\d+ ?kg|61|PRIVATE/);
clearNotices();
const snapshots = () => row('SELECT count(*) n FROM dispatch_publications').n;
const count = snapshots();
assert.ok((await publish(['A船', 'B船'])).every(result => result.unchanged));
assert.deepEqual([snapshots(), row('SELECT count(*) n FROM notifications').n], [count, 0], '內容相同不產生快照也不通知');

// ---- 體重採用快照；個人更新不回改 ----
db.exec("UPDATE dispatch_members SET weight=99,version=version+1 WHERE id='m2'");
assert.equal((await mine('a1'))[0].seats[1].weight, 62);

// ---- 排船板：跨船一起儲存，任一艘版本過期就全部不變 ----
let all = await boats();
const item = (name, seats, extra = {}) => { const { id, version } = all.get(name); return { id, version, seats, ...extra }; };
const swapped = [['A船', [seat('L', 1, 3), seat('R', 1, 2)]], ['B船', [seat('L', 1, 1), seat('R', 1, 4)]]];
let error = await post('boats', { items: [item('A船', swapped[0][1]), { ...item('B船', swapped[1][1]), version: 1 }] }, 409);
assert.match(error.error, /B船.*重新載入/);
beforeBatch = () => db.exec("UPDATE dispatch_boats SET version=version+1 WHERE name_key='b船'"); // 讀取後、寫入前被別人修改
await post('boats', { items: swapped.map(([name, seats]) => item(name, seats)) }, 409);
assert.deepEqual((await boats()).get('A船').seats.map(s => s.memberId), ['m1', 'm2'], '兩艘都沒有改變');
all = await boats();
await post('boats', { items: [item('A船', [seat('L', 1, 3)])] }, 409); // 小丙還在 B 船
await post('boats', { items: [item('A船', [seat('L', 1, 3)]), item('B船', [seat('R', 1, 3)])] }, 409); // 同一批互相重複
await post('boats', { items: [item('A船', [seat('L', 9, 3)])] }, 400);
const result = await post('boats', { items: swapped.map(([name, seats]) => item(name, seats)) });
assert.deepEqual(result.results.map(entry => entry.weights.total), [63 + 62 + 67, 61 + 64]);
assert.deepEqual((await mine('a1')).map(boat => boat.name), ['A船', 'C船'], '草稿不影響已公布內容');
assert.equal(row('SELECT count(*) n FROM notifications').n, 0, '編輯草稿不通知');
all = await boats();
assert.deepEqual([all.get('A船').changed, all.get('B船').changed, all.get('C船').changed], [true, true, false]);
assert.equal(all.get('A船').coachId, 'm8', '沒有送出的欄位維持不變');

// ---- 重新公布：單獨公布會造成同一人在兩艘，須一起公布 ----
let outcome = await publish(['A船']);
assert.match(outcome[0].error, /小丙.*B船.*一起公布/);
outcome = await publish(['A船', 'B船', 'C船']);
assert.deepEqual(outcome.map(entry => Boolean(entry.unchanged)), [false, false, true]);
assert.deepEqual((await mine('a1')).map(boat => boat.name), ['B船', 'C船']);
assert.deepEqual((await mine('a3')).map(boat => boat.name), ['A船']);
for (const name of ['a1', 'a3']) assert.deepEqual(notices(name).map(entry => [entry.type, entry.body.split('\n').length]), [['dispatch.changed', 2]], '換船者一則通知，列出兩艘的變化');
assert.equal(notices('a2').length, 0, '自己的安排沒變不打擾');
assert.equal(notices('coach').length, 1, '教練收到整船名單異動');
clearNotices();
// 只改幹部備註不通知；選擇不通知時也不送。
all = await boats();
await post('boats', { items: [item('A船', all.get('A船').seats, { notes: '幹部備註' })] });
await publish(['A船']);
await post('boats', { items: [{ ...item('A船', [seat('L', 2, 3), seat('R', 1, 2)]), version: (await boats()).get('A船').version }] });
await publish(['A船'], { notify: false });
assert.equal(row('SELECT count(*) n FROM notifications').n, 0);
// 移除成員後不能再看，並收到異動。
await post('boats', { items: [{ ...item('A船', [seat('L', 2, 3)]), version: (await boats()).get('A船').version }] });
await publish(['A船']);
assert.deepEqual(await mine('a2'), []);
assert.match(notices('a2')[0].body, /已沒有安排你的位置/);
clearNotices();

// ---- 行事曆：每艘一筆，練習不再重複匯出 ----
db.exec(`INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES ('${uuid(90)}','合成賽季','2027-01-01','2027-03-31','active','{"mode":"weekly","weekday":3,"time":"23:59"}','t','t')`);
db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,closes_at,created_at,updated_at) VALUES (?,?,'2027-01-09','合成碼頭','2027-01-06T15:59:00.000Z','t','t')").run(uuid(91), uuid(90));
const calendar = async name => (await call(name, '/api/me/calendar?from=2027-01-09&to=2027-01-09')).entries;
let entries = await calendar('a1');
assert.deepEqual(entries.map(entry => [entry.source, entry.title, entry.startsAt, Boolean(entry.export)]), [['practice', '練習', null, false], ['boat', 'B船', '09:00', true], ['boat', 'C船', '10:30', true]]);
assert.equal(entries[0].timePending, false);
const ics = await call('a1', '/' + entries[1].export.ics.slice(1));
assert.match(ics, /SUMMARY:練習\r\n/); assert.doesNotMatch(ics + entries[1].export.google, /B船|小甲|kg|rainbow/i);
assert.deepEqual((await calendar('a4')).map(entry => entry.source), ['practice', 'boat']);

// ---- 候選名單：意願、體重、四種狀態；只有排船權限者看不到真名 ----
for (const [n, response] of [[1, 'yes'], [2, 'no'], [3, 'maybe']]) db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,note,responded_at,updated_at) VALUES (?,?,?,'','t','t')").run(uuid(91), 'm' + n, response);
const candidates = await call('dispatch', admin + 'candidates?date=2027-01-09');
assert.deepEqual(candidates.members.slice(0, 4).map(member => [member.nickname, member.weight, member.response]), [['小甲', 61, 'yes'], ['小乙', 99, 'no'], ['小丙', 63, 'maybe'], ['小丁', 64, null]]);
assert.doesNotMatch(JSON.stringify(candidates), /合成真名|PRIVATE/);
assert.equal((await call('dispatch', admin + 'candidates?date=2027-02-28')).day, null);
await call('dispatch', admin + 'candidates?date=bad', 400);
// 意願改變不影響座位與快照。
db.exec("UPDATE practice_intentions SET response='no' WHERE member_id='m1'");
assert.deepEqual((await mine('a1')).map(boat => boat.name), ['B船', 'C船']);

// ---- 7-5 契約：有效船次、隊員去重、未對應者另列 ----
let roster = await practiceBoatRoster(env.DB, '2027-01-09');
assert.deepEqual([roster.practice_day_id, roster.cancelled, roster.boats.map(boat => boat.name)], [uuid(91), false, ['A船', 'B船', 'C船']]);
assert.deepEqual([...roster.member_ids].sort(), ['m1', 'm3', 'm4', 'm6', 'm7', 'm8'], '二刷去重；草稿船不列入');
assert.deepEqual(roster.boats[0].members, [{ role: 'coach', member_id: 'm8' }, { role: 'helm', member_id: 'm7' }, { role: 'paddler', member_id: 'm3' }]);

// ---- 練習取消：明確顯示取消、不給名單、通知同船成員、不能公布；恢復後還原 ----
const day = () => row('SELECT * FROM practice_days WHERE id=?', uuid(91));
const setDay = status => call('training', '/api/admin/training/seasons/' + uuid(90) + '/days', 200, { items: [{ id: uuid(91), version: day().version }], change: { status } }, 'PATCH');
await call('training', '/api/admin/training/days/' + uuid(91), 409, { version: day().version }, 'DELETE');
const kept = snapshots();
await setDay('cancelled');
view = await mine('a4');
assert.deepEqual([view[0].status, view[0].seats, view[0].weights], ['cancelled', undefined, undefined]);
assert.deepEqual(notices('a4').map(entry => entry.type), ['practice.cancelled'], '沒填意願的同船成員也收到一則取消通知');
assert.equal(notices('a1').length, 1);
assert.equal(notices('a2').length, 0, '不參加且不在船上');
entries = await calendar('a1');
assert.ok(entries.every(entry => entry.status === 'cancelled' && !entry.export));
assert.deepEqual((await practiceBoatRoster(env.DB, '2027-01-09')).member_ids, []);
assert.match((await publish(['C船']))[0].error, /練習已取消/);
assert.equal(snapshots(), kept, '快照保留');
await setDay('scheduled');
assert.equal((await mine('a4'))[0].status, 'published');
clearNotices();

// ---- 取消公布；有排船紀錄的隊員不能刪除 ----
assert.equal((await publish(['B船'], { unpublish: true }))[0].error, undefined);
assert.deepEqual(await mine('a4'), []);
assert.match(notices('a4')[0].body, /已取消公布/);
assert.equal(snapshots(), kept, '取消公布保留歷史快照');
db.exec("DELETE FROM practice_intentions; UPDATE accounts SET member_id=NULL WHERE member_id='m2'; UPDATE account_roles SET role_code='member_management' WHERE role_code='race'");
const removal = id => call('race', admin + 'delete', 409, { type: 'member', id, version: row('SELECT version FROM dispatch_members WHERE id=?', id).version });
await removal('m2'); // 只出現在歷史快照
await removal('m6');
clearNotices();

// ---- 停用者可留在原位；visible=false 與舊快照的相容 ----
db.exec("UPDATE dispatch_members SET active=0 WHERE id='m4'");
all = await boats();
await post('boats', { items: [item('B船', [seat('L', 1, 1), seat('L', 2, 4)])] });
assert.equal((await publish(['B船'], { visible: false }))[0].error, undefined);
assert.deepEqual((await mine('a4')).length, 0, 'visible=false 隊員看不到');
assert.equal(row('SELECT count(*) n FROM notifications').n, 0);
db.exec("UPDATE dispatch_members SET active=1 WHERE id='m4'");
const old = { boat: { id: 'x', name: '舊船', rows: 3, coach: '阿教', helm: '小甲', seats: [{ side: 'L', row: 1, name: '小甲', weight: 61 }] }, practice: { id: 'p', date: '2026-10-10', venue: '舊碼頭', starts: '09:00', ends: '10:00', notes: '' } };
db.exec("INSERT INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES ('p','2026-10-10','舊碼頭','舊碼頭','09:00','10:00','')");
db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES ('x','p','舊船',?,?,'old')").run(JSON.stringify({ name: '舊船', rows: 3, coach: '阿教', helm: '小甲' }), JSON.stringify(old.boat.seats));
db.prepare("INSERT INTO dispatch_publications VALUES ('old','x','t',1,?)").run(JSON.stringify(old));
assert.deepEqual(await mine('a1', '?from=2026-10-01&to=2026-10-31'), [], '舊快照只有姓名，不自動認定');
all = await boats();
assert.equal(all.get('舊船').changed, false, '舊資料缺少新欄位不算異動');
await post('boats', { items: [item('舊船', [seat('L', 1, 1)])] });
await publish(['舊船']);
assert.equal((await mine('a1', '?from=2026-10-01&to=2026-10-31')).length, 1, '幹部確認對應並重新公布後可看');
assert.equal(row('SELECT count(*) n FROM notifications').n, 0, '過去的日期不通知');
assert.equal(JSON.parse(row("SELECT data FROM dispatch_publications WHERE id='old'").data).boat.seats[0].memberId, undefined, '原快照不改寫');

// ---- 匯入沿用同船已確認的對應；MCP 管理相容 ----
const imported = (await post('import', { items: [{ name: 'C船', rows: 5, practice: { ...late, ends: '12:10' }, update: true, seats: [{ side: 'L', row: 3, name: '小甲', weight: 60 }, { side: 'R', row: 3, name: '小乙' }] }] })).results[0];
assert.deepEqual(imported.unlinked.map(entry => entry.name), ['小乙'], '重新匯入保留先前確認過的人');
all = await boats();
assert.deepEqual(all.get('C船').seats.map(entry => entry.memberId), ['m1', null]);
const practiceVersion = id => row('SELECT version FROM dispatch_practices WHERE id=?', id).version;
const tool = async (name, args) => {
  const response = await worker.fetch(new Request('https://test.invalid/mcp', {method:'POST',headers:{'Content-Type':'application/json',...fixtureMcpHeaders(db,'user-dispatch')},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/call',params:{name,arguments:args}})}),env);
  const result = (await response.json()).result;
  assert.ok(!result.isError,result.content[0].text);
  return JSON.parse(result.content[0].text);
};
const mcp = async items => (await tool('dispatch_manage',{items})).results;
let [edited] = await mcp([{ action: 'saveBoat', id: all.get('C船').id, version: all.get('C船').version, fields: { coach: '阿教', coachId: 'm8' }, seatChanges: [{ side: 'L', row: 3, name: '小丁' }] }]);
assert.deepEqual(edited.unlinked.map(entry => entry.name).sort(), ['小丁', '小乙'].sort(), '改名後舊對應不沿用');
all = await boats();
[edited] = await mcp([{ action: 'saveBoat', id: all.get('C船').id, version: all.get('C船').version, fields: { coach: '外聘' }, seatChanges: [{ side: 'L', row: 3, name: '小丁', memberId: 'm4' }, { side: 'R', row: 3, remove: true }] }]);
all = await boats();
assert.deepEqual([all.get('C船').coachId, all.get('C船').seats.map(entry => entry.memberId)], [null, ['m4']]);
const mcpItem = (name, action, extra) => ({ action, id: all.get(name).id, version: all.get(name).version, practiceVersion: practiceVersion(all.get(name).practiceId), ...extra });
const mixed = await mcp([mcpItem('C船', 'publish', { visible: true, notify: true }), mcpItem('B船', 'publish'), mcpItem('A船', 'unpublish', { notify: true })]);
assert.deepEqual(mixed.map(entry => [entry.index, Boolean(entry.error)]).sort(), [[0, false], [1, true], [2, false]], '批次逐筆回報');
assert.equal((await mine('a4'))[0].name, 'C船');
assert.ok((await tool('dispatch_import', { source: 'structured', mode: 'publish', visible: true, notify: true, items: [{ name: 'MCP船', rows: 3, practice: { ...early, date: '2027-01-10' }, seats: [seat('L', 1, 5)] }] })).writes[0].published.snapshotId);
assert.equal((await mine('outsider'))[0].name, 'MCP船');
await call('dispatch', admin + 'export').then(data => assert.equal(data.namesPublic, undefined));

// ---- 排船板的資料操作 ----
const board = vm.runInNewContext(browserI18n() + readFileSync(new URL('modules/dispatch/board.js', root), 'utf8') + '\n({ boardMove, boardSimilar, boardNextSeat, boardFind, boardFilter, boardHidden, boardRefresh, boardConflict, boardPerson, boardMismatch });', {});
const plain = value => JSON.parse(JSON.stringify(value));
const members = [1, 2, 3, 4, 5, 9].map(n => ({ member_id: 'm' + n, serial_no: n, nickname: names[n], name: '', weight: n === 5 ? null : 60 + n, preference: ['', 'L', 'R', 'both', 'L>R', 'R>L'][n] ?? '', active: n !== 9, response: { 1: 'yes', 2: 'no', 3: 'maybe' }[n] ?? null }));
const boatOf = (id, seats = []) => ({ id, name: id, rows: 3, coach: '', coachId: null, helm: '', helmId: null, helmWeight: null, helmPreference: '', seats });
let list = [boatOf('X', [seat('L', 1, 1, { notes: '備註' }), seat('R', 1, 2)]), boatOf('Y', [seat('L', 1, 3)])];
const move = (source, target, others) => board.boardMove({ boats: list, members, others }, source, target);
const at = (id, slot) => board.boardPerson(list.find(boat => boat.id === id), slot)?.memberId ?? null;
const apply = (source, target) => { const next = move(source, target); assert.equal(next.error, undefined); list = plain(next.boats); };
apply({ member: 'm4' }, { boat: 'Y', slot: 'R2' });
assert.deepEqual([at('Y', 'R2'), board.boardPerson(list[1], 'R2').weight], ['m4', 64], '名單拖到空位，帶入主檔體重');
{
  // 名單上的人放到有人的座位：直接換上，換下來的人完整回傳；檢查沒過就維持原狀。
  const swapped = move({ member: 'm5' }, { boat: 'X', slot: 'L1' });
  assert.deepEqual([board.boardPerson(swapped.boats[0], 'L1').memberId, swapped.replaced.memberId, swapped.replaced.notes, board.boardFind(swapped.boats, 'm1'), at('X', 'L1')], ['m5', 'm1', '備註', null, 'm1'], '換人');
  const blocked = move({ member: 'm5' }, { boat: 'X', slot: 'L1' }, [boatOf('Z', [seat('L', 1, 5)])]);
  assert.match(blocked.error, /重疊時段的「Z」/); assert.deepEqual([blocked.boats, at('X', 'L1')], [undefined, 'm1'], '重疊時段排不進去，原本的人還在');
  assert.match(move({ member: 'm9' }, { boat: 'X', slot: 'L1' }).error, /停用/, '停用的人不能換上');
  const staff = ['H', 'C'].map(slot => { const first = move({ member: 'm4' }, { boat: 'Y', slot }).boats, next = board.boardMove({ boats: first, members, others: [] }, { member: 'm5' }, { boat: 'Y', slot }); return [board.boardPerson(next.boats[1], slot).memberId, next.replaced.memberId]; });
  assert.deepEqual(staff, [['m5', 'm4'], ['m5', 'm4']], '舵手和教練也能換人');
  const coached = move({ member: 'm4' }, { boat: 'Y', slot: 'C' }).boats;
  assert.equal(board.boardMove({ boats: coached, members, others: [] }, { member: 'm4' }, { boat: 'Y', slot: 'C' }).boats, coached, '換上同一個人等於沒動');
  const both = move({ member: 'm3' }, { boat: 'X', slot: 'L1' });
  assert.deepEqual([board.boardPerson(both.boats[0], 'L1').memberId, board.boardPerson(both.boats[1], 'L1').memberId, both.replaced], ['m3', 'm1', null], '已經在船上的人點有人的座位是對調');
}
apply({ boat: 'X', slot: 'L1' }, { boat: 'X', slot: 'L3' });
assert.deepEqual([at('X', 'L1'), at('X', 'L3'), board.boardPerson(list[0], 'L3').notes], [null, 'm1', '備註'], '移到空位');
apply({ boat: 'X', slot: 'L3' }, { boat: 'Y', slot: 'L1' });
assert.deepEqual([at('X', 'L3'), at('Y', 'L1')], ['m3', 'm1'], '跨船互換');
apply({ member: 'm1' }, { boat: 'X', slot: 'R3' });
assert.deepEqual([at('Y', 'L1'), at('X', 'R3')], [null, 'm1'], '名單中已排入的人視為移動，不會重複');
apply({ boat: 'X', slot: 'R3' }, { boat: 'X', slot: 'H' });
assert.deepEqual([list[0].helmId, list[0].helmWeight, at('X', 'R3')], ['m1', 61, null], '槳手改當舵手');
apply({ member: 'm2' }, { boat: 'Y', slot: 'C' });
assert.deepEqual([list[1].coachId, at('X', 'R1')], ['m2', 'm2'], '教練可同時在別的位置');
apply({ boat: 'X', slot: 'R1' }, null);
assert.equal(board.boardFind(list, 'm2'), null, '移出船次');
apply({ boat: 'Y', slot: 'C' }, { boat: 'Y', slot: 'L1' });
assert.deepEqual([board.boardPerson(list[1], 'L1').weight, list[1].coach], [62, ''], '教練改當槳手時帶入體重');
assert.match(move({ member: 'm9' }, { boat: 'X', slot: 'L1' }).error, /停用/);
assert.match(move({ member: 'm5' }, { boat: 'X', slot: 'L4' }).error, /沒有這個座位/);
assert.match(move({ member: 'm5' }, { boat: 'X', slot: 'L1' }, [boatOf('Z', [seat('L', 1, 5)])]).error, /重疊時段的「Z」/);
assert.deepEqual(plain(move({ member: 'm5' }, null).boats), list, '從名單拖回名單不變');
const seated = new Map([['m1', { here: true, texts: [] }]]);
const filter = options => plain(board.boardFilter(members, seated, options)).map(member => member.serial_no);
assert.deepEqual([filter({ response: 'none' }), filter({ response: 'no' }), filter({ side: 'right' }), filter({ seated: 'no', max: '63' }), filter({ query: '#003' }), filter({ query: '小丁' }), filter({ sort: 'weight' }).at(-1)], [[4, 5, 9], [2], [2, 5], [2, 3], [3], [4], 5]);
{
  // 「還有 N 人沒列出」：只算被意願藏起來、還沒排入的人，其他條件和搜尋照算；沒有就不顯示。
  const hidden = options => plain(board.boardHidden(members, seated, options));
  assert.deepEqual(hidden({ response: 'yes', seated: 'no' }), { count: 5, answers: { no: 1, maybe: 1, none: 3 } });
  assert.deepEqual(hidden({ response: 'none', seated: 'no' }), { count: 2, answers: { no: 1, maybe: 1 } }, '已排入的人（填參加的 m1）不算');
  assert.deepEqual(hidden({ response: 'yes', seated: 'no', max: '63' }), { count: 2, answers: { no: 1, maybe: 1 } }, '同時符合其他條件的才算');
  assert.deepEqual(hidden({ response: 'yes', seated: 'no', query: '小丁' }), { count: 1, answers: { none: 1 } }, '搜尋不到但其實是被意願藏起來');
  assert.deepEqual([hidden({ response: '', seated: 'no' }), hidden({ response: 'yes', seated: 'yes' }), hidden({ response: 'yes', query: '沒這個人' })], [null, null, null]);
}
{
  // 連續排人：每排先左後右往下，到底再回頭補前面的空位，坐滿就停；不會跳去舵手、教練或別艘船。
  const boat = { id: 'N', rows: 2, seats: [{ side: 'R', row: 1, name: '甲' }] };
  const fill = (...slots) => ({ ...boat, seats: slots.map(slot => ({ side: slot[0], row: Number(slot[1]), name: slot })) });
  assert.deepEqual([board.boardNextSeat(boat, 'L1'), board.boardNextSeat(boat, 'L2'), board.boardNextSeat(boat, 'R2'), board.boardNextSeat(boat, 'H')], ['L2', 'R2', 'L1', 'L1']);
  assert.equal(board.boardNextSeat(fill('L1', 'R1', 'L2', 'R2'), 'R2'), null);
}
assert.deepEqual(plain(board.boardFilter([{ member_id: 'a', serial_no: 1, tags: ['x', 'y'], response: 'yes' }, { member_id: 'b', serial_no: 2, tags: ['x'], response: 'no' }, { member_id: 'c', serial_no: 3, response: 'yes' }], new Map(), { tag: 'x', response: 'yes' })).map(member => member.member_id), ['a'], '標籤和其他條件一起生效');
{
  // 「他船」註記跟著人走：移動、對調都帶著；空出來的位子和對方不會被標到。
  const seat = (side, row, name, other) => ({ side, row, name, memberId: null, weight: 60, preference: 'L', other, notes: '備註' + name });
  const boats = [{ id: 'P', rows: 3, seats: [seat('L', 1, '甲', true), seat('R', 1, '乙', false)] }, { id: 'Q', rows: 3, seats: [] }];
  const at = (result, id, slot) => { const person = board.boardPerson(result.boats.find(boat => boat.id === id), slot); return person && [person.name, person.other, person.notes]; };
  const step = (source, target) => board.boardMove({ boats, members: [], others: [] }, source, target);
  const moved = step({ boat: 'P', slot: 'L1' }, { boat: 'Q', slot: 'R3' }), swapped = step({ boat: 'P', slot: 'L1' }, { boat: 'P', slot: 'R1' });
  assert.deepEqual([at(moved, 'Q', 'R3'), at(moved, 'P', 'L1')], [['甲', true, '備註甲'], null]);
  assert.deepEqual([at(swapped, 'P', 'R1'), at(swapped, 'P', 'L1')], [['甲', true, '備註甲'], ['乙', false, '備註乙']]);
}
{
  // 不在名單上的人：只有文字，沿用同一套檢查；能移動、對調、移出，不會變成隊員。
  const guest = { name: '隊外小明', memberId: null, weight: 70, preference: 'R', other: false, notes: '' };
  const place = (boats, source, target, others = []) => board.boardMove({ boats, members: [], others }, source, target);
  const empty = [{ id: 'G', rows: 3, seats: [] }];
  const seated = place(empty, { guest }, { boat: 'G', slot: 'R1' }).boats;
  assert.deepEqual(plain(seated[0].seats), [{ side: 'R', row: 1, name: '隊外小明', memberId: null, weight: 70, preference: 'R', other: false, notes: '' }]);
  assert.match(place(seated, { guest: { ...guest, name: ' 隊外小明 ' } }, { boat: 'G', slot: 'L1' }).error, /隊外小明/, '同一個名字不能排兩個位置');
  assert.deepEqual([place(seated, { guest: { ...guest, name: '別人' } }, { boat: 'G', slot: 'R1' })].map(result => [result.boats[0].seats.length, result.boats[0].seats[0].name, result.replaced.name]), [[1, '別人', '隊外小明']], '也能換掉有人的位子');
  assert.match(place(empty, { guest }, { boat: 'G', slot: 'L1' }, seated).error, /隊外小明/, '重疊時段的別艘船也擋');
  assert.deepEqual(plain(board.boardPerson(place(seated, { boat: 'G', slot: 'R1' }, { boat: 'G', slot: 'H' }).boats[0], 'H')), { name: '隊外小明', memberId: null, weight: 70, preference: 'R', other: false, notes: '' });
  assert.equal(board.boardPerson(place(empty, { guest: { ...guest, weight: null, preference: '' } }, { boat: 'G', slot: 'C' }).boats[0], 'C').name, '隊外小明');
  assert.deepEqual(plain(place(seated, { boat: 'G', slot: 'R1' }, null).boats[0].seats), []);
}
{
  // 新增隊員前先列出可能是同一個人的，停用的也列；兩個字只差一個字的不算像，否則到處都是。
  const people = [{ id: '1', nickname: '阿水', name: '王小明', active: true }, { id: '2', nickname: '小丁丁', name: '', active: false }, { id: '3', nickname: 'Alvin', name: '', active: true }, { id: '4', nickname: '阿海', name: '', active: true }];
  const like = typed => plain(board.boardSimilar(people, typed)).map(member => member.id);
  assert.deepEqual([like('阿水'), like(' 阿 水'), like('阿水水'), like('王小明'), like('小丁'), like('alvim'), like('ALVIN'), like('阿山'), like('陳大文'), like('')], [['1'], ['1'], ['1'], ['1'], ['2'], ['3'], ['3'], [], [], []]);
}
{
  // 排船板直接新增隊員：座位不動、失敗可重試、很像的先問、沒有權限只能只排這一次。
  const elements = { guestName: { value: '' }, guestWeight: { value: '', disabled: false }, guestPreference: { value: '' } };
  const any = new Proxy(() => {}, { get: (target, key) => key === Symbol.toPrimitive ? () => '' : ['value', 'innerHTML', 'textContent'].includes(key) ? '' : key === 'length' ? 0 : key === Symbol.iterator ? [][Symbol.iterator].bind([]) : any, set: () => true, apply: () => any });
  const form = { elements, closest: () => form, reportValidity: () => true, querySelector: () => null };
  const page = { querySelector: selector => selector === '.board-guest' ? form : any, querySelectorAll: () => [] };
  const posts = [];
  let offline = false, compact = false;
  const seat = { side: 'L', row: 1, name: '甲', memberId: 'm1', weight: 61, preference: 'L', other: true, notes: '原本的備註' };
  const members = [{ member_id: 'm1', nickname: '甲', name: '', weight: 88, preference: 'R', active: true }];
  const context = vm.createContext({ document: { querySelector: selector => selector === '[data-board]' ? page : null, addEventListener() {} }, window: { addEventListener() {} }, matchMedia: () => ({ matches: compact }), CSS: { escape: String }, console,
    d: String, memberCaption: String, memberTagChip: String, linkOptions: () => [],
    dispatchApi: async (path, body) => { posts.push([path, body && JSON.parse(JSON.stringify(body))]); if (offline) throw Object.assign(new Error('暱稱不合規定'), { status: 400 }); return path === 'member' ? { id: 'new1' } : { members: [...members, { member_id: 'new1', serial_no: 9, nickname: elements.guestName.value, name: '', weight: 70, preference: 'R', active: true }], tags: [] }; },
    dispatch: { data: { practices: [{ id: 'p', date: '2027-01-16', starts: '09:00', ends: '10:30' }], boats: [], members: [{ id: 'm1', nickname: '甲甲', name: '', active: true }] } } });
  const source = browserI18n() + readFileSync(new URL('modules/dispatch/board.js', root), 'utf8') + readFileSync(new URL('modules/dispatch/board-view.js', root), 'utf8') + '\ndrawBoard = () => {}; boardReveal = () => {}; ({ boardGuestSubmit, boardPlace, boardUndo, boardPick, boardApply, boardSaved });';
  const { boardGuestSubmit, boardPlace, boardUndo, boardPick, boardSaved } = vm.runInContext(source, context);
  const { dispatch } = context;
  const reset = picked => { dispatch.board = { practiceId: 'p', members: [...members], tags: [], boats: [{ id: 'B', name: '船', rows: 3, seats: [{ ...seat }], helm: '', coach: '' }], dirty: new Set(['B']), undo: [], picked, notice: null, sheet: false, guest: { edit: null, warned: null, busy: false }, filter: { query: '' } }; posts.length = 0; };
  const fill = (name, weight = '', preference = '') => { elements.guestName.value = name; elements.guestWeight.value = weight; elements.guestPreference.value = preference; };
  const submit = async once => { boardGuestSubmit({ target: form, preventDefault() {} }, once); for (let i = 0; i < 6; i++) await new Promise(resolve => setImmediate(resolve)); };
  const seats = () => plain(dispatch.board.boats[0].seats);
  reset({ boat: 'B', slot: 'R2' }); fill('小新', '70', 'R');
  offline = true; await submit();
  assert.deepEqual([seats(), dispatch.board.guest?.busy, elements.guestName.value, dispatch.board.picked.slot], [[seat], false, '小新', 'R2'], '新增失敗：座位、填的內容和選的位子都還在');
  assert.match(dispatch.board.notice.text, /暱稱不合規定.*可以再按一次/);
  offline = false; await submit();
  assert.deepEqual(posts.at(-2), ['member', { nickname: '小新', weight: 70, preference: 'R' }]);
  assert.deepEqual(seats(), [seat, { side: 'R', row: 2, name: '小新', memberId: 'new1', weight: 70, preference: 'R', other: false, notes: '' }], '重試成功後排入；原本座位的體重、槳側、他船與備註都不變');
  assert.deepEqual([[...dispatch.board.dirty], dispatch.board.guest, /隊員資料已經存好.*儲存排船/.test(dispatch.board.notice.text)], [['B'], null, true]);
  reset({ boat: 'B', slot: 'R2' }); fill('甲甲'); await submit();
  assert.deepEqual([posts.length, dispatch.board.guest.warned, seats()], [0, '甲甲', [seat]], '暱稱重複先提示，不送出');
  await submit(); assert.equal(posts[0][0], 'member', '確認不是同一個人後再按一次才新增');
  reset(null); fill('小晴'); await submit(); assert.deepEqual([plain(dispatch.board.picked), seats()], [{ member: 'new1' }, [seat]], '沒選座位時先選好這個人');
  reset({ boat: 'B', slot: 'L2' }); fill('支援'); await submit(true); assert.deepEqual([posts.length, seats().at(-1).memberId, seats().at(-1).name], [0, null, '支援'], '只排這一次不建立隊員');
  // 換人與復原：資料完整回來、可以連續復原、沒動過的船不會變成「未儲存」。
  const L1 = { boat: 'B', slot: 'L1' }, cell = place => ({ dataset: place });
  const start = (...extra) => { reset(null); const { board } = dispatch; board.guest = null; board.dirty = new Set(); board.members.push(...['m2', 'm3'].map(id => ({ member_id: id, nickname: id, name: '', weight: 50, preference: 'L', active: true }))); board.boats[0].seats.push(...extra); };
  start(); boardPick(cell({ member: 'm2' })); boardPick(cell(L1));
  assert.deepEqual([seats()[0].memberId, plain(dispatch.board.notice), [...dispatch.board.dirty]], ['m2', { text: '已換上「m2」，「甲」回到名單。', tone: 'success', action: 'undo' }, ['B']], '先點名單再點有人的座位');
  boardUndo(); assert.deepEqual([seats(), dispatch.board.dirty.size, dispatch.board.undo.length], [[seat], 0, 0], '復原後體重、槳側、他船、備註都回來，也不算未儲存');
  boardPick(cell(L1)); boardPick(cell({ member: 'm2' })); assert.equal(seats()[0].memberId, 'm2', '先點有人的座位再點名單也是換人');
  const guest = { side: 'R', row: 1, name: '支援', memberId: null, weight: 72.5, preference: 'R>L', other: true, notes: '只來一次' }, R1 = { boat: 'B', slot: 'R1' };
  start(guest); boardPlace({ member: 'm2' }, R1); assert.match(dispatch.board.notice.text, /「支援」不在名單上，已從船上移除/); boardUndo(); assert.deepEqual(seats(), [seat, guest], '只排這一次的人復原後完整回來');
  boardPlace(L1, R1); assert.match(dispatch.board.notice.text, /「甲」和「支援」已對調/); boardPlace(R1, null); assert.match(dispatch.board.notice.text, /「甲」已移出，回到名單/); assert.equal(seats().length, 1);
  boardUndo(); boardUndo(); assert.deepEqual([seats(), dispatch.board.dirty.size], [[seat, guest], 0], '移出和對調也能一步一步復原');
  dispatch.data.practices.push({ id: 'q', date: '2027-01-16', starts: '10:00', ends: '11:00' }); dispatch.data.boats.push({ id: 'Z', practiceId: 'q', name: '別場', seats: [{ side: 'L', row: 1, name: 'm3', memberId: 'm3' }] });
  boardPlace({ member: 'm3' }, L1); assert.deepEqual([seats()[0], dispatch.board.undo.length, dispatch.board.notice.tone], [seat, 0, 'warning'], '檢查沒過：原本的人還在');
  // 手機連續排人：換完或排完都只跳到空位，不會碰到已經坐好的人；坐滿時仍看得到換了誰。
  compact = true; start({ ...guest, side: 'L', row: 2 }); Object.assign(dispatch.board, { sheet: true, picked: L1 });
  boardPick(cell({ member: 'm2' })); assert.deepEqual([plain(dispatch.board.picked), dispatch.board.sheet], [R1, true]);
  dispatch.board.picked = R1; boardPick(cell({ member: 'm1' })); assert.deepEqual([plain(dispatch.board.picked), seats().map(item => item.name)], [{ boat: 'B', slot: 'R2' }, ['m2', '甲', '支援']], '跳過有人的左 2');
  boardUndo(); assert.deepEqual([plain(dispatch.board.picked), dispatch.board.sheet, seats().length], [R1, true, 2], '復原後回到剛才的空位繼續排');
  dispatch.board.boats[0].rows = 1; Object.assign(dispatch.board.boats[0], { seats: [{ ...seat }, { ...guest }] }); Object.assign(dispatch.board, { picked: L1 }); boardPick(cell({ member: 'm2' }));
  assert.deepEqual([dispatch.board.sheet, dispatch.board.notice.action, /已換上「m2」，「甲」回到名單。.*都排滿了/.test(dispatch.board.notice.text)], [false, 'undo', true]); compact = false;
  // 存完講清楚隊員現在看到什麼；練習取消就不給公布鈕。
  const saved = (...boats) => { const { text, action } = boardSaved(boats); return [text, action]; };
  const fresh = { name: '新船' }, old = { name: '舊船', snapshotId: 's', visible: true, changed: true };
  assert.deepEqual([saved(fresh), saved(old), saved(fresh, old)[1]], [['已儲存，隊員還看不到。', 'publish'], ['已儲存，隊員看到的還是舊版本。', 'again'], 'publish']);
  assert.match(saved(fresh, old)[0], /還看不到：新船；看到的還是舊版本：舊船/);
  dispatch.board.day = { status: 'cancelled' }; assert.deepEqual([/已取消，不能公布/.test(saved(fresh)[0]), saved(fresh)[1]], [true, undefined]);
}
{
  // 還沒儲存的座位：留在分頁裡，回來接上；別人改過同一艘時兩份都留著讓人選，不會默默丟掉或蓋掉。
  const store = new Map();
  const context = vm.createContext({ sessionStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) }, session: { account: { username: 'a' } }, dispatch: { data: {}, board: null }, document: { addEventListener() {}, querySelector: () => null }, window: { addEventListener() {} }, matchMedia: () => ({ matches: false }), confirm: () => true, d: String, can: () => true });
  const { boardStash, boardResume, boardDraft, boardConflicts, boardLeave } = vm.runInContext(browserI18n() + readFileSync(new URL('modules/dispatch/board.js', root), 'utf8') + readFileSync(new URL('modules/dispatch/board-view.js', root), 'utf8') + '\n({ boardStash, boardResume, boardDraft, boardConflicts, boardLeave });', context);
  const boat = (id, version, name) => ({ id, version, name: '船' + id, rows: 2, coach: '', helm: '', seats: name ? [{ side: 'L', row: 1, name, memberId: null, weight: 60, preference: 'L', other: false, notes: '' }] : [] });
  const open = boats => ({ practiceId: 'p', boats, dirty: new Set(), conflicts: [], notice: null });
  context.dispatch.board = { ...open([boat('1', 3, '我排的'), boat('2', 1, '沒改')]), dirty: new Set(['1']) };
  assert.equal(boardStash(), true);
  assert.deepEqual(plain(boardDraft('p')).map(item => item.id), ['1'], '只留有改動的船');
  let back = open([boat('1', 3), boat('2', 1, '沒改')]); boardResume(back);
  assert.deepEqual([back.boats[0].seats[0].name, [...back.dirty], back.conflicts.length, /還沒儲存的座位都還在/.test(back.notice.text)], ['我排的', ['1'], 0, true]);
  back = open([boat('1', 4, '別人排的'), boat('2', 1)]); boardResume(back); context.dispatch.board = back;
  assert.deepEqual([back.boats[0].seats[0].name, back.boats[0].version, back.conflicts.length], ['我排的', 3, 1], '沒選之前維持舊版本，直接儲存會被伺服器擋下');
  assert.match(boardConflicts(), /左 1：你的「我排的」，別人的「別人排的」[\s\S]*board-use-mine[\s\S]*board-use-latest/);
  back = open([boat('1', 9, '我排的')]); boardResume(back); assert.deepEqual([back.conflicts.length, back.dirty.size, back.boats[0].version], [0, 0, 9], '內容一樣就不用選');
  back = open([boat('2', 1)]); boardResume(back); assert.match(back.notice.text, /「船1」已經被刪除/);
  context.session.account.username = 'b'; assert.equal(boardDraft('p'), null, '換了帳號就看不到'); context.session.account.username = 'a';
  context.dispatch.board = { ...open([boat('1', 3, '我排的')]), dirty: new Set(['1']) }; boardStash(); assert.equal(boardLeave(), true); assert.equal(boardDraft('p'), null, '確定放棄後清掉');
}
assert.equal(board.boardMismatch('L1', 'R>L'), true);
assert.equal(board.boardPerson(board.boardRefresh(list, members.map(member => ({ ...member, weight: 80 })))[1], 'L1').weight, 80);
// ---- 集合與暖身：同船隊員看得到，改時間會通知，時間格式與先後要正確 ----
{
  const day = { date: '2027-01-30', venue: '合成碼頭', starts: '07:00', ends: '08:30' };
  await make('集合船', day, [seat('L', 1, 1)], { gatherAt: '06:40', warmupAt: '06:45', warmup: '阿教' });
  await publish(['集合船']); clearNotices();
  const seen = async () => { const [boat] = await mine('a1', '?from=2027-01-30&to=2027-01-30'); return [boat.gather_at, boat.warmup_at, boat.warmup]; };
  assert.deepEqual(await seen(), ['06:40', '06:45', '阿教']);
  const { id, version } = (await boats()).get('集合船');
  for (const wrong of [{ gatherAt: '6點' }, { gatherAt: '25:00' }, { gatherAt: '06:50', warmupAt: '06:45' }]) await post('boats', { items: [{ id, version, ...wrong }] }, 400);
  await post('boats', { items: [{ id, version, gatherAt: '06:30' }] });
  assert.equal((await boats()).get('集合船').changed, true, '改集合時間算未公布的修改');
  assert.deepEqual(await seen(), ['06:40', '06:45', '阿教'], '重新公布前隊員看到原本的時間');
  await publish(['集合船']);
  assert.deepEqual([await seen(), notices('a1').length], [['06:30', '06:45', '阿教'], 1]);
}
console.log('通過：隊員對應、重疊時段、跨船一致儲存、同船隔離、教練與舵手、公布與通知去重、練習取消、行事曆、出席契約、舊資料與 MCP 相容、排船板操作。');
