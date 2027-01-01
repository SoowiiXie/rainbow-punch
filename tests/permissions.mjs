// 2.0 第三階段：帳號等級、功能權限、撤銷即時生效與舊公開介面。全部使用合成資料。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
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
const files = new Map([['photo-key', new Uint8Array([1])], ['proof-key', new Uint8Array([2])]]);
const ATTACHMENTS = { put: async (key, value) => files.set(key, value), get: async key => files.has(key) ? { body: files.get(key) } : null, delete: async key => files.delete(key) };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const row = (query, ...args) => db.prepare(query).get(...args);
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const hash = passwordHashOf('synthetic-pass');

const secret = { national: 'A100000000', phone: '0900111222', real: '合成真名', contact: 'synthetic-line-id', last5: '98765', note: '合成賽務備註' };
for (const n of [1, 2, 3]) {
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no,line_contact_id) VALUES (?,?,?,?,'L',1,'',?,?)").run('m' + n, secret.real + n, '暱稱' + n, 60 + n, n, secret.contact + n);
  db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,national_id,notes,created_at,updated_at) VALUES (?,?,'1990-01-01',?,?,'t','t')").run('m' + n, secret.phone + n, secret.national, secret.note);
}
db.exec(`INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('${uuid(90)}','m1','photo-key','p.png','image/png',1,'x','t','t');
INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES ('${uuid(80)}','合成隊費',500,'t','t');
INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at,paid_at,paid_amount,bank_last5,proof_key,proof_filename,proof_content_type,proof_size) VALUES ('${uuid(80)}','m1','t','t','t',500,'${secret.last5}','proof-key','p.png','image/png',1);
INSERT INTO site_settings(key,value) VALUES ('fee_registration_enabled','1'),('dispatch.namesPublic','1');`);
for (const n of [70, 71]) {
  db.prepare("INSERT INTO race_events(id,name,created_at,updated_at) VALUES (?,?,'t','t')").run(uuid(n), '合成賽事' + n);
  db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m1','t','t')").run(uuid(n + 100), uuid(n));
}
const people = { owner: ['super', 1], plain: ['admin', 2], dispatch: ['admin', 3], race: ['admin', 4], finance: ['admin', 5], administration: ['admin', 6], member_management: ['admin', 7], officer: ['admin', 8], member: ['member', 9], second: ['super', 10], training: ['admin', 11], activity: ['admin', 12], feedback: ['admin', 13] };
for (const [name, [role, n]] of Object.entries(people)) {
  db.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,?,?,1,?,0,?)').run(uuid(n), 'user-' + name, '', role, hash, { member: 'm1', plain: 'm2' }[name] ?? null);
}
const lineAvatar = 'https://profile.line-scdn.net/synthetic-avatar';
db.prepare("INSERT INTO account_line_logins(account_id,line_sub,line_name,line_picture,linked_at) VALUES (?,'U-plain','合成 LINE',?,'t')").run(uuid(2), lineAvatar);
db.prepare("INSERT INTO race_officers VALUES (?,?,'x','t')").run(uuid(70), uuid(8));

const cookies = {};
async function call(actor, path, { method, body, form, status } = {}) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { headers, method: method ?? (body === undefined && !form ? 'GET' : 'POST'), body: form ?? (body === undefined ? undefined : JSON.stringify(body)) }), env);
  const text = await response.text();
  if (status !== undefined) assert.equal(response.status, status, actor + ' ' + (method ?? '') + ' ' + path + ' ' + text.slice(0, 160));
  return { status: response.status, text, data: response.headers.get('Content-Type')?.includes('json') ? JSON.parse(text) : null, cookie: response.headers.get('Set-Cookie') };
}
async function login(name, password = 'synthetic-pass') {
  const result = await call(null, '/api/session', { body: { username: 'user-' + name, password }, status: 200 });
  cookies[name] = result.cookie.split(';')[0];
  return result.data.account;
}
for (const name of Object.keys(people)) await login(name);
const accounts = '/api/admin/accounts/';
const update = (name, body, { actor = 'owner', status = 200 } = {}) => call(actor, accounts + uuid(people[name][1]),
  { method: 'PATCH', body: { version: row('SELECT version FROM accounts WHERE id=?', uuid(people[name][1])).version, ...body }, status });

