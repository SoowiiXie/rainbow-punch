import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import worker from '../dist/server/index.js';
import { completeRaceData } from './race-ready.mjs';

const directory = mkdtempSync(join(tmpdir(), 'rp-races-'));
const dbPath = join(directory, 'synthetic.sqlite');
let sqlite = new DatabaseSync(dbPath);
const migrations = new URL('../drizzle/', import.meta.url);
const path = '/api/admin/races';
const cookies = {};
function statement(query, args = []) {
  const run = () => {
    const handle = sqlite.prepare(query);
    const returns = handle.columns().length > 0;
    const result = returns ? handle.all(...args) : handle.run(...args);
    return { results: returns ? result.map(row => ({ ...row })) : [], meta: { changes: returns ? 0 : Number(result.changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
}
const env = { DB: { prepare: statement, batch(queries) {
  sqlite.exec('BEGIN');
  try { const result = queries.map(query => query.run()); sqlite.exec('COMMIT'); return result; }
  catch (error) { sqlite.exec('ROLLBACK'); throw error; }
} } };

function seedAccount(actor, role, digit, active = 1, mustChange = 0) {
  const token = digit.repeat(64);
  const hash = createHash('sha256').update(token).digest('hex');
  sqlite.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,?,?,?,?,?)')
    .run(actor, actor, '合成職位', role, active, 'synthetic-not-a-real-password', mustChange);
  sqlite.prepare('INSERT INTO sessions VALUES (?,?,0,?)').run(hash, actor, Date.now() + 3600000);
  cookies[actor] = '__Host-rp_session=' + token;
}
async function request(url, expected, actor, method = 'GET', body, origin) {
  const headers = new Headers();
  if (actor) headers.set('Cookie', cookies[actor]);
  if (origin) headers.set('Origin', origin);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + url, {
    headers, method, ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  }), env);
  const text = await response.text();
  assert.equal(response.status, expected, method + ' ' + url + ': ' + text.slice(0, 300));
  return response.headers.get('Content-Type').includes('application/json') ? JSON.parse(text) : text;
}

async function raw(url, { method = 'GET', cookie, body, origin, ip, secFetchSite } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (origin) headers.set('Origin', origin);
  if (secFetchSite) headers.set('Sec-Fetch-Site', secFetchSite);
  if (ip) headers.set('CF-Connecting-IP', ip);
  if (body !== undefined) headers.set('Content-Type', 'application/x-www-form-urlencoded');
  const response = await worker.fetch(new Request('https://test.invalid' + url, {
    headers, method, redirect: 'manual', ...(body !== undefined ? { body } : {}),
  }), env);
  return { status: response.status, headers: response.headers, text: await response.text() };
}
const tokenOf = url => url.split('/race-entry/')[1];

try {
  // Simulate upgrading the existing schema, retaining a synthetic member.
  for (const name of readdirSync(migrations).sort().filter(name => name < '0005_')) {
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes) VALUES ('synthetic-member','合成隊員','','both',1,'')").run();
  sqlite.exec(readFileSync(new URL('0005_race_events.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0006_race_fields.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0007_race_entries.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0008_member_profiles.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0009_race_links.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0010_race_field_values.sql', migrations), 'utf8'));
  sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes) VALUES ('synthetic-member-2','合成隊員乙','乙','both',1,'')").run();
  sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes) VALUES ('legacy-notes-member','舊備註隊員','舊備註','both',0,'舊主檔備註')").run();
  sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes) VALUES ('legacy-profile-member','舊檔隊員','舊檔','both',0,'舊檔備註')").run();
  sqlite.prepare("INSERT INTO member_profiles(member_id,contact,created_at,updated_at) VALUES ('legacy-profile-member','legacy-contact','2026-01-01T00:00:00.000Z','2026-01-01T00:00:00.000Z')").run();
  sqlite.exec(readFileSync(new URL('0011_member_serial.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0012_profile_notes.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0013_race_officers.sql', migrations), 'utf8'));
  sqlite.exec(readFileSync(new URL('0014_race_attachments.sql', migrations), 'utf8'));
  // 0017: emergency contact split + notice columns dropped. Legacy rows
  // cover the conservative split rules; originals stay in the legacy column.
  const legacyEmergency = [
    ['legacy-emg-1', '合成聯絡人甲 0900000001', '合成聯絡人甲', '0900000001'],
    ['legacy-emg-2', '合成聯絡人乙0900-000-002', '合成聯絡人乙', '0900-000-002'],
    ['legacy-emg-3', '0900000003', null, '0900000003'],
    ['legacy-emg-4', '合成聯絡人丙', '合成聯絡人丙', null],
    ['legacy-emg-5', null, null, null],
    ['legacy-emg-6', '0900-000-006', null, '0900-000-006'],
  ];
  for (const [id, legacy] of legacyEmergency) {
    sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes) VALUES (?,'舊緊急隊員','','both',0,'')").run(id);
    sqlite.prepare("INSERT INTO member_profiles(member_id,emergency_contact,notice_version,notice_confirmed_at,created_at,updated_at) VALUES (?,?, 'legacy-v1','2026-01-01T00:00:00.000Z','x','x')").run(id, legacy);
  }
  sqlite.prepare("INSERT INTO race_events(id,name,status,created_at,updated_at) VALUES ('legacy-race','舊賽事','draft','x','x')").run();
  sqlite.prepare("INSERT INTO race_fields(id,race_id,label,field_type,required,sort_order,profile_source,created_at,updated_at) VALUES ('legacy-field','legacy-race','緊急聯絡人','text',1,10,'emergency_contact','x','x')").run();
  sqlite.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES ('legacy-entry','legacy-race','legacy-emg-1','x','x')").run();
  sqlite.prepare("INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('legacy-value','legacy-entry','legacy-field','合成舊補件值','x','x')").run();
  sqlite.prepare("INSERT INTO race_attachments(id,entry_id,field_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('legacy-attachment','legacy-entry','legacy-field','legacy-object-key','synthetic.jpg','image/jpeg',10,'synthetic','x','x')").run();
  const migration0017 = readFileSync(new URL('0017_emergency_contact_split.sql', migrations), 'utf8');
  // D1 rejects long GLOB patterns ("pattern too complex"); only the
  // pre-existing birthday CHECK may keep one.
  for (const line of migration0017.split('\n')) {
    if (line.includes('GLOB') && !line.includes('birthday')) {
      assert.ok(!/\[0-9\]\[0-9\]/.test(line), 'long GLOB in 0017: ' + line);
    }
  }
  sqlite.exec(migration0017);
  sqlite.exec(readFileSync(new URL('0018_member_social.sql', migrations), 'utf8'));
  const memberColumns = sqlite.prepare('PRAGMA table_info(dispatch_members)').all().map(row => row.name);
  assert.ok(memberColumns.includes('social_type') && memberColumns.includes('social_account') && memberColumns.includes('updated_at'));
  for (const [id, legacy, name, phone] of legacyEmergency) {
    const row = sqlite.prepare('SELECT emergency_contact,emergency_contact_name,emergency_contact_phone FROM member_profiles WHERE member_id=?').get(id);
    assert.deepEqual([row.emergency_contact, row.emergency_contact_name, row.emergency_contact_phone],
      [legacy, name, phone], id);
  }
  const profileColumns = sqlite.prepare('PRAGMA table_info(member_profiles)').all().map(row => row.name);
  assert.ok(profileColumns.includes('emergency_contact_name'));
  assert.ok(profileColumns.includes('emergency_contact_phone'));
  assert.ok(!profileColumns.includes('notice_version'));
  assert.ok(!profileColumns.includes('notice_confirmed_at'));
  // Pre-existing profile data survives the rebuild.
  assert.equal(sqlite.prepare('SELECT contact FROM member_profiles WHERE member_id=?').get('legacy-profile-member').contact, 'legacy-contact');
  // Legacy combined source field survives; new sources pass the CHECK.
  assert.equal(sqlite.prepare('SELECT profile_source FROM race_fields WHERE id=?').get('legacy-field').profile_source, 'emergency_contact');
  sqlite.prepare("INSERT INTO race_fields(id,race_id,label,field_type,required,sort_order,profile_source,created_at,updated_at) VALUES ('legacy-field-2','legacy-race','緊急聯絡人電話','text',1,20,'emergency_phone','x','x')").run();
  assert.throws(() => sqlite.prepare("INSERT INTO race_fields(id,race_id,label,field_type,required,sort_order,profile_source,created_at,updated_at) VALUES ('legacy-field-3','legacy-race','壞來源','text',1,30,'national_id','x','x')").run(), /CHECK/);
  // Child rows survive the race_fields rebuild and still reference it.
  assert.equal(sqlite.prepare('SELECT value FROM race_field_values WHERE id=?').get('legacy-value').value, '合成舊補件值');
  assert.equal(sqlite.prepare('SELECT object_key FROM race_attachments WHERE id=?').get('legacy-attachment').object_key, 'legacy-object-key');
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  for (const table of ['race_field_values', 'race_attachments']) {
    const ddl = sqlite.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(table).sql;
    assert.match(ddl, /REFERENCES "?race_fields"?\(id\)/);
    assert.doesNotMatch(ddl, /0017/);
  }
  // R1: migrate the existing object key without modifying or dropping legacy metadata.
  sqlite.prepare("INSERT INTO race_attachments(id,entry_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('older-attachment','legacy-entry','older-key','older.jpg','image/jpeg',10,'synthetic','a','a')").run();
  sqlite.exec(readFileSync(new URL('0019_member_race_attachments.sql', migrations), 'utf8'));
  assert.equal(sqlite.prepare('SELECT object_key FROM member_race_attachments WHERE member_id=?').get('legacy-emg-1').object_key, 'legacy-object-key');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM race_attachments WHERE entry_id=?').get('legacy-entry').n, 2);
  assert.throws(() => sqlite.prepare("INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('second','legacy-emg-1','second-key','second.jpg','image/jpeg',10,'synthetic','x','x')").run(), /UNIQUE/);
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  sqlite.prepare("INSERT INTO race_fields(id,race_id,label,field_type,required,sort_order,options,created_at,updated_at) VALUES ('legacy-group','legacy-race','參賽組別','select',1,30,?,'x','x')").run(JSON.stringify(['舊船別','備取']));
  sqlite.prepare("INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('legacy-group-value','legacy-entry','legacy-group','備取','x','x')").run();
  sqlite.exec(readFileSync(new URL('0020_race_group_name.sql', migrations), 'utf8'));
  for (const name of readdirSync(migrations).sort().filter(name => name > '0021_')) {
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  assert.equal(sqlite.prepare("SELECT group_name FROM race_entries WHERE id='legacy-entry'").get().group_name, '備取');
  assert.deepEqual(JSON.parse(sqlite.prepare("SELECT groups_json FROM race_events WHERE id='legacy-race'").get().groups_json), ['舊船別','備取']);
  assert.equal(sqlite.prepare("SELECT value FROM race_field_values WHERE id='legacy-group-value'").get().value, '備取');
  assert.equal(sqlite.prepare("SELECT value FROM race_field_values WHERE id='legacy-value'").get().value, '合成舊補件值');
  assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
  sqlite.prepare("DELETE FROM race_field_values WHERE id='legacy-value'").run();
  sqlite.prepare("DELETE FROM race_entries WHERE id='legacy-entry'").run();
  assert.equal(sqlite.prepare('SELECT object_key FROM member_race_attachments WHERE member_id=?').get('legacy-emg-1').object_key, 'legacy-object-key');
  sqlite.prepare("DELETE FROM member_race_attachments WHERE member_id='legacy-emg-1'").run();
  sqlite.prepare("DELETE FROM race_fields WHERE race_id='legacy-race'").run();
  sqlite.prepare("DELETE FROM race_events WHERE id='legacy-race'").run();
  for (const [id] of legacyEmergency) {
    sqlite.prepare('DELETE FROM member_profiles WHERE member_id=?').run(id);
    sqlite.prepare('DELETE FROM dispatch_members WHERE id=?').run(id);
  }
  // 0012: roster notes move into race profiles; roster column cleared.
  assert.equal(sqlite.prepare('SELECT notes FROM member_profiles WHERE member_id=?').get('legacy-notes-member').notes, '舊主檔備註');
  assert.equal(sqlite.prepare('SELECT notes FROM member_profiles WHERE member_id=?').get('legacy-profile-member').notes, '舊檔備註');
  assert.equal(sqlite.prepare('SELECT contact FROM member_profiles WHERE member_id=?').get('legacy-profile-member').contact, 'legacy-contact');
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM dispatch_members WHERE notes<>''").get().n, 0);
  // Existing members are backfilled by rowid order.
  assert.equal(sqlite.prepare('SELECT serial_no FROM dispatch_members WHERE id=?').get('synthetic-member').serial_no, 1);
  assert.equal(sqlite.prepare('SELECT serial_no FROM dispatch_members WHERE id=?').get('synthetic-member-2').serial_no, 2);
  assert.throws(() => sqlite.prepare(
    "INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES ('dup-serial','重複','重複','both',1,'',1)").run());
  assert.equal(sqlite.prepare('SELECT name FROM dispatch_members WHERE id=?').get('synthetic-member').name, '合成隊員');

  seedAccount('synthetic-super', 'super', 'a');
  seedAccount('synthetic-admin', 'admin', 'b');
  seedAccount('synthetic-pending', 'super', 'c', 1, 1);
  seedAccount('synthetic-disabled', 'super', 'd', 0);
  const superActor = 'synthetic-super';
  const emptyRaces = await request(path, 200, superActor);
  assert.deepEqual(emptyRaces.races, []);
  assert.deepEqual(emptyRaces.accounts.map(account => account.username), ['synthetic-admin']);
  const draft = { name: '合成測試龍舟賽 <測試>', groups:['公開組','混合組','備取'] };
  const created = await request(path, 201, superActor, 'POST', draft);
  assert.ok(created.id);
  const target = path + '/' + created.id;
  let rows = (await request(path, 200, superActor)).races;
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.fromEntries(Object.keys(draft).map(key => [key, rows[0][key]])), draft);
  assert.equal(rows[0].status, 'draft');
  assert.equal(rows[0].version, 1);

  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403], ['synthetic-disabled', 401]]) {
    // General admins may list races, but only ones assigned to them (none yet).
    if (actor === 'synthetic-admin') assert.deepEqual((await request(path, 200, actor)).races, []);
    else await request(path, status, actor);
    await request(path, status, actor, 'POST', draft);
    await request(target, status, actor, 'PATCH', { name: '不可修改', version: 1 });
  }
  await request(path, 403, superActor, 'POST', draft, 'https://other.invalid');
  await request(path, 400, superActor, 'POST', { name: ' ' });
  await request(path, 400, superActor, 'POST', { ...draft, interest_deadline: '2027-02-30T18:30' });
  await request(path, 400, superActor, 'POST', { ...draft, supplement_deadline: '2027-03-06T12:00' });
  await request(path, 400, superActor, 'POST', { ...draft, supplement_deadline: null, interest_deadline: '2027-03-06T12:00' });
  await request(target, 405, superActor, 'DELETE');
  await request(path + '/00000000-0000-0000-0000-000000000000', 404, superActor, 'PATCH', { version: 1 });
  await request(target, 200, superActor, 'PATCH', { name: '合成修訂賽事', version: 1 });
  await request(target, 409, superActor, 'PATCH', { name: '過期版本', version: 1 });
  await request(path, 201, superActor, 'POST', { name: '合成尚未公布簡章' });

  // R3 fixed field projection: no dynamic field definitions or writes.
  const fieldsPath = target + '/fields';
  const standardFields = (await request(fieldsPath, 200, superActor)).fields;
  assert.deepEqual(standardFields.map(field => field.label),
    ['姓名', '國籍', '生理性別', '身分證字號／居留證號碼', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日', '居住地址', '參賽組別']);
  assert.deepEqual(standardFields.at(-1).options, draft.groups);
  await request(fieldsPath, 405, superActor, 'POST', { label: '不得新增' });
  await request(fieldsPath + '/00000000-0000-0000-0000-000000000000', 405, superActor, 'DELETE', { version:1 });
  await request(fieldsPath, 403, 'synthetic-admin');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM race_fields WHERE race_id=?').get(created.id).n, 0);
  await request(target, 400, superActor, 'PATCH', { groups: ['公開組','公開組'], version:2 });

  // Stage 3 revised: staff checkbox enrollment, no member interest form.
  const entriesPath = target + '/entries';
  let entryData = await request(entriesPath, 200, superActor);
  assert.deepEqual(entryData.entries, []);
  assert.equal(entryData.members.length, 4);
  assert.ok(entryData.members.every(member => member.enrolled === false));
  // 7-11.5：資料不齊不能加入名單。要測試「名單上已有缺件者」的既有行為時，先補齊加入，再還原成原本的缺件狀態。
  const enrolling = async action => {
    const saved = ['member_profiles', 'member_race_attachments'].map(table => [table, sqlite.prepare('SELECT * FROM ' + table).all()]);
    completeRaceData(sqlite);
    try { return await action(); } finally {
      for (const [table, rows] of saved) {
        sqlite.exec('DELETE FROM ' + table);
        for (const row of rows) sqlite.prepare(`INSERT INTO ${table}(${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
      }
    }
  };
  const refused = await request(entriesPath, 400, superActor, 'POST', { member_ids: ['synthetic-member', 'synthetic-member-2'] });
  assert.match(refused.error, /乙（缺國籍、生理性別、身分證字號／居留證號碼、聯絡電話、緊急聯絡人、緊急聯絡人電話、生日、居住地址、選手證照片、身分證件正面、身分證件反面）/);
  const bulk = await enrolling(() => request(entriesPath, 200, superActor, 'POST',
    { member_ids: ['synthetic-member', 'synthetic-member-2'] }));
  assert.deepEqual(bulk, { ok: true, enrolled: 2, changed: 2 });
  entryData = await request(entriesPath, 200, superActor);
  assert.equal(entryData.entries.length, 2);
  assert.ok(entryData.members.filter(member => member.id.startsWith('synthetic-')).every(member => member.enrolled === true));
  const entry = entryData.entries.find(row => row.member_id === 'synthetic-member');
  assert.equal(entry.group_name, null);
  assert.equal(entry.processing_status, undefined);
  // Missing: required text field has no value yet; contact field has no
  // profile yet either (stage 4 fills it and it becomes carried-in).
  assert.deepEqual(entry.missing, ['國籍','生理性別','身分證字號／居留證號碼','聯絡電話','緊急聯絡人','緊急聯絡人電話','生日','居住地址','參賽組別']);
  const again = await request(entriesPath, 200, superActor, 'POST', { member_id: 'synthetic-member' });
  assert.equal(again.changed, 0);
  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403]]) {
    await request(entriesPath, status, actor);
    await request(entriesPath, status, actor, 'POST', { member_ids: [] });
    await request(entriesPath + '/' + entry.id, status, actor, 'PATCH', { processing_status: 'confirmed', version: 1 });
    await request(entriesPath + '/' + entry.id, status, actor, 'DELETE', { version: 1 });
    await request(entriesPath + '/' + entry.id + '/values', status, actor, 'PUT', { values: {} });
  }
  await request(entriesPath, 400, superActor, 'POST', { member_ids: ['no-such-member'] });
  await request(entriesPath, 400, superActor, 'POST', {});
  await request(path + '/00000000-0000-0000-0000-000000000000/entries', 404, superActor);
  await request(entriesPath + '/00000000-0000-0000-0000-000000000000', 404, superActor, 'PATCH',
    { group_name:'公開組', version:1 });
  await request(entriesPath + '/' + entry.id, 400, superActor, 'PATCH', { processing_status: 'done', version: 1 });
  await request(entriesPath + '/' + entry.id, 400, superActor, 'PATCH', { group_name:'不存在', version:1 });
  await request(entriesPath + '/' + entry.id, 200, superActor, 'PATCH', { group_name:'公開組', version:1 });
  await request(entriesPath + '/' + entry.id, 409, superActor, 'PATCH', { group_name:'備取', version:1 });
  entryData = await request(entriesPath, 200, superActor);
  const confirmed = entryData.entries.find(row => row.id === entry.id);
  assert.equal(confirmed.group_name, '公開組');
  assert.equal(confirmed.version, 2);
  assert.throws(() => sqlite.prepare(
    "INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES ('dup',?, 'synthetic-member','x','x')"
  ).run(created.id), /UNIQUE/);
  // Unchecking removes the member (and later their supplement values).
  const uncheck = await request(entriesPath, 200, superActor, 'POST', { member_ids: ['synthetic-member'] });
  assert.equal(uncheck.changed, 1);
  entryData = await request(entriesPath, 200, superActor);
  assert.equal(entryData.entries.length, 1);
  assert.equal(entryData.members.find(m => m.id === 'synthetic-member-2').enrolled, false);
  await enrolling(() => request(entriesPath, 200, superActor, 'POST',
    { member_ids: ['synthetic-member', 'synthetic-member-2'] }));

  // Stage 4: permanent member profile, staff-registered, no member account.
  const profilesPath = '/api/admin/member-profiles';
  let profileData = await request(profilesPath, 200, superActor);
  assert.equal(profileData.members.length, 4);
  assert.equal(profileData.members.find(m => m.member_id === 'synthetic-member').has_profile, false);
  const profileBody = { contact: 'synthetic-contact-000',
    emergency_contact_name: '合成緊急聯絡人', emergency_contact_phone: 'synthetic-emergency-000',
    birthday: '1990-01-02', notes: '合成賽務備註', national_id: 'a2-0000 0000', nationality: 'TW', sex: 'female', version: 0 };
  const memberVersionBefore = profileData.members.find(m => m.member_id === 'synthetic-member').member_version;
  const profileCreated = await request(profilesPath + '/synthetic-member', 201, superActor, 'PUT', profileBody);
  assert.deepEqual(profileCreated, { member_id: 'synthetic-member', version: 1, created: true, member_version: memberVersionBefore });
  const profileUpdated = await request(profilesPath + '/synthetic-member', 200, superActor, 'PUT',
    { ...profileBody, contact: 'synthetic-contact-111', version: 1 });
  assert.deepEqual(profileUpdated, { member_id: 'synthetic-member', version: 2, created: false, member_version: memberVersionBefore });
  profileData = await request(profilesPath, 200, superActor);
  const mineProfile = profileData.members.find(m => m.member_id === 'synthetic-member');
  assert.equal(mineProfile.has_profile, true);
  assert.equal(mineProfile.contact, 'synthetic-contact-111');
  assert.equal(mineProfile.birthday, '1990-01-02');
  assert.equal(mineProfile.notes, '合成賽務備註');
  // 證號：清單只回報有無，單筆才有完整號碼；未送出時不變更。
  assert.equal(mineProfile.has_national_id, true);
  assert.doesNotMatch(JSON.stringify(profileData), /A200000000/);
  assert.equal((await request(profilesPath + '/synthetic-member', 200, superActor)).national_id, 'A200000000');
  assert.equal((await request(profilesPath + '/synthetic-member', 200, 'synthetic-admin')).national_id, 'A200000000', '全體幹部可查看單一隊員');
  for (const bad of ['A300000000', '1234567890', 'A20000000', 'AE00000000']) {
    const rejected = await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { national_id: bad, version: 2 });
    assert.ok(!rejected.error.includes(bad), '錯誤訊息不帶出證號');
  }
  assert.equal(mineProfile.emergency_contact_name, '合成緊急聯絡人');
  assert.equal(mineProfile.emergency_contact_phone, 'synthetic-emergency-000');
  assert.ok(!('notice_version' in mineProfile) && !('notice_confirmed_at' in mineProfile));
  assert.equal(profileData.members.find(m => m.member_id === 'synthetic-member-2').version, 0);
  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403]]) {
    // 有效幹部可看清單與單一隊員，但不能修改賽務資料。
    await request(profilesPath, actor === 'synthetic-admin' ? 200 : status, actor);
    await request(profilesPath + '/synthetic-member', status, actor, 'PUT', { ...profileBody, version: 2 });
  }
  await request(profilesPath + '/synthetic-member', 403, superActor, 'PUT', { ...profileBody, version: 2 }, 'https://other.invalid');
  await request(profilesPath + '/no-such-member', 404, superActor, 'PUT', { version: 0 });
  await request(profilesPath + '/synthetic-member', 409, superActor, 'PUT', { ...profileBody, version: 1 });
  await request(profilesPath + '/synthetic-member-2', 409, superActor, 'PUT', { version: 3 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { birthday: '1990-02-30', version: 2 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { birthday: '2999-01-01', version: 2 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { contact: 'x'.repeat(201), version: 2 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { notes: 'x'.repeat(1201), version: 2 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { emergency_contact_name: 'x'.repeat(101), version: 2 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT', { emergency_contact_phone: 'x'.repeat(41), version: 2 });
  await request(profilesPath, 405, superActor, 'POST', {});
  // Audit records the action and member only, never profile values.
  const profileAudit = sqlite.prepare("SELECT actor,action,target FROM audit_log WHERE action='member_profile.updated' ORDER BY id").all();
  assert.equal(profileAudit.length, 2);
  assert.ok(profileAudit.every(row => row.target === 'synthetic-member'));
  assert.doesNotMatch(JSON.stringify(profileAudit), /synthetic-contact|1990-01-02|合成賽務備註|A200000000/);
  assert.throws(() => sqlite.prepare(
    "INSERT INTO member_profiles(member_id,created_at,updated_at) VALUES ('synthetic-member','x','x')").run(), /UNIQUE|PRIMARY KEY/);
  // 姓名屬賽務資料：改名須帶 member_version，與 profile version 一起守衛。
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT',
    { ...profileBody, name: '', member_version: memberVersionBefore, version: 2 });
  await request(profilesPath + '/synthetic-member', 400, superActor, 'PUT',
    { ...profileBody, name: 'x'.repeat(101), member_version: memberVersionBefore, version: 2 });
  const member2Version = (await request(profilesPath, 200, superActor)).members
    .find(m => m.member_id === 'synthetic-member-2').member_version;
  await request(profilesPath + '/synthetic-member-2', 409, superActor, 'PUT',
    { name: '合成隊員乙改', member_version: member2Version + 9, version: 0 });
  assert.equal(sqlite.prepare('SELECT name FROM dispatch_members WHERE id=?').get('synthetic-member-2').name, '合成隊員乙');
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_profiles WHERE member_id=?').get('synthetic-member-2').n, 0);
  const renamed = await request(profilesPath + '/synthetic-member-2', 201, superActor, 'PUT',
    { name: '合成隊員乙改', member_version: member2Version, version: 0 });
  assert.deepEqual(renamed, { member_id: 'synthetic-member-2', version: 1, created: true, member_version: member2Version + 1 });
  assert.equal(sqlite.prepare('SELECT name FROM dispatch_members WHERE id=?').get('synthetic-member-2').name, '合成隊員乙改');
  await request(profilesPath + '/synthetic-member-2', 409, superActor, 'PUT',
    { name: '合成隊員乙', member_version: member2Version, version: 1 });
  assert.equal(sqlite.prepare('SELECT name FROM dispatch_members WHERE id=?').get('synthetic-member-2').name, '合成隊員乙改');
  assert.equal(sqlite.prepare('SELECT version FROM member_profiles WHERE member_id=?').get('synthetic-member-2').version, 1);
  await request(profilesPath + '/synthetic-member-2', 200, superActor, 'PUT',
    { name: '合成隊員乙', member_version: member2Version + 1, version: 1 });
  assert.equal(sqlite.prepare('SELECT name FROM dispatch_members WHERE id=?').get('synthetic-member-2').name, '合成隊員乙');
  assert.ok(sqlite.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='dispatch.member' AND target='synthetic-member-2'").get().n >= 2);
  // 部分更新：未送的欄位保留原值，明確送空字串才清空。
  await request(profilesPath + '/synthetic-member', 200, superActor, 'PUT', { notes: '合成賽務備註', version: 2 });
  assert.deepEqual({ ...sqlite.prepare('SELECT contact,birthday,emergency_contact_name,notes FROM member_profiles WHERE member_id=?').get('synthetic-member') },
    { contact: 'synthetic-contact-111', birthday: '1990-01-02', emergency_contact_name: '合成緊急聯絡人', notes: '合成賽務備註' }, '未送欄位不清空');
  await request(profilesPath + '/synthetic-member', 200, superActor, 'PUT', { notes: '', version: 3 });
  assert.deepEqual({ ...sqlite.prepare('SELECT contact,notes FROM member_profiles WHERE member_id=?').get('synthetic-member') },
    { contact: 'synthetic-contact-111', notes: null }, '送空字串只清該欄');
  await request(profilesPath + '/synthetic-member', 200, superActor, 'PUT', { notes: '合成賽務備註', address: '合成地址', version: 4 });

  // R2/R3: profile carries in directly; legacy values are ignored.
  entryData = await request(entriesPath, 200, superActor);
  let mineEntry = entryData.entries.find(row => row.member_id === 'synthetic-member');
  assert.equal(mineEntry.fields.find(field => field.field_id === 'national_id').value, 'A2•••••000');
  assert.doesNotMatch(JSON.stringify(entryData), /A200000000/, '名單只顯示遮罩');
  assert.deepEqual(mineEntry.missing, []);
  const contactState = mineEntry.fields.find(field => field.label === '聯絡電話');
  assert.equal(contactState.source, 'profile');
  assert.equal(contactState.value, 'synthetic-contact-111');
  const carriedId = contactState.field_id;
  const textFieldId = 'group_name';
  sqlite.prepare("INSERT INTO race_fields(id,race_id,label,field_type,required,sort_order,profile_source,created_at,updated_at) VALUES ('legacy-carried',?,'聯絡方式','text',1,1,'contact','x','x')").run(created.id);
  sqlite.prepare("INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('legacy-override',?,'legacy-carried','legacy-stale-contact','x','x')")
    .run(mineEntry.id);
  await request(entriesPath + '/' + mineEntry.id + '/values', 405, superActor, 'PUT',
    { values: { [carriedId]: 'must-not-override' } });
  assert.equal((await request(entriesPath, 200, superActor)).entries.find(e => e.id === mineEntry.id)
    .fields.find(f => f.field_id === carriedId).value, 'synthetic-contact-111');
  const otherEntry = entryData.entries.find(row => row.member_id === 'synthetic-member-2');
  await request(entriesPath + '/' + otherEntry.id, 200, superActor, 'PATCH', { group_name:'備取', version:otherEntry.version });
  assert.equal((await request(entriesPath, 200, superActor)).entries.find(e=>e.id===otherEntry.id).group_name,'備取');

  // Stage 5: expiring one-member-one-race links, no member accounts.
  const linksPath = target + '/links';
  assert.deepEqual(await request(linksPath, 200, superActor), { links: [] });
  const linkA = await request(linksPath, 201, superActor, 'POST', { member_id: 'synthetic-member' });
  const tokenA = tokenOf(linkA.url);
  assert.match(linkA.url, /^https:\/\/test\.invalid\/race-entry\/[A-Za-z0-9_-]{43}$/);
  assert.ok(Date.parse(linkA.expires_at) > Date.now() + 6 * 86400000);
  const storedA = sqlite.prepare('SELECT * FROM race_links WHERE id=?').get(linkA.id);
  assert.equal(storedA.token_hash, createHash('sha256').update(tokenA).digest('hex'));
  assert.doesNotMatch(JSON.stringify(storedA), new RegExp(tokenA.replace(/[-]/g, '\\-')));
  let linkData = await request(linksPath, 200, superActor);
  assert.equal(linkData.links.length, 1);
  assert.equal(linkData.links[0].status, 'active');
  assert.doesNotMatch(JSON.stringify(linkData), new RegExp(tokenA + '|' + storedA.token_hash));
  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403]]) {
    await request(linksPath, status, actor);
    await request(linksPath, status, actor, 'POST', { member_id: 'synthetic-member' });
    await request(linksPath + '/' + linkA.id, status, actor, 'DELETE', {});
  }
  await request(linksPath, 403, superActor, 'POST', { member_id: 'synthetic-member' }, 'https://other.invalid');
  await request(linksPath, 400, superActor, 'POST', { member_id: 'no-such-member' });
  await request(linksPath, 400, superActor, 'POST', { member_id: 'synthetic-member', days: 0 });
  await request(linksPath, 400, superActor, 'POST', { member_id: 'synthetic-member', days: 31 });
  await request(linksPath, 400, superActor, 'POST', { member_id: 'synthetic-member', days: 1.5 });

  // 舊補件連結只是導引入口：任何 token 都只轉到 /race-entry，不判斷也不透露是否有效。
  seedAccount('member-one', 'member', '5');
  seedAccount('member-two', 'member', '6');
  const memberOf = sqlite.prepare('UPDATE accounts SET member_id=? WHERE id=?');
  memberOf.run('synthetic-member', 'member-one');
  memberOf.run('synthetic-member-2', 'member-two');
  const openLink = async url => {
    const response = await raw('/race-entry/' + tokenOf(url));
    assert.equal(response.status, 303);
    assert.equal(response.headers.get('Location'), '/race-entry');
    assert.match(response.headers.get('Set-Cookie'), /^__Host-rp_race=[A-Za-z0-9_-]{43}; Max-Age=3600; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
    return response.headers.get('Set-Cookie').split(';')[0];
  };
  const races = async (actor, linkCookie, status = 200) => {
    const response = await raw('/api/me/races', { cookie: [actor && cookies[actor], linkCookie].filter(Boolean).join('; ') });
    assert.equal(response.status, status, response.text);
    return { ...JSON.parse(response.text), text: response.text, setCookie: response.headers.get('Set-Cookie') };
  };
  assert.equal((await raw('/race-entry/not-a-token')).status, 404);
  assert.equal((await raw('/race-entry/' + tokenA, { method: 'POST', body: 'x=1', origin: 'https://test.invalid' })).status, 404);
  assert.deepEqual((await races('member-one', await openLink('/race-entry/' + 'A'.repeat(43)))).link, { status: 'invalid' });
  const expiring = await request(linksPath, 201, superActor, 'POST', { member_id: 'synthetic-member-2', days: 1 });
  assert.equal(expiring.registered, true);
  sqlite.prepare('UPDATE race_links SET expires_at=? WHERE id=?').run(new Date(Date.now() - 1000).toISOString(), expiring.id);
  assert.deepEqual((await races('member-two', await openLink(expiring.url))).link, { status: 'invalid' });
  assert.equal((await request(linksPath, 200, superActor)).links.find(link => link.id === expiring.id).status, 'expired');

  // 只有連結、沒有登入：看不到任何資料，也不能寫入。
  const cookieA = await openLink(linkA.url);
  assert.equal(sqlite.prepare('SELECT last_used_at FROM race_links WHERE id=?').get(linkA.id).last_used_at, null, '未登入不算使用');
  const memberPage = await raw('/race-entry', { cookie: cookieA });
  assert.equal(memberPage.status, 200);
  assert.doesNotMatch(memberPage.text, /合成修訂賽事|合成隊員|synthetic-contact|合成緊急聯絡人|1990-01-02|A200000000/);
  await races(null, cookieA, 401);
  assert.equal((await raw('/race-entry', { method: 'POST', cookie: cookieA, body: 'profile_contact=x', origin: 'https://test.invalid' })).status, 405);
  for (const url of ['/api/me', '/api/me/reminders']) assert.equal((await raw(url, { cookie: cookieA })).status, 401);
  // 登入別的帳號：說明不符，只回自己的賽事，連結對象不外洩。
  const mismatch = await races('member-two', cookieA);
  assert.deepEqual(mismatch.link, { status: 'mismatch' });
  assert.doesNotMatch(mismatch.text, /synthetic-member|合成隊員/);
  // 本人登入：連結完成任務後清除 Cookie。
  const own = await races('member-one', cookieA);
  assert.deepEqual(own.link, { status: 'ok', race_id: created.id });
  assert.match(own.setCookie, /__Host-rp_race=; Max-Age=0/);
  assert.ok(sqlite.prepare('SELECT last_used_at FROM race_links WHERE id=?').get(linkA.id).last_used_at);
  assert.deepEqual(own.races.find(race => race.race_id === created.id), { race_id: created.id, race_name: '合成修訂賽事', group_name: '公開組', submitted: false, missing: ['選手證照片', '身分證件正面', '身分證件反面'] });
  assert.doesNotMatch(own.text, /synthetic-contact|0900000000|1990-01-02|A200000000/, '只有欄位名稱，沒有內容');

  // 補件沿用本人資料 API：不能指定隊員，也不能改組別、備註、角色或名單。
  const versions = sqlite.prepare('SELECT m.version AS member_version,p.version AS profile_version FROM dispatch_members m JOIN member_profiles p ON p.member_id=m.id WHERE m.id=?');
  const patchSelf = (body, status = 200) => request('/api/me', status, 'member-one', 'PATCH', { ...versions.get('synthetic-member'), ...body });
  for (const extra of [{ member_id: 'synthetic-member-2' }, { group_name: '備取' }, { notes: 'x' }, { active: false }, { role: 'super' }, { boat: 'x' }]) await patchSelf({ contact: 'must-not-save', ...extra }, 400);
  await patchSelf({ contact: 'must-not-save', birthday: '2999-01-01' }, 400);
  await patchSelf({ contact: 'must-not-save', profile_version: 99 }, 409);
  await request(entriesPath, 403, 'member-one');
  await request(entriesPath + '/' + mineEntry.id, 403, 'member-one', 'PATCH', { group_name: '備取', version: mineEntry.version });
  assert.equal(sqlite.prepare('SELECT contact FROM member_profiles WHERE member_id=?').get('synthetic-member').contact, 'synthetic-contact-111');
  // 還沒送件時，必要欄位不能改成空白，並說明是哪一場；更正內容不受影響。
  assert.match((await patchSelf({ emergency_contact_phone: '' }, 409)).error, /合成修訂賽事/);
  assert.match((await patchSelf({ contact: '' }, 400)).error, /不能留空/);
  sqlite.exec("UPDATE member_profiles SET contact=NULL,emergency_contact_phone=NULL WHERE member_id='synthetic-member'");
  assert.deepEqual((await races('member-one')).races.find(race => race.race_id === created.id).missing, ['聯絡電話', '緊急聯絡人電話', '選手證照片', '身分證件正面', '身分證件反面']);
  const reminder = (await request('/api/me/reminders', 200, 'member-one')).reminders.find(item => item.key === 'races');
  assert.deepEqual(reminder.action, { label: '前往補件', url: '/race-entry' });
  assert.ok(reminder.items.some(item => item === '合成修訂賽事：尚缺聯絡電話、緊急聯絡人電話、選手證照片、身分證件正面、身分證件反面'), JSON.stringify(reminder));
  await patchSelf({ contact: 'synthetic-contact-r2', emergency_contact_name: '合成緊急聯絡人', emergency_contact_phone: '0900000000', birthday: '1990-01-02' });
  assert.deepEqual((await races('member-one')).races.find(race => race.race_id === created.id).missing, ['選手證照片', '身分證件正面', '身分證件反面']);
  entryData = await request(entriesPath, 200, superActor);
  mineEntry = entryData.entries.find(row => row.member_id === 'synthetic-member');
  assert.deepEqual(mineEntry.missing, [], '幹部名單同步更新');
  assert.equal(mineEntry.fields.find(field => field.field_id === carriedId).value, 'synthetic-contact-r2');
  assert.equal(mineEntry.group_name, '公開組');
  assert.equal(entryData.entries.find(row => row.member_id === 'synthetic-member-2').group_name, '備取');
  assert.equal(sqlite.prepare('SELECT value FROM race_field_values WHERE id=?').get('legacy-override').value, 'legacy-stale-contact');
  const storedProfile = sqlite.prepare('SELECT * FROM member_profiles WHERE member_id=?').get('synthetic-member');
  assert.deepEqual([storedProfile.national_id, storedProfile.notes], ['A200000000', profileBody.notes]);
  // 沒填證號：幹部與本人都列為缺件。
  sqlite.exec("UPDATE member_profiles SET national_id=NULL WHERE member_id='synthetic-member'");
  assert.deepEqual((await request(entriesPath, 200, superActor)).entries.find(row => row.member_id === 'synthetic-member').missing.length, 1);
  assert.match((await races('member-one')).text, /身分證字號／居留證號碼/);
  sqlite.exec("UPDATE member_profiles SET national_id='A200000000' WHERE member_id='synthetic-member'");
  const selfAudit = JSON.stringify(sqlite.prepare("SELECT * FROM audit_log WHERE action='member.self_updated'").all());
  assert.doesNotMatch(selfAudit, /synthetic-contact|0900000000|1990-01-02/);

  // 重發會撤銷舊連結；撤銷後即使本人登入也只當作無效連結。
  const linkB = await request(linksPath, 201, superActor, 'POST', { member_id: 'synthetic-member-2' });
  assert.equal((await races('member-two', await openLink(linkB.url))).link.status, 'ok');
  const linkA2 = await request(linksPath, 201, superActor, 'POST', { member_id: 'synthetic-member' });
  assert.equal((await races('member-one', cookieA)).link.status, 'invalid');
  const cookieA2 = await openLink(linkA2.url);
  assert.deepEqual(await request(linksPath + '/' + linkA2.id, 200, superActor, 'DELETE', {}), { ok: true });
  await request(linksPath + '/' + linkA2.id, 409, superActor, 'DELETE', {});
  await request(linksPath + '/00000000-0000-0000-0000-000000000000', 404, superActor, 'DELETE', {});
  assert.equal((await races('member-one', cookieA2)).link.status, 'invalid');
  const linkAudit = sqlite.prepare(
    "SELECT actor,action,target FROM audit_log WHERE action LIKE 'race_link.%' ORDER BY id").all();
  assert.deepEqual(linkAudit.map(row => row.action),
    ['race_link.created', 'race_link.created', 'race_link.created', 'race_link.created', 'race_link.revoked']);
  assert.doesNotMatch(JSON.stringify(linkAudit),
    new RegExp([tokenA, tokenOf(linkB.url), tokenOf(linkA2.url), storedA.token_hash].join('|')));
  assert.throws(() => sqlite.prepare(
    "INSERT INTO race_links(id,token_hash,race_id,member_id,expires_at,created_by,created_at) VALUES ('dup',?,?,?,'2999-01-01','x','x')"
  ).run(storedA.token_hash, created.id, 'synthetic-member'), /UNIQUE/);


  // One-click synthetic demo data for staff trial runs (idempotent).
  const seedPath = path + '/seed-demo';
  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403]]) {
    await request(seedPath, status, actor, 'POST', {});
  }
  await request(seedPath, 403, superActor, 'POST', {}, 'https://other.invalid');
  await request(seedPath, 405, superActor);
  const seeded = await request(seedPath, 201, superActor, 'POST', {});
  assert.equal(seeded.changed, true);
  assert.deepEqual(seeded.created, { race: true, member: true, profile: true, entry: true,
     });
  assert.ok(seeded.race_id && seeded.member_id && seeded.entry_id);
  const demoRace = (await request(path, 200, superActor)).races.find(race => race.id === seeded.race_id);
  assert.equal(demoRace.name, '範例賽事（測試）');
  assert.equal(demoRace.status, 'draft');
  const demoFields = (await request(path + '/' + seeded.race_id + '/fields', 200, superActor)).fields;
  assert.deepEqual(demoFields.map(field => [field.label, field.field_type, field.required, field.profile_source]),
    [['姓名', 'text', true, 'name'], ['國籍', 'text', true, 'nationality'], ['生理性別', 'text', true, 'sex'], ['身分證字號／居留證號碼', 'text', true, 'national_id'], ['聯絡電話', 'text', true, 'contact'],
     ['緊急聯絡人', 'text', true, 'emergency_name'],
     ['緊急聯絡人電話', 'text', true, 'emergency_phone'],
     ['生日', 'date', true, 'birthday'], ['居住地址', 'text', true, 'address'], ['參賽組別', 'select', true, null]]);
  assert.deepEqual(demoFields.at(-1).options, ['公開組', '混合組', '女子組']);
  let demoEntries = await request(path + '/' + seeded.race_id + '/entries', 200, superActor);
  assert.equal(demoEntries.entries.length, 1);
  const demoEntry = demoEntries.entries[0];
  assert.equal(demoEntry.id, seeded.entry_id);
  assert.equal(demoEntry.member_name, '測試隊員');
  assert.equal(demoEntry.member_nickname, '測試');
  assert.equal(demoEntry.member_active, false);
  assert.deepEqual(demoEntry.missing, ['居住地址', '參賽組別']);
  assert.deepEqual(demoEntry.fields.filter(field => field.source === 'profile').map(field => field.label),
    ['姓名', '國籍', '生理性別', '身分證字號／居留證號碼', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日']);
  assert.equal(demoEntry.fields.find(field => field.label === '緊急聯絡人').value, '測試緊急聯絡人（合成資料）');
  assert.equal(demoEntry.fields.find(field => field.label === '緊急聯絡人電話').value, 'demo-emergency-phone-000');
  assert.equal(demoEntry.profile.emergency_contact_name, '測試緊急聯絡人（合成資料）');
  assert.equal(demoEntry.profile.emergency_contact_phone, 'demo-emergency-phone-000');
  const demoMember = demoEntries.members.find(member => member.id === seeded.member_id);
  assert.equal(demoMember.active, false);
  assert.equal(demoMember.enrolled, true);
  const demoProfile = (await request(profilesPath, 200, superActor)).members
    .find(member => member.member_id === seeded.member_id);
  assert.equal(demoProfile.has_profile, true);
  assert.match(demoProfile.notes, /測試資料（合成，可刪除）/);
  assert.equal(sqlite.prepare('SELECT notes FROM dispatch_members WHERE id=?').get(seeded.member_id).notes, '');
  assert.equal(demoProfile.active, false);
  // Seeding again creates nothing and writes no second audit row.
  const reseeded = await request(seedPath, 200, superActor, 'POST', {});
  assert.equal(reseeded.changed, false);
  assert.deepEqual(reseeded.created, { race: false, member: false, profile: false, entry: false });
  assert.equal(reseeded.race_id, seeded.race_id);
  assert.equal(reseeded.entry_id, seeded.entry_id);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM race_events WHERE name='範例賽事（測試）'").get().n, 1);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM dispatch_members WHERE name='測試隊員'").get().n, 1);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM race_fields WHERE race_id=?').get(seeded.race_id).n, 0);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM race_entries WHERE race_id=?').get(seeded.race_id).n, 1);
  const seedAudit = sqlite.prepare(
    "SELECT actor,action,target FROM audit_log WHERE action='race_demo.seeded' ORDER BY id").all();
  assert.equal(seedAudit.length, 1);
  assert.equal(seedAudit[0].target, seeded.race_id);
  assert.doesNotMatch(JSON.stringify(seedAudit), /demo-contact|2000-01-01/);
  // Removing the demo entry and seeding again restores only the entry.
  await request(path + '/' + seeded.race_id + '/entries/' + seeded.entry_id, 200, superActor,
    'DELETE', { version: demoEntry.version });
  const restored = await request(seedPath, 201, superActor, 'POST', {});
  assert.deepEqual(restored.created, { race: false, member: false, profile: false, entry: true });
  demoEntries = await request(path + '/' + seeded.race_id + '/entries', 200, superActor);
  assert.deepEqual(demoEntries.entries[0].missing, ['居住地址', '參賽組別']);
  assert.equal(sqlite.prepare(
    "SELECT count(*) AS n FROM audit_log WHERE action='race_demo.seeded'").get().n, 2);
  // Reopen the local file and reload via the Worker API, not an in-memory UI cache.
  sqlite.close();
  sqlite = new DatabaseSync(dbPath);
  rows = (await request(path, 200, superActor)).races;
  const edited = rows.find(race => race.id === created.id);
  assert.equal(rows.length, 3);
  assert.equal(edited.name, '合成修訂賽事');
  assert.equal(edited.supplement_deadline, undefined);
  assert.deepEqual(edited.groups,draft.groups);
  assert.equal(edited.status, 'draft');
  assert.equal(edited.version, 2);
  const raceActions = sqlite.prepare("SELECT action FROM audit_log WHERE target=? ORDER BY id").all(created.id).map(row => row.action);
  assert.ok(raceActions.includes('race_entry.group_updated'));
  assert.ok(raceActions.includes('race_link.revoked'));
  assert.ok(!raceActions.some(action=>action.startsWith('race_field.')));
  assert.doesNotMatch(JSON.stringify(await request('/api/dispatch', 401)), /合成修訂賽事|範例賽事|測試隊員|race_events|synthetic-contact|demo-contact|member_profiles|race_links|race-entry|synthetic-supplement/);
  const exported = await request('/api/admin/export', 200, superActor);
  assert.equal(exported.races, undefined);
  assert.doesNotMatch(JSON.stringify(exported), /合成修訂賽事|範例賽事|合成尚未公布簡章|合成欄位甲修訂|參賽組別|race_entries|interested|synthetic-contact|demo-contact|member_profiles|1990-01-02|2000-01-01|race_links|race-entry|synthetic-supplement|race_field_values|合成賽務備註|舊主檔備註/);
  assert.equal(exported.member_profiles, undefined);

  // Exercise the actual served admin script's tab selection and form/list rendering.
  // A small DOM stub is enough to check markup wiring, not a browser interaction test.
  const source = await request('/admin.js', 200);
  assert.match(await request('/central?admin=races', 200), /src="\/admin\.js\?v=[0-9a-f]{12}"/);
  const panel = { isConnected: true, innerHTML: '' };
  const stub = { document: { querySelector: selector => selector === "[data-race-roster-pages]" ? { innerHTML: "" } : panel, querySelectorAll: () => [], addEventListener() {}, body: { dataset: {} } }, window: { addEventListener() {} },
    location: { search: '?admin=races' }, URLSearchParams, Intl,
    fetch: (url, config) => worker.fetch(new Request('https://test.invalid' + url, {
      ...config, headers: { Cookie: cookies[superActor] },
    }), env) };
  const context = vm.createContext(stub);
  vm.runInContext(browserI18n(), context);
  vm.runInContext(source.slice(0, source.indexOf("app.addEventListener('submit'")), context);
  assert.equal(vm.runInContext("initialAdminTab()", context), 'races');
  // Member creation from the members page reuses the dispatch roster API.
  const newMember = await request('/api/admin/dispatch/member', 200, superActor, 'POST',
    { name: '合成新隊員', nickname: '新隊員', weight: '70.5', preference: 'L', notes: '合成備註', active: true });
  assert.ok(newMember.id);
  assert.equal(sqlite.prepare('SELECT name FROM dispatch_members WHERE id=?').get(newMember.id).name, '合成新隊員');
  await request('/api/admin/dispatch/member', 400, superActor, 'POST', { name: '', nickname: '' });
  await request('/api/admin/dispatch/member', 400, superActor, 'POST', { name: '合成', weight: 'abc' });
  await request('/api/admin/dispatch/member', 401, undefined, 'POST', { name: '合成' });
  const profilesAfterCreate = (await request(profilesPath, 200, superActor)).members;
  assert.ok(profilesAfterCreate.some(m => m.member_id === newMember.id && m.has_profile && m.notes === '合成備註'));
  assert.equal(sqlite.prepare('SELECT notes FROM dispatch_members WHERE id=?').get(newMember.id).notes, '');
  assert.equal(vm.runInContext("adminTabs({ role:'super' }).some(([key]) => key==='races')", context), true);
  assert.equal(vm.runInContext("adminTabs({ role:'admin', permissions:[], raceOfficer:true }).map(([key]) => key).sort().join()", context), 'activities,home,member-list,races');
  assert.equal(vm.runInContext("adminTabs({ role:'admin', permissions:[] }).map(([key]) => key).join()", context), 'home,member-list');
  assert.match(vm.runInContext("raceForm({ name:'<測試>', interest_deadline:'2027-03-01T18:30' })", context), /&lt;測試&gt;/);
  vm.runInContext("session.account = { role:'super' }; session.tab = 'races'", context);
  await vm.runInContext('showRaces()', context);
  assert.match(panel.innerHTML, /合成修訂賽事/);
  assert.doesNotMatch(panel.innerHTML, /尚未設定/);
  assert.match(panel.innerHTML, /data-action="edit-race"/);
  assert.doesNotMatch(panel.innerHTML, /data-action="race-fields"/);
  assert.match(panel.innerHTML, /建立測試賽事與隊員/);
  assert.match(panel.innerHTML, /data-action="seed-race-demo"/);
  assert.match(panel.innerHTML, /指派賽務/);
  assert.match(panel.innerHTML, /data-form="race-officers"/);
  assert.match(panel.innerHTML, /匯出名單 CSV/);
  assert.doesNotMatch(panel.innerHTML, /標記已送件/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-submission"/);
  assert.match(panel.innerHTML, /範例賽事（測試）/);
  await vm.runInContext(`showRaceEntries('${created.id}')`, context);
  assert.match(panel.innerHTML, /id="race-entry-query"/);
  assert.match(panel.innerHTML, /id="race-entry-filter"/);
  assert.equal(vm.runInContext("raceEntryMatches({member_name:'合成姓名',member_nickname:'測試',submitted:false,missing:['地址'],attachments:[]}, '#007', 'missing', 7)", context), true);
  assert.equal(vm.runInContext("raceEntryMatches({member_name:'合成姓名',member_nickname:'測試',submitted:true,missing:[],attachments:[]}, '測試', 'missing', 7)", context), false);
  assert.equal(vm.runInContext("raceEntryMatches({member_name:'合成姓名',member_nickname:'測試',submitted:false,missing:['地址'],attachments:[]}, '其他人', 'all', 7)", context), false);
  assert.match(panel.innerHTML, /報名名單/);
  assert.match(panel.innerHTML, /合成隊員/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-entry-process"/);
  assert.match(panel.innerHTML, /data-form="race-entry-group"/);
  assert.doesNotMatch(panel.innerHTML, /<button class="subtle">儲存補件值/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-attachment-upload"/);
  assert.doesNotMatch(panel.innerHTML, /對應欄位/);
  assert.doesNotMatch(panel.innerHTML, /處理狀態/);
  assert.doesNotMatch(panel.innerHTML, />上傳選手證照片<\/button>|>更新處理狀態<\/button>/);
  assert.match(panel.innerHTML, /<button class="danger" type="button" data-action="remove-race-entry"/);
  assert.match(source, /form\.dataset\.form === 'race-attachment-upload'/);
  assert.match(source, /form\.dataset\.form === 'race-entry-group'/);
  assert.match(source, /admin\.race_photo_uploaded/);
  assert.match(source, /races\.race_division_saved/);
  assert.ok(source.indexOf('const formData = new FormData(form)') <
    source.indexOf('controls.forEach(control => { control.disabled = true; })'),
    'admin captures FormData before disabling upload controls');
  assert.doesNotMatch(source, /case 'race-attachment-upload':|case 'race-entry-process':/);
  assert.match(panel.innerHTML, /尚缺：.*聯絡電話/);
  assert.match(panel.innerHTML, /隊員補件限時連結/);
  assert.match(panel.innerHTML, /data-form="race-link"/);
  assert.match(panel.innerHTML, /產生個人補件連結/);
  assert.match(panel.innerHTML, /data-action="revoke-race-link"/);
  assert.doesNotMatch(panel.innerHTML, /race-entry\/[A-Za-z0-9_-]{43}/);
  // One list for all staff; both old URLs resolve to the same list.
  assert.equal(vm.runInContext("adminTabs({ role:'super' }).some(([key]) => key==='members')", context), false);
  for (const search of ['?admin=members', '?dispatch=1&tab=members']) {
    stub.location.search = search;
    assert.equal(vm.runInContext('initialAdminTab()', context), 'member-list');
  }
  stub.location.search = '?admin=races';
  vm.runInContext("session.tab = 'member-list'", context);
  for (const account of [
    { role:'super' }, { role:'admin', permissions:['member_management'] },
    { role:'admin', permissions:['dispatch'] }, { role:'admin', permissions:['race'] }, { role:'admin', permissions:[] }
  ]) {
    context.sessionAccount = account;
    vm.runInContext('session.account = sessionAccount', context);
    await vm.runInContext('showMemberList()', context);
    assert.match(panel.innerHTML, /id="member-list-query"/);
    assert.match(panel.innerHTML, /data-action="new-member"/);
    assert.match(panel.innerHTML, /data-action="member-tags-open"/);
    const manages = account.role === 'super' || account.permissions.includes('member_management');
    if (manages) {
      assert.match(panel.innerHTML, /data-admin-fold="member-import"[^>]*><summary>批次貼上隊員/);
      assert.doesNotMatch(panel.innerHTML, /data-admin-fold="member-import"[^>]*\bopen\b/);
      assert.match(panel.innerHTML, /data-form="member-import"/);
      assert.match(panel.innerHTML, /姓名或暱稱只有一筆相符時，允許更新該隊員/);
    } else {
      assert.doesNotMatch(panel.innerHTML, /data-form="member-import"/);
    }
    assert.doesNotMatch(panel.innerHTML, /前往隊員清單/);
  }
  vm.runInContext("session.account = { role:'super' }", context);
  // Member list is a tab for every staff account with search, status filter and pagination.
  assert.equal(vm.runInContext("adminTabs({ role:'super' }).some(([key]) => key==='member-list')", context), true);
  assert.equal(vm.runInContext("adminTabs({ role:'admin' }).some(([key]) => key==='member-list')", context), true, '所有幹部都能看基本清單');
  assert.equal(vm.runInContext(`filterMembers([
    { name:'合成甲', nickname:'甲', active:true }, { name:'合成乙', nickname:'', active:false },
    { name:'其他', nickname:'甲乙', active:true }], '甲', 'all').length`, context), 2);
  assert.equal(vm.runInContext(`filterMembers([
    { name:'合成甲', nickname:'', active:true }, { name:'合成乙', nickname:'', active:false }], '', 'inactive').length`, context), 1);
  assert.equal(vm.runInContext("paginateMembers(Array.from({length:65},(_,i)=>i), 3).items.length", context), 10);
  assert.equal(vm.runInContext("paginateMembers(Array.from({length:65},(_,i)=>i), 7).items.length", context), 5);
  assert.equal(vm.runInContext("paginateMembers(Array.from({length:65},(_,i)=>i), 99).page", context), 7);
  assert.equal(vm.runInContext("paginateMembers([], 1).pages", context), 1);
  // 公告依狀態獨立分頁：10 則不分頁、超過 10 則才出現翻頁，刪除最後一頁後回到有效頁。
  vm.runInContext(`session.notices = [
    ...Array.from({length:11}, (_,i) => ({id:'active-'+i, visible:true, publish_date:'2000-01-01'})),
    ...Array.from({length:12}, (_,i) => ({id:'scheduled-'+i, visible:true, publish_date:'2999-01-01'})),
    ...Array.from({length:10}, (_,i) => ({id:'ended-'+i, visible:true, publish_date:'2000-01-01', end_date:'2000-01-02'})),
    ...Array.from({length:1}, (_,i) => ({id:'hidden-'+i, visible:false, publish_date:'2000-01-01'}))
  ].map(n => ({title:n.id, category:'合成', body:'內容', viewer_scope:'member', ...n})); renderNotices();`, context);
  const noticeCount = status => [...panel.innerHTML.matchAll(new RegExp('data-action="edit-notice" data-id="' + status + '-[0-9]+"', 'g'))].length;
  assert.deepEqual(['active','scheduled','ended','hidden'].map(noticeCount), [10,10,10,1]);
  assert.match(panel.innerHTML, /data-action="notice-page" data-group="active"/);
  assert.match(panel.innerHTML, /data-action="notice-page" data-group="scheduled"/);
  assert.doesNotMatch(panel.innerHTML, /data-action="notice-page" data-group="(?:ended|hidden)"/);
  await vm.runInContext("noticesAdminClick('notice-page', '', {dataset:{group:'active',page:'2'}})", context);
  assert.deepEqual(['active','scheduled','ended','hidden'].map(noticeCount), [1,10,10,1]);
  assert.match(panel.innerHTML, /data-id="active-10"/);
  await vm.runInContext("noticesAdminClick('notice-page', '', {dataset:{group:'scheduled',page:'2'}})", context);
  assert.deepEqual(['active','scheduled'].map(noticeCount), [1,2]);
  vm.runInContext("session.notices = session.notices.filter(n => n.id !== 'active-10'); renderNotices()", context);
  assert.deepEqual(['active','scheduled'].map(noticeCount), [10,2]);
  assert.equal(vm.runInContext("session.noticePages.active", context), 1);
  assert.match(panel.innerHTML, /data-admin-fold="notices:scheduled" open/);
  // 後台財務、訓練與排船：各自分頁不改全量資料、跨頁選取、權限或管理入口。
  vm.runInContext(`feeState.items = [
    ...Array.from({length:11}, (_,i)=>({id:'fee-a-'+i,name:'合成應繳'+i,active:true})),
    ...Array.from({length:12}, (_,i)=>({id:'fee-i-'+i,name:'合成停用'+i,active:false}))
  ].map(f=>({fee_kind:'required',default_amount:100,total_amount:500,paid_total:200,paid_count:2,member_count:5,mismatch_count:1,review_count:1,...f})); renderFeeItems();`,context);
  const actionCount = (html, action, prefix, attr='data-action') => [...html.matchAll(new RegExp(attr+'="'+action+'" data-id="'+prefix+'[0-9]+"','g'))].length;
  assert.deepEqual(['fee-a-','fee-i-'].map(prefix=>actionCount(panel.innerHTML,'fee-roster',prefix)),[10,10]);
  assert.match(panel.innerHTML,/data-admin-fold="fees:items:active" open/);
  assert.match(panel.innerHTML,/data-action="fee-item-page"/);
  assert.match(panel.innerHTML,/金額不符/);
  await vm.runInContext("feesAdminClick('fee-item-page','',{dataset:{group:'active',page:'2'}})", context);
  assert.deepEqual(['fee-a-','fee-i-'].map(prefix=>actionCount(panel.innerHTML,'fee-roster',prefix)),[1,10]);
  // 實際日期分組與同一批跨頁勾選；唯讀排船幹部沒有代填／出席按鈕。
  vm.runInContext(`session.account = { role:'super' };
    const syntheticDay = delta => new Date(Date.parse(today()+'T00:00:00Z')+delta*86400000).toISOString().slice(0,10);
    trainingState.season = {season:{id:'synthetic-season'}, today:today(),days:[
      ...Array.from({length:11},(_,i)=>({id:'near-'+i,practice_date:syntheticDay(i),state:'open'})),
      ...Array.from({length:12},(_,i)=>({id:'later-'+i,practice_date:syntheticDay(14+i),state:'not_open'})),
      {id:'past-0',practice_date:syntheticDay(-1),state:'closed'}
    ].map(day=>({counts:{yes:2,no:0,maybe:0,none:1},attendance_state:'upcoming',opens_at:'2027-01-01T00:00:00Z',closes_at:'2027-01-01T12:00:00Z',...day}))};
    trainingState.picked.add('near-0'); renderTrainingDayGroups();`,context);
  assert.deepEqual(['near-','later-','past-'].map(prefix=>actionCount(panel.innerHTML,'training-day',prefix)),[10,10,1]);
  assert.match(panel.innerHTML,/data-training-row="near-0"[^>]*checked/);
  await vm.runInContext("trainingAdminClick('training-day-page','',{dataset:{group:'near',page:'2'}})",context);
  assert.deepEqual(['near-','later-','past-'].map(prefix=>actionCount(panel.innerHTML,'training-day',prefix)),[1,10,1]);
  vm.runInContext("trainingState.picked.add('near-10')",context);
  await vm.runInContext("trainingAdminClick('training-day-page','',{dataset:{group:'near',page:'1'}})",context);
  assert.match(panel.innerHTML,/data-training-row="near-0"[^>]*checked/);
  assert.equal(vm.runInContext("trainingState.picked.size",context),2);
  // 勾選第一筆不得自動展開批次表單；計數與預覽按鈕即時同步。
  const pickedCount = { textContent: '' }, batchApply = { disabled: true }, batchFold = { open: false };
  const originalQuery = stub.document.querySelector;
  stub.document.querySelector = selector => ({ '[data-training-picked]':pickedCount, '[data-training-apply]':batchApply, '[data-training-batch]':batchFold })[selector] ?? panel;
  vm.runInContext("trainingState.picked.clear(); trainingAdminChange({dataset:{trainingRow:'near-0'},checked:true})",context);
  assert.equal(pickedCount.textContent,1);
  assert.equal(batchApply.disabled,false);
  assert.equal(batchFold.open,false);
  vm.runInContext("trainingAdminChange({dataset:{trainingRow:'near-0'},checked:false})",context);
  assert.equal(pickedCount.textContent,0);
  assert.equal(batchApply.disabled,true);
  assert.equal(batchFold.open,false);
  stub.document.querySelector = originalQuery;
  const readOnlyDays = vm.runInContext("trainingDayGroups(trainingState.season.days,false)",context);
  assert.doesNotMatch(readOnlyDays,/data-training-row|data-action="attendance-open"/);
  assert.match(readOnlyDays,/data-action="training-day"/);
  // 活動名單翻頁只隱藏既有節點，採買草稿不會因翻頁而被重建。
  const rosterRows = Array.from({length:23},(_,i)=>({hidden:false, draft:i===0?'合成草稿':null}));
  const rosterControls = {innerHTML:''};
  const activityTarget = {querySelectorAll:()=>rosterRows, querySelector:()=>rosterControls};
  const beforeRosterQuery = stub.document.querySelector, beforeRosterQueryAll = stub.document.querySelectorAll;
  stub.document.querySelector = selector => selector === '#activity-members' ? activityTarget : panel;
  vm.runInContext("activityState.rosterPage=1; filterActivityRosterPage()", context);
  assert.equal(rosterRows.filter(row=>!row.hidden).length,10);
  await vm.runInContext("activitiesAdminClick('activity-roster-page','',{dataset:{page:'3'}})",context);
  assert.equal(rosterRows.filter(row=>!row.hidden).length,3);
  assert.equal(rosterRows[0].hidden,true);
  await vm.runInContext("activitiesAdminClick('activity-roster-page','',{dataset:{page:'1'}})",context);
  assert.equal(rosterRows[0].draft,'合成草稿');
  assert.equal(rosterRows[0].hidden,false);
  assert.match(rosterControls.innerHTML,/data-action="activity-roster-page"/);
  // 賽務全選只包含符合篩選的未送件者，跨頁保留，改篩選清除不符者。
  const raceRows = Array.from({length:23},(_,i)=>{
    const box = {checked:false,dataset:{submission:'synthetic-entry-'+i}};
    return {dataset:{raceEntryRow:'synthetic-entry-'+i},hidden:false,box,querySelector:()=>box};
  });
  const raceCount = {}, raceSelected = {}, racePages = {innerHTML:''};
  stub.document.querySelector = selector => ({ '[data-race-roster-count]':raceCount, '[data-race-selected-count]':raceSelected, '[data-race-roster-pages]':racePages })[selector] ?? panel;
  stub.document.querySelectorAll = selector => {
    if(selector==='[data-race-entry-row]') return raceRows;
    if(selector==='[data-race-entry-row][data-roster-match="true"] [data-submission]') return raceRows.filter(row=>row.dataset.rosterMatch==='true').map(row=>row.box);
    if(selector==='[data-submission]:checked') return raceRows.map(row=>row.box).filter(box=>box.checked);
    return [];
  };
  vm.runInContext(`const oldRaceEntries=session.raceEntries,oldRaceMembers=session.raceMembers;
    session.raceEntries=Array.from({length:23},(_,i)=>({id:'synthetic-entry-'+i,member_id:'synthetic-race-member-'+i,member_name:i<20?'合成甲':'合成乙',submitted:i===0,missing:[],attachments:[]}));
    session.raceMembers=session.raceEntries.map((e,i)=>({id:e.member_id,serial_no:i+1}));
    Object.assign(raceRosterView,{query:'',filter:'all',page:1}); filterRaceRoster();`,context);
  assert.equal(raceRows.filter(row=>!row.hidden).length,10);
  await vm.runInContext("racesAdminClick('select-unsubmitted','',{})",context);
  assert.equal(raceRows.filter(row=>row.box.checked).length,22);
  assert.match(raceSelected.textContent,/22/);
  await vm.runInContext("racesAdminClick('race-roster-page','',{dataset:{page:'3'}})",context);
  assert.equal(raceRows.filter(row=>!row.hidden).length,3);
  assert.equal(raceRows.filter(row=>row.box.checked).length,22);
  vm.runInContext("raceRosterView.query='合成乙'; filterRaceRoster()",context);
  assert.equal(raceRows.filter(row=>!row.hidden).length,3);
  assert.equal(raceRows.filter(row=>row.box.checked).length,3);
  assert.match(raceCount.textContent,/3/);
  await vm.runInContext("racesAdminClick('clear-race-selection','',{})",context);
  assert.equal(raceRows.filter(row=>row.box.checked).length,0);
  assert.match(raceSelected.textContent,/0/);
  vm.runInContext("session.raceEntries=oldRaceEntries; session.raceMembers=oldRaceMembers; resetRaceRoster(); resetActivityView()",context);
  stub.document.querySelector=beforeRosterQuery;
  stub.document.querySelectorAll=beforeRosterQueryAll;
  // 應收異動紀錄獨立分頁；不更動目前應繳名單的頁碼。
  vm.runInContext(`feeState.history=Array.from({length:11},(_,i)=>({serial_no:i+1,name:'合成異動'+i,previous_amount:100,next_amount:200,reason:'synthetic',changed_at:'2027-01-01T00:00:00Z'})); feeState.historyPage=1; feeState.entryPage=3;`,context);
  const historyFirst=vm.runInContext("feeHistoryRows()",context);
  assert.equal((historyFirst.match(/<li>/g)||[]).length,10);
  assert.match(historyFirst,/data-action="fee-history-page"/);
  vm.runInContext("feeState.historyPage=2",context);
  assert.equal((vm.runInContext("feeHistoryRows()",context).match(/<li>/g)||[]).length,1);
  assert.equal(vm.runInContext("feeState.entryPage",context),3);
  // 船次跨頁選取使用同一個 Set，公布確認仍從全量船次取值。
  vm.runInContext(readFileSync(new URL('../modules/dispatch/table.js', import.meta.url),'utf8'),context);
  vm.runInContext(await request('/dispatch.js', 200),context);
  vm.runInContext(`dispatch.data = {practices:[
    ...Array.from({length:11},(_,i)=>({id:'practice-a-'+i,date:syntheticDay(i),starts:'09:00',ends:'10:30',venue:'合成'})),
    ...Array.from({length:11},(_,i)=>({id:'practice-p-'+i,date:syntheticDay(-i-1),starts:'09:00',ends:'10:30',venue:'合成'}))
  ]}; dispatch.data.boats = dispatch.data.practices.map(p=>({id:'boat-'+p.id,practiceId:p.id,name:'合成船',rows:1,seats:[],links:[],weights:weightSummary([],null)}));
  dispatch.selection.add('boat-practice-a-0');`,context);
  const dispatchList = () => vm.runInContext("dispatchSessionGroups(dispatch.data.practices)",context);
  const firstBoats = dispatchList();
  assert.deepEqual(['practice-a-','practice-p-'].map(prefix=>actionCount(firstBoats,'open-board',prefix,'data-d')),[10,10]);
  assert.match(firstBoats,/name="batchBoat" value="boat-practice-a-0"[^>]*checked/);
  vm.runInContext("dispatch.sessionPages.upcoming=2; dispatch.selection.add('boat-practice-a-10')",context);
  const nextBoats = dispatchList();
  assert.deepEqual(['practice-a-','practice-p-'].map(prefix=>actionCount(nextBoats,'open-board',prefix,'data-d')),[1,10]);
  assert.match(nextBoats,/name="batchBoat" value="boat-practice-a-10"[^>]*checked/);
  const publishBoth = vm.runInContext("publishForm([...dispatch.selection])",context);
  assert.match(publishBoth,/name="publishBoat" value="boat-practice-a-0"/);
  assert.match(publishBoth,/name="publishBoat" value="boat-practice-a-10"/);


  vm.runInContext("session.tab = 'member-list'", context);
  await vm.runInContext('showMemberList()', context);
  assert.match(panel.innerHTML, /id="member-list-query"/);
  assert.match(panel.innerHTML, /id="member-list-query"/);
  assert.match(panel.innerHTML, /id="member-list-status"/);
  assert.match(panel.innerHTML, /符合條件 \d+ 位/);
  assert.match(panel.innerHTML, /每頁 10 位/);
  // Row thumbnail: latest image attachment shows a small preview linking to
  // the inline original; members without one keep a placeholder (PDF-only says PDF).
  vm.runInContext(`session.savedProfiles = session.memberProfiles;
    session.memberProfiles = [
      { member_id:'thumb-1', serial_no:1, name:'合成縮圖', nickname:'縮圖', active:true, has_profile:true,
        latest_image_attachment_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', line_contact_id:'synthetic-line', instagram_account:'synthetic.ig', line_avatar:'https://profile.line-scdn.net/synthetic-avatar' },
      { member_id:'thumb-2', serial_no:2, name:'合成無圖', nickname:'無圖', active:true, has_profile:false,
        latest_image_attachment_id:null },
      { member_id:'thumb-3', serial_no:3, name:'合成文件', nickname:'文件', active:true, has_profile:true,
        latest_image_attachment_id:null, has_attachment:true }];
    session.memberListQuery = ''; session.memberListStatus = 'all'; session.memberListPage = 1`, context);
  const thumbResults = vm.runInContext('memberListResults()', context);
  assert.match(thumbResults, /class="member-thumb" src="\/api\/admin\/member-profiles\/thumb-1\/attachments\/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\?inline=1"/);
  assert.match(thumbResults, /target="_blank"/);
  assert.match(thumbResults, /aria-label="尚無選手證照片">無照片</);
  assert.match(thumbResults, /aria-label="選手證照片為 PDF 檔，無法預覽">PDF</);
  assert.equal(thumbResults.split('class="member-thumb"').length - 1, 1);
  const completeRow = thumbResults.split('data-admin-fold="member:thumb-1"')[1].split('</li>')[0];
  assert.equal((completeRow.match(/賽務資料已填齊/g) || []).length, 1, '已填齊只出現在摘要');
  assert.match(completeRow, /class="member-detail-actions">[\s\S]*data-action="edit-member"[\s\S]*data-member-contact-line[\s\S]*data-action="edit-member-profile"[\s\S]*IG：synthetic\.ig[\s\S]*class="member-thumb-link"/);
  assert.match(thumbResults, /class="member-gaps" data-done="false">還缺：/);
  assert.match(completeRow, /class="member-list-avatar"[\s\S]*class="member-thumb member-list-avatar-image" src="https:\/\/profile.line-scdn.net\/synthetic-avatar"[\s\S]*#001 縮圖/);
  const missingRow = thumbResults.split('data-admin-fold="member:thumb-2"')[1].split('</li>')[0];
  assert.match(missingRow, /class="member-list-avatar"[^>]*><svg/);
  assert.doesNotMatch(missingRow.split('</summary>')[0], /<img/);
  assert.match(missingRow, /data-social-field="line_contact_id"[^>]*>＋ LINE<\/button>/);
  assert.match(missingRow, /data-social-field="instagram_account"[^>]*>＋ IG<\/button>/);
  assert.doesNotMatch(completeRow, /data-social-field=/);
  vm.runInContext("session.account = {role:'admin', permissions:['dispatch']}", context);
  assert.doesNotMatch(vm.runInContext("memberDetailActions({member_id:'m'}, true, false)", context), /data-social-field/);
  assert.match(vm.runInContext("memberDetailActions({member_id:'m',line_contact_id:'existing'}, true, false)", context), /data-member-contact-line/);
  vm.runInContext("session.account = {role:'super'}", context);
  // 快捷入口使用原表單，展開社群區塊並聚焦點到的欄位。
  const socialDetails = { open: false };
  let focused = false, centered = false;
  const socialInput = { closest: () => socialDetails, focus: () => { focused = true; }, scrollIntoView: options => { centered = options.block === 'center'; } };
  const oldQuery = context.document.querySelector;
  const editorStub = { innerHTML: '', querySelector: selector => selector === 'input[name="instagram_account"]' ? socialInput : null };
  context.document.querySelector = selector => selector === '#member-editor' ? editorStub : oldQuery(selector);
  await vm.runInContext("membersAdminClick('edit-member', 'thumb-2', {dataset:{socialField:'instagram_account'}})", context);
  context.document.querySelector = oldQuery;
  assert.equal(socialDetails.open, true);
  assert.equal(focused, true);
  assert.equal(centered, true);

  const readOnly = vm.runInContext("memberDetailActions({ member_id:'m', instagram_account:'synthetic.ig' }, false, false)", context);
  assert.match(readOnly, /data-action="view-member-profile"/);
  assert.doesNotMatch(readOnly, /data-action="edit-member"|data-action="edit-member-profile"|member-thumb-link|data-member-contact-line/);

  // The thumbnail and file link remain available in each member's expandable detail.
  assert.match(thumbResults, /data-admin-fold="member:thumb-1"/);
  assert.match(thumbResults, /#001 縮圖（合成縮圖）/);
  assert.match(thumbResults, /data-action="edit-member" data-id="thumb-1"/);
  assert.match(thumbResults, /#002 無圖（合成無圖）/);
  assert.equal(vm.runInContext("formatSerial(1) + '/' + formatSerial(12) + '/' + formatSerial(123) + '/' + formatSerial(1234)", context), '001/012/123/1234');
  assert.equal(vm.runInContext(`filterMembers([
    { name:'合成甲', nickname:'', serial_no:1, active:true },
    { name:'合成乙', nickname:'', serial_no:12, active:true }], '001', 'all').length`, context), 1);
  assert.equal(vm.runInContext(`filterMembers([
    { name:'合成甲', nickname:'', serial_no:1, active:true },
    { name:'合成乙', nickname:'', serial_no:12, active:true }], '12', 'all')[0].serial_no`, context), 12);
  vm.runInContext('session.memberProfiles = session.savedProfiles', context);
  assert.match(panel.innerHTML, /data-action="member-list-page"/);
  assert.match(panel.innerHTML, /上一頁/);
  assert.match(panel.innerHTML, /下一頁/);
  assert.match(panel.innerHTML, /class="member-gaps" data-done="(true|false)">(還缺：|賽務資料已填齊)/);
  assert.match(panel.innerHTML, /編輯一般資料/);
  assert.match(panel.innerHTML, /編輯賽務資料|登錄賽務資料/);
  assert.doesNotMatch(panel.innerHTML, />編輯<\/button>|編輯資料|登錄資料/);
  assert.match(panel.innerHTML, /data-action="edit-member-profile"/);
  assert.match(panel.innerHTML, /data-action="edit-member"/);
  vm.runInContext("session.memberListQuery = '新隊員'; session.memberListPage = 1", context);
  assert.match(vm.runInContext('memberListResults()', context), /合成新隊員/);
  assert.doesNotMatch(vm.runInContext('memberListResults()', context), /合成隊員乙/);
  vm.runInContext("session.memberListQuery = ''; session.memberListStatus = 'all'", context);
  assert.match(vm.runInContext("memberMasterForm({})", context), /data-form="member-create"/);
  assert.match(vm.runInContext("memberMasterForm({})", context), /儲存隊員/);
  assert.match(vm.runInContext("memberMasterForm({})", context), /啟用隊員/);
  assert.match(vm.runInContext("memberMasterForm({})", context), /新增後會出現在排船名冊/);
  assert.match(vm.runInContext("memberMasterForm({ member_id:'m1', member_version:3, name:'合成', weight:70, preference:'L', active:false })", context), /data-version="3"/);
  assert.match(vm.runInContext('memberMasterForm({})', context), /<label>姓名<input name="name"[^>]*不知道請留空/);
  const generalForm = vm.runInContext("memberMasterForm({ member_id:'m1', member_version:3, name:'合成姓名', nickname:'合成', active:true })", context);
  assert.doesNotMatch(generalForm, /<label>姓名<input/);
  assert.doesNotMatch(generalForm, /name="notes"/);
  assert.doesNotMatch(vm.runInContext('memberMasterForm({})', context), /name="notes"/);
  assert.match(generalForm, /data-name="合成姓名"/);
  assert.match(generalForm, /姓名與備註請到賽務資料編輯/);
  const raceForm = vm.runInContext("memberProfileForm({ member_id:'m1', version:2, member_version:3, name:'合成姓名' })", context);
  assert.match(raceForm, /<label>姓名<input name="name"[^>]*value="合成姓名"/);
  assert.match(raceForm, /data-member-version="3"/);
  assert.match(raceForm, /儲存賽務資料/);
  assert.match(raceForm, /<label>備註<textarea name="notes"/);
  // Editing a roster member from the members page uses the same API with version.
  const createdProfile = profilesAfterCreate.find(m => m.member_id === newMember.id);
  assert.equal(createdProfile.weight, 70.5);
  assert.equal(createdProfile.preference, 'L');
  assert.equal(createdProfile.notes, '合成備註');
  assert.ok(createdProfile.member_version >= 1);
  await request('/api/admin/dispatch/member', 200, superActor, 'POST',
    { id: newMember.id, version: createdProfile.member_version, name: '合成新隊員', nickname: '新隊員改', weight: '71', preference: 'R', active: false });
  const editedProfile = (await request(profilesPath, 200, superActor)).members.find(m => m.member_id === newMember.id);
  assert.equal(editedProfile.nickname, '新隊員改');
  assert.equal(editedProfile.active, false);
  assert.equal(editedProfile.notes, '合成備註');
  // Batch paste import API still works.
  const imported = await request('/api/admin/dispatch/members/import', 200, superActor, 'POST',
    { items: [{ name: '合成批次隊員', nickname: '批次', weight: '66', preference: 'both', notes: '' }] });
  assert.ok(imported.results[0].id);
  // Dispatch no longer has a members tab; old link routes to members page.
  const dispatchSource = await request('/dispatch.js', 200);
  assert.doesNotMatch(dispatchSource, /membersTab|memberEditor|data-d="new-member"|data-d="edit-member"|member-import/);
  assert.doesNotMatch(dispatchSource, /\['members', '隊員主檔'\]/);
  assert.match(dispatchSource, /dispatch\.matching_member_record/);
  assert.match(panel.innerHTML, /合成新隊員/);
  assert.doesNotMatch(panel.innerHTML, /synthetic-contact-111|demo-contact/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2, contact:'<聯絡>' })", context), /&lt;聯絡&gt;/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2 })", context), /所有賽事共用/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2 })", context), /賽務資料最後更新：尚未登錄/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2, updated_at:'2026-12-19T14:00:00.000Z' })", context), /賽務資料最後更新：2026\/12\/19.+10:00:00/);
  const profileFormHtml = vm.runInContext("memberProfileForm({ member_id:'m1', version:2 })", context);
  assert.match(profileFormHtml, /name="emergency_contact_name"/);
  assert.match(profileFormHtml, /name="emergency_contact_phone"/);
  assert.doesNotMatch(profileFormHtml, /notice_version|notice_confirmed_at|個資告知版本/);
  // Serial numbers: every creation path assigns MAX+1, none left null.
  const serialOf = id => sqlite.prepare('SELECT serial_no FROM dispatch_members WHERE id=?').get(id).serial_no;
  const maxSerial = () => sqlite.prepare('SELECT MAX(serial_no) AS max FROM dispatch_members').get().max;
  const beforeSerial = maxSerial();
  const serialMember = await request('/api/admin/dispatch/member', 200, superActor, 'POST',
    { name: '合成流水隊員', nickname: '流水', weight: '60', preference: 'L', notes: '', active: true });
  assert.equal(serialOf(serialMember.id), beforeSerial + 1);
  const serialImport = await request('/api/admin/dispatch/members/import', 200, superActor, 'POST',
    { items: [{ name: '合成流水批次', nickname: '流水批次', weight: '', preference: 'both', notes: '' }] });
  assert.equal(serialOf(serialImport.results[0].id), beforeSerial + 2);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM dispatch_members WHERE serial_no IS NULL').get().count, 0);
  assert.equal(sqlite.prepare(
    'SELECT COUNT(*) AS count FROM (SELECT serial_no FROM dispatch_members GROUP BY serial_no HAVING COUNT(*) > 1)').get().count, 0);
  const serialProfiles = (await request(profilesPath, 200, superActor)).members;
  assert.equal(serialProfiles.find(m => m.member_id === 'synthetic-member').serial_no, 1);
  assert.match(panel.innerHTML, /#\d+ 合成/);

  // 社群帳號：LINE ID 與 Instagram 各自保存；舊格式只更新對應的一種，不清除另一種。
  sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no,line_contact_id,updated_at) VALUES ('social-member','社群姓名','社群員','both',1,'',(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members),'synthetic-line','2026-12-19T14:00:00.000Z')").run();
  const socialRow = async () => (await request(profilesPath, 200, superActor)).members.find(m => m.member_id === 'social-member');
  const saveSocial = async (extra, status = 200) => request('/api/admin/dispatch/member', status, superActor, 'POST',
    { id: 'social-member', version: (await socialRow()).member_version, name: '社群姓名', nickname: '社群員', weight: '', preference: 'both', active: true, ...extra });
  assert.equal((await socialRow()).member_updated_at, '2026-12-19T14:00:00.000Z');
  await saveSocial({ social_type: 'Instagram', social_account: '@synthetic.ig' });
  let social = await socialRow();
  assert.deepEqual([social.line_contact_id, social.instagram_account], ['synthetic-line', 'synthetic.ig']);
  await saveSocial({ social_type: '', social_account: '' });
  await saveSocial({});
  await request('/api/admin/dispatch/members/import', 200, superActor, 'POST', { items: [{ name: '社群姓名', nickname: '社群員', weight: '60', update: true }] });
  social = await socialRow();
  assert.deepEqual([social.line_contact_id, social.instagram_account, social.weight], ['synthetic-line', 'synthetic.ig', 60]);
  await saveSocial({ line_contact_id: '' });
  assert.deepEqual([(await socialRow()).line_contact_id, (await socialRow()).instagram_account], [null, 'synthetic.ig']);
  await saveSocial({ line_contact_id: 'synthetic-line' });
  await saveSocial({ social_type: 'twitter', social_account: 'x' }, 400);
  // 一般幹部的排船資料與匯出不含社群帳號；超管業務匯出保留。
  for (const target of ['/api/admin/dispatch/state', '/api/admin/dispatch/export']) {
    await request(target, 403, 'synthetic-admin');
    sqlite.prepare("INSERT INTO account_roles VALUES ('synthetic-admin','dispatch')").run();
    assert.doesNotMatch(JSON.stringify(await request(target, 200, 'synthetic-admin')), /synthetic-line|synthetic\.ig|social_|_contact_id/);
    sqlite.prepare("DELETE FROM account_roles WHERE account_id='synthetic-admin'").run();
  }
  assert.match(JSON.stringify(await request('/api/admin/export', 200, superActor)), /synthetic\.ig/);
  const masterFormHtml = vm.runInContext("memberMasterForm({ member_id:'social-member', member_version:1, line_contact_id:'synthetic-line', instagram_account:'synthetic.ig', member_updated_at:'2026-12-19T14:00:00.000Z' })", context);
  assert.match(masterFormHtml, /name="line_contact_id"[^>]*value="synthetic-line"/);
  assert.match(masterFormHtml, /name="instagram_account"[^>]*value="synthetic.ig"/);
  assert.match(masterFormHtml, /data-action="member-claim"/);
  assert.match(masterFormHtml, /一般資料最後更新：2026\/12\/19.+10:00:00/);
  const contactLinks = vm.runInContext("memberContactLinks({ member_id:'m', line_contact_id:'<l>', instagram_account:'a/b' }).join('')", context);
  assert.match(contactLinks, /&lt;l&gt;/);
  assert.match(contactLinks, /<a[^>]+href="https:\/\/line\.me\/R\/nv\/addFriends"[^>]+data-member-contact-line/);
  assert.match(contactLinks, /https:\/\/www\.instagram\.com\/a%2Fb\//);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2, national_id:'A200000000' })", context), /name="national_id"[^>]*value="A200000000"/);

  // 公開隊員清單與公開編輯已關閉。
  const publicList = await raw('/members?q=' + encodeURIComponent('乙'));
  assert.equal(publicList.status, 200);
  assert.match(publicList.text, /我的資料/);
  assert.doesNotMatch(publicList.text, /隊員#001|#002|合成|synthetic|name="nickname"/);
  const beforePublic = JSON.stringify(sqlite.prepare('SELECT * FROM dispatch_members').all());
  const publicEdit = await raw('/members', { method: 'POST', origin: 'https://test.invalid',
    body: new URLSearchParams({ id: 'synthetic-member-2', version: '1', nickname: '竄改', weight: '66', preference: 'R' }).toString() });
  assert.equal(publicEdit.status, 405);
  assert.equal(JSON.stringify(sqlite.prepare('SELECT * FROM dispatch_members').all()), beforePublic);

  // Stage 7: officer assignment, permission matrix, CSV export, submission.
  const officer = 'synthetic-admin';
  const raceA = await request(path, 201, superActor, 'POST', { name: '合成賽務賽事甲' });
  const raceB = await request(path, 201, superActor, 'POST', { name: '合成賽務賽事乙', groups:['公開組','備取','=2+2'] });
  const aPath = path + '/' + raceA.id;
  const bPath = path + '/' + raceB.id;
  const groupField = { id:'group_name' };
  await enrolling(() => request(aPath + '/entries', 200, superActor, 'POST',
    { member_ids: ['synthetic-member', 'synthetic-member-2'] }));
  let aEntries = (await request(aPath + '/entries', 200, superActor)).entries;
  const aEntry1 = aEntries.find(entry => entry.member_id === 'synthetic-member');
  const aEntry2 = aEntries.find(entry => entry.member_id === 'synthetic-member-2');
  await request(aPath + '/entries/' + aEntry1.id, 200, superActor, 'PATCH',
    { group_name:'公開組', version:aEntry1.version });
  await request(aPath + '/entries/' + aEntry2.id, 200, superActor, 'PATCH',
    { group_name:'混合組', version:aEntry2.version });
  // Historic hidden statuses must not exclude enrolled rows from CSV.
  sqlite.prepare("UPDATE race_entries SET processing_status='rejected' WHERE id=?").run(aEntry2.id);
  // Unassigned officer is blocked everywhere on both races.
  for (const blocked of [aPath, bPath]) {
    await request(blocked + '/entries', 403, officer);
    await request(blocked + '/fields', 403, officer);
    await request(blocked + '/links', 403, officer);
    await request(blocked + '/export', 403, officer);
    await request(blocked + '/submission', 403, officer, 'PUT', { submitted: true, version: 1 });
    await request(blocked + '/officers', 403, officer, 'PUT', { account_ids: [officer] });
  }
  assert.deepEqual((await request(path, 200, officer)).races, []);
  // Assignment validation: super accounts cannot be officers.
  await request(aPath + '/officers', 400, superActor, 'PUT', { account_ids: [superActor] });
  await request(aPath + '/officers', 400, superActor, 'PUT', { account_ids: ['no-such-account'] });
  const assigned = await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [officer] });
  assert.equal(assigned.changed, 1);
  assert.deepEqual(assigned.officers.map(item => item.username), [officer]);
  const officerRaces = (await request(path, 200, officer)).races;
  assert.deepEqual(officerRaces.map(race => race.id), [raceA.id]);
  assert.equal(officerRaces[0].officers[0].username, officer);
  // Assigned officer: entries, missing, values, links, field read.
  aEntries = (await request(aPath + '/entries', 200, officer)).entries;
  assert.equal(aEntries.length, 2);
  assert.deepEqual(aEntries.find(entry => entry.id === aEntry1.id).missing, []);
  await request(aPath + '/entries/' + aEntry2.id, 200, officer, 'PATCH',
    { group_name:'混合組', version:aEntries.find(e=>e.id===aEntry2.id).version });
  const officerLink = await request(aPath + '/links', 201, officer, 'POST',
    { member_id: 'synthetic-member-2', days: 3 });
  assert.match(officerLink.url, /\/race-entry\/[A-Za-z0-9_-]{43}$/);
  assert.equal((await request(aPath + '/fields', 200, officer)).fields.length, 10);
  // Officer cannot edit fields, assignment, profiles, race, or create races.
  await request(aPath + '/fields', 403, officer, 'POST', { label: '不可新增', field_type: 'text' });
  await request(aPath + '/fields/00000000-0000-0000-0000-000000000000', 403, officer, 'PATCH', { label: '不可修改', version: 1 });
  await request(aPath + '/fields/00000000-0000-0000-0000-000000000000', 403, officer, 'DELETE', { version: 1 });
  await request(aPath + '/officers', 403, officer, 'PUT', { account_ids: [] });
  assert.deepEqual(Object.keys((await request(profilesPath, 200, officer)).members[0]).sort(), ['active', 'instagram_account', 'line_avatar', 'line_contact_id', 'member_id', 'name', 'nickname', 'preference', 'serial_no', 'weight'], '單場賽務只看得到基本清單');
  await request(profilesPath + '/synthetic-member', 200, officer);
  await request(aPath, 403, officer, 'PATCH', { name: '不可修改', version: 1 });
  await request(path, 403, officer, 'POST', { name: '不可建立' });
  // Cross-race access stays blocked.
  await request(bPath + '/entries', 403, officer);
  await request(bPath + '/export', 403, officer);
  await request(bPath + '/links', 403, officer);
  // Export all selected rows, including missing and rejected legacy status.
  const csv = await raw(aPath + '/export', { cookie: cookies[officer] });
  assert.equal(csv.status, 200, csv.text.slice(0, 200));
  assert.match(csv.headers.get('Content-Type'), /text\/csv; charset=utf-8/);
  assert.match(csv.headers.get('Content-Disposition'), /attachment; filename\*=UTF-8''/);
  assert.ok(csv.text.startsWith('"姓名","國籍","生理性別","身分證字號／居留證號碼","聯絡電話","緊急聯絡人","緊急聯絡人電話","生日","居住地址","參賽組別"'));
  assert.match(csv.text, /"合成隊員","台灣","女","A200000000","synthetic-contact-r2"/);
  assert.match(csv.text, /"公開組"/);
  assert.match(csv.text, /"合成隊員乙","","","","","","","","","混合組"/);
  assert.equal(csv.text.trim().split('\n').length, 3);
  const csvPending = await raw(aPath + '/export?include_pending=1', { cookie: cookies[officer] });
  assert.equal(csvPending.text,csv.text);
  const csvBytes = new Uint8Array(await (await worker.fetch(new Request('https://test.invalid' + aPath + '/export',
    { headers: { Cookie: cookies[officer] } }), env)).arrayBuffer());
  assert.deepEqual([...csvBytes.slice(0,3)],[0xEF,0xBB,0xBF]);
  const exportAudit = sqlite.prepare("SELECT actor,action,target,detail FROM audit_log WHERE action='race_export.created' ORDER BY id").all();
  assert.equal(exportAudit.length,3);
  assert.deepEqual(JSON.parse(exportAudit[0].detail),{rows:2,fields:10,incomplete:1});
  assert.doesNotMatch(JSON.stringify(exportAudit),/公開組|混合組|合成隊員|A200000000/);
  await request(aPath + '/submission',405,officer,'PUT',{submitted:true,version:1});
  // Officer UI: assigned list only, no create/fields/assign controls.
  vm.runInContext("session.account = { role:'admin', permissions:[], raceOfficer:true }; session.tab = 'races'", context);
  await vm.runInContext('showRaces()', context);
  assert.match(panel.innerHTML, /我被指派的賽事/);
  assert.match(panel.innerHTML, /匯出名單 CSV/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-submission"/);
  assert.doesNotMatch(panel.innerHTML, /新增賽事草稿|欄位設定|data-form="race-officers"|建立測試賽事與隊員/);
  vm.runInContext("session.account = { role:'super' }", context);
  // Unassigning revokes access immediately.
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [] });
  await request(aPath + '/entries', 403, officer);
  assert.deepEqual((await request(path, 200, officer)).races, []);


  // Stage 8: attachments (private R2), retention purge, isolation summary.
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4]);
  const pdfBytes = new TextEncoder().encode('%PDF-1.7 synthetic');
  const upload = async (url, { actor, cookie, bytes = pngBytes, type = 'image/png',
      filename = '合成隊員證件-secret.png', fieldId, origin = 'https://test.invalid', accept } = {}) => {
    const form = new FormData();
    form.set('file', new File([bytes], filename, { type }));
    if (fieldId) form.set('field_id', fieldId);
    const headers = new Headers();
    if (actor) headers.set('Cookie', cookies[actor]);
    if (cookie) headers.set('Cookie', cookie);
    if (origin) headers.set('Origin', origin);
    if (accept) headers.set('Accept', accept);
    const response = await worker.fetch(new Request('https://test.invalid' + url,
      { method: 'POST', headers, body: form, redirect: 'manual' }), env);
    return { status: response.status, headers: response.headers, text: await response.text() };
  };
  const entryAttachmentsPath = aPath + '/entries/' + aEntry1.id + '/attachments';
  // Unassigned officer blocked; super gets 503 until R2 is bound.
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [officer] });
  assert.equal(env.ATTACHMENTS, undefined);
  const unbound = await upload(entryAttachmentsPath, { actor: superActor });
  assert.equal(unbound.status, 503, unbound.text);
  assert.match(unbound.text, /選手證照片儲存尚未開通/);
  assert.equal((await upload(entryAttachmentsPath, { actor: officer })).status, 503);
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [] });
  assert.equal((await upload(entryAttachmentsPath, { actor: officer })).status, 403);
  await request(entryAttachmentsPath, 403, officer);
  // Fake private R2 bucket.
  const bucketObjects = new Map();
  env.ATTACHMENTS = {
    async put(key, bytes, options) { bucketObjects.set(key, { bytes: new Uint8Array(bytes), options }); },
    async get(key) { const found = bucketObjects.get(key); return found ? { body: found.bytes } : null; },
    async delete(key) { bucketObjects.delete(key); },
  };
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [officer] });
  // Validation: type, magic bytes, size, field, origin.
  assert.equal((await upload(entryAttachmentsPath, { actor: officer, type: 'text/plain',
    filename: 'x.txt' })).status, 400);
  assert.equal((await upload(entryAttachmentsPath, { actor: officer,
    bytes: new TextEncoder().encode('not a png') })).status, 400);
  assert.equal((await upload(entryAttachmentsPath, { actor: officer, type: 'application/pdf',
    filename: 'x.pdf' })).status, 400);
  const oversize = new Uint8Array(5 * 1024 * 1024 + 1); oversize.set(pngBytes);
  assert.equal((await upload(entryAttachmentsPath, { actor: officer, bytes: oversize })).status, 413);
  assert.equal((await upload(entryAttachmentsPath, { actor: officer,
    origin: 'https://other.invalid' })).status, 403);
  assert.equal(bucketObjects.size, 0);
  // Officer uploads for an assigned race entry.
  const uploaded = await upload(entryAttachmentsPath, { actor: officer, fieldId: groupField.id });
  assert.equal(uploaded.status, 201, uploaded.text);
  const attachment = JSON.parse(uploaded.text).attachment;
  assert.equal(attachment.filename, '合成隊員證件-secret.png');
  assert.equal(attachment.object_key, undefined);
  assert.equal(attachment.field_id, null, 'photo upload ignores field assignment');
  assert.equal(bucketObjects.size, 1);
  const [objectKey] = [...bucketObjects.keys()];
  assert.doesNotMatch(objectKey, /合成|secret/);
  assert.equal(bucketObjects.get(objectKey).options.httpMetadata.contentType, 'image/png');
  const listed = await request(entryAttachmentsPath, 200, officer);
  assert.equal(listed.storage_ready, true);
  assert.deepEqual(listed.attachments.map(item => item.id), [attachment.id]);
  // Member profile attachments: super-only cross-race list with race name.
  const memberAttachmentsPath = '/api/admin/member-profiles/' + aEntry1.member_id + '/attachments';
  const profileAttachments = await request(memberAttachmentsPath, 200, superActor);
  assert.deepEqual(profileAttachments.attachments.map(item => item.id), [attachment.id]);
  assert.equal(profileAttachments.attachments[0].race_id, undefined);
  const memberPhotoPath = memberAttachmentsPath + '/' + attachment.id;
  assert.equal((await raw(memberPhotoPath + '?inline=1', { cookie: cookies[superActor] })).status, 200);
  assert.equal((await raw(memberPhotoPath, { cookie: cookies[officer] })).status, 200, '全體幹部可查看照片');
  await request(memberPhotoPath, 403, officer, 'DELETE');
  await request(profilesPath + '/synthetic-member-2/attachments/' + attachment.id, 404, superActor);
  assert.equal(profileAttachments.attachments[0].object_key, undefined);
  assert.equal((await request(memberAttachmentsPath, 200, officer)).attachments.length, 1);
  await request('/api/admin/member-profiles/no-such-member/attachments', 404, superActor);
  // Super-only member list carries each member's latest image attachment for
  // the row thumbnail; members without one get null, and the public list
  // never sees the attachment id.
  const listWithThumb = (await request(profilesPath, 200, superActor)).members;
  const thumbMember = listWithThumb.find(m => m.member_id === aEntry1.member_id);
  assert.equal(thumbMember.latest_image_attachment_id, attachment.id);
  assert.ok(listWithThumb.some(m => m.member_id !== aEntry1.member_id &&
    m.latest_image_attachment_id === null));
  const publicAfterUpload = await raw('/members');
  assert.doesNotMatch(publicAfterUpload.text, new RegExp(attachment.id + '|latest_image'));
  const entriesWithAttachment = (await request(aPath + '/entries', 200, officer)).entries;
  assert.equal(entriesWithAttachment.find(entry => entry.id === aEntry1.id).attachments[0].id, attachment.id);
  // Download by officer and super; cross-race and unassigned blocked.
  const downloadPath = aPath + '/attachments/' + attachment.id;
  const downloaded = await raw(downloadPath, { cookie: cookies[officer] });
  assert.equal(downloaded.status, 200);
  assert.match(downloaded.headers.get('Content-Type'), /image\/png/);
  assert.match(downloaded.headers.get('Content-Disposition'), /attachment; filename\*=UTF-8''/);
  const inlineView = await raw(downloadPath + '?inline=1', { cookie: cookies[officer] });
  assert.equal(inlineView.status, 200);
  assert.match(inlineView.headers.get('Content-Type'), /image\/png/);
  assert.match(inlineView.headers.get('Content-Disposition'), /^inline;/);
  await request(bPath + '/attachments/' + attachment.id, 403, officer);
  await request(bPath + '/officers', 200, superActor, 'PUT', { account_ids: [officer] });
  // Being assigned to a race alone does not grant access to an unrelated member.
  await request(bPath + '/attachments/' + attachment.id, 404, officer);
  await enrolling(() => request(bPath + '/entries', 200, superActor, 'POST', { member_ids: ['synthetic-member'] }));
  const bEntry = (await request(bPath + '/entries', 200, officer)).entries[0];
  assert.equal(bEntry.profile.contact, 'synthetic-contact-r2');
  await request(bPath + '/entries/' + bEntry.id, 200, officer, 'PATCH',
    { group_name:'備取', version:bEntry.version });
  assert.equal((await request(aPath + '/entries', 200, officer)).entries.find(e=>e.id===aEntry1.id).group_name, '公開組');
  const bUpdated = (await request(bPath + '/entries', 200, officer)).entries[0];
  assert.equal(bUpdated.group_name, '備取');
  assert.match((await raw(bPath + '/export',{cookie:cookies[officer]})).text, /"備取"/);
  await request(bPath + '/entries/' + bEntry.id, 200, officer, 'PATCH',
    { group_name:'=2+2', version:bUpdated.version });
  assert.match((await raw(bPath + '/export',{cookie:cookies[officer]})).text, /"'=2\+2"/);
  assert.equal(bEntry.attachments[0].id, attachment.id);
  assert.equal((await request(bPath + '/entries/' + bEntry.id + '/attachments', 200, officer)).attachments[0].id, attachment.id);
  assert.equal((await raw(bPath + '/attachments/' + attachment.id + '?inline=1', { cookie: cookies[officer] })).status, 200);
  assert.ok((await request(profilesPath + '/synthetic-member/races', 200, superActor)).races
    .filter(r => [raceA.id,raceB.id].includes(r.race_id)).every(r => r.has_photo));
  await request(bPath + '/entries/' + bEntry.id, 200, superActor, 'DELETE', { version: bUpdated.version + 1 });
  await request(bPath + '/attachments/' + attachment.id, 404, officer);
  assert.equal((await raw(memberPhotoPath, { cookie: cookies[superActor] })).status, 200);
  assert.equal(bucketObjects.size, 1);
  // Re-enroll so the replacement through race A can be checked from B too.
  await enrolling(() => request(bPath + '/entries', 200, superActor, 'POST', { member_ids: ['synthetic-member'] }));
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [] });
  await request(downloadPath, 403, officer);
  await request(entryAttachmentsPath, 403, officer);
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [officer] });
  // 本人登入後更換照片；所有賽事共用同一份。舊連結的上傳網址已停用。
  const memberLink = await request(aPath + '/links', 201, officer, 'POST', { member_id: 'synthetic-member', days: 3 });
  const linkOnly = (await raw('/race-entry/' + tokenOf(memberLink.url))).headers.get('Set-Cookie').split(';')[0];
  assert.equal((await upload('/race-entry/attachments', { cookie: linkOnly })).status, 404);
  assert.equal((await upload('/api/me/photo', { cookie: linkOnly })).status, 401);
  assert.match((await upload('/api/me/photo', { actor: 'member-one', type: 'text/plain', filename: 'x.txt' })).text, /只接受 JPG、PNG 或 PDF/);
  assert.equal(bucketObjects.size, 1);
  const memberUpload = await upload('/api/me/photo', { actor: 'member-one', bytes: pdfBytes, type: 'application/pdf', filename: '切結書-secret.pdf' });
  assert.equal(memberUpload.status, 201, memberUpload.text);
  assert.equal(bucketObjects.size, 1, 'new photo replaces old object');
  const memberAttachments = sqlite.prepare("SELECT id,filename,uploaded_by FROM member_race_attachments WHERE member_id=? AND status='active'").all(aEntry1.member_id);
  assert.equal(memberAttachments.length, 1, 'one current photo per member across races');
  const [memberPdf] = memberAttachments;
  assert.deepEqual([memberPdf.filename, memberPdf.uploaded_by], ['切結書-secret.pdf', 'member-one']);
  assert.equal((await request(bPath + '/entries', 200, officer)).entries[0].attachments[0].id, memberPdf.id);
  assert.equal((await raw(bPath + '/attachments/' + memberPdf.id, { cookie: cookies[officer] })).status, 200);
  await request(bPath + '/attachments/' + attachment.id, 404, officer);
  assert.ok((await races('member-one')).races.every(race => !race.missing.includes('選手證照片')));
  assert.equal((await raw('/api/me/photo/' + memberPdf.id, { cookie: cookies['member-two'] })).status, 404, '他人照片');
  assert.equal((await raw('/api/me/photo/' + memberPdf.id, { cookie: linkOnly })).status, 401);
  // Audit records id/size/type only, never filenames.
  const attachmentAudit = sqlite.prepare(
    "SELECT actor,action,target,detail FROM audit_log WHERE action LIKE 'race_attachment.%' ORDER BY id").all();
  assert.equal(attachmentAudit.length, 3, 'upload, replace-upload, replaced-delete');
  assert.deepEqual(JSON.parse(attachmentAudit[0].detail),
    { attachment_id: attachment.id, kind: 'athlete', size: pngBytes.length, content_type: 'image/png' });
  assert.doesNotMatch(JSON.stringify(attachmentAudit), /secret|合成隊員證件|切結書/);
  // 還沒送件的賽事需要這張照片：不能刪成空白（可以上傳新檔取代）；全部送件後才能刪。
  const allPending = value => sqlite.exec(`UPDATE race_entries SET processing_status='${value}',confirmed_at=${value === 'confirmed' ? "'t'" : 'NULL'} WHERE member_id='synthetic-member'`);
  await request(profilesPath + '/synthetic-member/attachments/' + memberPdf.id, 409, superActor, 'DELETE', {});
  assert.equal(bucketObjects.size, 1);
  allPending('confirmed');
  await request(profilesPath + '/synthetic-member/attachments/' + memberPdf.id, 200, superActor, 'DELETE', {});
  allPending('pending');
  // Isolation summary: public dispatch, front member list, MCP, business export.
  const secretPattern = /合成隊員證件-secret|切結書-secret|race_attachments|race-attachments|synthetic-contact|公開組|A200000000/;
  assert.doesNotMatch(JSON.stringify(await request('/api/dispatch', 401)), secretPattern);
  assert.doesNotMatch((await raw('/members')).text, secretPattern);
  assert.doesNotMatch(JSON.stringify(await request('/api/admin/export', 200, superActor)), secretPattern);
  env.RP_MCP_OWNER_EMAIL = 'owner@test.invalid';
  const mcpCall = async (name, args) => {
    const response = await worker.fetch(new Request('https://test.invalid/mcp', {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'synthetic-owner' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call',
        params: { name, arguments: args } }) }), env);
    return response.text();
  };
  const toolsList = await worker.fetch(new Request('https://test.invalid/mcp', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }), env);
  const listedTools = (await toolsList.json()).result.tools.map(t => t.name);
  assert.ok(listedTools.includes('race_query') && listedTools.includes('race_manage'));
  const raceMcp = async (name,args,status) => {
    const response = JSON.parse(await mcpCall(name,args));
    const data = JSON.parse(response.result.content[0].text);
    if (status) { assert.equal(response.result.isError,true); assert.equal(data.status,status); }
    else assert.ok(!response.result.isError,JSON.stringify(data));
    return data;
  };
  const unauthorized = await worker.fetch(new Request('https://test.invalid/mcp', {
    method:'POST', headers:{ 'Content-Type':'application/json',
      'oai-authenticated-user-email':'not-owner@test.invalid','oai-authenticated-user-id':'other' },
    body:JSON.stringify({jsonrpc:'2.0',id:2,method:'tools/call',
      params:{name:'race_manage',arguments:{action:'create_race',name:'禁止新增'}}}) }),env);
  assert.equal(unauthorized.status,403);
  const mcpRace = await raceMcp('race_manage',{action:'create_race',name:'MCP 合成賽事',groups:['測試組','備取']});
  await raceMcp('race_manage',{action:'update_race',race_id:mcpRace.id,version:1,name:'MCP 合成更新'});
  await raceMcp('race_manage',{action:'update_race',race_id:mcpRace.id,version:1,name:'舊版本'},409);
  const queried = await raceMcp('race_query',{section:'races',race_id:mcpRace.id});
  assert.equal(queried.items[0].name,'MCP 合成更新');
  assert.equal(queried.items[0].version,2);
  assert.equal((await raceMcp('race_query',{section:'races',q:'MCP 合成',limit:1})).total,1);
  await raceMcp('race_query',{section:'entries'},400);
  await enrolling(() => raceMcp('race_manage',{action:'add_member',race_id:mcpRace.id,member_id:'synthetic-member'}));
  await enrolling(() => raceMcp('race_manage',{action:'add_members',race_id:mcpRace.id,member_ids:['synthetic-member','synthetic-member-2']}));
  await enrolling(() => raceMcp('race_manage',{action:'add_member',race_id:mcpRace.id,member_id:'synthetic-member'}));
  let roster = await raceMcp('race_query',{section:'entries',race_id:mcpRace.id});
  assert.equal(roster.total,2);
  const mcpEntry = roster.items.find(e=>e.member_id==='synthetic-member');
  assert.deepEqual(Object.keys(mcpEntry).sort(),['id','race_id','member_id','serial_no','nickname','active','group_name','version','submitted','submitted_at','missing','has_photo'].sort());
  assert.deepEqual([roster.summary.total,roster.summary.submitted],[2,0]);
  assert.equal((await raceMcp('race_query',{section:'entries',race_id:mcpRace.id,status:'submitted'})).total,0);
  assert.equal((await raceMcp('race_query',{section:'entries',race_id:mcpRace.id,status:'unsubmitted'})).total,2);
  await raceMcp('race_query',{section:'races',status:'missing'},400);
  assert.doesNotMatch(JSON.stringify(roster),/synthetic-contact|合成隊員證件-secret|profile_contact|birthday|object_key|filename|token/);
  assert.ok(Array.isArray(mcpEntry.missing));
  assert.equal((await raceMcp('race_query',{section:'entries',race_id:mcpRace.id,limit:1})).nextOffset,1);
  await raceMcp('race_manage',{action:'set_group',race_id:mcpRace.id,entry_id:mcpEntry.id,version:mcpEntry.version,group_name:'不存在'},400);
  const set = await raceMcp('race_manage',{action:'set_group',race_id:mcpRace.id,entry_id:mcpEntry.id,version:mcpEntry.version,group_name:'備取'});
  roster = await raceMcp('race_query',{section:'entries',race_id:mcpRace.id,q:'synthetic-member'});
  assert.equal(roster.items.find(e=>e.id===mcpEntry.id).group_name,'備取');
  await raceMcp('race_manage',{action:'remove_member',race_id:mcpRace.id,entry_id:mcpEntry.id,version:mcpEntry.version},409);
  await raceMcp('race_manage',{action:'remove_member',race_id:mcpRace.id,entry_id:mcpEntry.id,version:set.version});
  assert.equal((await raceMcp('race_query',{section:'entries',race_id:mcpRace.id})).total,1);

  const mcpAudit = sqlite.prepare("SELECT action FROM audit_log WHERE actor='site-mcp' AND target=?").all(mcpRace.id).map(row=>row.action);
  for (const action of ['race.created','race.updated','race_entry.created','race_entry.group_updated','race_entry.removed']) assert.ok(mcpAudit.includes(action),action);
  await raceMcp('race_manage',{action:'add_member',race_id:mcpRace.id,member_id:'synthetic-member',name:'不應接受'},400);
  // 退休的站主轉接路徑在正式環境即使殘留舊設定也不得進入工具。
  const relayEnv = {...env, RP_CLOUDFLARE_HOSTED:'1', RP_MCP_RELAY_ORIGIN:'https://relay.test.invalid', RP_MCP_RELAY_PUBLIC_KEY:'obsolete'};
  assert.equal((await worker.fetch(new Request('https://relay.test.invalid/_sites/mcp',{method:'POST',body:'{}'}),relayEnv)).status,404);
  const retired = await worker.fetch(new Request('https://relay.test.invalid/mcp',{method:'POST',headers:{'Content-Type':'application/json','oai-authenticated-user-id':'fixture-owner','oai-authenticated-user-email':env.RP_MCP_OWNER_EMAIL},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})}),relayEnv);
  assert.equal(retired.status,401);
  assert.doesNotMatch(await mcpCall('site_query', { section: 'members', limit: 50 }), secretPattern);
  assert.doesNotMatch(await mcpCall('site_export', { action: 'download' }), secretPattern);
  // Officer re-uploads after the member deleted theirs, for admin UI checks.
  const reuploaded = await upload(entryAttachmentsPath, { actor: officer });
  assert.equal(reuploaded.status, 201, reuploaded.text);
  const currentPhoto = JSON.parse(reuploaded.text).attachment;
  assert.equal(bucketObjects.size, 1);
  // Admin UI: attachments, upload form, super-only purge controls.
  vm.runInContext("session.account = { role:'super' }; session.tab = 'races'", context);
  await vm.runInContext(`showRaceEntries('${raceA.id}')`, context);
  assert.match(panel.innerHTML, /合成隊員證件-secret\.png/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-attachment-upload"/);
  assert.doesNotMatch(panel.innerHTML, /對應欄位/);
  assert.doesNotMatch(panel.innerHTML, />上傳選手證照片<\/button>|>更新處理狀態<\/button>/);
  assert.match(panel.innerHTML, /下載檔案/);
  assert.doesNotMatch(panel.innerHTML, /更換選手證照片/);
  assert.match(panel.innerHTML, /class="attachment-thumb" src="\/api\/admin\/races\/[a-f0-9-]+\/attachments\/[a-f0-9-]+\?inline=1"/);
  assert.match(panel.innerHTML, /data-action="delete-race-attachment"/);
  assert.doesNotMatch(panel.innerHTML, /data-action="purge-race-supplements"/);
  vm.runInContext("session.account = { role:'admin' }", context);
  await vm.runInContext(`showRaceEntries('${raceA.id}')`, context);
  assert.doesNotMatch(panel.innerHTML, /purge-race-supplements/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-attachment-upload"/);
  vm.runInContext("session.account = { role:'super' }", context);
  assert.doesNotMatch(vm.runInContext(
    "memberProfileForm({ member_id:'m1', version:2, member_version:3, name:'合成' })", context),
    /data-action="purge-member-race-data"/);
  const memberAttachmentHtml = vm.runInContext(
    "session.profileAttachmentMemberId='m1'; memberAttachmentList([{ id:'" + attachment.id +
    "', race_id:'" + raceA.id + "', race_name:'合成賽事', field_label:'證件', " +
    "filename:'合成隊員證件-secret.png', content_type:'image/png', size:2048, uploaded_by:'officer' }])",
    context);
  assert.doesNotMatch(memberAttachmentHtml, /賽事：合成賽事/);
  assert.match(memberAttachmentHtml, /class="attachment-thumb" src="\/api\/admin\/member-profiles\/m1\/attachments\/[a-f0-9-]+\?inline=1"/);
  assert.match(memberAttachmentHtml, /data-action="delete-member-attachment"/);
  assert.match(vm.runInContext('memberAttachmentList([])', context), /還沒有選手證照片/);
  // Delete: officer soft-deletes, object removed, download gone.
  await request(aPath + '/attachments/' + currentPhoto.id, 409, officer, 'DELETE', {});
  allPending('confirmed');
  const deleted = await request(aPath + '/attachments/' + currentPhoto.id, 200, officer, 'DELETE', {});
  assert.deepEqual(deleted, { ok: true, object_deleted: true });
  assert.equal(bucketObjects.size, 0);
  await request(aPath + '/attachments/' + currentPhoto.id, 404, officer);
  assert.equal(sqlite.prepare('SELECT status,deleted_at FROM member_race_attachments WHERE id=?')
    .get(currentPhoto.id).status, 'deleted');
  assert.ok(sqlite.prepare('SELECT deleted_at FROM member_race_attachments WHERE id=?')
    .get(currentPhoto.id).deleted_at);
  // Race purge must not touch a current shared photo.
  const purgePhoto = await upload(entryAttachmentsPath, { actor: superActor });
  assert.equal(purgePhoto.status, 201, purgePhoto.text);
  const purgePhotoId = JSON.parse(purgePhoto.text).attachment.id;
  await request(aPath + '/purge-supplements', 405, officer, 'POST', { confirm: true });
  await request(aPath + '/purge-supplements', 405, superActor, 'POST', { confirm:true });
  assert.equal(bucketObjects.size, 1);
  assert.equal((await raw(bPath + '/attachments/' + purgePhotoId, { cookie: cookies[officer] })).status, 200);
  // Remove the member from one race and verify the same photo survives.
  const currentB = (await request(bPath + '/entries', 200, officer)).entries[0];
  await request(bPath + '/entries/' + currentB.id, 200, superActor, 'DELETE', { version: currentB.version });
  assert.equal((await raw(memberAttachmentsPath + '/' + purgePhotoId, { cookie: cookies[superActor] })).status, 200);
  await request(memberAttachmentsPath + '/' + purgePhotoId, 200, superActor, 'DELETE', {});
  assert.equal(bucketObjects.size, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM race_field_values v ' +
    'JOIN race_entries e ON e.id=v.entry_id WHERE e.race_id=?').get(raceA.id).n, 0);
  assert.equal((await request(aPath + '/entries', 200, superActor)).entries.length, 2);
  // Retired purge route cannot delete current or legacy personal data.
  const member2Upload = await upload(aPath + '/entries/' + aEntry2.id + '/attachments',
    { actor: superActor, filename: '退隊附件-secret.jpg', type: 'image/jpeg',
      bytes: new Uint8Array([0xFF,0xD8,0xFF,0xE0,1,2]) });
  assert.equal(member2Upload.status,201,member2Upload.text);
  await request(profilesPath + '/synthetic-member-2/purge',403,officer,'POST',{confirm:true});
  await request(profilesPath + '/synthetic-member-2/purge',405,superActor,'POST',{confirm:true});
  assert.equal(bucketObjects.size,1);
  assert.ok(sqlite.prepare('SELECT 1 FROM member_profiles WHERE member_id=?').get('synthetic-member-2'));
  assert.equal((await request(aPath + '/entries',200,officer)).entries.find(e=>e.id===aEntry2.id).group_name,'混合組');
  // Unbinding R2 again: uploads return 503.
  delete env.ATTACHMENTS;
  assert.equal((await upload(entryAttachmentsPath, { actor: superActor })).status, 503);
  assert.match((await upload('/api/me/photo', { actor: 'member-one' })).text, /選手證照片儲存尚未開通/);

  console.log('通過：賽事 MCP 查詢、管理、授權、舊轉接停用與 OAuth 驗權、照片共用、舊清除與送件功能停用、固定六欄、組別搬移與分場設定、全名單 CSV、既有資料保留、賽務授權、補件與主檔一致、版本衝突、稽核及公開隔離、後台渲染、流水號與公開隊員清單。');
} finally {
  sqlite.close();
  rmSync(directory, { recursive: true, force: true });
}
