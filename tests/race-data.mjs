// 2.0 第七階段 7-11.5：報名前資料檢查、證件附件、個別送件狀態、依本人選擇清除、競態、R2 刪除失敗與權限。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-01-04T10:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const bundle = readFileSync(new URL('dist/server/index.js', root), 'utf8');
const load = async source => (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const worker = await load(bundle);
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) {
  // 0038 之前已有的隊員、照片與名單，升級後不變。
  if (name.startsWith('0038_')) db.exec(`INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('old','舊隊員','舊',60,'L',0,'',99);
    INSERT INTO member_profiles(member_id,contact,birthday,national_id,created_at,updated_at) VALUES ('old','0900','1980-01-01','A100000000','t','t');
    INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('${uuid(900)}','old','old-key','舊照片.png','image/png',1,'x','t','t');
    INSERT INTO race_events(id,name,created_at,updated_at) VALUES ('${uuid(901)}','舊賽事','t','t');
    INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES ('${uuid(902)}','${uuid(901)}','old','t','t');`);
  db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
}
const row = (query, ...args) => { const found = db.prepare(query).get(...args); return found && { ...found }; };
const all = (query, ...args) => db.prepare(query).all(...args).map(item => ({ ...item }));
assert.deepEqual(row("SELECT p.contact,p.national_id,p.nationality,p.sex,p.address,p.race_data_retention,a.kind,a.status,e.processing_status FROM member_profiles p JOIN member_race_attachments a ON a.member_id=p.member_id JOIN race_entries e ON e.member_id=p.member_id WHERE p.member_id='old'"),
  { contact: '0900', national_id: 'A100000000', nationality: null, sex: null, address: null, race_data_retention: null, kind: 'athlete', status: 'active', processing_status: 'pending' }, '升級不改既有資料');

let beforeBatch = null; // 在下一個交易前插入「別人剛好做了什麼」
let batches = 0;
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(item => ({ ...item })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => {
  batches += 1;
  if (beforeBatch) { const action = beforeBatch; beforeBatch = null; action(); }
  db.exec('BEGIN');
  try { const result = statements.map(item => item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const files = new Map([['old-key', 1]]);
let storageDown = false;
const ATTACHMENTS = { put: async (key, value) => { files.set(key, value); }, get: async key => files.has(key) ? { body: files.get(key) } : null,
  delete: async keys => { if (storageDown) throw new Error('synthetic outage'); for (const key of [keys].flat()) files.delete(key); } };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };

const secret = { name: '合成真名', phone: '0900111222', national: 'A200000000', address: '合成市測試路 1 號', emergency: '合成聯絡人' };
for (let n = 1; n <= 5; n++) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,line_contact_id,instagram_account,serial_no) VALUES (?,'',?,60,'L',1,'',?,?,?)").run('m' + n, '隊員' + n, 'line-' + n, 'ig-' + n, n);
const people = { owner: ['super', null], one: ['member', 'm1'], two: ['member', 'm2'], three: ['member', 'm3'], four: ['member', 'm4'], race: ['admin', null, 'race'], officer: ['admin', null], activity: ['admin', null, 'activity'],
  finance: ['admin', null, 'finance'], members: ['admin', null, 'member_management'], coach: ['admin', null, 'training', 'dispatch'] };
const hash = passwordHashOf('synthetic-pass');
const accountId = name => uuid(Object.keys(people).indexOf(name) + 1);
for (const [name, [role, member, ...codes]] of Object.entries(people)) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(accountId(name), 'user-' + name, role, hash, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(accountId(name), 'U-' + name);
  for (const code of codes) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(accountId(name), code);
}
const cookies = {};
async function call(actor, path, status = 200, body, method = body === undefined ? 'GET' : 'POST', { app = worker, language } = {}) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin', Origin: 'https://test.invalid' });
  headers.set('Cookie', [cookies[actor], language && 'rp_lang=' + language].filter(Boolean).join('; '));
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers.set('Content-Type', 'application/json');
  const response = await app.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 400)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies['#'] = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
const login = async name => { await call(null, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies['#']; };
for (const name of Object.keys(people)) await login(name);
db.exec('UPDATE sessions SET expires_at=9999999999999');
const cron = () => worker.scheduled({}, env, { waitUntil: () => {} });
const me = async name => (await call(name, '/api/me')).member;
const patch = async (name, body, status = 200, options) => { const { member_version, profile_version } = await me(name); return call(name, '/api/me', status, { member_version, profile_version, ...body }, 'PATCH', options); };
const image = () => { const form = new FormData(); form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1])], secret.name + '.png', { type: 'image/png' })); return form; };
const upload = (name, kind, status = 201) => call(name, '/api/me/photo' + (kind ? '?kind=' + kind : ''), status, image());
const retain = async (name, retention, status = 200) => call(name, '/api/me/race-data', status, { retention, profile_version: (await me(name)).profile_version }, 'PUT');
const clear = async (name, scope, status = 200) => call(name, '/api/me/race-data/clear', status, { scope, profile_version: (await me(name)).profile_version });
const active = member => all("SELECT kind FROM member_race_attachments WHERE member_id=? AND status='active' ORDER BY kind", member).map(item => item.kind);
const raceFields = member => Object.values(row('SELECT m.name,p.nationality,p.sex,p.birthday,p.national_id,p.address FROM dispatch_members m JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?', member));