// ---- 指派 ----
for (const code of ['dispatch', 'race', 'finance', 'administration', 'member_management', 'training', 'activity', 'feedback']) await update(code, { permissions: [code] });
await update('plain', { permissions: ['marketing'] }, { status: 400 });
await update('plain', { permissions: ['constructor'] }, { status: 400 });
await update('member', { permissions: ['race'] }, { status: 400 });
await update('second', { permissions: ['race'] }, { status: 400 });
let me = (await call('dispatch', '/api/session', { status: 200 })).data.account;
assert.deepEqual(me.permissions, ['dispatch'], '新增權限不需重新登入');
assert.equal((await call('owner', '/api/session')).data.account.permissions.length, 8, '超管不必逐一勾選');
assert.deepEqual((await call('plain', '/api/session', { status: 200 })).data.account.permissions, []);
assert.equal((await call('officer', '/api/session')).data.account.raceOfficer, true);
assert.equal((await call('plain', '/central')).status, 200);

// ---- 權限矩陣：每條路徑列出可用的權限，其餘幹部一律 403 ----
const fee = '/api/admin/fees/' + uuid(80);
const race = '/api/admin/races/' + uuid(70);
const matrix = [
  ['/api/admin/feedback', ['feedback']], ['/api/admin/notices', ['administration']], ['/api/admin/river', ['administration']],
  ['/api/admin/dispatch/state', ['dispatch']], ['/api/admin/dispatch/export', ['dispatch']], ['/api/admin/training/seasons', ['training', 'dispatch']], ['/api/admin/activities', ['activity', 'race', 'officer']], ['/api/admin/activities/categories', ['activity', 'race', 'officer']], ['/api/admin/notices/categories', ['administration']],
  ['/api/admin/fees/status', Object.keys(people).filter(name => name !== 'member')], ['/api/admin/marquee', Object.keys(people).filter(name => name !== 'member')], ['/api/admin/member-tags', Object.keys(people).filter(name => name !== 'member')],
  ['/api/admin/fees', ['finance']], ['/api/admin/fees/methods', ['finance']], ['/api/admin/fees/settings', ['finance']], [fee + '/entries', ['finance']],
  [fee + '/export', ['finance']], [fee + '/entries/m1/proof', ['finance']],
  [race + '/entries', ['race', 'officer']], [race + '/export', ['race', 'officer']], [race + '/links', ['race', 'officer']], [race + '/fields', ['race', 'officer']],
  [race + '/attachments/' + uuid(90), ['race', 'officer']], ['/api/admin/races/' + uuid(71) + '/entries', ['race']], ['/api/admin/races/' + uuid(71) + '/export', ['race']],
  [race + '/officers', []], ['/api/admin/member-profiles', Object.keys(people).filter(name => name !== 'member')], ['/api/admin/member-profiles/m1', Object.keys(people).filter(name => name !== 'member')],
  ['/api/admin/member-profiles/m1/attachments', Object.keys(people).filter(name => name !== 'member')], ['/api/admin/member-profiles/m1/attachments/' + uuid(90), Object.keys(people).filter(name => name !== 'member')], ['/api/admin/member-profiles/m1/races', ['race']],
  ['/api/admin/accounts', []], ['/api/admin/audit', []], ['/api/admin/export', []],
];
for (const [path, allowed] of matrix) {
  for (const name of Object.keys(people)) {
    const expected = ['owner', 'second'].includes(name) || allowed.includes(name) ? 200 : 403;
    await call(name, path, { status: expected });
  }
  await call(null, path, { status: 401 });
}
// 幹部首頁「今天要處理」：只回傳自己有權限的項目，且只有件數與日期。
for (const name of Object.keys(people)) {
  if (name === 'member') { await call(name, '/api/admin/today', { status: 403 }); continue; }
  const { items } = (await call(name, '/api/admin/today', { status: 200 })).data;
  const all = ['owner', 'second'].includes(name);
  assert.deepEqual(items.map(item => item.key), [['attendance', 'training'], ['boats', 'dispatch'], ['fees', 'finance']].filter(([, code]) => all || name === code).map(([key]) => key), name);
  assert.ok(items.every(item => Object.keys(item).join() === 'key,count,date'));
}
await call(null, '/api/admin/today', { status: 401 });
// 寫入：依序為權限不足者與預期可用者。
const image = () => { const form = new FormData(); form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])], 'x.png', { type: 'image/png' })); return form; };
const writes = [
  ['/api/friendly-shops', 'POST', { name: '合成友好店家' }, 'administration'],
  ['/api/admin/notices', 'POST', { title: 'x', body: 'x', category: '其他', publish_date: '2026-12-22', visible: false, pinned: false }, 'administration'],
  ['/api/admin/fees', 'POST', { name: '新項目', default_amount: 1, active: true }, 'finance'],
  ['/api/admin/races', 'POST', { name: '新賽事' }, 'race'],
  ['/api/admin/activities', 'POST', { kind: 'general', title: '合成活動' }, 'activity'], ['/api/admin/activities', 'POST', { kind: 'race', title: '合成賽事活動' }, 'race'],
  ['/api/admin/activities/categories', 'POST', { name: '合成分類' }, 'activity'], ['/api/admin/notices/categories', 'POST', { name: '合成公告分類' }, 'administration'],
  ['/api/admin/training/seasons', 'POST', { name: '合成賽季', start_date: '2027-01-01', end_date: '2027-03-31', deadline_rule: { mode: 'weekly', weekday: 3, time: '23:59' } }, 'training'],
  ['/api/admin/dispatch/practice', 'POST', { date: '2026-12-30', venue: '大佳', starts: '09:00', ends: '10:00', notes: '' }, 'dispatch'],
  ['/api/admin/dispatch/members/import', 'POST', { items: [{ nickname: '匯入隊員' }] }, 'member_management'],
];
for (const [path, method, body, only] of writes) {
  for (const name of Object.keys(people)) if (!['owner', 'second', only].includes(name)) await call(name, path, { method, body, status: 403 });
  assert.ok((await call(only, path, { method, body })).status < 300, path);
}
// 隊員標籤：全體幹部都能改，隊員與訪客連看都不行。
const tagPath = '/api/admin/member-tags';
const newTag = (await call('plain', tagPath, { body: { name: ' 公開  A ', color: 'green' }, status: 201 })).data;
assert.deepEqual(newTag.tags.map(({ id, ...tag }) => tag), [{ name: '公開  A', color: 'green', active: true, version: 1, member_ids: [] }]);
for (const [name, status] of [['member', 403], [null, 401]]) for (const [path, method, body] of [[tagPath, 'POST', { name: 'x' }], [tagPath + '/' + newTag.id, 'PATCH', { name: 'x', version: 1 }], [tagPath + '/' + newTag.id + '/members', 'PUT', { add: ['m1'] }]]) await call(name, path, { method, body, status });
await call('race', tagPath, { body: { name: '公開 a' }, status: 409 }); // 大小寫與空白不同仍算同名
for (const body of [{ name: '' }, { name: '字'.repeat(21) }, { name: 'x', color: 'url(x)' }, { name: 'x', note: 'x' }]) await call('race', tagPath, { body, status: 400 });
const tagMembers = (name, body, status = 200) => call(name, tagPath + '/' + newTag.id + '/members', { method: 'PUT', body, status });
assert.deepEqual((await tagMembers('finance', { add: ['m1', 'm2', 'm1'] })).data.tags[0].member_ids, ['m1', 'm2']);
await tagMembers('race', { add: ['m1'], remove: ['m2'] });
for (const [body, status] of [[{}, 400], [{ add: ['m1'], remove: ['m1'] }, 400], [{ add: ['missing'] }, 400], [{ add: 'm1' }, 400]]) await tagMembers('race', body, status);
assert.deepEqual(db.prepare("SELECT detail FROM audit_log WHERE action='member_tag.members_updated' ORDER BY id").all().map(item => JSON.parse(item.detail).changes), [[{ member_id: 'm1', tagged: true }, { member_id: 'm2', tagged: true }], [{ member_id: 'm2', tagged: false }]], '只記有變動的人');
const inBoard = async () => (await call('dispatch', '/api/admin/dispatch/candidates?date=2027-01-09')).data;
let board = await inBoard();
assert.deepEqual([board.tags, board.members.find(item => item.member_id === 'm1').tags, board.members.find(item => item.member_id === 'm2').tags], [[{ id: newTag.id, name: '公開  A', color: 'green' }], [newTag.id], []]);
await call('plain', tagPath + '/' + newTag.id, { method: 'PATCH', body: { active: false, version: 9 }, status: 409 });
await call('plain', tagPath + '/' + newTag.id, { method: 'PATCH', body: { active: false, version: 1 }, status: 200 });
board = await inBoard();
assert.deepEqual([board.tags, board.members.find(item => item.member_id === 'm1').tags], [[], []], '封存後排船不再出現');
assert.match((await call('race', tagPath, { body: { name: '公開 A' }, status: 409 })).data.error, /封存/);
assert.deepEqual((await call('plain', tagPath + '/' + newTag.id, { method: 'PATCH', body: { active: true, version: 2 }, status: 200 })).data.tags[0].member_ids, ['m1'], '恢復後名單還在');
for (const path of ['/api/me', '/api/me/home', '/api/me/boats', '/api/me/calendar']) assert.doesNotMatch((await call('member', path)).text, /公開  A/, path + ' 不把標籤給隊員');
// 跑馬燈：全體幹部都能改，隊員與訪客不行。
for (const name of Object.keys(people).filter(name => name !== 'member')) assert.deepEqual((await call(name, '/api/admin/marquee', { method: 'PUT', body: { text: ' ' + name + ' \n\n第二則' }, status: 200 })).data, { items: [name, '第二則'] });
await call('member', '/api/admin/marquee', { method: 'PUT', body: { text: 'x' }, status: 403 });
await call(null, '/api/admin/marquee', { method: 'PUT', body: { text: 'x' }, status: 401 });
assert.deepEqual((await call('plain', '/api/admin/marquee', { method: 'PUT', body: { text: '' }, status: 200 })).data, { items: [] });
for (const name of ['dispatch', 'finance', 'administration', 'member_management', 'plain', 'member']) await call(name, race + '/entries/' + uuid(170) + '/attachments', { form: image(), status: 403 });
for (const name of ['race', 'officer', 'member_management', 'plain', 'finance']) {
  await call(name, race + '/officers', { method: 'PUT', body: { account_ids: [uuid(2)] }, status: 403 });
  await call(name, '/api/admin/races/seed-demo', { body: {}, status: 403 });
}

