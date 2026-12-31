// 2.0 第七階段 7-2：活動、報名、賽事名單一致性、公告分類、財務與行事曆契約。全部使用合成資料與固定時鐘。每次讀取前進 1 毫秒。
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-03-01T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };

const root = new URL('../', import.meta.url);
// 另匯出內部契約函式供測試；正式產物不變。
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { activityRegistrationChanges, activityRegistrationState, memberActivityEvents };';
const { default: worker, activityRegistrationChanges, activityRegistrationState, memberActivityEvents } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) {
  // 0034 之前的公告：分類沿用，清單以外的也建立分類。
  if (name.startsWith('0034_')) for (const [id, category] of [['old', '聚餐活動'], ['odd', '舊分類']]) db.prepare("INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,viewer_scope) VALUES (?,?,'內容',?,'2026-01-01',0,1,'t','t','t0','t','public')").run(id, '既有公告' + id, category);
  db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
}
let beforeBatch = null;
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
const files = new Map();
const ATTACHMENTS = { put: async (key, value) => files.set(key, value), get: async key => files.has(key) ? { body: files.get(key) } : null, delete: async key => files.delete(key) };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const row = (query, ...args) => { const found = db.prepare(query).get(...args); return found && { ...found }; };
const all = (query, ...args) => db.prepare(query).all(...args).map(item => ({ ...item }));

// m1–m3 資料完整；m4 缺電話與照片；m5 停用；m6 未註冊。
const secret = { phone: '0900111222', national: 'A100000000', name: '合成真名' };
for (const n of [1, 2, 3, 4, 5, 6]) {
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',?,'',?)").run('m' + n, secret.name + n, '暱稱' + n, Number(n !== 5), n);
  db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,emergency_contact_name,emergency_contact_phone,created_at,updated_at) VALUES (?,?,'1990-01-01','聯絡人','0900',?,?)").run('m' + n, n === 4 ? null : secret.phone + n, 't', 't');
  if (n !== 4) { files.set('photo-' + n, new Uint8Array([1])); db.prepare("INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES (?,?,?,'p.png','image/png',1,'x','t','t')").run(uuid(900 + n), 'm' + n, 'photo-' + n); }
}
const people = { owner: ['super', null, []], one: ['member', 'm1', []], two: ['member', 'm2', []], three: ['member', 'm3', []], four: ['member', 'm4', []], paused: ['member', 'm5', []],
  activity: ['admin', null, ['activity']], race: ['admin', null, ['race']], officer: ['admin', null, []], plain: ['admin', null, []], notices: ['admin', null, ['administration']] };
