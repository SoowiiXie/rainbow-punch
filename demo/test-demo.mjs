// 展示版端到端檢查：實際操作主要功能、角色權限、重設。node demo/test-demo.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { memoryD1 } from './seed.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const base = 'https://demo.example';
const passwords = { demo_super: randomBytes(9).toString('hex'), demo_officer: randomBytes(9).toString('hex') };
function build(tag) {
  execFileSync(process.execPath, ['demo/build-demo.mjs'], { cwd: root, stdio: 'ignore', env: { ...process.env,
    DEMO_SUPER_PASSWORD: passwords.demo_super, DEMO_ADMIN_PASSWORD: passwords.demo_officer,
    DEMO_SITE_ORIGIN: base, DEMO_OUT: 'dist-demo', DEMO_SEED_TAG: tag } });
  return readFileSync(root + `dist-demo/drizzle/9000_demo_seed_${tag}.sql`, 'utf8');
}
const seed = build('v1');
const { default: worker } = await import(pathToFileURL(root + 'dist-demo/server/index.js'));

// 守衛：非展示資料庫不可覆寫。
const real = memoryD1();
real.sqlite.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES ('keep','x','x','',1,'',1)").run();
assert.throws(() => real.sqlite.exec(seed), /CHECK constraint/);
assert.equal(real.sqlite.prepare('SELECT COUNT(*) AS n FROM dispatch_members').get().n, 1);

const { sqlite, DB } = memoryD1();
sqlite.exec(seed);
const env = { DB, RP_MCP_RELAY_URL: 'https://relay.invalid/_sites/mcp', RP_MCP_RELAY_PRIVATE_KEY: 'x' };
const one = (query, ...values) => sqlite.prepare(query).get(...values);

function client() {
  const jar = new Map();
  return async function call(path, { method = 'GET', body, form, urlencoded, status = 200 } = {}) {
    const headers = { Origin: base, Cookie: [...jar].map(([k, v]) => k + '=' + v).join('; ') };
    if (body) headers['Content-Type'] = 'application/json';
    if (urlencoded) headers['Content-Type'] = 'application/x-www-form-urlencoded';
    const response = await worker.fetch(new Request(base + path, { method, headers,
      body: urlencoded ? new URLSearchParams(urlencoded).toString() : form ?? (body ? JSON.stringify(body) : undefined) }), env);
    const bytes = Buffer.from(await response.arrayBuffer());
    assert.ok([status].flat().includes(response.status), `${method} ${path} → ${response.status} ${bytes.toString().slice(0, 300)}`);
    const set = response.headers.get('Set-Cookie');
    if (set) { const [k, v] = set.split(';')[0].split('='); jar.set(k, v); }
    const json = response.headers.get('Content-Type')?.includes('json');
    return { status: response.status, headers: response.headers, bytes, text: bytes.toString(), data: json ? JSON.parse(bytes) : null };
  };
}
const png = readFileSync(root + 'web/campaign/rainbow-punch-logo.png');
function multipart(fields, fileField, bytes = png) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
  if (fileField) form.set(fileField, new File([bytes], 'demo.png', { type: 'image/png' }));
  return form;
}
const passed = [];
const visitor = client(), boss = client(), officer = client();

for (const path of ['/', '/official', '/river', '/dispatch', '/members', '/fees', '/central']) await visitor(path);
await visitor('/api/admin/notices', { status: 401 });
for (const [user, username] of [[boss, 'demo_super'], [officer, 'demo_officer']]) {
  await user('/api/session', { method: 'POST', body: { username, password: passwords[username] } });
}
for (const path of ['/api/admin/accounts', '/api/admin/audit', '/api/admin/fees', '/api/admin/member-profiles', '/api/admin/export', '/api/admin/theme']) {
  await officer(path, { status: 403 });
  await boss(path);
}
await officer('/api/admin/notices');
await officer('/api/admin/river');
await officer('/api/admin/dispatch/state');
passed.push('兩種帳號登入與權限');

// 內建合成附件不需任何上傳即可檢視。
const seeded = (await boss('/api/admin/member-profiles')).data.members.find(m => m.latest_image_attachment_id);
assert.equal((await boss(`/api/admin/member-profiles/${seeded.member_id}/attachments/${seeded.latest_image_attachment_id}?inline=1`)).bytes.subarray(1, 4).toString(), 'PNG');
const seededProof = one("SELECT fee_id,member_id FROM fee_entries WHERE proof_key IS NOT NULL LIMIT 1");
assert.equal((await boss(`/api/admin/fees/${seededProof.fee_id}/entries/${seededProof.member_id}/proof`)).bytes.subarray(1, 4).toString(), 'PNG');
passed.push('內建合成照片與繳費證明可檢視');

// 帳號管理
const newAccount = (await boss('/api/admin/accounts', { method: 'POST', status: 201,
  body: { username: 'demo_temp', position: '展示臨時', role: 'admin', password: 'temp-pass-1234' } })).data;