// ---- 敏感資料範圍 ----
const members = async name => (await call(name, '/api/admin/member-profiles', { status: 200 })).text;
for (const name of ['dispatch', 'member_management']) assert.doesNotMatch(await members(name), new RegExp([secret.national, secret.phone, secret.note, '1990-01-01', 'has_national_id', uuid(90), 'user-', '合成 LINE'].join('|')), name);
// 所有有效幹部都能看基本清單（含全隊可見的體重、槳側）；賽務資料不在清單裡，點開單一隊員才讀取。
for (const name of ['plain', 'officer', 'finance', 'administration', 'training', 'activity']) {
  const list = JSON.parse(await members(name)).members;
  assert.equal(list.length, row('SELECT count(*) n FROM dispatch_members').n, name);
  for (const member of list) assert.deepEqual(Object.keys(member).sort(), ['active', 'instagram_account', 'line_avatar', 'line_contact_id', 'member_id', 'name', 'nickname', 'preference', 'serial_no', 'weight'], name);
}
assert.deepEqual(Object.keys(JSON.parse(await members('dispatch')).members[0]).sort(), ['active', 'instagram_account', 'line_avatar', 'line_contact_id', 'member_id', 'member_updated_at', 'member_version', 'name', 'nickname', 'preference', 'serial_no', 'weight']);
for (const name of ['plain', 'finance', 'race', 'member_management']) assert.match(await members(name), new RegExp(secret.contact), name + '：LINE ID 全體幹部都看得到（阿水 2026/12/28）');
// 只有 LINE 官方圖床頭像提供給幹部；其他登入資訊不在基本清單。
for (const name of ['owner', 'plain', 'dispatch', 'finance', 'race', 'member_management']) {
  const list = JSON.parse(await members(name)).members;
  assert.equal(list.find(m=>m.member_id==='m2').line_avatar, lineAvatar, name);
  assert.equal(list.find(m=>m.member_id==='m3').line_avatar, null, '未綁定沒有照片');
  if (name !== 'owner') {
    assert.doesNotMatch(JSON.stringify(list), /合成 LINE|U-plain|user-plain|account_line_name/);
  }
}
db.prepare("UPDATE account_line_logins SET line_picture='https://example.invalid/synthetic' WHERE account_id=?").run(uuid(2));
assert.equal(JSON.parse(await members('plain')).members.find(m=>m.member_id==='m2').line_avatar, null, '非 LINE 圖床不回傳');
db.prepare('UPDATE account_line_logins SET line_picture=? WHERE account_id=?').run(lineAvatar, uuid(2));
await call('member', '/api/admin/member-profiles', { status: 403 });
assert.doesNotMatch(await members('race'), new RegExp(secret.national), '清單不含證號');
assert.equal((await call('race', '/api/admin/member-profiles/m1')).data.national_id, secret.national);
// 全體幹部可查看單一隊員的賽務資料，但不能修改或刪除照片（阿水 2026/12/26 決定）。
for (const name of ['plain', 'officer', 'finance', 'administration', 'training', 'activity', 'dispatch', 'member_management']) {
  const { data, text } = await call(name, '/api/admin/member-profiles/m1');
  assert.deepEqual([data.national_id, data.contact], [secret.national, secret.phone + 1], name);
  assert.doesNotMatch(text, new RegExp(secret.contact + '|line_|claim|username'), '不含社群、LINE 與帳號資料');
  await call(name, '/api/admin/member-profiles/m1', { method: 'PUT', body: { version: 1 }, status: 403 });
  await call(name, '/api/admin/member-profiles/m1/attachments/' + uuid(90), { method: 'DELETE', status: 403 });
}
for (const path of ['/api/admin/dispatch/state', '/api/admin/dispatch/export']) assert.doesNotMatch((await call('dispatch', path)).text, new RegExp([secret.national, secret.phone, secret.contact, secret.real].join('|')), path);
for (const path of [fee + '/entries', fee + '/export']) assert.doesNotMatch((await call('finance', path)).text, new RegExp([secret.national, secret.phone, secret.contact].join('|')), path);
const roster = (await call('officer', race + '/entries')).data.members;
assert.equal(roster.find(m => m.id === 'm1').name, secret.real + 1);
assert.equal(roster.find(m => m.id === 'm2').name, '', '單場賽務看不到未入選者姓名');
assert.deepEqual((await call('officer', '/api/admin/races')).data.races.map(r => r.id), [uuid(70)]);
assert.deepEqual((await call('plain', '/api/admin/races')).data.races, []);
assert.ok((await call('race', '/api/admin/races')).data.races.length >= 3);
assert.equal((await call('race', '/api/admin/races')).data.accounts, undefined, '賽務看不到帳號清單');