const hash = passwordHashOf('synthetic-pass');
const accountId = name => uuid(Object.keys(people).indexOf(name) + 1);
for (const [name, [role, member, codes]] of Object.entries(people)) {
  db.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,?,?,1,?,0,?)').run(accountId(name), 'user-' + name, '', role, hash, member);
  for (const code of codes) db.prepare('INSERT INTO account_roles VALUES (?,?)').run(accountId(name), code);
}
const cookies = {};
async function call(actor, path, status, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  return { ...(response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : { text }), headers: response.headers };
}
const signIn = async () => { for (const name of Object.keys(people)) cookies[name] = (await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' })).headers.get('Set-Cookie').split(';')[0]; };
await signIn();
const admin = '/api/admin/activities';
const notes = name => all('SELECT type,title,body,target_url FROM notifications WHERE account_id=? ORDER BY id', accountId(name));
const mcp = async (name, args) => (await (await worker.fetch(new Request('https://test.invalid/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).json()).result;

// ---- 分類：自訂、改名、停用，不影響業務類型 ----
await call('race', admin + '/categories', 403, 'POST', { name: '聚會' });
let list = (await call('activity', admin + '/categories', 201, 'POST', { name: '賽事', sort_order: 5 })).categories;
const category = list[0];
await call('activity', admin + '/categories', 409, 'POST', { name: ' 賽事 ' });
await call('activity', admin + '/categories', 400, 'POST', { name: '' });
await call('activity', admin + '/categories/' + category.id, 409, 'PATCH', { name: '聚會', version: 9 });

// ---- 一般活動：草稿、權限、欄位檢查 ----
const basics = { kind: 'general', title: '春季聚餐', category_id: category.id, venue: '合成餐廳', description: '說明', start_date: '2027-03-20', start_time: '18:00', end_time: '21:00', registration_closes_at: '2027-03-10T23:59' };
for (const name of ['race', 'officer', 'plain', 'one']) await call(name, admin, 403, 'POST', basics);
for (const bad of [{ title: '' }, { kind: 'party' }, { start_date: '2027-02-30' }, { end_date: '2027-03-19' }, { end_time: '17:00' }, { start_date: '', start_time: '10:00' }, { registration_opens_at: '2027-03-11T00:00' }, { registration_closes_at: '2027-03-21T00:00' },
  { modification_closes_at: '2027-03-21T00:00' }, { category_id: uuid(1) }]) await call('activity', admin, 400, 'POST', { ...basics, ...bad });
let party = (await call('activity', admin, 201, 'POST', basics)).activity;
assert.deepEqual([party.kind, party.status, party.category, party.race_id], ['general', 'draft', '賽事', null], '分類叫「賽事」仍是一般活動');
const partyPath = admin + '/' + party.id;
assert.deepEqual((await call('one', '/api/activities', 200)).activities, [], '草稿不出現');
await call('one', '/api/activities/' + party.id, 404);
const reply = (name, status, id, next, version) => call(name, '/api/me/activities/' + id + '/registration', status, 'PUT', { status: next, version });
await reply('one', 404, party.id, 'joined', 0);
const edit = async (actor, id, change, status = 200) => { const { activity } = await call('owner', admin + '/' + id, 200); const local = iso => iso ? new RealDate(RealDate.parse(iso) + 8 * 3600000).toISOString().slice(0, 16) : '';
  return call(actor, admin + '/' + id, status, 'PATCH', { ...Object.fromEntries(['title', 'category_id', 'venue', 'description', 'start_date', 'start_time', 'end_date', 'end_time'].map(key => [key, activity[key]])),
    ...Object.fromEntries(['registration_opens_at', 'registration_closes_at', 'modification_closes_at'].map(key => [key, local(activity[key])])), version: activity.version, ...change }); };
await edit('activity', party.id, { kind: 'race' }, 400);
await edit('race', party.id, {}, 403);
const status = async (actor, id, next, code = 200, extra = {}) => call(actor, admin + '/' + id + '/status', code, 'POST', { status: next, version: row('SELECT version FROM activities WHERE id=?', id).version, ...extra });
await edit('activity', party.id, { registration_closes_at: '' });
await status('activity', party.id, 'published', 400);
await edit('activity', party.id, { registration_closes_at: '2027-03-10T23:59', modification_closes_at: '2027-03-15T12:00' });
await status('activity', party.id, 'cancelled', 409);
await status('activity', party.id, 'published');
assert.deepEqual(notes('one'), [{ type: 'activity.published', title: '新活動開放報名', body: '「春季聚餐」 3/20（六）18:00，合成餐廳。3/10（三）23:59 報名截止。', target_url: '/activities?id=' + party.id }]);
assert.deepEqual([notes('paused').length, notes('activity').length], [0, 0]);
await status('activity', party.id, 'published', 409);

// ---- 封面 ----
const image = (bytes = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1], type = 'image/png') => { const form = new FormData(); form.append('file', new File([new Uint8Array(bytes)], 'x.png', { type })); return form; };
await call('race', partyPath + '/cover', 403, 'POST', image());
await call('activity', partyPath + '/cover', 400, 'POST', image([1, 2, 3]));
await call('activity', partyPath + '/cover', 400, 'POST', image([0x25, 0x50, 0x44, 0x46, 0x2D], 'application/pdf'));
const covers = () => [...files.keys()].filter(key => key.startsWith('activity-covers/'));
let shown = (await call('activity', partyPath + '/cover', 200, 'POST', image())).activity;
assert.equal(covers().length, 1);
assert.equal(shown.cover_key, undefined, '不輸出儲存位置');
const first = shown.cover_url;
shown = (await call('activity', partyPath + '/cover', 200, 'POST', image())).activity;
assert.deepEqual([covers().length, shown.cover_url !== first], [1, true], '更換後刪除舊檔');
assert.equal((await call('one', shown.cover_url, 200)).headers.get('Content-Type'), 'image/png');
await call(null, shown.cover_url, 401);
beforeBatch = () => db.prepare('UPDATE activities SET version=version+1 WHERE id=?').run(party.id);
await call('activity', partyPath + '/cover', 409, 'POST', image());
assert.equal(covers().length, 1, '寫入失敗不留下孤兒檔');

// ---- 本人報名、取消、重新報名與異動紀錄 ----
const changesOf = (id, member) => all('SELECT registration_version v,previous_status p,next_status n,source,group_name g FROM activity_registration_changes WHERE activity_id=? AND member_id=? ORDER BY id', id, member);
let mine = (await reply('one', 200, party.id, 'joined', 0)).activity;
assert.deepEqual([mine.my_status, mine.my_version, mine.can_join, mine.can_decline, mine.state], ['joined', 1, false, true, 'open']);
await reply('one', 200, party.id, 'joined', 0); // 重送相同選擇
assert.equal(changesOf(party.id, 'm1').length, 1, '重送不產生新的異動');
await reply('one', 409, party.id, 'declined', 0);
await reply('one', 200, party.id, 'declined', 1);
await reply('one', 200, party.id, 'joined', 2);
assert.deepEqual(changesOf(party.id, 'm1'), [{ v: 1, p: null, n: 'joined', source: 'member', g: null }, { v: 2, p: 'joined', n: 'declined', source: 'member', g: null }, { v: 3, p: 'declined', n: 'joined', source: 'member', g: null }]);
await reply('two', 200, party.id, 'declined', 0);
await reply('paused', 403, party.id, 'joined', 0);
await reply('activity', 403, party.id, 'joined', 0); // 未連結主檔
await call('one', '/api/me/activities/' + party.id + '/registration', 400, 'PUT', { status: 'joined', version: 3, member_id: 'm2' });
assert.doesNotMatch(JSON.stringify([await call('two', '/api/activities', 200), await call('two', '/api/activities/' + party.id, 200)]), /暱稱|m1|joined_count|cover_key/, '看不到其他人的報名');
assert.equal((await call('two', '/api/activities', 200)).activities[0].my_status, 'declined');
beforeBatch = () => db.prepare('UPDATE activities SET version=version+1 WHERE id=?').run(party.id);
await reply('three', 409, party.id, 'joined', 0);
beforeBatch = () => db.exec("UPDATE dispatch_members SET active=0 WHERE id='m3'");
await reply('three', 409, party.id, 'joined', 0);
db.exec("UPDATE dispatch_members SET active=1 WHERE id='m3'");
assert.equal(changesOf(party.id, 'm3').length, 0);
// 報名截止後：未回覆者不能報名；已回覆者在修改期限內可改。
const advance = async local => { at(local); await signIn(); };
await advance('2027-03-12T10:00');
await reply('three', 409, party.id, 'joined', 0);
await reply('two', 200, party.id, 'joined', 1);
await reply('one', 200, party.id, 'declined', 3);
await reply('one', 200, party.id, 'joined', 4);
await advance('2027-03-15T12:00');
await reply('one', 409, party.id, 'declined', 5);
// 幹部登記不受期限限制，並通知本人。
const enrol = (actor, code, id, member, next, version) => call(actor, admin + '/' + id + '/registrations', code, 'PUT', { member_id: member, status: next, version });
const roster = (await enrol('activity', 200, party.id, 'm6', 'joined', 0)).members;
assert.deepEqual(roster.filter(member => member.status === 'joined').map(member => [member.member_id, member.registered, member.by_staff]), [['m1', true, false], ['m2', true, false], ['m6', false, true]]);
assert.doesNotMatch(JSON.stringify(roster), new RegExp([secret.name, secret.phone, 'national', 'photo', 'birthday'].join('|')));
await enrol('activity', 403, party.id, 'm5', 'joined', 0);
await enrol('activity', 409, party.id, 'm2', 'declined', 1);
await enrol('activity', 200, party.id, 'm2', 'declined', 2);
assert.deepEqual([notes('two').at(-1).type, changesOf(party.id, 'm2').at(-1).source], ['activity.registration_changed', 'staff']);
await enrol('race', 403, party.id, 'm3', 'joined', 0);
// 時間地點異動只通知已報名者；取消保留報名。
let sent = notes('two').length;
await edit('activity', party.id, { start_time: '19:00' });
await edit('activity', party.id, { description: '只改說明' });
assert.deepEqual([notes('one').at(-1).title, notes('one').filter(item => item.type === 'activity.changed').length, notes('two').length], ['活動時間或地點異動', 1, sent]);
await status('activity', party.id, 'cancelled');
assert.deepEqual([notes('one').at(-1).type, notes('two').length, row("SELECT count(*) n FROM activity_registrations WHERE status='joined'").n], ['activity.cancelled', sent, 2]);
await reply('one', 409, party.id, 'declined', 5);
await enrol('activity', 409, party.id, 'm3', 'joined', 0);
await edit('activity', party.id, {}, 409);
assert.ok(row('SELECT cancelled_at FROM activities WHERE id=?', party.id).cancelled_at);
await status('activity', party.id, 'published', 200, { notify: false });
assert.equal(row('SELECT cancelled_at FROM activities WHERE id=?', party.id).cancelled_at, null);
await call('activity', partyPath, 409, 'DELETE', { version: row('SELECT version FROM activities WHERE id=?', party.id).version });

// ---- 賽事：未連結的舊賽事不變 ----
const races = '/api/admin/races';
const oldRace = (await call('race', races, 201, 'POST', { name: '舊賽事', groups: ['公開組', '混合組'] })).id;
const entries = id => call('race', races + '/' + id + '/entries', 200);
const sync = (id, member_ids, known_ids, code = 200) => call('race', races + '/' + id + '/entries', code, 'POST', { member_ids, ...(known_ids ? { known_ids } : {}) });
await sync(oldRace, ['m1', 'm2', 'm4'], undefined, 400); // 資料不齊不能加入名單
completeRaceData(db, "id<>'m4'");
completeRaceData(db, "id='m4'");
await sync(oldRace, ['m1', 'm2', 'm4']);
db.exec("UPDATE member_profiles SET contact=NULL WHERE member_id='m4'; UPDATE member_race_attachments SET status='deleted' WHERE member_id='m4'"); // 舊名單上的缺件
await call('owner', races + '/' + oldRace + '/officers', 200, 'PUT', { account_ids: [accountId('officer')] });
const entryOf = async (id, member) => (await entries(id)).entries.find(entry => entry.member_id === member);
const group = async (id, member, name) => { const entry = await entryOf(id, member); return call('race', races + '/' + id + '/entries/' + entry.id, 200, 'PATCH', { group_name: name, version: entry.version }); };
await group(oldRace, 'm1', '公開組');
assert.equal(row('SELECT count(*) n FROM activity_registrations WHERE activity_id<>?', party.id).n, 0, '未連結賽事不產生報名紀錄');
assert.equal((await call('one', '/api/activities', 200)).activities.length, 1, '舊賽事不會自動上架');

// ---- 連結既有賽事：保留名單、組別、指派與照片 ----
await call('activity', admin, 403, 'POST', { kind: 'race', title: '春季賽', race_id: oldRace });
const beforeLink = all('SELECT id,member_id,group_name,version FROM race_entries WHERE race_id=? ORDER BY id', oldRace);
sent = row('SELECT count(*) n FROM notifications').n;
let regatta = (await call('race', admin, 201, 'POST', { kind: 'race', title: '春季邀請賽', race_id: oldRace, start_date: '2027-05-01', registration_closes_at: '2027-04-10T23:59' })).activity;
assert.deepEqual(all('SELECT id,member_id,group_name,version FROM race_entries WHERE race_id=? ORDER BY id', oldRace), beforeLink);
assert.deepEqual([regatta.race_id, regatta.status, row('SELECT name FROM race_events WHERE id=?', oldRace).name, row('SELECT count(*) n FROM notifications').n], [oldRace, 'draft', '春季邀請賽', sent], '不自動發布、不通知');
assert.deepEqual(changesOf(regatta.id, 'm1'), [{ v: 1, p: null, n: 'joined', source: 'link', g: null }]);
await call('race', admin, 409, 'POST', { kind: 'race', title: 'x', race_id: oldRace });
assert.throws(() => db.prepare('INSERT INTO race_events(id,name,activity_id,created_at,updated_at) VALUES (?,?,?,?,?)').run(uuid(500), 'x', regatta.id, 't', 't'), /UNIQUE/, '一個活動只能連一場賽事');
// 一般活動權限看不到、也不能操作賽事；單場賽務只看得到自己的場次。
assert.deepEqual((await call('activity', admin, 200)).activities.map(item => item.id), [party.id]);
assert.deepEqual((await call('officer', admin, 200)).activities.map(item => item.id), [regatta.id]);
for (const [method, path, body] of [['GET', ''], ['PATCH', '', {}], ['POST', '/status', { status: 'published' }], ['PUT', '/registrations', {}]]) await call('activity', admin + '/' + regatta.id + path, 403, method, body);
for (const path of [races + '/' + oldRace + '/entries', races + '/' + oldRace + '/export']) await call('activity', path, 403);
await status('officer', regatta.id, 'published');

// ---- 一致性：每個入口都讓報名狀態與名單相同 ----
const consistent = label => {
  const joined = all("SELECT member_id FROM activity_registrations WHERE activity_id=? AND status='joined' ORDER BY member_id", regatta.id);
  assert.deepEqual(all('SELECT member_id FROM race_entries WHERE race_id=? ORDER BY member_id', oldRace), joined, label);
  for (const { member_id, version, status: now } of all('SELECT member_id,version,status FROM activity_registrations WHERE activity_id=?', regatta.id)) {
    const history = changesOf(regatta.id, member_id);
    assert.deepEqual([history.length, history.at(-1).v, history.at(-1).n], [version, version, now], label + '：異動紀錄與版本連續');
  }
  return joined.map(item => item.member_id);
};
assert.deepEqual(consistent('連結後'), ['m1', 'm2', 'm4']);
// 本人：缺件不能報名，補齊後才行；不要求選組別。
let view = (await call('three', '/api/activities/' + regatta.id, 200)).activity;
assert.deepEqual({ ...view.race, ready: view.race.ready.map(item => item.label) }, { submitted: false, ready: ['姓名', '國籍', '生理性別', '身分證字號／居留證號碼', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日', '居住地址', '選手證照片', '身分證件正面', '身分證件反面'], missing: [] });
assert.doesNotMatch(JSON.stringify(view), new RegExp(secret.phone + '|' + secret.name + '|組別'));
await reply('four', 200, regatta.id, 'declined', 1);
assert.match((await reply('four', 400, regatta.id, 'joined', 2)).error, /補齊：聯絡電話、選手證照片、身分證件正面、身分證件反面。/);
assert.deepEqual(consistent('缺件未報名'), ['m1', 'm2']);
// 只缺照片也不能報名（2026/12/23 起）；補上後才成立。
db.exec("UPDATE member_profiles SET contact='0900' WHERE member_id='m4'");
assert.deepEqual((await call('four', '/api/activities/' + regatta.id, 200)).activity.race.missing, ['選手證照片', '身分證件正面', '身分證件反面']);
await reply('four', 400, regatta.id, 'joined', 2);
completeRaceData(db, "id='m4'");
await reply('four', 200, regatta.id, 'joined', 2);
assert.deepEqual(consistent('補齊後報名'), ['m1', 'm2', 'm4']);
await reply('four', 200, regatta.id, 'declined', 3);
await reply('three', 200, regatta.id, 'joined', 0);
assert.deepEqual(consistent('本人報名'), ['m1', 'm2', 'm3']);
assert.ok((await call('three', '/api/me/races', 200)).races.some(race => race.race_id === oldRace), '報名後出現在我的賽事');
// 取消：移出名單並記下原組別；主檔、共用照片與其他活動不受影響。
const profileBefore = row("SELECT * FROM member_profiles WHERE member_id='m1'");
await reply('one', 200, regatta.id, 'declined', 1);
assert.deepEqual(consistent('本人取消'), ['m2', 'm3']);
assert.equal(changesOf(regatta.id, 'm1').at(-1).g, '公開組');
assert.deepEqual([row("SELECT * FROM member_profiles WHERE member_id='m1'"), row("SELECT status FROM member_race_attachments WHERE member_id='m1'").status, files.has('photo-1'), row("SELECT status FROM activity_registrations WHERE activity_id=? AND member_id='m1'", party.id).status], [profileBefore, 'active', true, 'joined']);
await reply('one', 200, regatta.id, 'joined', 2);
const back = await entryOf(oldRace, 'm1');
assert.deepEqual([back.group_name, back.previous_group], [null, '公開組'], '重新報名不自動恢復組別，只附參考');
consistent('重新報名');
// 幹部批次：只套用這次改動；畫面開著時自行報名、取消的人不受影響。
await sync(oldRace, ['m1'], undefined, 409);
const seen = (await entries(oldRace)).entries.map(entry => entry.member_id);
await reply('two', 200, regatta.id, 'declined', 1); // 幹部畫面上仍勾選 m2
await enrol('officer', 200, regatta.id, 'm6', 'joined', 0); // 畫面上還沒有 m6
await sync(oldRace, [...seen.filter(id => id !== 'm3'), 'm4'], seen);
assert.deepEqual(consistent('批次勾選'), ['m1', 'm4', 'm6']);
assert.deepEqual([notes('four').at(-1).type, notes('three').at(-1).type], ['race.enrolled', 'activity.registration_changed']);
// 單筆加入、移除、MCP
await call('race', races + '/' + oldRace + '/entries', 201, 'POST', { member_id: 'm3' });
sent = notes('three').length;
await call('race', races + '/' + oldRace + '/entries', 200, 'POST', { member_id: 'm3' });
assert.equal(notes('three').length, sent, '重複加入不重複通知');
let entry = await entryOf(oldRace, 'm4');
await call('race', races + '/' + oldRace + '/entries/' + entry.id, 409, 'DELETE', { version: 9 });
await call('race', races + '/' + oldRace + '/entries/' + entry.id, 200, 'DELETE', { version: entry.version });
assert.deepEqual(consistent('單筆'), ['m1', 'm3', 'm6']);
assert.ok(!(await mcp('race_manage', { action: 'add_member', race_id: oldRace, member_id: 'm2' })).isError);
entry = await entryOf(oldRace, 'm6');
assert.ok(!(await mcp('race_manage', { action: 'remove_member', race_id: oldRace, entry_id: entry.id, version: entry.version })).isError);
assert.deepEqual(consistent('MCP'), ['m1', 'm2', 'm3']);
assert.equal(changesOf(regatta.id, 'm2').at(-1).source, 'mcp');
// 同時修改：任一人被別人改過就整批不寫入。
beforeBatch = () => db.prepare("UPDATE activity_registrations SET version=version+1 WHERE activity_id=? AND member_id='m2'").run(regatta.id);
await sync(oldRace, ['m1', 'm4'], ['m1', 'm2', 'm3'], 409);
db.prepare("UPDATE activity_registrations SET version=version-1 WHERE activity_id=? AND member_id='m2'").run(regatta.id);
assert.deepEqual(consistent('衝突整批還原'), ['m1', 'm2', 'm3']);
// 名稱兩邊同步
await edit('race', regatta.id, { title: '春季公開賽' });
assert.equal(row('SELECT name FROM race_events WHERE id=?', oldRace).name, '春季公開賽');
await call('race', races + '/' + oldRace, 200, 'PATCH', { name: '春季錦標賽', version: row('SELECT version FROM race_events WHERE id=?', oldRace).version });
assert.equal(row('SELECT title FROM activities WHERE id=?', regatta.id).title, '春季錦標賽');
// 取消活動：名單凍結保留，不再提醒補件；原有匯出仍可用。
db.exec("UPDATE member_profiles SET contact=NULL WHERE member_id='m2'");
assert.ok((await call('two', '/api/me/reminders', 200)).reminders.some(item => item.key === 'races'));
await status('race', regatta.id, 'cancelled');
assert.ok(!(await call('two', '/api/me/reminders', 200)).reminders.some(item => item.key === 'races'));
await sync(oldRace, [], ['m1', 'm2', 'm3'], 409);
await reply('one', 409, regatta.id, 'declined', 3);
assert.deepEqual(consistent('活動取消'), ['m1', 'm2', 'm3']);
assert.equal((await call('race', races + '/' + oldRace + '/export', 200)).text.trim().split('\r\n').length, 4);

// ---- 新賽事活動、測試賽事、連結時的競爭 ----
const fresh = (await call('race', admin, 201, 'POST', { kind: 'race', title: '全新賽事' })).activity;
assert.ok(row('SELECT 1 x FROM race_events WHERE id=? AND activity_id=?', fresh.race_id, fresh.id));
await call('race', admin + '/' + fresh.id, 200, 'DELETE', { version: fresh.version });
assert.equal(row('SELECT activity_id FROM race_events WHERE id=?', fresh.race_id).activity_id, null, '刪除草稿後賽事保留為未連結');
const demo = await call('owner', races + '/seed-demo', 201, 'POST', {});
const demoActivity = (await call('race', admin, 201, 'POST', { kind: 'race', title: '測試', race_id: demo.race_id })).activity;
await call('race', races + '/' + demo.race_id + '/entries/' + demo.entry_id, 200, 'DELETE', { version: 1 });
await call('owner', races + '/seed-demo', 201, 'POST', {});
assert.deepEqual(changesOf(demoActivity.id, 'demo-test-member').map(item => item.n), ['joined', 'declined', 'joined'], '測試賽事同樣經過報名服務');
beforeBatch = () => db.prepare('UPDATE race_events SET activity_id=? WHERE id=?').run(fresh.id, fresh.race_id);
db.prepare("INSERT INTO activities(id,kind,title,created_at,updated_at) VALUES (?,'race','x','t','t')").run(fresh.id);
await sync(fresh.race_id, ['m1'], undefined, 409);
assert.equal(row('SELECT count(*) n FROM race_entries WHERE race_id=?', fresh.race_id).n, 0, '儲存當下剛被連結時不寫入');

// ---- 財務與行事曆契約 ----
const stream = [];
for (let after = 0; ;) { const page = await activityRegistrationChanges(env.DB, { after, limit: 5 }); if (!page.length) break; stream.push(...page); after = page.at(-1).id; }
assert.equal(stream.length, row('SELECT count(*) n FROM activity_registration_changes').n, '分頁讀取不重複也不遺漏');
assert.ok(stream.every((item, index) => !index || item.id > stream[index - 1].id));
assert.deepEqual(Object.keys(stream[0]).sort(), ['activity_cancelled_at', 'activity_id', 'activity_kind', 'activity_status', 'activity_title', 'activity_version', 'changed_at', 'fee_amount', 'fee_option_name', 'id', 'member_id', 'next_status', 'previous_status', 'registration_version', 'source'].sort());
// 依異動重放得到的結果等於目前狀態。
for (const id of [party.id, regatta.id]) {
  const replay = new Map();
  for (const item of await activityRegistrationChanges(env.DB, { activityId: id, limit: 1000 })) replay.set(item.member_id, item.next_status);
  const state = await activityRegistrationState(env.DB, id);
  assert.deepEqual(Object.fromEntries(replay), Object.fromEntries(state.registrations.map(item => [item.member_id, item.status])));
}
assert.equal((await activityRegistrationState(env.DB, regatta.id)).activity.status, 'cancelled');
assert.equal(row('SELECT (SELECT count(*) FROM fee_items)+(SELECT count(*) FROM fee_entries) n').n, 0, '不建立任何繳費資料');
const events = await memberActivityEvents(env.DB, 'm1', '2027-03-01', '2027-05-31');
assert.deepEqual(events.map(event => [event.source, event.date, event.startsAt, event.allDay, event.status, event.title]), [['activity', '2027-03-20', '19:00', false, 'published', '春季聚餐'], ['race', '2027-05-01', null, true, 'cancelled', '春季錦標賽']]);
assert.deepEqual(await memberActivityEvents(env.DB, 'm4', '2027-01-01', '2027-12-31'), []);
assert.deepEqual(await memberActivityEvents(env.DB, 'm1', '2027-03-21', '2027-04-30'), []);

// ---- 隊員主檔與分類停用 ----
await call('owner', '/api/admin/dispatch/delete', 409, 'POST', { type: 'member', id: 'm6', version: 1 });
await call('activity', admin + '/categories/' + category.id, 200, 'PATCH', { name: '聯誼', active: false, version: 1 });
assert.equal((await call('one', '/api/activities/' + party.id, 200)).activity.category, '聯誼');
await edit('activity', party.id, { title: '春季聚餐二' }); // 沿用已停用的原分類
await call('activity', admin, 400, 'POST', { ...basics, start_date: '2027-06-20', registration_closes_at: '2027-06-10T00:00' });

// ---- 公告分類 ----
const categoriesPath = '/api/admin/notices/categories';
const names = async () => (await call('notices', '/api/admin/notices', 200)).categories.filter(item => item.active).map(item => item.name);
assert.deepEqual(await names(), ['練習通知', '隊務公告', '聚餐活動', '新生招募', '其他', '舊分類']);
await call('activity', categoriesPath, 403, 'POST', { name: 'x' });
const banquet = (await call('notices', categoriesPath, 200)).categories.find(item => item.name === '聚餐活動');
await call('notices', categoriesPath + '/' + banquet.id, 409, 'PATCH', { name: '其他', version: 1 });
await call('notices', categoriesPath + '/' + banquet.id, 409, 'PATCH', { name: '聚會', version: 5 });
assert.equal(row("SELECT category FROM notices WHERE id='old'").category, '聚餐活動', '改名失敗時公告不變');
await call('notices', categoriesPath + '/' + banquet.id, 200, 'PATCH', { name: '聚會', version: 1 });
assert.deepEqual(row("SELECT category,updated_at,viewer_scope FROM notices WHERE id='old'"), { category: '聚會', updated_at: 't0', viewer_scope: 'public' });
assert.equal((await call(null, '/api/notices', 200)).notices.find(item => item.id === 'old').category, '聚會');
const post = (fields, code = 201) => call('notices', '/api/admin/notices', code, 'POST', { title: '公告', body: '內容', publish_date: '2027-03-01', visible: true, pinned: false, ...fields });
assert.match((await post({ category: '聚餐活動' }, 400)).error, /聚會/);
const created = (await post({ category: '聚會' })).id;
await call('notices', categoriesPath + '/' + banquet.id, 200, 'PATCH', { active: false, version: 2 });
await post({ category: '聚會' }, 400);
await call('notices', '/api/admin/notices/' + created, 200, 'PATCH', { title: '沿用停用分類' });
beforeBatch = () => db.exec("UPDATE notice_categories SET name='改掉' WHERE name='其他'");
await post({ category: '其他' }, 409);
assert.ok((await mcp('content_manage', { kind: 'notice', action: 'create', fields: { title: 'MCP', body: 'x', category: '隊務公告', publish_date: '2027-03-01' } })).content);
assert.match(JSON.stringify(await mcp('content_manage', { kind: 'notice', action: 'create', fields: { title: 'MCP', body: 'x', category: '不存在', publish_date: '2027-03-01' } })), /練習通知/, 'MCP 分類不符時列出可用名稱');

// ---- 後台清單：同一排序處理一般活動、採買、未開放、期限及已取消 ----
{
  const now = '2027-03-01T02:00:00.000Z';
  const base = { kind: 'general', status: 'published', created_at: '2027-02-01T08:00:00.000Z', joined_count: 0 };
  const fixtures = [
    { id: 'later', registration_closes_at: '2027-03-10T00:00:00.000Z', start_date: '2027-03-20' },
    { id: 'draft-old', status: 'draft', created_at: '2027-02-01T08:00:00.000Z' },
    { id: 'history-old', registration_closes_at: '2027-02-10T00:00:00.000Z', start_date: '2027-02-20' },
    { id: 'cancelled-old', status: 'cancelled', cancelled_at: '2027-02-10T00:00:00.000Z' },
    { id: 'order', collect: 'order', registration_closes_at: '2027-03-04T00:00:00.000Z' },
    { id: 'draft-new', status: 'draft', created_at: '2027-02-28T08:00:00.000Z' },
    { id: 'modification-open', registration_closes_at: '2027-02-28T00:00:00.000Z', modification_closes_at: '2027-03-02T00:00:00.000Z', start_date: '2027-03-08' },
    { id: 'closed', registration_closes_at: now, start_date: '2027-03-05' },
    { id: 'cancelled-new', status: 'cancelled', cancelled_at: '2027-02-28T00:00:00.000Z', registration_closes_at: '2027-03-15T00:00:00.000Z' },
    { id: 'not-open', registration_opens_at: '2027-03-03T00:00:00.000Z', registration_closes_at: '2027-03-05T00:00:00.000Z' },
  ].map(item => ({ ...base, ...item, title: item.id }));
  const context = vm.createContext({ fixtures, now, esc: String, practiceVenueLabel: String });
  vm.runInContext(browserI18n() + '\nconst dateText = i18nDate, momentText = i18nMoment;\n' + readFileSync(new URL('modules/activities/admin.js', root), 'utf8'), context);
  const ids = vm.runInContext('JSON.stringify(Object.fromEntries(Object.entries(groupAdminActivities(fixtures, now)).map(([group, items]) => [group, items.map(item => item.id)])))', context);
  assert.deepEqual(JSON.parse(ids), { draft: ['draft-new', 'draft-old'], active: ['modification-open', 'order', 'not-open', 'later'], closed: ['closed', 'history-old'], cancelled: ['cancelled-new', 'cancelled-old'] });
  const html = vm.runInContext('renderAdminActivityGroups(fixtures, undefined, now)', context);
  assert.equal((html.match(/data-activity-group=/g) ?? []).length, 4);
  assert.match(html, /data-activity-group="active" open/, '初次只展開進行中');
  assert.equal((html.match(/<details[^>]*\sopen(?=[\s>])/g) ?? []).length, 1);
  assert.equal((html.match(/data-activity-item=/g) ?? []).length, fixtures.length);
  for (const item of fixtures) assert.ok(html.includes(`data-activity-item="${item.id}" ><summary>${item.title}</summary>`), '活動預設收合且標題只有名稱');
  assert.equal((html.match(/data-action="activity-open"/g) ?? []).length, fixtures.length, '所有可管理活動仍有原有管理入口');
  const expanded = vm.runInContext("renderAdminActivityGroups(fixtures, new Set(['active', 'draft']), now, new Set(['order']))", context);
  assert.match(expanded, /data-activity-group="draft" open/);
  assert.match(expanded, /data-activity-item="order" open/);
  assert.equal((expanded.match(/<details[^>]*\sopen(?=[\s>])/g) ?? []).length, 3, '返回清單時可還原分組與活動的展開狀態');
}

// ---- 頁面與稽核 ----
for (const path of ['/activities', '/activities?id=' + party.id, '/', '/dispatch']) assert.doesNotMatch((await call(null, path, 200)).text, /春季聚餐|春季錦標賽|暱稱\d/, path);
await call(null, '/api/activities', 401);
assert.doesNotMatch(JSON.stringify(all("SELECT * FROM audit_log WHERE action LIKE 'activity%'")), new RegExp(secret.name + '|' + secret.phone + '|activity-covers'));
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
console.log('通過：活動與分類、封面、本人報名與期限、異動紀錄、賽事連結與各入口一致性、權限隔離、財務與行事曆契約、公告分類。');