await boss(`/api/admin/accounts/${newAccount.id}/reset`, { method: 'POST', body: { password: 'temp-pass-5678' } });
await boss(`/api/admin/accounts/${newAccount.id}`, { method: 'PATCH', body: { active: false } });
passed.push('帳號新增、重設、停用');

// 公告
const notice = { title: '測試公告', body: '內容', category: '隊務公告', publish_date: '2026-12-22', pinned: false, visible: true };
const { id: noticeId } = (await officer('/api/admin/notices', { method: 'POST', body: notice, status: 201 })).data;
await officer('/api/admin/notices/' + noticeId, { method: 'PATCH', body: { title: '已修改公告' } });
assert.match((await visitor('/api/notices')).text, /已修改公告/);
await officer('/api/admin/notices/' + noticeId, { method: 'DELETE', body: {} });
assert.doesNotMatch((await visitor('/api/notices')).text, /已修改公告/);
passed.push('公告新增、修改、刪除');

// 排船
const dispatch = async (action, body) => (await officer('/api/admin/dispatch/' + action, { method: 'POST', body })).data;
const { id: practiceId } = await dispatch('practice', { date: '2027-03-06', venue: '大佳', starts: '09:00', ends: '11:00', notes: '' });
const person = one('SELECT id,nickname FROM dispatch_members WHERE serial_no=1');
const boat = { practiceId, name: '測試船', rows: 10, seats: [{ row: 1, side: 'L', name: person.nickname, memberId: person.id, weight: 60, preference: 'L' }] };
const { id: boatId } = await dispatch('boat', boat);
const version = (table, id) => one(`SELECT version FROM ${table} WHERE id=?`, id).version;
await dispatch('boat', { ...boat, id: boatId, version: version('dispatch_boats', boatId), training: '修改後' });
const published = await dispatch('publish', { id: boatId, version: version('dispatch_boats', boatId), practiceVersion: version('dispatch_practices', practiceId), visible: true });
assert.ok(!published.results[0].error);
assert.match((await visitor('/api/dispatch?date=2027-03-06')).text, /測試船/);
assert.match((await officer('/api/admin/dispatch/sheet/read', { method: 'POST', body: { key: 'dispatch.sheetDefault' }, status: [400, 404, 424, 503] })).data.error, /./);
passed.push('排船場次、新增、修改、發布；Google Sheets 未設定時回原因');

// 隊員資料
await boss('/api/admin/dispatch/member', { method: 'POST', body: { name: '展示新隊員', nickname: '新人', weight: 60, preference: 'L' } });
const profile = (await boss('/api/admin/member-profiles')).data.members.find(m => m.nickname === '新人');
await boss('/api/admin/member-profiles/' + profile.member_id, { method: 'PUT', status: 201,
  body: { contact: 'demo-1', emergency_contact_name: '展示', emergency_contact_phone: 'demo-2', birthday: '2000-01-01', notes: '' } });
const self = one('SELECT id,version FROM dispatch_members WHERE id=?', profile.member_id);
await visitor('/members', { method: 'POST', status: [200, 303], urlencoded: { id: self.id, version: self.version, nickname: '新人改名', weight: '61', preference: 'R', social_type: '', social_account: '' } });
assert.equal(one('SELECT nickname FROM dispatch_members WHERE id=?', self.id).nickname, '新人改名');
passed.push('隊員新增、賽務資料、公開頁自助修改');

// 賽事、報名、補件
const { id: raceId } = (await boss('/api/admin/races', { method: 'POST', body: { name: '展示新賽事' }, status: [200, 201] })).data;
const officerId = one("SELECT id FROM accounts WHERE username='demo_officer'").id;
const race = '/api/admin/races/' + raceId;
await officer(race + '/entries', { status: [403, 404] });
await boss(race + '/officers', { method: 'PUT', body: { account_ids: [officerId] } });
await officer(race + '/entries', { method: 'POST', body: { member_id: self.id }, status: 201 });
const entry = one('SELECT id,version FROM race_entries WHERE race_id=? AND member_id=?', raceId, self.id);
await officer(`${race}/entries/${entry.id}`, { method: 'PATCH', body: { group_name: '公開組', version: entry.version } });
const link = (await officer(race + '/links', { method: 'POST', body: { member_id: self.id }, status: 201 })).data;
const member = client();
await member(new URL(link.url).pathname, { status: 303 });
const supplement = (await member('/race-entry')).text;
const versions = Object.fromEntries([...supplement.matchAll(/name="(member_version|profile_version)" value="(\d+)"/g)].map(m => [m[1], m[2]]));
await member('/race-entry', { method: 'POST', status: 303, urlencoded: { ...versions, profile_contact: 'demo-補件' } });
assert.equal(one('SELECT contact FROM member_profiles WHERE member_id=?', self.id).contact, 'demo-補件');
await member('/race-entry/attachments', { method: 'POST', form: multipart({}, 'file'), status: 303 });
const own = one("SELECT id FROM member_race_attachments WHERE member_id=? AND status='active'", self.id);
assert.deepEqual((await member(`/race-entry/attachments/${own.id}?inline=1`)).bytes, png);
const photos = `/api/admin/member-profiles/${self.id}/attachments`;
assert.deepEqual((await boss(`${photos}/${own.id}?inline=1`)).bytes, png);
const big = Buffer.concat([png.subarray(0, 8), Buffer.alloc(1.6 * 1024 * 1024)]);
assert.match((await member('/race-entry/attachments', { method: 'POST', form: multipart({}, 'file', big), status: 413 })).text, /1\.5MB/);
await boss(`${photos}/${own.id}`, { method: 'DELETE', body: {} });
await member('/race-entry/attachments', { method: 'POST', form: multipart({}, 'file'), status: 303 });
await officer(race + '/export');
passed.push('賽事建立、指派賽務、報名、組別、限時連結補資料與照片上傳／檢視／刪除／超限提示、匯出');