// 排船只能改既有隊員的三個欄位；隊員管理可改主檔但不能寫賽務備註。
const version = id => row('SELECT version FROM dispatch_members WHERE id=?', id).version;
const saveMember = (name, body, status) => call(name, '/api/admin/dispatch/member', { body, status });
await saveMember('dispatch', { id: 'm2', version: version('m2'), weight: 71 }, 200);
assert.deepEqual({ ...row("SELECT name,nickname,weight,active,line_contact_id FROM dispatch_members WHERE id='m2'") }, { name: secret.real + 2, nickname: '暱稱2', weight: 71, active: 1, line_contact_id: secret.contact + 2 });
for (const extra of [{ active: false }, { name: 'x' }, { line_contact_id: 'x' }, { notes: 'x' }]) await saveMember('dispatch', { id: 'm2', version: version('m2'), weight: 72, ...extra }, 403);
// 新增隊員全體幹部都可以，但不能順便改別人、停用或寫備註；隊員不行。
for (const name of ['plain', 'dispatch', 'race', 'finance', 'administration', 'activity', 'training', 'officer']) {
  const { id } = (await saveMember(name, { name: '', nickname: '偶爾' + name, weight: '70', preference: 'L', line_contact_id: 'line-' + name, instagram_account: '' }, 200)).data;
  assert.deepEqual({ ...row('SELECT nickname,weight,preference,active,line_contact_id FROM dispatch_members WHERE id=?', id) }, { nickname: '偶爾' + name, weight: 70, preference: 'L', active: 1, line_contact_id: 'line-' + name });
}
for (const extra of [{ active: false }, { notes: 'x' }, { version: 1 }]) await saveMember('plain', { nickname: '不行', ...extra }, 403);
await saveMember('member', { nickname: '不行' }, 403);
await saveMember('plain', { nickname: '' }, 400);
for (const name of ['race', 'finance', 'administration', 'activity', 'training', 'officer', 'plain', 'member']) await saveMember(name, { id: 'm2', version: version('m2'), weight: 1 }, 403);
await saveMember('member_management', { id: 'm2', version: version('m2'), name: secret.real + 2, nickname: '暱稱2', weight: 72, active: false }, 200);
await saveMember('member_management', { id: 'm2', version: version('m2'), nickname: '暱稱2', notes: 'x' }, 403);
assert.equal(row("SELECT notes FROM member_profiles WHERE member_id='m2'").notes, secret.note);
for (const name of ['dispatch', 'race']) await call(name, '/api/admin/dispatch/delete', { body: { type: 'member', id: 'm3', version: version('m3') }, status: 403 });