// ---- 右上角的本人照片：可選選手證照片；照片刪除、清除、換成 PDF 後立即改用 LINE 照片或第一個字 ----
{
  const line = 'https://profile.line-scdn.net/abc';
  const shown = async (name = 'two') => (await call(name, '/api/notifications/count')).picture ?? null;
  const view = (name = 'two') => call(name, '/api/me/avatar');
  const choose = (choice, status = 200, name = 'two') => call(name, '/api/me/avatar', status, { choice }, 'PUT');
  const linePicture = value => db.prepare("UPDATE account_line_logins SET line_picture=? WHERE line_sub='U-two'").run(value);
  assert.deepEqual(await view(), { choice: 'line', line: false, race: false, picture: null }, 'LINE 沒放照片：第一個字');
  await call(null, '/api/me/avatar', 401);
  for (const bad of ['x', null, 1]) await choose(bad, 400);
  await choose('race', 409); // 沒有照片不能選
  for (const bad of ['/brand/dragon-boat-icon.svg', 'https://evil.invalid/a.png', 'http://profile.line-scdn.net/a']) { linePicture(bad); assert.equal(await shown(), null, bad); }
  linePicture(line); assert.equal(await shown(), line, '預設顯示 LINE 照片');
  await upload('two', 'id_front'); assert.equal((await view()).race, false, '證件照不能拿來顯示');
  await upload('two'); const photo = (await me('two')).photo.id;
  assert.equal(await shown(), line, '上傳選手證照片不會自己換');
  assert.deepEqual(await choose('race'), { choice: 'race', line: true, race: true, picture: '/api/me/photo/' + photo + '?inline=1' });
  await call('one', '/api/me/photo/' + photo + '?inline=1', 404); // 別人打不開
  assert.equal(await shown('one'), null, '只影響本人');
  await call('two', '/api/me/photo/' + photo, 200, undefined, 'DELETE');
  assert.deepEqual(await view(), { choice: 'race', line: true, race: false, picture: line }, '自己刪除：改用 LINE 照片，保留選擇');
  await upload('two'); assert.match(await shown(), /^\/api\/me\/photo\//, '重新上傳就恢復');
  await clear('two', 'files'); assert.equal(await shown(), line, '全部清除檔案後');
  linePicture(null); assert.equal(await shown(), null, '兩種都沒有：第一個字');
  await upload('two'); db.exec("UPDATE member_race_attachments SET content_type='application/pdf' WHERE member_id='m2' AND kind='athlete' AND status='active'");
  assert.equal(await shown(), null, 'PDF 不能當照片');
  linePicture(line); assert.deepEqual(await choose('initial'), { choice: 'initial', line: true, race: false, picture: null }, '關閉照片');
  assert.equal(await shown(), null);
  await choose('line'); await clear('two', 'files'); await cron(); linePicture(null);
  files.clear(); db.exec("DELETE FROM race_file_deletions WHERE member_id='m2'; DELETE FROM member_race_attachments WHERE member_id='m2'; DELETE FROM login_limits");
  files.set('old-key', 1);
}

// ---- 本人資料：新欄位、驗證與附件種類 ----
for (const bad of [{ nationality: 'ZZ' }, { nationality: '日本' }, { sex: 'other' }, { address: 'x'.repeat(301) }, { contact: ' ' }, { race_data_retention: 'all' }, { race_data_clear_due_at: 't' }]) await patch('one', { nickname: '不應寫入', ...bad }, 400);
assert.equal((await me('one')).nickname, '隊員1');
const identity = { name: secret.name, nationality: 'JP', sex: 'male', birthday: '1990-02-03', national_id: secret.national, address: secret.address };
await patch('one', { ...identity, contact: secret.phone, emergency_contact_name: secret.emergency, emergency_contact_phone: '0911' });
await upload('one', 'passport', 400);
for (const kind of [null, 'id_front', 'id_back']) await upload('one', kind);
let mine = await me('one');
assert.deepEqual([active('m1'), mine.photo && mine.id_front && mine.id_back && true, files.size], [['athlete', 'id_back', 'id_front'], true, 4]);
const oldFront = mine.id_front.id;
await upload('one', 'id_front');
mine = await me('one');
assert.deepEqual([active('m1').length, files.size, mine.id_front.id === oldFront], [3, 4, false], '同種類取代、不同種類並存');
await call('one', '/api/me/photo/' + oldFront, 404);
await call('two', '/api/me/photo/' + mine.id_front.id, 404);

// ---- 賽事：缺件時任何入口都不能成立，也不產生應收 ----
const admin = '/api/admin/activities';
const race = async (title, priced = false) => {
  let { activity } = await call('race', admin, 201, { kind: 'race', title, start_date: '2027-05-01', registration_closes_at: '2027-04-10T23:59' });
  if (priced) ({ activity } = await call('race', admin + '/' + activity.id + '/fees', 200, { mode: 'priced', version: 0, options: [{ name: '報名費', amount: 500 }] }, 'PUT'));
  return (await call('race', admin + '/' + activity.id + '/status', 200, { status: 'published', version: activity.version, notify: false })).activity;
};
const spring = await race('春季賽', true);
const summer = await race('夏季賽');
const loose = (await call('race', '/api/admin/races', 201, { name: '未連結賽事' })).id;
await call('owner', '/api/admin/races/' + spring.race_id + '/officers', 200, { account_ids: [accountId('officer')] }, 'PUT');
const reply = async (name, activity, status, code = 200, options) => {
  const { activity: view } = await call(name, '/api/activities/' + activity.id);
  const option = status === 'joined' && view.fee?.options?.[0];
  return call(name, '/api/me/activities/' + activity.id + '/registration', code, { status, version: view.my_version, ...(option ? { fee_option_id: option.id, fee_amount: option.amount } : {}) }, 'PUT', options);
};
const owed = member => row('SELECT count(*) n FROM fee_entries WHERE member_id=?', member).n;
const enrolled = member => all('SELECT r.name FROM race_entries e JOIN race_events r ON r.id=e.race_id WHERE e.member_id=? ORDER BY r.name', member).map(item => item.name);
const mcp = async (name, args) => (await (await worker.fetch(new Request('https://test.invalid/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).json()).result;
const refused = await reply('two', spring, 'joined', 400);
assert.equal(refused.error, '報名賽事前請先補齊：姓名、國籍、生理性別、身分證字號／居留證號碼、聯絡電話、緊急聯絡人、緊急聯絡人電話、生日、居住地址、選手證照片、身分證件正面、身分證件反面。', '參賽前個人資料要全部填完');
await call('race', '/api/admin/races/' + spring.race_id + '/entries', 400, { member_id: 'm2' });
await call('race', '/api/admin/races/' + spring.race_id + '/entries', 400, { member_ids: ['m1', 'm2'], known_ids: [] });
await call('race', admin + '/' + spring.id + '/registrations', 400, { member_id: 'm2', status: 'joined', version: 0 }, 'PUT');
await call('race', '/api/admin/races/' + loose + '/entries', 400, { member_ids: ['m1', 'm2'] });
assert.ok((await mcp('race_manage', { action: 'add_member', race_id: spring.race_id, member_id: 'm2' })).isError);
assert.deepEqual([enrolled('m1'), enrolled('m2'), owed('m1'), owed('m2')], [[], [], 0, 0], '整批都不成立，也沒有應收');
const english = await reply('two', spring, 'joined', 400, { language: 'en' });
assert.match(english.message, /Nationality/);
// 檢查通過後、寫入前資料剛好被清空：交易內再確認一次，不成立。
beforeBatch = () => db.exec("UPDATE member_profiles SET sex=NULL WHERE member_id='m1'");
await reply('one', spring, 'joined', 409);
beforeBatch = () => db.exec("UPDATE member_profiles SET sex=NULL WHERE member_id='m1'");
db.exec("UPDATE member_profiles SET sex='male' WHERE member_id='m1'");
await call('race', '/api/admin/races/' + loose + '/entries', 409, { member_id: 'm1' });
assert.deepEqual([enrolled('m1'), owed('m1')], [[], 0]);
db.exec("UPDATE member_profiles SET sex='male' WHERE member_id='m1'");
await reply('one', spring, 'joined');
assert.deepEqual([enrolled('m1'), owed('m1')], [['春季賽'], 1], '補齊後報名成立並產生一筆應收');
await reply('one', summer, 'joined');

// ---- 待送件期間：可更正、可換檔，不能清空 ----
await retain('one', 'nope', 400);
await retain('one', 'all');
assert.match((await patch('one', { nationality: '' }, 409)).error, /春季賽、夏季賽/);
for (const key of ['sex', 'birthday', 'emergency_contact_name']) await patch('one', { [key]: '' }, 409);
assert.match((await patch('one', { name: ' ' }, 400)).error, /證件姓名不能清空/);
await patch('one', { nationality: 'TW', birthday: '1990-02-04' });
await patch('one', { address: '' }, 409);
await call('one', '/api/me/photo/' + mine.photo.id, 409, undefined, 'DELETE');
await upload('one', 'athlete');
await call('one', '/api/me/photo/' + (await me('one')).id_back.id, 200, undefined, 'DELETE'); // 證件照片隨時可刪，刪了列為缺件
assert.deepEqual((await call('one', '/api/activities/' + spring.id)).activity.race.missing, ['身分證件反面']);
await upload('one', 'id_back');
for (const scope of ['files', 'all']) assert.match((await clear('one', scope, 409)).error, /春季賽、夏季賽/);
await clear('one', 'nope', 400);
const profilePut = async (body, status) => { const found = (await call('race', '/api/admin/member-profiles')).members.find(item => item.member_id === 'm1');
  return call('race', '/api/admin/member-profiles/m1', status, { contact: secret.phone, emergency_contact_name: secret.emergency, emergency_contact_phone: '0911', birthday: '1990-02-04', version: found.version, member_version: found.member_version, ...body }, 'PUT'); };
await profilePut({ birthday: '' }, 409);
await profilePut({ sex: '' }, 409);
assert.match((await profilePut({ name: '' }, 400)).error, /證件姓名不能清空/);
await profilePut({ notes: '合成賽務備註' }, 200);
assert.deepEqual(raceFields('m1'), [secret.name, 'TW', 'male', '1990-02-04', secret.national, secret.address], '未送出的欄位不變更');
// 檢查通過後剛好報名：交易內擋下。
completeRaceData(db, "id='m3'");
await retain('three', 'files');
beforeBatch = () => db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m3','t','t')").run(uuid(800), loose);
await patch('three', { sex: '' }, 409);
assert.equal(raceFields('m3')[2], 'female');
db.prepare('DELETE FROM race_entries WHERE id=?').run(uuid(800));
beforeBatch = () => db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m3','t','t')").run(uuid(800), loose);
await clear('three', 'all', 409);
assert.deepEqual([active('m3'), raceFields('m3')[0], row("SELECT race_data_clear_due_at d FROM member_profiles WHERE member_id='m3'").d], [['athlete', 'id_back', 'id_front'], '合成姓名', null], '清除同時報名：資料不會消失');
db.prepare('DELETE FROM race_entries WHERE id=?').run(uuid(800));

// ---- 權限：單場賽務只看得到該場需要的資料 ----
await call('race', '/api/admin/races/' + spring.race_id + '/entries/' + row('SELECT id FROM race_entries WHERE race_id=?', spring.race_id).id, 200, { group_name: '公開組', version: 1 }, 'PATCH');
const listOf = async (actor, id = spring.race_id) => (await call(actor, '/api/admin/races/' + id + '/entries')).entries;
const kinds = entry => entry.attachments.map(item => item.kind).sort();
let [entry] = await listOf('race');
assert.deepEqual([kinds(entry), entry.fields.find(field => field.field_id === 'address').value, entry.clears_data], [['athlete', 'id_back', 'id_front'], '•••••', false], '還有另一場待送件，這場送件不會清除');
const [limited] = await listOf('officer');
assert.deepEqual([kinds(limited), limited.fields.find(field => field.field_id === 'address').value], [['athlete', 'id_back', 'id_front'], '•••••'], '單場賽務看得到該場需要的證件，名單上地址遮罩');
for (const list of [entry, limited]) assert.doesNotMatch(JSON.stringify(list), new RegExp(secret.address + '|' + secret.national));
const front = (await me('one')).id_front.id;
await call('officer', '/api/admin/races/' + spring.race_id + '/attachments/' + front);
await call('officer', '/api/admin/races/' + summer.race_id + '/attachments/' + front, 403);
assert.ok((await call('officer', '/api/admin/races/' + spring.race_id + '/entries/' + entry.id + '/attachments')).attachments.some(item => item.id === front));
await call('race', '/api/admin/races/' + spring.race_id + '/attachments/' + front);
for (const path of ['', '/attachments/' + front]) await call('one', '/api/admin/member-profiles/m1' + path, 403);
// 全體幹部可在隊員清單查看，但不能修改或刪除。
for (const actor of ['activity', 'finance', 'members', 'coach', 'officer']) {
  assert.equal((await call(actor, '/api/admin/member-profiles/m1')).address, secret.address);
  await call(actor, '/api/admin/member-profiles/m1/attachments/' + front);
  await call(actor, '/api/admin/member-profiles/m1/attachments/' + front, 403, undefined, 'DELETE');
}
for (const actor of ['members', 'coach']) assert.doesNotMatch(JSON.stringify(await call(actor, '/api/admin/member-profiles')), /nationality|"sex"|address|birthday|national_id/);
const memberList = JSON.stringify(await call('race', '/api/admin/member-profiles'));
assert.ok(memberList.includes('"has_address":true') && !memberList.includes(secret.address), '清單只回報地址有無');
assert.deepEqual([(await call('race', '/api/admin/races/' + spring.race_id + '/export')).includes(secret.address), (await call('officer', '/api/admin/races/' + spring.race_id + '/export')).includes(secret.address)], [true, true]);
assert.match(await call('race', '/api/admin/races/' + spring.race_id + '/export'), /"台灣","男"/);
for (const [name, args] of [['race_query', { section: 'entries', race_id: spring.race_id }], ['site_query', { section: 'members' }], ['site_export', { action: 'download' }]]) {
  assert.doesNotMatch(JSON.stringify(await mcp(name, args)), new RegExp([secret.address, secret.national, secret.phone, secret.name + '\\.png', 'nationality\\\\*":'].join('|')), name);
}

// ---- 送件：個別、批次、版本與權限 ----
const submitPath = id => '/api/admin/races/' + id + '/submissions';
const submit = async (actor, activity, members, submitted = true, status = 200) => {
  const list = all('SELECT id,version FROM race_entries WHERE race_id=? AND member_id IN (SELECT value FROM json_each(?))', activity.race_id, JSON.stringify(members));
  return call(actor, submitPath(activity.race_id), status, { submitted, entries: list }, 'PUT');
};
for (const actor of ['one', 'activity', 'finance', 'coach', 'members']) await submit(actor, spring, ['m1'], true, 403);
await submit('officer', summer, ['m1'], true, 403);
for (const bad of [{}, { submitted: 1, entries: [{ id: entry.id, version: 2 }] }, { submitted: true, entries: [] }, { submitted: true, entries: [{ id: entry.id }] }]) await call('race', submitPath(spring.race_id), 400, bad, 'PUT');
await call('race', submitPath(spring.race_id), 409, { submitted: true, entries: [{ id: entry.id, version: 9 }] }, 'PUT');
await call('race', submitPath(spring.race_id), 409, { submitted: true, entries: [{ id: entry.id, version: entry.version }, { id: uuid(999), version: 1 }] }, 'PUT');
await submit('race', spring, ['m1'], false, 409);
await call('race', '/api/admin/races/' + spring.race_id + '/export'); // 下載名單不等於送件
assert.equal((await listOf('race'))[0].submitted, false);
const history = () => JSON.stringify([all("SELECT * FROM fee_entries WHERE member_id='m1'"), all("SELECT activity_id,status FROM activity_registrations WHERE member_id='m1'"), enrolled('m1'), row("SELECT id,serial_no,nickname,weight,preference,line_contact_id,instagram_account FROM dispatch_members WHERE id='m1'"),
  row("SELECT contact,emergency_contact_name,emergency_contact_phone,notes FROM member_profiles WHERE member_id='m1'"), row("SELECT * FROM account_line_logins WHERE account_id=?", accountId('one'))]);
const before = history();

// 第一場送件、第二場未送：保留。
assert.deepEqual(await submit('officer', spring, ['m1']), { ok: true, changed: 1, clearing: 0 });
assert.deepEqual([active('m1').length, raceFields('m1')[0]], [3, secret.name], '還有賽事待送件，資料保留');
assert.deepEqual((await me('one')).race_data.pending.map(item => item.name), ['夏季賽']);
await patch('one', { nationality: '' }, 409);
let own = (await call('one', '/api/me/races')).races;
assert.deepEqual(own.map(item => [item.race_name, item.submitted]).sort(), [['夏季賽', false], ['春季賽', true]]);
// 改回未送件再送一次。
await submit('race', spring, ['m1'], false);
await submit('race', spring, ['m1']);
// 最後一場送件：依選擇清除全部；物件刪除失敗時照實回報並可重試。
storageDown = true;
assert.equal((await listOf('race', summer.race_id))[0].clears_data, true, '確認前提醒賽務會清除');
assert.equal((await submit('race', summer, ['m1'])).clearing, 1);
assert.deepEqual([raceFields('m1'), active('m1')], [[secret.name, null, null, null, null, null], []], '證件姓名要對帳，不清除');
await patch('one', { name: '' }, 400); // 沒有待送件賽事時一樣不能清空
await profilePut({ name: '' }, 400);
assert.equal(history(), before, '帳號、聯絡資料、緊急聯絡人、報名、繳費與備註都不變');
mine = await me('one');
assert.ok(mine.race_data.files_left >= 3 && mine.race_data.cleared_at, '物件還沒刪掉時不宣稱完成');
assert.deepEqual([mine.photo, mine.id_front, mine.id_back], [null, null, null]);
await call('one', '/api/me/photo/' + front, 404);
await call('race', '/api/admin/races/' + spring.race_id + '/attachments/' + front, 404);
const stuck = files.size;
await cron();
assert.equal(files.size, stuck, '仍然失敗就保留紀錄');
assert.ok(row('SELECT min(attempts) n FROM race_file_deletions').n >= 1);
storageDown = false;
await cron();
assert.deepEqual([[...files.keys()].filter(key => key !== 'old-key' && !key.includes('synthetic')), row('SELECT count(*) n FROM race_file_deletions').n, (await me('one')).race_data.files_left], [[], 0, 0], '排程重試後真的刪除');
assert.doesNotMatch(JSON.stringify(all('SELECT * FROM member_race_attachments WHERE member_id=?', 'm1')), new RegExp(secret.name), '檔名也一併移除');
own = (await call('one', '/api/me/races')).races;
assert.ok(own.every(item => item.submitted && !item.missing.length), '已送件的不再催補資料');
assert.deepEqual([(await call('one', '/api/activities/' + spring.id)).activity.race.submitted, (await call('one', '/api/activities/' + spring.id)).activity.race.missing], [true, []]);
assert.ok(!(await call('one', '/api/me/home')).reminders.some(item => item.key === 'races'));

// ---- 清除後：可登入、可用一般功能；再報名要重新補齊 ----
await login('one');
db.exec('UPDATE sessions SET expires_at=9999999999999');
for (const path of ['/api/me', '/api/me/home', '/api/me/training', '/api/me/boats', '/api/me/calendar?from=2027-01-01&to=2027-03-01', '/api/fees']) await call('one', path);
await patch('one', { weight: '61' });
const autumn = await race('秋季賽');
assert.match((await reply('one', autumn, 'joined', 400)).error, /補齊：國籍、生理性別、身分證字號／居留證號碼、生日、居住地址、選手證照片、身分證件正面、身分證件反面。/, '聯絡資料仍在');
await patch('one', { ...identity });
for (const kind of ['athlete', 'id_front', 'id_back']) await upload('one', kind);
await reply('one', autumn, 'joined');
await patch('one', { sex: '' }, 409);
await cron();
assert.equal(raceFields('m1')[0], secret.name, '重新報名後不會被之前的選擇清掉');
// 取消報名：沒有其他待送件賽事，依選擇清除；送件紀錄與歷史保留。
await reply('one', autumn, 'declined');
assert.deepEqual([raceFields('m1').slice(0, 2), active('m1'), enrolled('m1')], [[secret.name, null], [], ['夏季賽', '春季賽']]);

// ---- 只清除附件、持續保留、未選擇 ----
completeRaceData(db, "id IN ('m2','m4')");
await upload('three', 'id_front');
await retain('two', 'keep');
for (const name of ['two', 'three', 'four']) await reply(name, autumn, 'joined');
assert.equal((await submit('race', autumn, ['m2', 'm3', 'm4'])).clearing, 1, '批次送件，只有選擇清除的人會清除');
assert.deepEqual([active('m2'), active('m3'), active('m4')], [['athlete', 'id_back', 'id_front'], [], ['athlete', 'id_back', 'id_front']], '選擇保留或還沒選擇的都保留');
assert.deepEqual(raceFields('m3').slice(0, 4), ['合成姓名', 'TW', 'female', '1990-01-01'], '只清附件，文字資料保留');
// 選擇清除但沒有待送件賽事時不會立即清除，等下一次送件或取消，或本人按立即清除。
await retain('four', 'all');
await cron();
assert.deepEqual(active('m4'), ['athlete', 'id_back', 'id_front']);
// 沒報名過、只回覆不參加，不算取消，不會清除。
await reply('four', await race('不參加的比賽'), 'declined');
assert.deepEqual(active('m4'), ['athlete', 'id_back', 'id_front']);
// 清除作業在執行前中斷：排程接手。中途又報名則取消這次清除。
db.exec("UPDATE member_profiles SET race_data_clear_scope='all',race_data_clear_due_at='t' WHERE member_id IN ('m2','m4')");
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m2','t','t')").run(uuid(801), loose);
assert.equal((await me('four')).race_data.clearing, true);
await cron();
assert.deepEqual([raceFields('m2')[1] !== null, active('m2'), raceFields('m4').slice(0, 2), active('m4')], [true, ['athlete', 'id_back', 'id_front'], ['合成姓名', null], []]);
assert.equal(row('SELECT count(*) n FROM member_profiles WHERE race_data_clear_due_at IS NOT NULL').n, 0);
// 手動清除：沒有待送件即可執行；版本不符不執行。
await call('three', '/api/me/race-data/clear', 409, { scope: 'all', profile_version: 1 });
const cleared = await clear('three', 'all');
assert.deepEqual([cleared.member.name, cleared.member.nationality, cleared.member.contact, cleared.member.race_data.files_left], ['合成姓名', null, '0900000000', 0]);
// 整場取消：依選擇清除；未連結賽事移出名單也一樣。
completeRaceData(db, "id='m4'");
const winter = await race('冬季賽');
await reply('four', winter, 'joined');
await call('race', admin + '/' + winter.id + '/status', 200, { status: 'cancelled', version: row('SELECT version FROM activities WHERE id=?', winter.id).version, notify: false });
assert.deepEqual([raceFields('m4')[1], enrolled('m4')], [null, ['冬季賽', '秋季賽']]);
await submit('race', winter, ['m4'], true, 409);
completeRaceData(db, "id='m4'");
await call('race', '/api/admin/races/' + loose + '/entries', 201, { member_id: 'm4' });
const looseEntry = row("SELECT id,version FROM race_entries WHERE member_id='m4' AND race_id=?", loose);
await call('race', '/api/admin/races/' + loose + '/entries/' + looseEntry.id, 200, { version: looseEntry.version }, 'DELETE');
assert.deepEqual(raceFields('m4').slice(0, 2), ['合成姓名', null]);
await call('three', '/api/me/race-data', 405);
await call(null, '/api/me/race-data', 401, { retention: 'all' }, 'PUT');

// ---- 稽核：只有操作、種類與識別 ----
const audits = JSON.stringify(all('SELECT * FROM audit_log'));
for (const action of ['race.submitted', 'race.submission_cleared', 'member_race_data.purged', 'member_race_data.clear_requested', 'member_race_data.retention_updated']) assert.ok(audits.includes(action), action);
for (const value of [secret.name, secret.national, secret.address, secret.phone, '1990-02-04', 'race-attachments/']) assert.ok(!audits.includes(value), value);
assert.deepEqual([raceFields('old')[0], active('old'), files.has('old-key')], ['舊隊員', ['athlete'], true], '沒有選擇的既有隊員完全不受影響');
assert.deepEqual(all('PRAGMA foreign_key_check'), []);

// ---- 證號、地址與證件是參賽必填；同一份設定改成 false 就只剩選填 ----
const optional = await load(bundle.replace('const raceCollects = { national_id: true, address: true, id_front: true, id_back: true };', 'const raceCollects = { national_id: false, address: false, id_front: false, id_back: false };'));
db.exec("DELETE FROM race_entries WHERE member_id='m2'; UPDATE member_profiles SET address=NULL WHERE member_id='m2'; DELETE FROM member_race_attachments WHERE member_id='m2' AND kind='id_back'");
assert.match((await call('race', '/api/admin/races/' + loose + '/entries', 400, { member_id: 'm2' })).error, /缺居住地址、身分證件反面/);
await call('race', '/api/admin/races/' + loose + '/entries', 201, { member_id: 'm2' }, 'POST', { app: optional });

console.log('通過：報名前資料檢查（本人、幹部、批次、MCP）與不產生應收、國籍等新欄位、證件附件與權限、個別與批次送件、多場同時報名、依選擇清除與保留、手動清除、報名／編輯／清除競態、R2 失敗重試、歷史資料不受影響與稽核。');