// 收費
const { id: feeId } = (await boss('/api/admin/fees', { method: 'POST', body: { name: '測試收費', default_amount: 300, active: true }, status: 201 })).data;
await boss(`/api/admin/fees/${feeId}/entries`, { method: 'POST', body: { member_ids: [self.id, person.id] }, status: 201 });
const serial = one('SELECT serial_no FROM dispatch_members WHERE id=?', self.id).serial_no;
await visitor('/api/fees', { method: 'POST', status: 201, form: multipart(
  { fee_id: feeId, member: serial, method_id: 'line_pay', amount: 300 }, 'file') });
const payment = (id, extra) => `/api/admin/fees/${feeId}/entries/${id}/${extra}`;
assert.deepEqual((await boss(payment(self.id, 'proof'))).bytes, png);
const row = id => one('SELECT version,paid_at FROM fee_entries WHERE fee_id=? AND member_id=?', feeId, id);
await boss(payment(person.id, 'payment'), { method: 'POST', status: [200, 201], form: multipart(
  { version: row(person.id).version, paid_amount: 250, method_id: 'bank_transfer', bank_last5: '00000' }, 'file') });
assert.match((await boss(`/api/admin/fees/${feeId}/export`)).text, /250/);
await boss(payment(self.id, 'payment'), { method: 'DELETE', body: { version: row(self.id).version } });
assert.equal(row(self.id).paid_at, null);
passed.push('收費項目建立、加入名單、公開繳費含證明、幹部登記、查帳匯出、撤銷');

// 主題、河道、匯出、外部服務提示
const camera = (await officer('/api/admin/river')).data.cameras[0];
await officer('/api/admin/river', { method: 'POST', body: { ...camera, name: '修改鏡頭', active: Boolean(camera.active) } });
assert.match((await visitor('/api/river/cards')).text, /修改鏡頭/);
assert.equal((await visitor('/api/line-login')).data.enabled, false);
await visitor('/line/webhook', { method: 'POST', body: {}, status: 404 });
await boss('/api/admin/export');
passed.push('河道鏡頭修改、業務匯出；LINE 未設定');

// 訪客持展示超管密碼可做的破壞，改標籤重新初始化後要完全還原。
// 透過 API 接管：另建超管，停用原超管、改名並停用賽務帳號。
await boss('/api/admin/accounts', { method: 'POST', status: 201, body: { username: 'intruder', position: '訪客', role: 'super', password: 'intruder-pass' } });
const intruder = client();
await intruder('/api/session', { method: 'POST', body: { username: 'intruder', password: 'intruder-pass' } });
await intruder('/api/password', { method: 'POST', body: { current: 'intruder-pass', password: 'intruder-pass-2' } });
await intruder('/api/session', { method: 'POST', body: { username: 'intruder', password: 'intruder-pass-2' } });
const account = username => one('SELECT id FROM accounts WHERE username=?', username).id;
await intruder('/api/admin/accounts/' + account('demo_officer'), { method: 'PATCH', body: { username: 'taken_over', active: false } });
await intruder('/api/admin/accounts/' + account('demo_super'), { method: 'PATCH', body: { active: false } });
await client()('/api/session', { method: 'POST', status: 401, body: { username: 'demo_super', password: passwords.demo_super } });
sqlite.prepare("DELETE FROM accounts WHERE username IN ('demo_super','taken_over')").run(); // 模擬帳號被刪除
assert.ok(one('SELECT COUNT(*) AS n FROM demo_objects').n > 0);
const next = build('v2');
const fresh = memoryD1();
fresh.sqlite.exec(next);
sqlite.exec(next);
for (const { name } of fresh.sqlite.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all()) {
  const dump = db => db.prepare(`SELECT * FROM "${name}"`).all().map(value => JSON.stringify(value)).sort();
  assert.deepEqual(dump(sqlite), dump(fresh.sqlite), '重設後仍有舊資料：' + name);
}
assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(), []);
for (const username of ['demo_super', 'demo_officer']) {
  await client()('/api/session', { method: 'POST', body: { username, password: passwords[username] } });
}
passed.push('DEMO_SEED_TAG v1→v2 重設後，所有資料表與全新初始化一致');
console.log(passed.map(item => '通過：' + item).join('\n'));