// ---- 帳號管理僅超管，不能自行升權 ----
for (const name of ['plain', 'member_management', 'race', 'member']) {
  const id = uuid(people[name][1]);
  for (const body of [{ role: 'super' }, { permissions: ['race', 'finance'] }, { active: true }]) await call(name, accounts + id, { method: 'PATCH', body, status: 403 });
  await call(name, '/api/admin/accounts', { body: { username: 'evil', role: 'super', password: 'abcd1234' }, status: 403 });
  await call(name, accounts + uuid(2) + '/reset', { body: { password: 'abcd1234' }, status: 403 });
  await call(name, accounts + uuid(2) + '/line', { method: 'DELETE', body: {}, status: 403 });
  await call(name, accounts + id + '/member', { method: 'PUT', body: { member_id: 'm3', version: 1 }, status: 403 });
  await call(name, '/api/admin/member-profiles/m3/claim', { body: {}, status: 403 });
}
for (const body of [{ role: 'super' }, { permissions: ['race'] }]) await call('member', '/api/me', { method: 'PATCH', body: { ...body, member_version: 1, profile_version: 1 }, status: 400 });

// ---- 多重權限、撤銷與停用 ----
await update('dispatch', { permissions: ['dispatch', 'finance'], position: '合成教練' });
await call('dispatch', '/api/admin/fees', { status: 200 });
await call('dispatch', '/api/admin/dispatch/state', { status: 200 });
await update('dispatch', { position: '合成隊長' });
assert.deepEqual((await call('dispatch', '/api/session')).data.account.permissions, ['dispatch', 'finance'], '只改職稱不影響權限');
await update('dispatch', { permissions: ['dispatch'] });
await call('dispatch', '/api/admin/fees', { status: 401 });
assert.deepEqual((await login('dispatch')).permissions, ['dispatch'], '登入回應直接帶權限');
await call('dispatch', '/api/admin/fees', { status: 403 });
// 直接從資料庫移除也立即生效，不依賴 session 內的快照。
db.prepare('DELETE FROM account_roles WHERE account_id=?').run(uuid(5));
await call('finance', '/api/admin/fees', { status: 403 });
await update('administration', { active: false });
await call('administration', '/api/admin/notices', { status: 401 });

