import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import worker from '../dist/server/index.js';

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
  const draft = { name: '合成測試龍舟賽 <測試>', interest_deadline: '2027-03-01T18:30',
    supplement_deadline: '2027-03-03T21:00', official_deadline: '2027-03-05T12:00' };
  const created = await request(path, 201, superActor, 'POST', { ...draft, status: 'published' });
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
  await request(target, 200, superActor, 'PATCH', { name: '合成修訂賽事', supplement_deadline: '', version: 1 });
  await request(target, 409, superActor, 'PATCH', { name: '過期版本', version: 1 });
  await request(path, 201, superActor, 'POST', { name: '合成尚未公布簡章' });

  // Stage 2: generic field definitions only, no registrant data.
  const fieldsPath = target + '/fields';
  const standardFields = (await request(fieldsPath, 200, superActor)).fields;
  assert.deepEqual(standardFields.map(field => field.label),
    ['姓名', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日', '參賽組別']);
  for (const field of standardFields) {
    await request(fieldsPath + '/' + field.id, 200, superActor, 'DELETE', { version: field.version });
  }
  const selectField = await request(fieldsPath, 201, superActor, 'POST',
    { label: '合成欄位乙', field_type: 'select', required: false, options: ['選項一', '選項二'], sort_order: 5 });
  const textField = await request(fieldsPath, 201, superActor, 'POST',
    { label: '合成欄位甲', field_type: 'text', required: true });
  let fields = (await request(fieldsPath, 200, superActor)).fields;
  assert.deepEqual(fields.map(field => field.label), ['合成欄位乙', '合成欄位甲']);
  assert.deepEqual(fields[0].options, ['選項一', '選項二']);
  assert.equal(fields[1].required, true);
  assert.equal(fields[1].sort_order, 15);
  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403]]) {
    await request(fieldsPath, status, actor);
    await request(fieldsPath, status, actor, 'POST', { label: '不可新增', field_type: 'text' });
    await request(fieldsPath + '/' + textField.id, status, actor, 'PATCH', { label: '不可修改', version: 1 });
    await request(fieldsPath + '/' + textField.id, status, actor, 'DELETE', { version: 1 });
  }
  await request(fieldsPath, 400, superActor, 'POST', { label: ' ', field_type: 'text' });
  await request(fieldsPath, 400, superActor, 'POST', { label: '壞類型', field_type: 'file' });
  await request(fieldsPath, 400, superActor, 'POST', { label: '無選項', field_type: 'select', options: [] });
  await request(fieldsPath, 400, superActor, 'POST', { label: '重複選項', field_type: 'select', options: ['甲', '甲'] });
  await request(fieldsPath, 400, superActor, 'POST', { label: '多餘選項', field_type: 'text', options: ['甲'] });
  await request(fieldsPath, 400, superActor, 'POST', { label: '合成欄位甲', field_type: 'number' });
  await request(fieldsPath, 400, superActor, 'POST', { label: '壞排序', field_type: 'date', sort_order: -1 });
  await request(path + '/00000000-0000-0000-0000-000000000000/fields', 404, superActor);
  await request(fieldsPath + '/00000000-0000-0000-0000-000000000000', 404, superActor, 'PATCH', { version: 1 });
  await request(fieldsPath + '/' + textField.id, 200, superActor, 'PATCH',
    { label: '合成欄位甲修訂', sort_order: 1, version: 1 });
  await request(fieldsPath + '/' + textField.id, 409, superActor, 'PATCH', { label: '過期版本', version: 1 });
  await request(fieldsPath + '/' + selectField.id, 200, superActor, 'PATCH',
    { options: '選項一\n選項三', version: 1 });
  fields = (await request(fieldsPath, 200, superActor)).fields;
  assert.deepEqual(fields.map(field => field.label), ['合成欄位甲修訂', '合成欄位乙']);
  assert.deepEqual(fields[1].options, ['選項一', '選項三']);
  await request(fieldsPath + '/' + selectField.id, 409, superActor, 'DELETE', { version: 1 });
  await request(fieldsPath + '/' + selectField.id, 200, superActor, 'DELETE', { version: 2 });
  assert.equal((await request(fieldsPath, 200, superActor)).fields.length, 1);
  const contactField = await request(fieldsPath, 201, superActor, 'POST',
    { label: '聯絡方式', field_type: 'text', required: true, profile_source: 'contact' });
  await request(fieldsPath, 400, superActor, 'POST',
    { label: '壞來源', field_type: 'text', profile_source: 'national_id' });
  fields = (await request(fieldsPath, 200, superActor)).fields;
  assert.equal(fields.find(field => field.id === contactField.id).profile_source, 'contact');

  // Stage 3 revised: staff checkbox enrollment, no member interest form.
  const entriesPath = target + '/entries';
  let entryData = await request(entriesPath, 200, superActor);
  assert.deepEqual(entryData.entries, []);
  assert.equal(entryData.members.length, 4);
  assert.ok(entryData.members.every(member => member.enrolled === false));
  const bulk = await request(entriesPath, 200, superActor, 'POST',
    { member_ids: ['synthetic-member', 'synthetic-member-2'] });
  assert.deepEqual(bulk, { ok: true, enrolled: 2, changed: 2 });
  entryData = await request(entriesPath, 200, superActor);
  assert.equal(entryData.entries.length, 2);
  assert.ok(entryData.members.filter(member => member.id.startsWith('synthetic-')).every(member => member.enrolled === true));
  const entry = entryData.entries.find(row => row.member_id === 'synthetic-member');
  assert.equal(entry.interest_status, 'interested');
  assert.equal(entry.processing_status, 'pending');
  // Missing: required text field has no value yet; contact field has no
  // profile yet either (stage 4 fills it and it becomes carried-in).
  assert.deepEqual(entry.missing, ['合成欄位甲修訂', '聯絡方式']);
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
    { processing_status: 'confirmed', version: 1 });
  await request(entriesPath + '/' + entry.id, 400, superActor, 'PATCH', { processing_status: 'done', version: 1 });
  await request(entriesPath + '/' + entry.id, 200, superActor, 'PATCH', { processing_status: 'confirmed', version: 1 });
  await request(entriesPath + '/' + entry.id, 409, superActor, 'PATCH', { processing_status: 'rejected', version: 1 });
  entryData = await request(entriesPath, 200, superActor);
  const confirmed = entryData.entries.find(row => row.id === entry.id);
  assert.equal(confirmed.processing_status, 'confirmed');
  assert.ok(confirmed.confirmed_at);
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
  await request(entriesPath, 200, superActor, 'POST',
    { member_ids: ['synthetic-member', 'synthetic-member-2'] });

  // Stage 4: permanent member profile, staff-registered, no member account.
  const profilesPath = '/api/admin/member-profiles';
  let profileData = await request(profilesPath, 200, superActor);
  assert.equal(profileData.members.length, 4);
  assert.equal(profileData.members.find(m => m.member_id === 'synthetic-member').has_profile, false);
  const profileBody = { contact: 'synthetic-contact-000',
    emergency_contact_name: '合成緊急聯絡人', emergency_contact_phone: 'synthetic-emergency-000',
    birthday: '1990-01-02', notes: '合成賽務備註', version: 0 };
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
  assert.equal(mineProfile.emergency_contact_name, '合成緊急聯絡人');
  assert.equal(mineProfile.emergency_contact_phone, 'synthetic-emergency-000');
  assert.ok(!('notice_version' in mineProfile) && !('notice_confirmed_at' in mineProfile));
  assert.equal(profileData.members.find(m => m.member_id === 'synthetic-member-2').version, 0);
  for (const [actor, status] of [[undefined, 401], ['synthetic-admin', 403], ['synthetic-pending', 403]]) {
    await request(profilesPath, status, actor);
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
  assert.doesNotMatch(JSON.stringify(profileAudit), /synthetic-contact|1990-01-02|合成賽務備註/);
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

  // Stage 6: carried-in profile data, missing calculation, staff fill/check.
  entryData = await request(entriesPath, 200, superActor);
  let mineEntry = entryData.entries.find(row => row.member_id === 'synthetic-member');
  assert.deepEqual(mineEntry.missing, ['合成欄位甲修訂']);
  const contactState = mineEntry.fields.find(field => field.label === '聯絡方式');
  assert.equal(contactState.source, 'profile');
  assert.equal(contactState.value, 'synthetic-contact-111');
  assert.equal(mineEntry.profile.contact, 'synthetic-contact-111');
  const otherEntry = entryData.entries.find(row => row.member_id === 'synthetic-member-2');
  assert.deepEqual(otherEntry.missing, ['合成欄位甲修訂', '聯絡方式']);
  const textFieldId = mineEntry.fields.find(field => field.label === '合成欄位甲修訂').field_id;
  const carriedId = contactState.field_id;
  await request(entriesPath + '/' + mineEntry.id + '/values', 400, superActor, 'PUT',
    { values: { [carriedId]: 'must-not-override' } });
  sqlite.prepare("INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('legacy-override',?,?,'legacy-stale-contact','x','x')")
    .run(mineEntry.id, carriedId);
  assert.equal((await request(entriesPath, 200, superActor)).entries.find(e => e.id === mineEntry.id)
    .fields.find(f => f.field_id === carriedId).value, 'synthetic-contact-111');
  await request(entriesPath + '/' + mineEntry.id + '/values', 400, superActor, 'PUT',
    { values: { 'no-such-field': 'x' } });
  await request(entriesPath + '/00000000-0000-0000-0000-000000000000/values', 404, superActor, 'PUT',
    { values: { [textFieldId]: 'x' } });
  const numberField = await request(fieldsPath, 201, superActor, 'POST',
    { label: '合成數字欄位', field_type: 'number', required: false });
  await request(entriesPath + '/' + mineEntry.id + '/values', 400, superActor, 'PUT',
    { values: { [numberField.id]: 'not-a-number' } });
  await request(entriesPath + '/' + otherEntry.id + '/values', 200, superActor, 'PUT',
    { values: { [textFieldId]: 'synthetic-supplement-b' }, checked: true });
  entryData = await request(entriesPath, 200, superActor);
  const otherAfter = entryData.entries.find(row => row.member_id === 'synthetic-member-2');
  assert.deepEqual(otherAfter.missing, ['聯絡方式']);
  const otherValue = otherAfter.fields.find(field => field.field_id === textFieldId);
  assert.equal(otherValue.source, 'supplement');
  assert.ok(otherValue.checked_at);
  assert.throws(() => sqlite.prepare(
    "INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('dup',?,?,'x','x','x')"
  ).run(otherEntry.id, textFieldId), /UNIQUE/);
  const valueAudit = sqlite.prepare(
    "SELECT actor,action,target FROM audit_log WHERE action='race_field_value.updated'").all();
  assert.equal(valueAudit.length, 1);
  assert.doesNotMatch(JSON.stringify(valueAudit), /synthetic-supplement/);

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

  // Unknown, expired and revoked links all answer identically.
  const invalidBodies = [];
  const unknown = await raw('/race-entry/' + 'A'.repeat(43));
  assert.equal(unknown.status, 404);
  invalidBodies.push(unknown.text);
  assert.equal((await raw('/race-entry/not-a-token')).status, 404);
  const expiring = await request(linksPath, 201, superActor, 'POST',
    { member_id: 'synthetic-member-2', days: 1 });
  sqlite.prepare('UPDATE race_links SET expires_at=? WHERE id=?')
    .run(new Date(Date.now() - 1000).toISOString(), expiring.id);
  const expired = await raw('/race-entry/' + tokenOf(expiring.url));
  assert.equal(expired.status, 404);
  invalidBodies.push(expired.text);
  assert.equal((await request(linksPath, 200, superActor)).links
    .find(link => link.id === expiring.id).status, 'expired');

  // Exchange: token leaves the URL, session cookie is HttpOnly/Secure.
  const exchange = await raw('/race-entry/' + tokenA);
  assert.equal(exchange.status, 303);
  assert.equal(exchange.headers.get('Location'), '/race-entry');
  const setCookie = exchange.headers.get('Set-Cookie');
  assert.match(setCookie, /^__Host-rp_race=[A-Za-z0-9_-]{43}; Max-Age=\d+; Path=\/; Secure; HttpOnly; SameSite=Lax$/);
  assert.doesNotMatch(setCookie + exchange.headers.get('Location'), new RegExp(tokenA));
  const cookieA = setCookie.split(';')[0];
  const storedSession = sqlite.prepare('SELECT session_hash,last_used_at FROM race_links WHERE id=?').get(linkA.id);
  assert.equal(storedSession.session_hash,
    createHash('sha256').update(cookieA.split('=')[1]).digest('hex'));
  assert.ok(storedSession.last_used_at);
  assert.equal((await raw('/race-entry')).status, 404);

  const memberPage = await raw('/race-entry', { cookie: cookieA });
  assert.equal(memberPage.status, 200);
  assert.match(memberPage.text, /合成修訂賽事/);
  assert.match(memberPage.text, /<strong>合成隊員<\/strong>/);
  assert.doesNotMatch(memberPage.text, /合成隊員乙/);
  assert.match(memberPage.text, /合成欄位甲修訂/);
  assert.match(memberPage.text, /尚缺：合成欄位甲修訂/);
  assert.match(memberPage.text, /如有錯誤可直接修改後送出/);
  assert.match(memberPage.text, /個資告知（占位/);
  assert.doesNotMatch(memberPage.text, /interest_status|參賽意願/);
  assert.doesNotMatch(memberPage.text, new RegExp(tokenA));

  // Read actual form input names and versions from the rendered HTML.
  const formVersions = page => {
    const form = new URLSearchParams();
    for (const field of ['member_version', 'profile_version']) {
      const match = page.text.match(new RegExp('name="' + field + '" value="(\\d+)"'));
      assert.ok(match, field);
      form.set(field, match[1]);
    }
    return form;
  };
  for (const field of ['name','contact','emergency_name','emergency_phone','birthday'])
    assert.match(memberPage.text, new RegExp('name="profile_' + field + '"'));
  assert.doesNotMatch(memberPage.text, new RegExp('name="field_' + textFieldId + '"'));
  assert.doesNotMatch(memberPage.text, /legacy-stale-contact/);
  const versions = formVersions(memberPage);
  const submit = (params, origin = 'https://test.invalid') =>
    raw('/race-entry', { method: 'POST', cookie: cookieA, body: params.toString(), origin });
  const forged = new URLSearchParams(versions);
  forged.set('field_' + textFieldId, 'synthetic-supplement-a');
  forged.set('profile_contact','must-not-save');
  assert.equal((await submit(forged)).status, 400);
  const badDate = new URLSearchParams(versions);
  badDate.set('profile_birthday','2999-01-01');
  badDate.set('profile_contact','must-not-save');
  assert.equal((await submit(badDate)).status, 400);
  assert.equal(sqlite.prepare('SELECT contact FROM member_profiles WHERE member_id=?').get('synthetic-member').contact, 'synthetic-contact-111');
  const valid = new URLSearchParams(versions);
  valid.set('profile_name','合成隊員（修改）');
  valid.set('profile_contact','synthetic-contact-r2');
  valid.set('profile_emergency_name','合成緊急聯絡人');
  valid.set('profile_emergency_phone','0900000000');
  valid.set('profile_birthday','1990-01-02');
  valid.set('member_id','synthetic-member-2');
  assert.equal((await submit(valid, 'https://other.invalid')).status, 403);
  const submitted = await submit(valid);
  assert.equal(submitted.status, 303, submitted.text);
  assert.equal(submitted.headers.get('Location'), '/race-entry?saved=1');
  assert.equal((await submit(valid)).status, 409, 'old form cannot overwrite newer profile');
  entryData = await request(entriesPath, 200, superActor);
  mineEntry = entryData.entries.find(row => row.member_id === 'synthetic-member');
  assert.deepEqual(mineEntry.missing, ['合成欄位甲修訂']);
  assert.equal(mineEntry.member_name, '合成隊員（修改）');
  assert.equal(mineEntry.fields.find(field => field.field_id === carriedId).value, 'synthetic-contact-r2');
  assert.equal(mineEntry.fields.find(field => field.field_id === textFieldId).value, null);
  assert.equal(mineEntry.processing_status, 'confirmed');
  assert.equal(entryData.entries.find(row => row.member_id === 'synthetic-member-2')
    .fields.find(field => field.field_id === textFieldId).value, 'synthetic-supplement-b');
  const storedProfile = sqlite.prepare('SELECT * FROM member_profiles WHERE member_id=?').get('synthetic-member');
  assert.equal(storedProfile.emergency_contact_phone, '0900000000');
  assert.equal(storedProfile.notes, profileBody.notes);
  assert.equal(storedProfile.version, Number(versions.get('profile_version')) + 1);
  assert.equal(sqlite.prepare('SELECT version FROM dispatch_members WHERE id=?').get('synthetic-member').version,
    Number(versions.get('member_version')) + 1);
  assert.equal(sqlite.prepare('SELECT value FROM race_field_values WHERE id=?').get('legacy-override').value, 'legacy-stale-contact');
  const refreshed = await raw('/race-entry?saved=1', { cookie: cookieA });
  assert.match(refreshed.text, /補件成功/);
  assert.match(refreshed.text, /synthetic-contact-r2/);
  const clear = formVersions(refreshed);
  clear.set('profile_contact','');
  clear.set('profile_name','合成隊員');
  assert.equal((await submit(clear)).status, 303);
  assert.equal((await request(entriesPath, 200, superActor)).entries.find(e => e.id === mineEntry.id)
    .fields.find(f => f.field_id === carriedId).value, null, 'cleared master is not replaced by legacy value');
  const restore = formVersions(await raw('/race-entry', { cookie: cookieA }));
  restore.set('profile_contact','synthetic-contact-r2');
  assert.equal((await submit(restore)).status, 303);
  const supplementAudit = sqlite.prepare("SELECT actor,action,target,detail FROM audit_log WHERE actor='隊員連結' AND action='member_profile.updated'").all();
  assert.equal(supplementAudit.length, 3);
  assert.doesNotMatch(JSON.stringify(supplementAudit), /synthetic-contact-r2|0900000000|1990-01-02/);
  const emptySubmit = await raw('/race-entry', { method: 'POST', cookie: cookieA,
    body: 'member_id=synthetic-member-2', origin: 'https://test.invalid' });
  assert.equal(emptySubmit.status, 303);
  assert.equal(emptySubmit.headers.get('location'), '/race-entry');

  // The other member's link sees only their own page.
  const linkB = await request(linksPath, 201, superActor, 'POST', { member_id: 'synthetic-member-2' });
  const exchangeB = await raw('/race-entry/' + tokenOf(linkB.url));
  const cookieB = exchangeB.headers.get('Set-Cookie').split(';')[0];
  const pageB = await raw('/race-entry', { cookie: cookieB });
  assert.match(pageB.text, /乙（合成隊員乙）/);
  assert.doesNotMatch(pageB.text, /<strong>合成隊員<\/strong>/);

  // Reissuing revokes the previous link; explicit revoke kills the session.
  const linkA2 = await request(linksPath, 201, superActor, 'POST', { member_id: 'synthetic-member' });
  const replaced = await raw('/race-entry/' + tokenA);
  assert.equal(replaced.status, 404);
  invalidBodies.push(replaced.text);
  const exchangeA2 = await raw('/race-entry/' + tokenOf(linkA2.url));
  const cookieA2 = exchangeA2.headers.get('Set-Cookie').split(';')[0];
  assert.equal((await raw('/race-entry', { cookie: cookieA2 })).status, 200);
  assert.deepEqual(await request(linksPath + '/' + linkA2.id, 200, superActor, 'DELETE', {}), { ok: true });
  await request(linksPath + '/' + linkA2.id, 409, superActor, 'DELETE', {});
  await request(linksPath + '/00000000-0000-0000-0000-000000000000', 404, superActor, 'DELETE', {});
  const revoked = await raw('/race-entry/' + tokenOf(linkA2.url));
  assert.equal(revoked.status, 404);
  invalidBodies.push(revoked.text);
  assert.equal((await raw('/race-entry', { cookie: cookieA2 })).status, 404);
  assert.ok(invalidBodies.every(body => body === invalidBodies[0]));
  assert.doesNotMatch(invalidBodies[0], /合成隊員|合成修訂賽事/);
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
    fields: ['姓名', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日', '參賽組別'] });
  assert.ok(seeded.race_id && seeded.member_id && seeded.entry_id);
  assert.deepEqual(Object.keys(seeded.field_ids), ['姓名', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日', '參賽組別']);
  const demoRace = (await request(path, 200, superActor)).races.find(race => race.id === seeded.race_id);
  assert.equal(demoRace.name, '範例賽事（測試）');
  assert.equal(demoRace.status, 'draft');
  const demoFields = (await request(path + '/' + seeded.race_id + '/fields', 200, superActor)).fields;
  assert.deepEqual(demoFields.map(field => [field.label, field.field_type, field.required, field.profile_source]),
    [['姓名', 'text', true, 'name'], ['聯絡電話', 'text', true, 'contact'],
     ['緊急聯絡人', 'text', true, 'emergency_name'],
     ['緊急聯絡人電話', 'text', true, 'emergency_phone'],
     ['生日', 'date', true, 'birthday'], ['參賽組別', 'select', true, null]]);
  assert.deepEqual(demoFields[5].options, ['公開組', '混合組', '女子組']);
  let demoEntries = await request(path + '/' + seeded.race_id + '/entries', 200, superActor);
  assert.equal(demoEntries.entries.length, 1);
  const demoEntry = demoEntries.entries[0];
  assert.equal(demoEntry.id, seeded.entry_id);
  assert.equal(demoEntry.member_name, '測試隊員');
  assert.equal(demoEntry.member_nickname, '測試');
  assert.equal(demoEntry.member_active, false);
  assert.deepEqual(demoEntry.missing, ['參賽組別']);
  assert.deepEqual(demoEntry.fields.filter(field => field.source === 'profile').map(field => field.label),
    ['姓名', '聯絡電話', '緊急聯絡人', '緊急聯絡人電話', '生日']);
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
  assert.deepEqual(reseeded.created, { race: false, member: false, profile: false, entry: false, fields: [] });
  assert.equal(reseeded.race_id, seeded.race_id);
  assert.equal(reseeded.entry_id, seeded.entry_id);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM race_events WHERE name='範例賽事（測試）'").get().n, 1);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM dispatch_members WHERE name='測試隊員'").get().n, 1);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM race_fields WHERE race_id=?').get(seeded.race_id).n, 6);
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
  assert.deepEqual(restored.created, { race: false, member: false, profile: false, entry: true, fields: [] });
  demoEntries = await request(path + '/' + seeded.race_id + '/entries', 200, superActor);
  assert.deepEqual(demoEntries.entries[0].missing, ['參賽組別']);
  assert.equal(sqlite.prepare(
    "SELECT count(*) AS n FROM audit_log WHERE action='race_demo.seeded'").get().n, 2);
  // Legacy combined emergency_contact source still carries name + phone.
  const legacyCombinedField = await request(path + '/' + seeded.race_id + '/fields', 201, superActor, 'POST',
    { label: '緊急聯絡人合併', field_type: 'text', required: true, profile_source: 'emergency_contact' });
  demoEntries = await request(path + '/' + seeded.race_id + '/entries', 200, superActor);
  const combinedState = demoEntries.entries[0].fields.find(field => field.label === '緊急聯絡人合併');
  assert.equal(combinedState.source, 'profile');
  assert.equal(combinedState.value, '測試緊急聯絡人（合成資料） demo-emergency-phone-000');
  assert.deepEqual(demoEntries.entries[0].missing, ['參賽組別']);
  await request(path + '/' + seeded.race_id + '/fields/' + legacyCombinedField.id, 200, superActor,
    'DELETE', { version: 1 });


  // Reopen the local file and reload via the Worker API, not an in-memory UI cache.
  sqlite.close();
  sqlite = new DatabaseSync(dbPath);
  rows = (await request(path, 200, superActor)).races;
  const edited = rows.find(race => race.id === created.id);
  assert.equal(rows.length, 3);
  assert.equal(edited.name, '合成修訂賽事');
  assert.equal(edited.supplement_deadline, null);
  assert.equal(edited.interest_deadline, draft.interest_deadline);
  assert.equal(edited.official_deadline, draft.official_deadline);
  assert.equal(edited.status, 'draft');
  assert.equal(edited.version, 2);
  assert.deepEqual(sqlite.prepare("SELECT action FROM audit_log WHERE target=? ORDER BY id").all(created.id).map(row => row.action),
    ['race.created', 'race.updated', ...Array(6).fill('race_field.deleted'), 'race_field.created', 'race_field.created', 'race_field.updated',
     'race_field.updated', 'race_field.deleted', 'race_field.created', 'race_entry.created',
     'race_entry.processed', 'race_entry.removed', 'race_entry.created', 'race_field.created', 'race_field_value.updated',
     'race_link.created', 'race_link.created', 'race_link.created',
     'race_link.created', 'race_link.revoked']);
  assert.doesNotMatch(JSON.stringify(await request('/api/dispatch', 200)), /合成修訂賽事|範例賽事|測試隊員|race_events|synthetic-contact|demo-contact|member_profiles|race_links|race-entry|synthetic-supplement/);
  const exported = await request('/api/admin/export', 200, superActor);
  assert.equal(exported.races, undefined);
  assert.doesNotMatch(JSON.stringify(exported), /合成修訂賽事|範例賽事|合成尚未公布簡章|合成欄位甲修訂|參賽組別|race_entries|interested|synthetic-contact|demo-contact|member_profiles|1990-01-02|2000-01-01|race_links|race-entry|synthetic-supplement|race_field_values|合成賽務備註|舊主檔備註/);
  assert.equal(exported.member_profiles, undefined);

  // Exercise the actual served admin script's tab selection and form/list rendering.
  // A small DOM stub is enough to check markup wiring, not a browser interaction test.
  const source = await request('/admin.js', 200);
  assert.match(await request('/central?admin=races', 200), /src="\/admin\.js"/);
  const panel = { isConnected: true, innerHTML: '' };
  const stub = { document: { querySelector: () => panel, body: { dataset: {} } },
    location: { search: '?admin=races' }, URLSearchParams, Intl,
    fetch: (url, config) => worker.fetch(new Request('https://test.invalid' + url, {
      ...config, headers: { Cookie: cookies[superActor] },
    }), env) };
  const context = vm.createContext(stub);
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
  assert.equal(vm.runInContext("adminTabs({ role:'admin' }).some(([key]) => key==='races')", context), true);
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
  assert.match(vm.runInContext("raceFieldForm({ label:'<欄位>', field_type:'select', options:['甲'] })", context), /&lt;欄位&gt;/);
  await vm.runInContext(`showRaceFields('${created.id}')`, context);
  assert.match(panel.innerHTML, /合成欄位甲修訂/);
  assert.match(panel.innerHTML, /data-action="delete-race-field"/);
  await vm.runInContext(`showRaceEntries('${created.id}')`, context);
  assert.match(panel.innerHTML, /報名名單/);
  assert.match(panel.innerHTML, /合成隊員/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-entry-process"/);
  assert.match(panel.innerHTML, /data-form="race-entry-values"/);
  assert.doesNotMatch(panel.innerHTML, /<button class="subtle">儲存補件值/);
  assert.doesNotMatch(panel.innerHTML, /data-form="race-attachment-upload"/);
  assert.doesNotMatch(panel.innerHTML, /對應欄位/);
  assert.doesNotMatch(panel.innerHTML, /處理狀態/);
  assert.doesNotMatch(panel.innerHTML, />上傳參賽個人照片<\/button>|>更新處理狀態<\/button>/);
  assert.match(panel.innerHTML, /<button class="danger" type="button" data-action="remove-race-entry"/);
  assert.match(source, /form\.dataset\.form === 'race-attachment-upload'/);
  assert.match(source, /form\.dataset\.form === 'race-entry-process'/);
  assert.match(source, /✓ 參賽個人照片已上傳/);
  assert.match(source, /✓ 處理狀態已儲存/);
  assert.ok(source.indexOf('const formData = new FormData(form)') <
    source.indexOf('controls.forEach(control => { control.disabled = true; })'),
    'admin captures FormData before disabling upload controls');
  assert.doesNotMatch(source, /case 'race-attachment-upload':|case 'race-entry-process':/);
  assert.match(panel.innerHTML, /尚缺：聯絡方式/);
  assert.match(panel.innerHTML, /隊員補件限時連結/);
  assert.match(panel.innerHTML, /data-form="race-link"/);
  assert.match(panel.innerHTML, /產生補件連結/);
  assert.match(panel.innerHTML, /data-action="revoke-race-link"/);
  assert.doesNotMatch(panel.innerHTML, /race-entry\/[A-Za-z0-9_-]{43}/);
  assert.equal(vm.runInContext("adminTabs({ role:'super' }).some(([key]) => key==='members')", context), true);
  assert.equal(vm.runInContext("adminTabs({ role:'admin' }).some(([key]) => key==='members')", context), false);
  vm.runInContext("session.tab = 'members'", context);
  await vm.runInContext('showMembers()', context);
  assert.match(panel.innerHTML, /隊員主檔/);
  assert.match(panel.innerHTML, /幹部一次性登錄/);
  assert.match(panel.innerHTML, /隊員不需辦帳號/);
  assert.match(panel.innerHTML, /data-action="new-member">新增隊員/);
  assert.match(panel.innerHTML, /data-admin-tab="member-list"/);
  assert.match(panel.innerHTML, /前往隊員清單/);
  assert.doesNotMatch(panel.innerHTML, /data-action="edit-member"/);
  assert.match(panel.innerHTML, /批次貼上隊員/);
  assert.match(panel.innerHTML, /data-form="member-import"/);
  assert.match(panel.innerHTML, /匯入隊員/);
  assert.match(panel.innerHTML, /姓名或暱稱只有一筆相符時，允許更新該隊員/);
  // Member list is its own super-only tab with search, status filter and pagination.
  assert.equal(vm.runInContext("adminTabs({ role:'super' }).some(([key]) => key==='member-list')", context), true);
  assert.equal(vm.runInContext("adminTabs({ role:'admin' }).some(([key]) => key==='member-list')", context), false);
  assert.equal(vm.runInContext(`filterMembers([
    { name:'合成甲', nickname:'甲', active:true }, { name:'合成乙', nickname:'', active:false },
    { name:'其他', nickname:'甲乙', active:true }], '甲', 'all').length`, context), 2);
  assert.equal(vm.runInContext(`filterMembers([
    { name:'合成甲', nickname:'', active:true }, { name:'合成乙', nickname:'', active:false }], '', 'inactive').length`, context), 1);
  assert.equal(vm.runInContext("paginateMembers(Array.from({length:65},(_,i)=>i), 3).items.length", context), 10);
  assert.equal(vm.runInContext("paginateMembers(Array.from({length:65},(_,i)=>i), 7).items.length", context), 5);
  assert.equal(vm.runInContext("paginateMembers(Array.from({length:65},(_,i)=>i), 99).page", context), 7);
  assert.equal(vm.runInContext("paginateMembers([], 1).pages", context), 1);
  vm.runInContext("session.tab = 'member-list'", context);
  await vm.runInContext('showMemberList()', context);
  assert.match(panel.innerHTML, /隊員清單/);
  assert.match(panel.innerHTML, /id="member-list-query"/);
  assert.match(panel.innerHTML, /id="member-list-status"/);
  assert.match(panel.innerHTML, /符合條件 \d+ 位/);
  assert.match(panel.innerHTML, /每頁 10 位/);
  // Row thumbnail: latest image attachment shows a small preview linking to
  // the inline original; members without one get no placeholder.
  vm.runInContext(`session.savedProfiles = session.memberProfiles;
    session.memberProfiles = [
      { member_id:'thumb-1', serial_no:1, name:'合成縮圖', nickname:'縮圖', active:true, has_profile:true,
        latest_image_attachment_id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' },
      { member_id:'thumb-2', serial_no:2, name:'合成無圖', nickname:'無圖', active:true, has_profile:false,
        latest_image_attachment_id:null }];
    session.memberListQuery = ''; session.memberListStatus = 'all'; session.memberListPage = 1`, context);
  const thumbResults = vm.runInContext('memberListResults()', context);
  assert.match(thumbResults, /class="member-thumb" src="\/api\/admin\/member-profiles\/thumb-1\/attachments\/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa\?inline=1"/);
  assert.match(thumbResults, /target="_blank"/);
  assert.equal(thumbResults.split('class="member-thumb"').length - 1, 1);
  // Thumbnail sits right of the name; serials are zero-padded to 3 digits.
  assert.ok(thumbResults.indexOf('#001 縮圖（合成縮圖）') < thumbResults.indexOf('class="member-thumb"'));
  assert.ok(thumbResults.indexOf('member-row-actions') < thumbResults.indexOf('class="member-thumb"'), '縮圖獨立於按鈕列');
  // Layout: thumbnail pinned top-right (absolute, out of flow) so the edit
  // buttons and row height are identical with or without a photo; name/meta
  // reserve the thumbnail width, actions span the full row right-aligned.
  const siteCss = readFileSync(new URL('../web/site.css', import.meta.url), 'utf8');
  assert.match(siteCss, /\.member-row-admin\{position:relative;display:grid;[^}]*grid-template-rows:auto auto 1fr;[^}]*min-height:112px\}/);
  assert.match(siteCss, /\.member-thumb-link\{position:absolute;top:\.55rem;right:\.7rem/);
  assert.match(siteCss, /\.member-row-admin \.member-name,\.member-row-admin \.member-meta\{max-width:calc\(100% - 60px\)/);
  assert.match(siteCss, /\.member-row-admin \.member-row-actions\{justify-content:flex-end;align-self:end;margin-left:0\}/);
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
  assert.match(panel.innerHTML, /賽務已登錄/);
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
  assert.match(vm.runInContext('memberMasterForm({})', context), /<label>姓名<input name="name"[^>]*required/);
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
  assert.match(dispatchSource, /依隊員主檔帶入/);
  assert.match(panel.innerHTML, /合成新隊員/);
  assert.doesNotMatch(panel.innerHTML, /synthetic-contact-111|demo-contact/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2, contact:'<聯絡>' })", context), /&lt;聯絡&gt;/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2 })", context), /永久保存/);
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

  // Social account: general data, but never displayed publicly.
  sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no,social_type,social_account,updated_at) VALUES ('social-member','社群姓名','社群員','both',1,'',(SELECT COALESCE(MAX(serial_no),0)+1 FROM dispatch_members),'line','synthetic-line-secret','2026-12-19T14:00:00.000Z')").run();
  const socialProfile = (await request(profilesPath, 200, superActor)).members.find(m => m.member_id === 'social-member');
  assert.equal(socialProfile.social_type, 'line');
  assert.equal(socialProfile.social_account, 'synthetic-line-secret');
  assert.equal(socialProfile.member_updated_at, '2026-12-19T14:00:00.000Z');
  const masterFormHtml = vm.runInContext("memberMasterForm({ member_id:'social-member', member_version:1, social_type:'instagram', social_account:'synthetic-ig', member_updated_at:'2026-12-19T14:00:00.000Z' })", context);
  assert.match(masterFormHtml, /社群帳號類型/);
  assert.match(masterFormHtml, /value="instagram" selected/);
  assert.match(masterFormHtml, /一般資料最後更新：2026\/12\/19.+10:00:00/);
  assert.match(vm.runInContext("memberProfileForm({ member_id:'m1', version:2 })", context), /聯絡電話/);
  assert.doesNotMatch(vm.runInContext("memberProfileForm({ member_id:'m1', version:2 })", context), /主要聯絡方式/);

  // Public member list: active only, nickname/serial, no race data.
  const publicList = await raw('/members');
  assert.equal(publicList.status, 200);
  assert.match(publicList.text, /隊員清單/);
  assert.match(publicList.text, /#001 隊員#001/);
  assert.match(publicList.text, /#002 乙/);
  assert.match(publicList.text, /<summary>編輯<\/summary>/);
  assert.doesNotMatch(publicList.text, /編輯一般資料/);
  assert.match(publicList.text, /class="member-row"/);
  assert.doesNotMatch(publicList.text, /合成隊員|合成隊員乙|synthetic-contact|demo-contact|2000-01-01|測試隊員/);
  assert.doesNotMatch(publicList.text, /name="name"|name="active"|name="notes"|啟用隊員|合成賽務備註|舊主檔備註/);
  assert.doesNotMatch(publicList.text, /synthetic-line-secret|社群姓名/);
  assert.match(publicList.text, /name="social_type"/);
  assert.match(publicList.text, /name="social_account"/);
  assert.match(publicList.text, /一般資料最後更新：2026\/12\/19.+10:00:00/);
  const searched = await raw('/members?q=' + encodeURIComponent('乙'));
  assert.match(searched.text, /#002 乙/);
  assert.doesNotMatch(searched.text, /隊員#001/);
  const searchedSerial = await raw('/members?q=2');
  assert.match(searchedSerial.text, /#002 乙/);
  const searchedPaddedSerial = await raw('/members?q=002');
  assert.match(searchedPaddedSerial.text, /#002 乙/);
  // Search by real name must not reveal members without that nickname.
  const searchedName = await raw('/members?q=' + encodeURIComponent('合成隊員乙'));
  assert.doesNotMatch(searchedName.text, /#002 乙/);
  // Pagination: 35 synthetic members, 30 per page.
  const bulkBase = maxSerial();
  for (let i = 1; i <= 35; i++) {
    sqlite.prepare('INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES (?,?,?,?,1,?,?)')
      .run('bulk-member-' + i, '量測姓名' + i, '量測員' + i, 'both', '', bulkBase + i);
  }
  const bulkQuery = '/members?q=' + encodeURIComponent('量測員');
  const bulkPage1 = await raw(bulkQuery);
  assert.match(bulkPage1.text, /共 35 位隊員；第 1 \/ 2 頁（每頁 30 位）/);
  assert.equal(bulkPage1.text.split('<summary>編輯</summary>').length - 1, 30);
  assert.match(bulkPage1.text, /下一頁/);
  const bulkPage2 = await raw(bulkQuery + '&page=2');
  assert.equal(bulkPage2.text.split('<summary>編輯</summary>').length - 1, 5);
  assert.match(bulkPage2.text, /上一頁/);
  assert.doesNotMatch(bulkPage2.text, /量測姓名/);

  // Public edit: general fields only, name/active in the form are ignored.
  const member2 = sqlite.prepare('SELECT name,active,version FROM dispatch_members WHERE id=?').get('synthetic-member-2');
  const editBody = new URLSearchParams({ id: 'synthetic-member-2', version: String(member2.version),
    nickname: '乙改', weight: '66.5', preference: 'R', notes: '竄改備註',
    name: '竄改姓名', active: '0' }).toString();
  const publicEdited = await raw('/members', { method: 'POST', body: editBody, origin: 'https://test.invalid' });
  assert.equal(publicEdited.status, 303, publicEdited.text.slice(0, 300));
  assert.equal(publicEdited.headers.get('Location'), '/members?saved=1');
  const member2After = sqlite.prepare(
    'SELECT name,nickname,weight,preference,notes,active,version FROM dispatch_members WHERE id=?')
    .get('synthetic-member-2');
  assert.deepEqual({ ...member2After }, { name: member2.name, nickname: '乙改', weight: 66.5,
    preference: 'R', notes: '', active: 1, version: member2.version + 1 });
  assert.equal(sqlite.prepare('SELECT notes FROM member_profiles WHERE member_id=?')
    .get('synthetic-member-2').notes, null);
  // Public form writes social account (write-only), blank keeps, clear removes.
  const socialVersion = () => sqlite.prepare('SELECT version FROM dispatch_members WHERE id=?').get('social-member').version;
  const socialRow = () => sqlite.prepare('SELECT social_type,social_account,updated_at FROM dispatch_members WHERE id=?').get('social-member');
  const socialEdit = extra => raw('/members', { method: 'POST', origin: 'https://test.invalid',
    body: new URLSearchParams({ id: 'social-member', version: String(socialVersion()),
      nickname: '社群員', weight: '', preference: 'both', ...extra }).toString() });
  assert.equal((await socialEdit({ social_type: 'instagram', social_account: 'synthetic-ig-secret' })).status, 303);
  assert.deepEqual({ ...socialRow() }, { social_type: 'instagram', social_account: 'synthetic-ig-secret',
    updated_at: socialRow().updated_at });
  assert.ok(socialRow().updated_at > '2026-12-19T14:00:00.000Z');
  assert.doesNotMatch((await raw('/members')).text, /synthetic-ig-secret/);
  assert.equal((await socialEdit({ social_type: '', social_account: '' })).status, 303);
  assert.equal(socialRow().social_account, 'synthetic-ig-secret');
  assert.equal((await socialEdit({ social_clear: '1' })).status, 303);
  assert.deepEqual([socialRow().social_type, socialRow().social_account], [null, null]);
  assert.equal((await socialEdit({ social_type: 'twitter', social_account: 'x' })).status, 400);
  const publicAudit = sqlite.prepare(
    "SELECT actor,action,target FROM audit_log WHERE actor='public' ORDER BY rowid DESC LIMIT 1").get();
  assert.deepEqual({ ...publicAudit }, { actor: 'public', action: 'dispatch.member', target: 'social-member' });
  // Stale version conflicts; cross-origin and bad values are rejected.
  const stale = await raw('/members', { method: 'POST', body: editBody, origin: 'https://test.invalid' });
  assert.equal(stale.status, 409);
  assert.match(stale.text, /資料已變更/);
  const publicCrossOrigin = await raw('/members', { method: 'POST', body: editBody, origin: 'https://other.invalid' });
  assert.equal(publicCrossOrigin.status, 403);
  const badWeight = await raw('/members', { method: 'POST', origin: 'https://test.invalid',
    body: new URLSearchParams({ id: 'synthetic-member-2', version: String(member2After.version),
      nickname: '乙改', weight: 'abc', preference: 'R', notes: '' }).toString() });
  assert.equal(badWeight.status, 400);
  // Inactive members cannot be edited publicly.
  const inactiveEdit = await raw('/members', { method: 'POST', origin: 'https://test.invalid',
    body: new URLSearchParams({ id: 'demo-test-member', version: '1', nickname: '改', weight: '',
      preference: '', notes: '' }).toString() });
  assert.equal(inactiveEdit.status, 404);
  // Rate limit by IP: 30 attempts per 10 minutes, then 429.
  for (let i = 0; i < 30; i++) {
    const attempt = await raw('/members', { method: 'POST', origin: 'https://test.invalid',
      ip: '203.0.113.9', body: 'id=no-such&version=1&nickname=x' });
    assert.equal(attempt.status, 404);
  }
  const limited = await raw('/members', { method: 'POST', origin: 'https://test.invalid',
    ip: '203.0.113.9', body: 'id=no-such&version=1&nickname=x' });
  assert.equal(limited.status, 429);

  // Stage 7: officer assignment, permission matrix, CSV export, submission.
  const officer = 'synthetic-admin';
  const raceA = await request(path, 201, superActor, 'POST', { name: '合成賽務賽事甲' });
  const raceB = await request(path, 201, superActor, 'POST', { name: '合成賽務賽事乙' });
  const aPath = path + '/' + raceA.id;
  const bPath = path + '/' + raceB.id;
  for (const racePath of [aPath, bPath]) {
    for (const field of (await request(racePath + '/fields', 200, superActor)).fields) {
      await request(racePath + '/fields/' + field.id, 200, superActor, 'DELETE', { version: field.version });
    }
  }
  const nameField = await request(aPath + '/fields', 201, superActor, 'POST',
    { label: '姓名', field_type: 'text', required: true, profile_source: 'name', sort_order: 10 });
  const groupField = await request(aPath + '/fields', 201, superActor, 'POST',
    { label: '組別', field_type: 'select', required: true, options: ['公開組', '混合組'], sort_order: 20 });
  const formulaField = await request(aPath + '/fields', 201, superActor, 'POST',
    { label: '公式欄', field_type: 'text', required: false, sort_order: 30 });
  await request(aPath + '/entries', 200, superActor, 'POST',
    { member_ids: ['synthetic-member', 'synthetic-member-2'] });
  let aEntries = (await request(aPath + '/entries', 200, superActor)).entries;
  const aEntry1 = aEntries.find(entry => entry.member_id === 'synthetic-member');
  const aEntry2 = aEntries.find(entry => entry.member_id === 'synthetic-member-2');
  await request(aPath + '/entries/' + aEntry1.id + '/values', 200, superActor, 'PUT',
    { values: { [groupField.id]: '公開組', [formulaField.id]: '=2+2' }, checked: true });
  await request(aPath + '/entries/' + aEntry2.id + '/values', 200, superActor, 'PUT',
    { values: { [groupField.id]: '混合組', [formulaField.id]: '@SUM(A1:A2)' }, checked: true });
  await request(aPath + '/entries/' + aEntry1.id, 200, superActor, 'PATCH',
    { processing_status: 'confirmed', version: aEntry1.version });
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
  await request(aPath + '/entries/' + aEntry2.id + '/values', 200, officer, 'PUT',
    { values: { [formulaField.id]: '@SUM(A1:A2)' }, checked: true });
  const officerLink = await request(aPath + '/links', 201, officer, 'POST',
    { member_id: 'synthetic-member-2', days: 3 });
  assert.match(officerLink.url, /\/race-entry\/[A-Za-z0-9_-]{43}$/);
  assert.equal((await request(aPath + '/fields', 200, officer)).fields.length, 3);
  // Officer cannot edit fields, assignment, profiles, race, or create races.
  await request(aPath + '/fields', 403, officer, 'POST', { label: '不可新增', field_type: 'text' });
  await request(aPath + '/fields/' + nameField.id, 403, officer, 'PATCH', { label: '不可修改', version: 1 });
  await request(aPath + '/fields/' + nameField.id, 403, officer, 'DELETE', { version: 1 });
  await request(aPath + '/officers', 403, officer, 'PUT', { account_ids: [] });
  await request(profilesPath, 403, officer);
  await request(aPath, 403, officer, 'PATCH', { name: '不可修改', version: 1 });
  await request(path, 403, officer, 'POST', { name: '不可建立' });
  // Cross-race access stays blocked.
  await request(bPath + '/entries', 403, officer);
  await request(bPath + '/export', 403, officer);
  await request(bPath + '/links', 403, officer);
  // Export: confirmed+complete only by default, BOM, order, formula guard.
  const csv = await raw(aPath + '/export', { cookie: cookies[officer] });
  assert.equal(csv.status, 200, csv.text.slice(0, 200));
  assert.match(csv.headers.get('Content-Type'), /text\/csv; charset=utf-8/);
  assert.match(csv.headers.get('Content-Disposition'), /attachment; filename\*=UTF-8''/);
  assert.ok(csv.text.startsWith('"姓名","組別","公式欄"'));
  const csvBytes = new Uint8Array(await (await worker.fetch(new Request('https://test.invalid' + aPath + '/export',
    { headers: { Cookie: cookies[officer] } }), env)).arrayBuffer());
  assert.deepEqual([...csvBytes.slice(0, 3)], [0xEF, 0xBB, 0xBF]);
  assert.match(csv.text, /"合成隊員","公開組","'=2\+2"/);
  assert.doesNotMatch(csv.text, /混合組|SUM/);
  const csvPending = await raw(aPath + '/export?include_pending=1', { cookie: cookies[officer] });
  assert.match(csvPending.text, /"合成隊員乙","混合組","'@SUM\(A1:A2\)"/);
  const exportAudit = sqlite.prepare(
    "SELECT actor,action,target,detail FROM audit_log WHERE action='race_export.created' ORDER BY id").all();
  assert.equal(exportAudit.length, 3);
  assert.deepEqual(JSON.parse(exportAudit[0].detail), { rows: 1, fields: 3, include_pending: false });
  assert.deepEqual(JSON.parse(exportAudit[1].detail), { rows: 1, fields: 3, include_pending: false });
  assert.deepEqual(JSON.parse(exportAudit[2].detail), { rows: 2, fields: 3, include_pending: true });
  assert.doesNotMatch(JSON.stringify(exportAudit), /公開組|混合組|合成隊員|=2\+2/);
  assert.equal(exportAudit[0].actor, officer);
  // Submission proof note by officer, version-guarded, then cleared.
  const raceVersion = officerRaces[0].version;
  await request(aPath + '/submission', 409, officer, 'PUT',
    { submitted: true, submission_note: '證明', version: raceVersion + 9 });
  const submission = await request(aPath + '/submission', 200, officer, 'PUT',
    { submitted: true, submission_note: 'https://example.invalid/proof', version: raceVersion });
  assert.ok(submission.submitted_at);
  assert.equal(submission.submission_note, 'https://example.invalid/proof');
  const cleared = await request(aPath + '/submission', 200, officer, 'PUT',
    { submitted: false, version: submission.version });
  assert.equal(cleared.submitted_at, null);
  assert.equal(cleared.submission_note, null);
  const officerAudit = sqlite.prepare(
    "SELECT action FROM audit_log WHERE target=? AND action IN ('race_officers.updated','race.submitted','race.submission_cleared') ORDER BY id")
    .all(raceA.id).map(row => row.action);
  assert.deepEqual(officerAudit, ['race_officers.updated', 'race.submitted', 'race.submission_cleared']);
  // Officer UI: assigned list only, no create/fields/assign controls.
  vm.runInContext("session.account = { role:'admin' }; session.tab = 'races'", context);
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
  assert.match(unbound.text, /參賽個人照片儲存尚未開通/);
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
  await request(memberPhotoPath, 403, officer);
  await request(profilesPath + '/synthetic-member-2/attachments/' + attachment.id, 404, superActor);
  assert.equal(profileAttachments.attachments[0].object_key, undefined);
  await request(memberAttachmentsPath, 403, officer);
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
  await request(bPath + '/entries', 200, superActor, 'POST', { member_ids: ['synthetic-member'] });
  const bEntry = (await request(bPath + '/entries', 200, officer)).entries[0];
  assert.equal(bEntry.profile.contact, 'synthetic-contact-r2');
  assert.equal(bEntry.attachments[0].id, attachment.id);
  assert.equal((await request(bPath + '/entries/' + bEntry.id + '/attachments', 200, officer)).attachments[0].id, attachment.id);
  assert.equal((await raw(bPath + '/attachments/' + attachment.id + '?inline=1', { cookie: cookies[officer] })).status, 200);
  assert.ok((await request(profilesPath + '/synthetic-member/races', 200, superActor)).races
    .filter(r => [raceA.id,raceB.id].includes(r.race_id)).every(r => r.has_photo));
  await request(bPath + '/entries/' + bEntry.id, 200, superActor, 'DELETE', { version: bEntry.version });
  await request(bPath + '/attachments/' + attachment.id, 404, officer);
  assert.equal((await raw(memberPhotoPath, { cookie: cookies[superActor] })).status, 200);
  assert.equal(bucketObjects.size, 1);
  // Re-enroll so the replacement through race A can be checked from B too.
  await request(bPath + '/entries', 200, superActor, 'POST', { member_ids: ['synthetic-member'] });
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [] });
  await request(downloadPath, 403, officer);
  await request(entryAttachmentsPath, 403, officer);
  await request(aPath + '/officers', 200, superActor, 'PUT', { account_ids: [officer] });
  // Member link: upload own PDF, list/download own, cannot touch other's.
  const memberLink = await request(aPath + '/links', 201, officer, 'POST',
    { member_id: 'synthetic-member', days: 3 });
  const attachExchange = await raw('/race-entry/' + tokenOf(memberLink.url));
  assert.equal(attachExchange.status, 303);
  const attachMemberCookie = attachExchange.headers.get('Set-Cookie').split(';')[0];
  const attachMemberPage = await raw('/race-entry', { cookie: attachMemberCookie });
  const groupAttack = formVersions(attachMemberPage);
  groupAttack.set('field_' + groupField.id, '混合組');
  groupAttack.set('profile_contact','must-not-save');
  assert.equal((await raw('/race-entry', { method: 'POST', cookie: attachMemberCookie,
    origin: 'https://test.invalid', body: groupAttack.toString() })).status, 400);
  assert.equal((await request(aPath + '/entries', 200, officer)).entries.find(e => e.id === aEntry1.id)
    .fields.find(f => f.field_id === groupField.id).value, '公開組');
  assert.equal(sqlite.prepare('SELECT contact FROM member_profiles WHERE member_id=?').get('synthetic-member').contact, 'synthetic-contact-r2');
  assert.match(attachMemberPage.text, /組別：公開組/);
  assert.doesNotMatch(attachMemberPage.text, new RegExp('name="field_' + groupField.id + '"'));
  assert.match(attachMemberPage.text, /參賽個人照片/);
  assert.match(attachMemberPage.text, /合成隊員證件-secret\.png/);
  assert.match(attachMemberPage.text, /enctype="multipart\/form-data"/);
  assert.match(attachMemberPage.text, /data-race-attachment-form/);
  assert.match(attachMemberPage.text, /data-race-attachment-status/);
  assert.match(attachMemberPage.text, /class="attachment-thumb" src="\/race-entry\/attachments\/[a-f0-9-]+\?inline=1"/);
  assert.match(attachMemberPage.text, /target="_blank"/);
  assert.match(attachMemberPage.text, /src="\/race-entry\.js"/);
  assert.doesNotMatch(attachMemberPage.text, /對應欄位/);
  assert.match(attachMemberPage.text, /更換參賽個人照片/);
  assert.doesNotMatch(attachMemberPage.text, />上傳參賽個人照片<\/button>/);
  const raceEntryScript = await request('/race-entry.js', 200);
  assert.match(raceEntryScript, /addEventListener\('change'/);
  assert.match(raceEntryScript, /Accept: 'application\/json'/);
  assert.match(raceEntryScript, /✓ 參賽個人照片已上傳/);
  assert.match(raceEntryScript, /replaceChildren/);
  assert.ok(raceEntryScript.indexOf('const formData = new FormData(form)') <
    raceEntryScript.indexOf('controls.forEach(control => { control.disabled = true; })'),
    'member captures FormData before disabling upload controls');
  const memberUploadError = await upload('/race-entry/attachments', { cookie: attachMemberCookie,
    type: 'text/plain', filename: 'x.txt', accept: 'application/json' });
  assert.equal(memberUploadError.status, 400, memberUploadError.text);
  assert.match(JSON.parse(memberUploadError.text).error, /只接受 JPG、PNG 或 PDF/);
  assert.equal(bucketObjects.size, 1);
  const memberUpload = await upload('/race-entry/attachments', { cookie: attachMemberCookie,
    bytes: pdfBytes, type: 'application/pdf', filename: '切結書-secret.pdf',
    accept: 'application/json' });
  assert.equal(memberUpload.status, 201, memberUpload.text);
  assert.equal(JSON.parse(memberUpload.text).attachment.filename, '切結書-secret.pdf');
  assert.equal(JSON.parse(memberUpload.text).attachment.object_key, undefined);
  assert.equal(bucketObjects.size, 1, 'new photo replaces old object');
  const memberAttachments = sqlite.prepare(
    "SELECT id,filename,uploaded_by FROM member_race_attachments WHERE member_id=? AND status='active' ORDER BY created_at, id")
    .all(aEntry1.member_id);
  assert.equal(memberAttachments.length, 1, 'one current photo per member across races');
  const memberPdf = memberAttachments.find(item => item.filename === '切結書-secret.pdf');
  assert.equal((await request(bPath + '/entries', 200, officer)).entries[0].attachments[0].id, memberPdf.id);
  assert.equal((await raw(bPath + '/attachments/' + memberPdf.id, { cookie: cookies[officer] })).status, 200);
  await request(bPath + '/attachments/' + attachment.id, 404, officer);
  assert.equal(memberPdf.uploaded_by, '隊員連結');
  assert.equal((await raw('/race-entry/attachments/' + memberPdf.id, { cookie: attachMemberCookie })).status, 200);
  const pdfInline = await raw('/race-entry/attachments/' + memberPdf.id + '?inline=1',
    { cookie: attachMemberCookie });
  assert.match(pdfInline.headers.get('Content-Disposition'), /^attachment;/);
  const memberPageWithPdf = await raw('/race-entry', { cookie: attachMemberCookie });
  assert.doesNotMatch(memberPageWithPdf.text,
    new RegExp('attachment-thumb" src="/race-entry/attachments/' + memberPdf.id));
  // Another member's link sees neither the attachment nor the entry.
  const otherLink = await request(aPath + '/links', 201, officer, 'POST',
    { member_id: 'synthetic-member-2', days: 3 });
  const otherExchange = await raw('/race-entry/' + tokenOf(otherLink.url));
  const attachOtherCookie = otherExchange.headers.get('Set-Cookie').split(';')[0];
  const attachOtherPage = await raw('/race-entry', { cookie: attachOtherCookie });
  assert.doesNotMatch(attachOtherPage.text, /secret/);
  assert.equal((await raw('/race-entry/attachments/' + attachment.id, { cookie: attachOtherCookie })).status, 404);
  assert.equal((await raw('/race-entry/attachments/' + attachment.id + '/delete',
    { method: 'POST', cookie: attachOtherCookie, origin: 'https://test.invalid', body: '' })).status, 404);
  // Audit records id/size/type only, never filenames.
  const attachmentAudit = sqlite.prepare(
    "SELECT actor,action,target,detail FROM audit_log WHERE action LIKE 'race_attachment.%' ORDER BY id").all();
  assert.equal(attachmentAudit.length, 3, 'upload, replace-upload, replaced-delete');
  assert.deepEqual(JSON.parse(attachmentAudit[0].detail),
    { attachment_id: attachment.id, size: pngBytes.length, content_type: 'image/png' });
  assert.doesNotMatch(JSON.stringify(attachmentAudit), /secret|合成隊員證件|切結書/);
  // Regression: mobile browsers may omit Origin on same-origin form posts
  // and send only Sec-Fetch-Site: same-origin; deleting own photo must work
  // and the supplement link session must stay valid afterwards.
  const crossSiteDelete = await raw('/race-entry/attachments/' + memberPdf.id + '/delete',
    { method: 'POST', cookie: attachMemberCookie, secFetchSite: 'cross-site', body: '' });
  assert.equal(crossSiteDelete.status, 403);
  assert.match(crossSiteDelete.text, /sec-fetch-site: cross-site/);
  // Same-site (not same-origin) without Origin is accepted by the guard:
  // it must fail later on the unknown attachment, not with 403.
  assert.equal((await raw('/race-entry/attachments/' + '0'.repeat(8) + '-0000-4000-8000-000000000000/delete',
    { method: 'POST', cookie: attachMemberCookie, secFetchSite: 'same-site', body: '' })).status, 404);
  // Origin with same host but http scheme is accepted by the guard too.
  assert.equal((await raw('/race-entry/attachments/' + '0'.repeat(8) + '-0000-4000-8000-000000000000/delete',
    { method: 'POST', cookie: attachMemberCookie, origin: 'http://test.invalid', body: '' })).status, 404);
  // Mismatched origin host still rejected, with diagnostic values.
  const badOrigin = await raw('/race-entry/attachments/' + memberPdf.id + '/delete',
    { method: 'POST', cookie: attachMemberCookie, origin: 'https://evil.invalid', body: '' });
  assert.equal(badOrigin.status, 403);
  assert.match(badOrigin.text, /origin: https:\/\/evil\.invalid/);
  const memberDelete = await raw('/race-entry/attachments/' + memberPdf.id + '/delete',
    { method: 'POST', cookie: attachMemberCookie, secFetchSite: 'same-origin', body: '' });
  assert.equal(memberDelete.status, 303, memberDelete.text);
  assert.equal(memberDelete.headers.get('Location'), '/race-entry?saved=1');
  const pageAfterDelete = await raw('/race-entry', { cookie: attachMemberCookie });
  assert.equal(pageAfterDelete.status, 200);
  assert.doesNotMatch(pageAfterDelete.text, /切結書-secret/);
  // Isolation summary: public dispatch, front member list, MCP, business export.
  const secretPattern = /合成隊員證件-secret|切結書-secret|race_attachments|race-attachments|synthetic-contact|公開組/;
  assert.doesNotMatch(JSON.stringify(await request('/api/dispatch', 200)), secretPattern);
  assert.doesNotMatch((await raw('/members')).text, secretPattern);
  assert.doesNotMatch(JSON.stringify(await request('/api/admin/export', 200, superActor)), secretPattern);
  const mcpCall = async (name, args) => {
    env.RP_MCP_OWNER_EMAIL = 'owner@test.invalid';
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
  assert.doesNotMatch(await toolsList.text(), /race|attachment|賽事|附件/);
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
  assert.doesNotMatch(panel.innerHTML, />上傳參賽個人照片<\/button>|>更新處理狀態<\/button>/);
  assert.match(panel.innerHTML, /下載參賽個人照片/);
  assert.doesNotMatch(panel.innerHTML, /更換參賽個人照片/);
  assert.match(panel.innerHTML, /class="attachment-thumb" src="\/api\/admin\/races\/[a-f0-9-]+\/attachments\/[a-f0-9-]+\?inline=1"/);
  assert.match(panel.innerHTML, /data-action="delete-race-attachment"/);
  assert.match(panel.innerHTML, /data-action="purge-race-supplements"/);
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
  assert.match(vm.runInContext('memberAttachmentList([])', context), /還沒有參賽個人照片/);
  // Delete: officer soft-deletes, object removed, download gone.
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
  await request(aPath + '/purge-supplements', 403, officer, 'POST', { confirm: true });
  await request(aPath + '/purge-supplements', 400, superActor, 'POST', {});
  const purgedRace = await request(aPath + '/purge-supplements', 200, superActor, 'POST', { confirm: true });
  assert.ok(purgedRace.purged.values >= 3);
  assert.equal(purgedRace.purged.attachments, 0);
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
  const purgeAudit = sqlite.prepare(
    "SELECT actor,action,target,detail FROM audit_log WHERE action='race_supplements.purged'").all();
  assert.equal(purgeAudit.length, 1);
  assert.doesNotMatch(JSON.stringify(purgeAudit), /secret/);
  // Departed-member purge: profile, values, attachments, links; roster stays.
  await request(aPath + '/entries/' + aEntry2.id + '/values', 200, superActor, 'PUT',
    { values: { [groupField.id]: '混合組' }, checked: true });
  const member2Upload = await upload(aPath + '/entries/' + aEntry2.id + '/attachments',
    { actor: superActor, filename: '退隊附件-secret.jpg', type: 'image/jpeg',
      bytes: new Uint8Array([0xFF, 0xD8, 0xFF, 0xE0, 1, 2]) });
  assert.equal(member2Upload.status, 201, member2Upload.text);
  assert.equal(bucketObjects.size, 1);
  await request(profilesPath + '/synthetic-member-2/purge', 403, officer, 'POST', { confirm: true });
  await request(profilesPath + '/synthetic-member-2/purge', 400, superActor, 'POST', {});
  const purgedMember = await request(profilesPath + '/synthetic-member-2/purge', 200, superActor,
    'POST', { confirm: true });
  assert.equal(purgedMember.purged.attachments, 1);
  assert.ok(purgedMember.purged.values >= 1);
  assert.ok(purgedMember.purged.links >= 1);
  assert.equal(bucketObjects.size, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM member_profiles WHERE member_id=?')
    .get('synthetic-member-2').n, 0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM race_links WHERE member_id=?')
    .get('synthetic-member-2').n, 0);
  assert.ok(sqlite.prepare('SELECT id FROM dispatch_members WHERE id=?').get('synthetic-member-2'));
  assert.doesNotMatch(JSON.stringify(sqlite.prepare(
    "SELECT actor,action,target,detail FROM audit_log WHERE action='member_race_data.purged'").all()), /secret/);
  // Unbinding R2 again: uploads return 503, page shows the notice.
  delete env.ATTACHMENTS;
  assert.equal((await upload(entryAttachmentsPath, { actor: superActor })).status, 503);
  const unboundPage = await raw('/race-entry', { cookie: attachMemberCookie });
  assert.match(unboundPage.text, /參賽個人照片儲存尚未開通/);

  console.log('通過：附件與清除工具及隔離彙總、賽務指派與權限、匯出與送件、既有資料保留、草稿與欄位定義、幹部勾選報名、永久資料帶入與缺件計算、補件代填與隊員連結填寫、磁碟重開、驗證與版本衝突、未授權擋下、稽核不含個資值、公開排船與匯出隔離、後台渲染、流水號配號、前台隊員清單與公開編輯。');
} finally {
  sqlite.close();
  rmSync(directory, { recursive: true, force: true });
}