// ---- 卸任、升任：不恢復舊權限，不影響帳號與本人資料 ----
const snapshot = () => ({ ...row('SELECT id,username,password_hash,member_id FROM accounts WHERE id=?', uuid(2)), line: row('SELECT line_sub FROM account_line_logins WHERE account_id=?', uuid(2)).line_sub, member: version('m2') });
const before = snapshot();
await update('plain', { permissions: ['race', 'dispatch'] });
await call('owner', race + '/officers', { method: 'PUT', body: { account_ids: [uuid(2), uuid(8)] }, status: 200 });
await update('plain', { role: 'member' });
await call('plain', '/api/session', { status: 401 });
assert.equal(row('SELECT count(*) n FROM account_roles WHERE account_id=?', uuid(2)).n, 0);
assert.equal(row('SELECT count(*) n FROM race_officers WHERE account_id=?', uuid(2)).n, 0);
await login('plain');
await call('plain', '/api/admin/races', { status: 403 });
await call('plain', '/api/me', { status: 200 });
await update('plain', { role: 'admin' });
assert.deepEqual((await login('plain')).permissions, [], '再升任不恢復舊權限');
await update('plain', { role: 'super' });
assert.equal((await login('plain')).permissions.length, 8);
await update('plain', { role: 'admin', permissions: ['finance'] });
assert.deepEqual((await login('plain')).permissions, ['finance']);
assert.deepEqual(snapshot(), before);
await update('officer', { role: 'member' }, { status: 400 }); // 未連結主檔
const audit = db.prepare("SELECT detail FROM audit_log WHERE action='account.permissions_changed' ORDER BY id").all();
assert.deepEqual(JSON.parse(audit.at(-1).detail), { before: [], after: ['finance'] });

// 至少保留一位啟用的超級管理員；版本衝突不改權限。
await update('second', { role: 'admin' });
for (const body of [{ role: 'admin' }, { active: false }]) await update('owner', body, { status: 409 });
assert.equal(row('SELECT role FROM accounts WHERE id=?', uuid(1)).role, 'super');
await call('owner', accounts + uuid(4), { method: 'PATCH', body: { version: 99, permissions: [] }, status: 409 });
assert.equal(row('SELECT count(*) n FROM account_roles WHERE account_id=?', uuid(4)).n, 1);
await call('owner', '/api/admin/accounts', { body: { username: 'new-staff', role: 'admin', password: 'abcd1234', permissions: ['race', 'dispatch'] }, status: 201 });
assert.deepEqual((await call('owner', '/api/admin/accounts')).data.accounts.find(a => a.username === 'new-staff').permissions, ['dispatch', 'race']);

// ---- 舊公開介面 ----
for (const path of ['/api/fees', '/api/fees?member=1', '/api/fees?fee=' + uuid(80)]) await call(null, path, { status: 401 });
const own = (await call('member', '/api/fees?member=2', { status: 200 })).data;
assert.deepEqual([own.member.serial_no, own.items.length, own.members], [1, 1, undefined]);
await call('race', '/api/fees', { status: 403 }); // 未連結主檔
for (const path of ['/fees', '/dispatch', '/members', '/api/dispatch']) assert.doesNotMatch((await call(null, path)).text, /暱稱\d|合成真名|\d+ ?kg/, path);

// ---- 站主 MCP 不受影響，也不回傳證號 ----
const mcp = async (name, args) => (await (await worker.fetch(new Request('https://test.invalid/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).json()).result;
for (const [name, args] of [['site_query', { section: 'members' }], ['account_query', {}], ['fee_query', { section: 'items' }], ['race_query', { section: 'entries', race_id: uuid(70) }], ['site_export', { action: 'download' }],
  ['member_manage', { items: [{ nickname: 'MCP 隊員' }] }]]) {
  const result = await mcp(name, args);
  assert.ok(!result.isError, name + JSON.stringify(result).slice(0, 200));
  assert.ok(!JSON.stringify(result).includes(secret.national), name);
}
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM audit_log').all()).includes(secret.national));
// 登入狀態外洩時，不能用修改密碼反覆猜測目前的密碼。
await login('finance');
for (let attempt = 0; attempt < 10; attempt++) await call('finance', '/api/password', { body: { current: 'wrong-' + attempt, password: 'next-pass' }, status: 403 });
await call('finance', '/api/password', { body: { current: 'synthetic-pass', password: 'next-pass' }, status: 429 });
console.log('通過：帳號等級、功能權限矩陣、敏感資料範圍、多重權限、即時撤銷、卸任不恢復、超管保留、舊公開介面與站主 MCP。');

// ---- 標籤畫面：連續點人合併送出、斷線改回來；隊員頁面的程式完全不含標籤 ----
{
  const { runInNewContext } = await import('node:vm');
  const { browserI18n } = await import('./i18n-context.mjs');
  const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
  const assets = JSON.parse(read('scripts/source-manifest.json')).assets;
  for (const [name, files] of Object.entries(assets)) if (!['adminScript', 'dispatchScript', 'styles'].includes(name)) for (const file of files) assert.doesNotMatch(read(file), /member-tags|memberTag|member-tag\b/, name + ' ' + file);
  const sent = [], timers = [], server = { t1: ['m1'] };
  let offline = false;
  const list = () => ({ colors: ['blue'], tags: Object.entries(server).map(([id, member_ids]) => ({ id, name: id, color: 'blue', active: true, version: 1, member_ids: [...member_ids] })) });
  const api = async (path, method, body) => { if (offline) throw new Error('offline'); if (method === 'PUT') { sent.push([path, JSON.parse(JSON.stringify(body))]); const id = path.split('/')[3]; server[id] = [...server[id].filter(item => !body.remove.includes(item)), ...body.add]; } return list(); };
  const context = { api, ApiError: class extends Error {}, esc: String, inlineStatus() {}, renderMemberListResults() {}, showLogin() {}, clearTimeout() { timers.length = 0; }, setTimeout: run => timers.push(run), document: { querySelectorAll: () => [] }, window: { addEventListener() {} } };
  const tags = runInNewContext(browserI18n() + read('modules/members/tags-admin.js') + '\n({ memberTagState, loadMemberTags, toggleMemberTag, memberTagChip, memberTagChips })', context);
  const members = () => [...tags.memberTagState.tags[0].member_ids].sort();
  const settle = async () => { await Promise.all(timers.splice(0).map(run => run())); };
  await tags.loadMemberTags();
  for (const id of ['m2', 'm3', 'm1', 'm3']) tags.toggleMemberTag('t1', id);
  assert.deepEqual(members(), ['m2'], '點了立刻反應');
  await settle();
  assert.deepEqual(sent, [['/admin/member-tags/t1/members', { add: ['m2'], remove: ['m3', 'm1'] }]], '連續點人只送一次、只送有變動的人');
  assert.deepEqual(members(), ['m2']);
  offline = true; tags.toggleMemberTag('t1', 'm5'); assert.deepEqual(members(), ['m2', 'm5']); await settle(); assert.deepEqual(members(), ['m2'], '沒存到就改回來');
  assert.match(tags.memberTagChips('m2'), />t1</, '小標一定有名稱');
}
console.log('通過：標籤畫面合併送出、失敗還原、不出現在隊員頁面。');
