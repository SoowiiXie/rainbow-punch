// 2.0 第二階段：LINE 首次註冊、認領、本人資料、帳號連結主檔與解除 LINE。全部使用合成資料。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { seedSql, cleanupSql, passwordHashOf, syntheticNationalId } from '../scripts/synthetic/members.mjs';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const migrations = readdirSync(new URL('drizzle/', root)).sort();
const split = migrations.indexOf('0029_member_registration.sql');
const apply = name => db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
migrations.slice(0, split).forEach(apply);

// 既有社群資料移轉。
const oldMember = db.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no,social_type,social_account,version) VALUES (?,?,?,'',1,'',?,?,?,4)");
oldMember.run('old-line', '合成甲', '甲', 1, 'line', 'synthetic-old-line');
oldMember.run('old-ig', '合成乙', '乙', 2, 'instagram', 'synthetic.old.ig');
oldMember.run('old-none', '合成丙', '丙', 3, null, null);
migrations.slice(split).forEach(apply);
assert.deepEqual(db.prepare('SELECT id,line_contact_id,instagram_account,version FROM dispatch_members ORDER BY serial_no').all().map(row => Object.values(row)), [
  ['old-line', 'synthetic-old-line', null, 4], ['old-ig', null, 'synthetic.old.ig', 4], ['old-none', null, null, 4]]);

const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args) };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
let beforeBatch = null;
const batch = statements => {
  const hook = beforeBatch; beforeBatch = null; hook?.();
  db.exec('BEGIN');
  try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const files = new Map();
const ATTACHMENTS = { put: async (key, value) => files.set(key, value), get: async key => files.has(key) ? { body: files.get(key) } : null, delete: async key => files.delete(key) };
const privacyVersion = readFileSync(new URL('modules/members/privacy-notice.js', root), 'utf8').match(/privacyVersion = '([^']+)'/)[1];
const env = { RP_PRIVACY_NOTICE: privacyVersion, RP_REGISTRATION: 'open', DB: { prepare: statement, batch }, ATTACHMENTS, LINE_LOGIN_CHANNEL_ID: '1234567890', LINE_LOGIN_CHANNEL_SECRET: 'synthetic-secret', RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const origin = 'https://test.invalid';
let subject;
let nonce;
globalThis.fetch = async url => String(url).endsWith('/token') ? Response.json({ id_token: 'synthetic' })
  : Response.json({ sub: subject, aud: '1234567890', nonce, name: '合成 ' + subject, picture: 'https://profile.line-scdn.net/' + subject });

// 簡易瀏覽器：保存 Cookie；跨站導回時不帶 Strict 的登入 Cookie。
function browser() {
  const jar = new Map();
  const keep = response => {
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const at = pair.indexOf('=');
      if (/Max-Age=0\b/.test(cookie)) jar.delete(pair.slice(0, at)); else jar.set(pair.slice(0, at), pair.slice(at + 1));
    }
    return response;
  };
  const client = {
    jar,
    async raw(path, { method, body, crossSite, from = origin, form } = {}) {
      const headers = new Headers({ Cookie: [...jar].filter(([name]) => !crossSite || name !== '__Host-rp_session').map(pair => pair.join('=')).join('; ') });
      if (body) headers.set('Content-Type', 'application/json');
      if (body || form) headers.set('Origin', from);
      return keep(await worker.fetch(new Request(origin + path, { method: method ?? (body || form ? 'POST' : 'GET'), headers, ...(body ? { body: JSON.stringify(body) } : form ? { body: form } : {}) }), env));
    },
    async json(path, status, body, method) {
      const response = await client.raw(path, { body, method });
      const text = await response.text();
      assert.equal(response.status, status, (method ?? '') + path + ' ' + text.slice(0, 200));
      return JSON.parse(text);
    },
    async line(sub, query = 'next=/home') {
      subject = sub;
      const start = await client.raw('/line/login?' + query);
      const target = new URL(start.headers.get('Location'), origin);
      if (target.origin === origin) return target.pathname + target.search;
      nonce = target.searchParams.get('nonce');
      return (await client.raw('/line/login/callback?code=x&state=' + target.searchParams.get('state'), { crossSite: true })).headers.get('Location');
    },
    login: (username, password, status = 200) => client.json('/api/session', status, { username, password }),
  };
  return client;
}
const row = (query, ...args) => db.prepare(query).get(...args);
const count = table => row('SELECT count(*) n FROM ' + table).n;
const totals = () => ['accounts', 'dispatch_members', 'member_profiles', 'account_line_logins', 'line_registrations'].map(count);

const insertStaff = db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,'合成職位',?,1,?,0)");
const ownerId = '00000000-0000-4000-8000-000000000001';
insertStaff.run(ownerId, 'owner', 'super', passwordHashOf('owner-pass'));
insertStaff.run('00000000-0000-4000-8000-000000000002', 'staff', 'admin', passwordHashOf('staff-pass'));
const owner = browser(); await owner.login('owner', 'owner-pass');
const staff = browser(); await staff.login('staff', 'staff-pass');

// ---- 首次註冊 ----
const required = { contact: '0900000000', name: '合成姓名', nationality: 'TW', sex: 'female', birthday: '1995-05-05' };
const basic = { nickname: '新隊員', weight: '62', preference: '', privacy_version: privacyVersion, ...required };
const a = browser();
assert.equal((await a.json('/api/register', 200)).pending, null);
await a.json('/api/register', 401, { username: 'member-a', password: 'abcd1234', ...basic });
assert.equal(await a.line('U-a'), '/register');
const pending = await a.json('/api/register', 200);
assert.equal(pending.pending.name, '合成 U-a');
assert.ok(!JSON.stringify(pending).includes('"U-a"'), '不輸出 LINE user ID');
let before = totals();
for (const extra of [{ role: 'super' }, { member_id: 'old-line' }, { line_sub: 'U-x' }, { notes: 'x' }, { active: false }, { serial_no: 1 }]) {
  await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', ...basic, ...extra });
}
await a.json('/api/register', 400, { username: 'member-a', password: 'bad1234', ...basic });
await a.json('/api/register', 400, { username: '1a', password: 'abcd1234', ...basic });
await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', nickname: '新隊員', preference: '', ...required });
for (const key of Object.keys(required)) {
  assert.equal((await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', ...basic, [key]: ' ' })).code, 'auth.registration_missing_fields', key + ' 註冊必填');
}
assert.equal((await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', nickname: '新隊員', weight: '62', preference: '' })).error, '註冊還缺少：聯絡電話、證件姓名、國籍、生理性別、生日。');
for (const bad of [{ nationality: 'XX' }, { nationality: '台灣' }, { sex: 'x' }]) await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', ...basic, ...bad });
await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', ...basic, weight: '' });
// 暱稱規則：每個寫入的地方都用同一個檢查。
const badNicknames = ['阿水🚣', '123', '1 2', 'สมชาย', '철수', 'さくら', 'サクラ', '阿水！', '阿-水', 'A.J', '阿水_1', 'José', 'ㄚ水', '阿\n水', '阿水　海'];
const goodNicknames = ['阿水', 'Alvin', '阿水 2', '2號阿水', '𠮷田', 'A1'];
for (const nickname of badNicknames) assert.equal((await a.json('/api/register', 400, { username: 'member-a', password: 'abcd1234', ...basic, nickname })).code, 'members.nickname_rule', nickname);
assert.match((await a.json('/api/register', 409, { username: 'OWNER', password: 'abcd1234', ...basic })).error, /已被使用/);
assert.equal((await a.raw('/api/register', { body: { username: 'member-a', password: 'abcd1234', ...basic }, from: 'https://other.invalid' })).status, 403);
assert.deepEqual(totals(), before, '失敗不留下任何資料');
// 檢查通過後、寫入前帳號被搶走：整批回復，仍可換名重試。
beforeBatch = () => { beforeBatch = () => insertStaff.run('race-account', 'member-a', 'admin', 'x'); };
assert.match((await a.json('/api/register', 409, { username: 'member-a', password: 'abcd1234', ...basic })).error, /已被使用/);
db.exec("DELETE FROM accounts WHERE id='race-account'");
assert.deepEqual(totals(), before);

await a.json('/api/register', 200, { username: ' Member-A ', password: 'AbCd1234', ...basic });
let view = await a.json('/api/me', 200);
assert.equal(view.account.username, 'member-a', '帳號統一小寫');
assert.equal(view.member.line_contact_id, null, 'LINE ID 選填，留空可以註冊');
assert.deepEqual([view.member.serial_no, view.member.name, view.member.preference, view.member.national_id, view.member.address, view.member.emergency_contact_name, view.member.nationality], [4, '合成姓名', '', null, null, null, 'TW'], '選填全部留空仍可註冊');
const memberA = row("SELECT * FROM accounts WHERE username='member-a'");
assert.deepEqual([memberA.role, memberA.must_change, memberA.active], ['member', 0, 1]);
await a.json('/api/register', 401, { username: 'member-a2', password: 'abcd1234', ...basic });
assert.deepEqual(totals(), [3, 4, 1, 1, 0]);

// LINE 與帳密登入；已綁定者不重複註冊。
const again = browser();
assert.equal(await again.line('U-a'), '/home');
assert.equal((await again.json('/api/me', 200)).member.serial_no, 4);
assert.equal(await browser().line('U-a', ''), '/home', '從隊務管理登入的隊員也導到隊員首頁');
await browser().login('MEMBER-A', 'AbCd1234');
await browser().login('member-a', 'abcd', 401);

// 同一 LINE 兩個未完成的註冊：只有一個能成功。
const b = browser(), b2 = browser();
await b.line('U-b');
await b2.line('U-b');
await b.json('/api/register', 401, { username: 'member-b', password: 'abcd1234', ...basic });
const optional = { line_contact_id: 'synthetic-b', instagram_account: '@synthetic.b', name: '合成姓名', contact: '0900000000', birthday: '1995-05-05',
  emergency_contact_name: '合成聯絡人', emergency_contact_phone: '0911000000', national_id: syntheticNationalId(7).toLowerCase() };
await b2.json('/api/register', 200, { username: 'member-b', password: 'abcd1234', ...basic, nickname: '乙員', preference: 'L>R', ...optional });
view = (await b2.json('/api/me', 200)).member;
assert.deepEqual([view.line_contact_id, view.instagram_account, view.name, view.national_id, view.birthday], ['synthetic-b', 'synthetic.b', '合成姓名', syntheticNationalId(7), '1995-05-05']);
assert.equal(row("SELECT line_sub FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE a.username='member-b'").line_sub, 'U-b', 'LINE 身分與聯絡 ID 分開');

// ---- 本人資料 ----
const bId = row("SELECT member_id FROM accounts WHERE username='member-b'").member_id;
db.prepare("UPDATE member_profiles SET notes='幹部備註' WHERE member_id=?").run(bId);
const patch = (client, status, body, version = {}) => client.json('/api/me', 200).then(({ member }) =>
  client.json('/api/me', status, { member_version: member.member_version, profile_version: member.profile_version, ...version, ...body }, 'PATCH'));
await patch(b2, 200, { weight: '63.5' });
await patch(b2, 200, { contact: '0922000000' });
view = (await b2.json('/api/me', 200)).member;
assert.deepEqual([view.weight, view.contact, view.line_contact_id, view.instagram_account, view.national_id, view.emergency_contact_name],
  [63.5, '0922000000', 'synthetic-b', 'synthetic.b', syntheticNationalId(7), '合成聯絡人'], '只改有送出的欄位');
await patch(b2, 200, { instagram_account: '' });
await patch(b2, 200, { line_contact_id: '' });
assert.equal((await b2.json('/api/me', 200)).member.line_contact_id, null, 'LINE ID 可以留空');
await patch(b2, 200, { line_contact_id: 'synthetic-b' });
await patch(b2, 200, { nickname: '乙員改', national_id: 'AC00000001' });
view = (await b2.json('/api/me', 200)).member;
assert.deepEqual([view.instagram_account, view.line_contact_id, view.nickname, view.national_id], [null, 'synthetic-b', '乙員改', 'AC00000001'], '舊式居留證');
await patch(b2, 200, { national_id: 'A800000000' });
assert.equal(row('SELECT notes FROM member_profiles WHERE member_id=?', bId).notes, '幹部備註');
for (const bad of [{ role: 'super' }, { active: false }, { serial_no: 9 }, { notes: 'x' }, { member_id: 'old-line' }, { weight: '' }, { nickname: ' ' }, { national_id: 'A500000000' }, { birthday: '2999-01-01' }, {}]) await patch(b2, 400, bad);
await patch(b2, 409, { weight: '1' }, { member_version: 1 });
for (const nickname of badNicknames) await patch(b2, 400, { nickname });
for (const nickname of [...goodNicknames, '乙員改']) await patch(b2, 200, { nickname });
{
  // 既有暱稱：沒改就照常儲存，改了才檢查。
  const setNickname = nickname => db.prepare('UPDATE dispatch_members SET nickname=? WHERE id=?').run(nickname, bId);
  const legacy = '乙🚣';
  setNickname(legacy);
  await patch(b2, 200, { nickname: legacy, weight: '63.5' });
  await patch(b2, 400, { nickname: '丙🚣' });
  const save = (status, body) => owner.json('/api/admin/dispatch/member', status, body);
  const current = () => { const { id, name, version, weight } = row('SELECT * FROM dispatch_members WHERE id=?', bId); return { id, name, version, weight, preference: 'L>R', active: true }; };
  await save(200, { ...current(), nickname: legacy });
  await save(409, { ...current(), name: '一般資料改名', nickname: legacy }); // 姓名只能在賽務資料改
  assert.notEqual(row('SELECT name FROM dispatch_members WHERE id=?', bId).name, '一般資料改名');
  assert.equal((await save(400, { ...current(), nickname: '丙🚣' })).code, 'members.nickname_rule');
  await save(400, { nickname: '新人！' });
  const load = async items => (await owner.json('/api/admin/dispatch/members/import', 200, { items })).results.map(item => item.id ? 'ok' : item.error);
  const rule = '請用中文、英文或數字，教練點名時要打得出來。';
  const members = count('dispatch_members');
  assert.deepEqual(await load([{ nickname: '匯入，標點' }, { nickname: legacy, weight: '63.5', preference: 'L>R', update: true }]), [rule, 'ok']);
  assert.equal(count('dispatch_members'), members);
  setNickname('乙員改');
}
await patch(b2, 409, { contact: '1' }, { profile_version: 1 });
assert.equal((await b2.json('/api/me', 200)).member.weight, 63.5);
const audits = JSON.stringify(db.prepare('SELECT * FROM audit_log').all());
assert.match(audits, /member\.self_updated/);
assert.match(audits, /national_id/, '記錄欄位名稱');
for (const secret of [syntheticNationalId(7), 'AC00000001', 'A800000000', '0922000000', 'synthetic-b', '1995-05-05']) assert.ok(!audits.includes(secret), '稽核不含內容 ' + secret);

// 本人照片與他人隔離。
const upload = (client, status = 201) => {
  const form = new FormData();
  form.append('file', new File([new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1])], '合成.png', { type: 'image/png' }));
  return client.raw('/api/me/photo', { form }).then(async response => { assert.equal(response.status, status); return response.json(); });
};
const photo = (await upload(b2)).member.photo;
assert.equal((await b2.raw('/api/me/photo/' + photo.id)).status, 200);
for (const method of ['GET', 'DELETE']) assert.equal((await a.raw('/api/me/photo/' + photo.id, { method })).status, 404, '不能存取他人照片');
assert.equal((await browser().raw('/api/me/photo/' + photo.id)).status, 401);
assert.equal((await a.raw('/api/admin/member-profiles/' + bId + '/attachments/' + photo.id)).status, 403);
const replaced = (await upload(b2)).member.photo;
assert.notEqual(replaced.id, photo.id);
assert.equal(files.size, 1);
await b2.json('/api/me/photo/' + replaced.id, 200, undefined, 'DELETE');
assert.equal((await b2.json('/api/me', 200)).member.photo, null);

// 越權：隊員不能使用任何幹部 API。
for (const [path, method] of [['member-profiles', 'GET'], ['member-profiles/' + bId, 'GET'], ['member-profiles/old-line/claim', 'POST'], ['member-profiles/old-line/claim', 'DELETE'],
  ['accounts/' + ownerId + '/line', 'DELETE'], ['accounts/' + ownerId + '/member', 'PUT'], ['export', 'GET'], ['dispatch/state', 'GET']]) {
  assert.equal((await a.raw('/api/admin/' + path, { method, ...(method === 'GET' ? {} : { body: {} }) })).status, 403, path);
}
assert.equal((await a.raw('/api/line-login/unlink', { body: {} })).status, 403, '隊員不可自行解除 LINE');

// ---- 認領 ----
db.exec("INSERT INTO member_profiles(member_id,contact,notes,created_at,updated_at) VALUES ('old-line','0933000000','認領前備註','t','t')");
db.exec("INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES ('fee','合成費用',100,'t','t'); INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at) VALUES ('fee','old-line','t','t')");
for (const client of [staff]) await client.json('/api/admin/member-profiles/old-line/claim', 403, {});
await owner.json('/api/admin/member-profiles/none/claim', 404, {});
await owner.json('/api/admin/member-profiles/old-line/claim', 400, { days: 31 });
await owner.json('/api/admin/member-profiles/' + bId + '/claim', 409, {});
const first = await owner.json('/api/admin/member-profiles/old-line/claim', 201, {});
const second = await owner.json('/api/admin/member-profiles/old-line/claim', 201, { days: 3 });
const claimPath = link => new URL(link.url).pathname;
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM member_claim_links').all()).includes(claimPath(second).slice(7)), '只存雜湊');
assert.equal((await browser().raw(claimPath(first))).status, 404, '重新產生後舊連結失效');
const c = browser();
assert.equal((await c.raw(claimPath(second))).headers.get('Location'), '/claim');
await browser().raw(claimPath(second));
assert.match(await (await c.raw('/claim')).text(), /#001 甲/);
assert.equal(await c.line('U-c'), '/register');
let claim = (await c.json('/api/register', 200)).claim;
assert.deepEqual([claim.serial_no, claim.nickname], [1, '甲']);
assert.deepEqual(claim.on_file, ['line_contact_id', 'contact', 'name'], '只說明主檔已有哪些欄位');
assert.ok(!('member_id' in claim) && !JSON.stringify(claim).includes('0933'), '註冊前不顯示既有個資');
before = totals();
const claimBody = { privacy_version: privacyVersion, username: 'member-c', password: 'abcd1234', nickname: '甲改', weight: '70', preference: 'R', nationality: 'JP', sex: 'male', birthday: '1991-01-01', member_version: claim.member_version };
assert.equal((await c.json('/api/register', 400, { ...claimBody, nationality: '', birthday: '' })).error, '註冊還缺少：國籍、生日。', '主檔沒有的才需要填');
await c.json('/api/register', 400, { ...claimBody, member_id: 'old-ig' });
await c.json('/api/register', 400, { ...claimBody, claim_id: 'x' });
await c.json('/api/register', 409, { ...claimBody, username: 'owner' });
await c.json('/api/register', 409, { ...claimBody, member_version: 99 });
assert.deepEqual(totals(), before);
assert.equal(row('SELECT count(*) n FROM member_claim_links WHERE used_at IS NOT NULL').n, 0, '未完成不消耗認領資格');
await c.json('/api/register', 200, claimBody);
view = (await c.json('/api/me', 200)).member;
assert.deepEqual([view.serial_no, view.nickname, view.name, view.contact, view.line_contact_id], [1, '甲改', '合成甲', '0933000000', 'synthetic-old-line'], '保留既有資料');
assert.equal(row("SELECT member_id FROM accounts WHERE username='member-c'").member_id, 'old-line');
assert.equal(row("SELECT notes FROM member_profiles WHERE member_id='old-line'").notes, '認領前備註');
assert.equal(row("SELECT count(*) n FROM fee_entries WHERE member_id='old-line'").n, 1);
assert.equal(count('dispatch_members'), before[1], '不建立重複主檔');
assert.equal(row('SELECT count(*) n FROM member_claim_links WHERE used_at IS NOT NULL AND account_id IS NOT NULL').n, 1);
assert.equal((await browser().raw(claimPath(second))).status, 404, '不可重複使用');
await owner.json('/api/admin/member-profiles/old-line/claim', 409, {});

// 撤銷後，已進入註冊頁的人不能完成，也不會改建新主檔。
const third = await owner.json('/api/admin/member-profiles/old-ig/claim', 201, {});
const d = browser();
await d.raw(claimPath(third));
await d.line('U-d');
claim = (await d.json('/api/register', 200)).claim;
assert.ok((await owner.json('/api/admin/member-profiles', 200)).members.find(m => m.member_id === 'old-ig').claim_expires_at);
await owner.json('/api/admin/member-profiles/old-ig/claim', 200, {}, 'DELETE');
assert.equal((await d.json('/api/register', 200)).claim_invalid, true);
before = totals();
await d.json('/api/register', 409, { username: 'member-d', password: 'abcd1234', ...basic, member_version: claim.member_version });
assert.deepEqual(totals(), before);
const fourth = await owner.json('/api/admin/member-profiles/old-ig/claim', 201, {});
const e = browser();
await e.raw(claimPath(fourth));
db.exec("UPDATE member_claim_links SET expires_at='2000-01-01' WHERE used_at IS NULL AND revoked_at IS NULL");
assert.equal(await e.line('U-e'), '/claim', '連結過期時停下，不進入一般註冊');
// 已有帳號的 LINE 不消耗認領連結。
const fifth = await owner.json('/api/admin/member-profiles/old-ig/claim', 201, {});
const f = browser();
await f.raw(claimPath(fifth));
assert.equal(await f.line('U-a'), '/home?line=claim_unused');
assert.equal(row("SELECT count(*) n FROM member_claim_links WHERE member_id='old-ig' AND used_at IS NOT NULL").n, 0);

// ---- 既有幹部帳號連結主檔 ----
const accountOf = async id => (await owner.json('/api/admin/accounts', 200)).accounts.find(item => item.id === id);
const beforeLink = row('SELECT * FROM accounts WHERE id=?', ownerId);
assert.equal((await owner.json('/api/me', 200)).member, null);
const link = (id, status, member_id, version) => owner.json('/api/admin/accounts/' + id + '/member', status, { member_id, version }, 'PUT');
await staff.json('/api/admin/accounts/' + ownerId + '/member', 403, { member_id: 'old-none', version: 1 }, 'PUT');
await link(ownerId, 400, 'none', 1);
await link(ownerId, 409, 'old-line', 1);
await link(ownerId, 409, 'old-ig', 9);
await link(ownerId, 200, 'old-ig', 1);
assert.deepEqual({ ...row('SELECT * FROM accounts WHERE id=?', ownerId) }, { ...beforeLink, member_id: 'old-ig', version: 2, updated_at: row('SELECT updated_at FROM accounts WHERE id=?', ownerId).updated_at }, '角色、密碼、登入版本不變');
assert.equal((await owner.json('/api/me', 200)).member.serial_no, 2, '原登入不中斷');
assert.equal((await browser().raw(claimPath(fifth))).status, 404, '連結後認領連結失效');
await link(ownerId, 409, 'old-none', 2);
assert.equal((await accountOf(ownerId)).member.serial_no, 2);
await owner.json('/api/admin/accounts/' + ownerId + '/member', 200, { version: 2 }, 'DELETE');
await owner.json('/api/admin/accounts/' + memberA.id + '/member', 400, { version: 1 }, 'DELETE');
await owner.json('/api/admin/dispatch/delete', 409, { type: 'member', id: bId, version: row('SELECT version FROM dispatch_members WHERE id=?', bId).version });

// ---- 解除 LINE 與重新綁定 ----
await staff.json('/api/admin/accounts/' + memberA.id + '/line', 403, {}, 'DELETE');
db.prepare("INSERT INTO push_subscriptions(account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES (?,'https://fcm.googleapis.com/send/lost',?,?,0,'s','t','t')").run(memberA.id, 'k'.repeat(87), 'k'.repeat(22));
await owner.json('/api/admin/accounts/' + memberA.id + '/line', 200, {}, 'DELETE');
assert.equal(row('SELECT count(*) n FROM push_subscriptions WHERE account_id=?', memberA.id).n, 0, '遺失的手機不再收到推播');
await owner.json('/api/admin/accounts/' + memberA.id + '/line', 409, {}, 'DELETE');
await a.json('/api/me', 401);
await a.login('member-a', 'AbCd1234');
assert.equal((await a.json('/api/me', 200)).member.serial_no, 4, '帳號與主檔保留');
assert.equal(await a.line('U-b', 'mode=link&next=/members'), '/members?line=taken', '不覆蓋他人綁定');
assert.equal(await a.line('U-a-new', 'mode=link&next=/members'), '/members?line=linked');
assert.equal(await browser().line('U-a-new'), '/home');

// ---- 帳號與隊員停用 ----
const aMember = memberA.member_id;
db.prepare('UPDATE dispatch_members SET active=0 WHERE id=?').run(aMember);
assert.equal((await a.json('/api/me', 200)).member.active, false, '隊員停用仍可登入並存取本人資料');
await patch(a, 200, { weight: '61' });
assert.equal(row('SELECT active FROM dispatch_members WHERE id=?', aMember).active, 0, '本人更新不改變停用狀態');
await owner.json('/api/admin/accounts/' + memberA.id, 200, { active: false }, 'PATCH');
await a.json('/api/me', 401);
await browser().login('member-a', 'AbCd1234', 401);
assert.equal(await browser().line('U-a-new'), '/home?line=inactive');
assert.ok(row('SELECT 1 FROM dispatch_members WHERE id=?', aMember));

// ---- 公開面與 MCP ----
const visitor = browser();
for (const path of ['/members', '/register', '/api/fees', '/api/dispatch']) {
  const text = await (await visitor.raw(path)).text();
  assert.doesNotMatch(text, /synthetic-b|A800000000|0922000000|合成姓名|weight":6/, path);
}
await visitor.json('/api/me', 401);
const mcp = async (name, args) => (await worker.fetch(new Request(origin + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json',
  'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).text();
for (const [name, args] of [['site_query', { section: 'members' }], ['site_export', { action: 'download' }], ['account_query', {}]]) {
  const text = await mcp(name, args);
  assert.ok(!text.includes('"isError":true'), name + text.slice(0, 200));
  assert.doesNotMatch(text, /A800000000|synthetic-b\b|0922000000/, name);
}

// ---- 合成資料 ----
before = totals();
db.exec(seedSql({ registered: 4, unregistered: 2, password: 'synthetic-password' }));
assert.equal(row("SELECT count(*) n FROM dispatch_members WHERE line_contact_id LIKE 'synthetic-line-%' AND instagram_account LIKE 'synthetic.ig.%'").n > 0, true);
const checksum = id => ('10' + id.slice(1)).split('').reduce((sum, digit, i) => sum + Number(digit) * [1, 9, 8, 7, 6, 5, 4, 3, 2, 1, 1][i], 0) % 10;
for (let i = 1; i <= 100; i++) assert.notEqual(checksum(syntheticNationalId(i)), 0, '合成證號檢查碼不成立');
await browser().login('syn-member-001', 'synthetic-password');
db.exec(cleanupSql());
assert.deepEqual(totals(), before, '清除不影響其他資料');
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
// ---- 個資告知與註冊限制 ----
{
  const wrangler = JSON.parse(readFileSync(new URL('wrangler.jsonc', root), 'utf8').replace(/^\s*\/\/.*$/gm, '')).vars;
  const texts = Object.entries(JSON.parse(readFileSync(new URL('i18n/privacy.json', root), 'utf8')));
  assert.ok(!wrangler.RP_PRIVACY_NOTICE || (wrangler.RP_PRIVACY_NOTICE === privacyVersion && !texts.some(([, values]) => values.some(value => value.includes('待確認')))), '還有待確認內容時不可生效');
  assert.equal(wrangler.RP_REGISTRATION, 'invite', '正式站要有連結才能註冊');
  const draft = readFileSync(new URL('docs/privacy-notice-draft.md', root), 'utf8');
  assert.ok(!texts.some(([, [text]]) => text.length > 80 && draft.includes(text)), '告知全文只留 i18n/privacy.json 一份，文件不抄錄');
  assert.ok(draft.includes(privacyVersion));

  // 既有註冊都留下當時的版本；沒有確認、確認錯版本都不能註冊。
  const records = () => db.prepare('SELECT a.username,p.version,p.language FROM privacy_acknowledgements p JOIN accounts a ON a.id=p.account_id ORDER BY a.username').all().map(item => ({ ...item }));
  assert.ok(records().some(item => item.username === 'member-a' && item.version === privacyVersion && item.language === 'zh-TW'), JSON.stringify(records()));
  const f = browser();
  assert.equal(await f.line('U-f'), '/register');
  const view = await f.json('/api/register', 200);
  assert.deepEqual([view.privacy.version, view.privacy.sections.length], [privacyVersion, 15]);
  for (const privacy_version of [undefined, 'old']) assert.equal((await f.json('/api/register', 400, { username: 'member-f', password: 'abcd1234', ...basic, privacy_version })).code, 'auth.privacy_notice_must_be_confirmed');

  // 等待期間改為只限受邀：已暫存的身分不能繼續；新的 LINE 身分完全不暫存。
  env.RP_REGISTRATION = 'invite';
  assert.deepEqual(await f.json('/api/register', 200), { pending: null, invited_only: true });
  assert.equal((await f.json('/api/register', 403, { username: 'member-f', password: 'abcd1234', ...basic })).code, 'auth.registration_not_open');
  const before = totals();
  assert.equal(await browser().line('U-g'), '/home?line=registration_closed');
  assert.deepEqual(totals(), before, '不留下 LINE 名稱、頭像或任何資料');
  // 指定隊員以認領連結註冊；告知尚未確認時同樣關閉，且不消耗連結。
  db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('invited','','受邀',null,'',1,'',900)");
  const invite = claimPath(await owner.json('/api/admin/member-profiles/invited/claim', 201, {}));
  const g = browser();
  await g.raw(invite);
  for (const value of ['', undefined, 'other-version']) { env.RP_PRIVACY_NOTICE = value; assert.equal(await g.line('U-g'), '/home?line=registration_closed'); }
  const h = browser();
  await h.login('member-b', 'abcd1234'); // 既有帳號的登入不受影響
  assert.deepEqual(await h.json('/api/me/privacy', 200), { notice: null, acknowledged_at: null, updates: [] }, '草案不提供給隊員');
  await h.json('/api/me/privacy', 409, { version: privacyVersion });
  assert.equal(await browser().line('U-b'), '/home', '既有帳號的 LINE 登入不受影響');
  env.RP_PRIVACY_NOTICE = privacyVersion;
  assert.equal(await g.line('U-g'), '/register');
  await g.json('/api/register', 200, { username: 'member-g', password: 'abcd1234', ...basic, member_version: (await g.json('/api/register', 200)).claim.member_version });
  assert.ok(records().some(item => item.username === 'member-g'));

  // ---- 全隊共用的註冊連結 ----
  const linkApi = '/api/admin/registration-link';
  await browser().json(linkApi, 401); await h.json(linkApi, 403); await staff.json(linkApi, 403); await staff.json(linkApi, 403, {});
  assert.deepEqual(await owner.json(linkApi, 200), { link: null });
  await owner.json(linkApi, 409, {}, 'DELETE');
  for (const days of [0, 31, 1.5, '30', null]) await owner.json(linkApi, 400, { days });
  const made = await owner.json(linkApi, 201, {});
  const join = new URL(made.url).pathname;
  assert.match(join, /^\/join\/[a-f0-9]{40}$/);
  assert.ok(Math.abs(Date.parse(made.link.expires_at) - Date.now() - 30 * 86400000) < 5000, '預設 30 天');
  assert.deepEqual(await owner.json(linkApi, 200), { link: made.link }, '之後看不到連結本身');
  assert.ok(!JSON.stringify([db.prepare('SELECT * FROM registration_links').all(), db.prepare('SELECT * FROM audit_log').all()]).includes(join.slice(6)), '只存雜湊，操作紀錄也沒有');
  const [cardSource, router] = ['auth/admin.js', 'shared/admin-router.js'].map(name => readFileSync(new URL(name, root), 'utf8'));
  for (const [, name] of cardSource.matchAll(/data-(?:action|form)="(registration-link[a-z-]*)"/g)) assert.ok(router.includes("'" + name + "': authAdmin"), '後台按鈕有接上：' + name);
  // 沒有連結的人不能註冊，看到說明。
  assert.equal(await browser().line('U-j1'), '/home?line=registration_closed');
  assert.match(JSON.parse(readFileSync(new URL('i18n/auth.json', root), 'utf8'))['auth.registration_not_open'][0], /請向隊長或幹部索取註冊連結/);
  for (const path of ['/join', '/join/abc', '/join/' + 'a'.repeat(40)]) {
    const response = await browser().raw(path);
    assert.deepEqual([response.status, (await response.text()).includes('請向隊長或幹部索取註冊連結'), response.headers.getSetCookie().length], [404, true, 0], path);
  }
  // 可重複使用：兩個人用同一條連結；開啟（含 LINE 預覽）不消耗。
  const signUp = async (client, sub, username) => {
    assert.equal(await client.line(sub), '/register');
    assert.equal((await client.json('/api/register', 200)).claim, null);
    return client.json('/api/register', 200, { username, password: 'abcd1234', ...basic });
  };
  const preview = await browser().raw(join);
  assert.deepEqual([preview.status, preview.headers.get('Referrer-Policy')], [200, 'no-referrer']);
  assert.match(await preview.text(), /og:title" content="隊員註冊[\s\S]*href="\/line\/login\?next=\/home"/);
  const j1 = browser(), j2 = browser();
  for (const client of [j1, j2]) await client.raw(join);
  await signUp(j1, 'U-j1', 'member-j1'); await signUp(j2, 'U-j2', 'member-j2');
  assert.ok(!j1.jar.has('__Host-rp_invite'), '註冊完成後清除');
  assert.equal(row("SELECT count(*) n FROM audit_log WHERE action='member.registered' AND actor IN ('member-j1','member-j2')").n, 2);
  // 已註冊的人：已登入直接回首頁；未登入用 LINE 登入後回首頁（幹部也是），不多出一份資料。
  assert.equal((await j1.raw(join)).headers.get('Location'), '/home');
  const again = browser();
  await again.raw(join);
  assert.equal(await again.line('U-j1'), '/home');
  assert.ok(!again.jar.has('__Host-rp_invite') && again.jar.has('__Host-rp_session'));
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) SELECT id,'U-owner','t' FROM accounts WHERE username='owner'").run();
  const people = totals();
  const boss = browser();
  await boss.raw(join);
  assert.equal(await boss.line('U-owner'), '/home');
  assert.equal(await browser().line('U-owner', ''), '/central', '沒有點連結的幹部照舊到後台');
  assert.deepEqual(totals(), people);
  // 從其他網站點進來時瀏覽器不帶登入 Cookie：由頁面再確認一次。
  const strict = await j1.raw(join, { crossSite: true });
  assert.equal(strict.status, 200);
  assert.match(await strict.text(), /src="\/join\.js\?v=[0-9a-f]{12}"/);
  assert.match(await (await browser().raw('/join.js')).text(), /signed_in\) location\.replace\('\/home'\)/);
  // LINE 登入換了瀏覽器：暫存 Cookie 不在，資格從 state 找回，再按一次就能繼續。
  const opened = browser(), other = browser();
  await opened.raw(join);
  const state = new URL((await opened.raw('/line/login?next=/home')).headers.get('Location')).searchParams.get('state');
  assert.match(state, /^[a-f0-9]{72}$/, 'LINE 的 state 只能用英數字');
  const back = (await other.raw('/line/login/callback?code=x&state=' + state)).headers.get('Location');
  assert.equal(back, join + '?retry=1');
  assert.match(await (await other.raw(back)).text(), /line\/login\?next=\/home&amp;retry=1/);
  await signUp(other, 'U-j3', 'member-j3');
  assert.equal((await browser().raw('/line/login/callback?code=x&state=' + 'a'.repeat(72))).headers.get('Location'), '/central?line=retry', '不存在的連結不會導去連結頁');
  // 連結 Cookie 被瀏覽器清掉、其他 Cookie 還在：一樣找得回來。
  const cleared = browser();
  await cleared.raw(join);
  subject = 'U-j4';
  const target = new URL((await cleared.raw('/line/login?next=/home')).headers.get('Location'));
  nonce = target.searchParams.get('nonce');
  cleared.jar.delete('__Host-rp_invite');
  assert.equal((await cleared.raw('/line/login/callback?code=x&state=' + target.searchParams.get('state'), { crossSite: true })).headers.get('Location'), '/register');
  // 表單逾時：重新驗證 LINE 即可，不必再點連結。
  db.exec('UPDATE line_registrations SET expires_at=1');
  assert.deepEqual(await cleared.json('/api/register', 200), { pending: null, invited_only: true });
  assert.equal(await cleared.line('U-j4'), '/register');
  // 語言切換回到同一條連結。
  assert.equal((await cleared.raw('/language?to=en&next=' + encodeURIComponent(join))).headers.get('Location'), join);
  assert.equal((await cleared.raw('/language?to=zh-TW&next=' + encodeURIComponent('//evil.invalid' + join))).headers.get('Location'), '/official');
  // 個人認領連結優先：同時有兩種時接上原本的主檔。
  db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('invited2','','受邀二',null,'',1,'',990)");
  const k = browser();
  await k.raw(join); await k.raw(claimPath(await owner.json('/api/admin/member-profiles/invited2/claim', 201, {})));
  assert.equal(await k.line('U-k'), '/register');
  assert.equal((await k.json('/api/register', 200)).claim.nickname, '受邀二');
  // 換新：舊連結與正在填寫的人都失效；停用與到期也是。
  const renewed = await owner.json(linkApi, 201, { days: 7 });
  assert.equal((await browser().raw(join)).status, 404);
  assert.equal((await cleared.json('/api/register', 403, { username: 'member-j4', password: 'abcd1234', ...basic })).code, 'auth.registration_not_open');
  assert.equal(await cleared.line('U-j4'), '/home?line=registration_closed');
  const late = browser(), next = new URL(renewed.url).pathname;
  await late.raw(next);
  assert.equal(await late.line('U-j5'), '/register');
  // 送出的同一刻被停用：不會留下任何資料。
  const counts = totals();
  beforeBatch = () => { beforeBatch = () => db.exec("UPDATE registration_links SET revoked_at='t'"); };
  await late.json('/api/register', 409, { username: 'member-j5', password: 'abcd1234', ...basic });
  assert.deepEqual(totals(), counts);
  const last = new URL((await owner.json(linkApi, 201, { days: 1 })).url).pathname;
  db.exec("UPDATE registration_links SET expires_at='2020-01-01T00:00:00.000Z' WHERE revoked_at IS NULL");
  assert.deepEqual([(await browser().raw(last)).status, (await owner.json(linkApi, 200)).link], [404, null], '到期');
  const stop = new URL((await owner.json(linkApi, 201, {})).url).pathname;
  await owner.json(linkApi, 200, {}, 'DELETE');
  assert.equal((await browser().raw(stop)).status, 404, '停用');
  assert.deepEqual(db.prepare("SELECT action,count(*) n FROM audit_log WHERE action LIKE 'registration_link.%' GROUP BY 1").all().map(item => Object.values(item)), [['registration_link.created', 4], ['registration_link.revoked', 1]]);
  assert.equal(row("SELECT count(*) n FROM registration_links WHERE revoked_at IS NULL").n, 0);

  // 既有帳號（含沒有主檔的幹部）可查看並確認；重複確認保留第一次的時間。
  await browser().json('/api/me/privacy', 401);
  const [open, first] = [await staff.json('/api/me/privacy', 200), await staff.json('/api/me/privacy', 200, { version: privacyVersion })];
  assert.deepEqual([open.acknowledged_at, open.notice.version, Boolean(first.acknowledged_at)], [null, privacyVersion, true]);
  assert.equal((await staff.json('/api/me/privacy', 200, { version: privacyVersion })).acknowledged_at, first.acknowledged_at);
  await staff.json('/api/me/privacy', 400, { version: 'old' });
  assert.equal(row("SELECT count(*) n FROM audit_log WHERE action='privacy.acknowledged'").n, 1);

  // 告知改版：小修改自動算看過；列在 privacyUpdates 的，只有在那之前確認過的人看得到改了什麼，連結直接到那一段。
  const [member] = db.prepare("SELECT a.id,a.username FROM accounts a WHERE a.username='member-a'").all();
  db.prepare('UPDATE accounts SET active=1 WHERE id=?').run(member.id); // 前面的測試停用過
  const token = 'c'.repeat(64);
  db.prepare('INSERT INTO sessions VALUES(?,?,(SELECT auth_version FROM accounts WHERE id=?),?)').run(createHash('sha256').update(token).digest('hex'), member.id, member.id, Date.now() + 600000);
  const ask = async (path, body) => (await worker.fetch(new Request('https://test.example' + path, { method: body ? 'POST' : 'GET', headers: { Cookie: '__Host-rp_session=' + token, ...(body ? { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' } : {}) }, body: body && JSON.stringify(body) }), env)).json();
  const reminded = async () => (await ask('/api/me/reminders')).reminders.find(item => item.key === 'privacy');
  const confirmed = (version, at) => { db.prepare('DELETE FROM privacy_acknowledgements WHERE account_id=?').run(member.id); if (version) db.prepare("INSERT INTO privacy_acknowledgements(account_id,version,language,acknowledged_at) VALUES (?,?,'zh-TW',?)").run(member.id, version, at); };
  confirmed('old-minor', '2099-01-01T00:00:00.000Z');
  assert.deepEqual([await reminded(), (await ask('/api/me/privacy')).acknowledged_at], [undefined, '2099-01-01T00:00:00.000Z'], '只換版本代號時不提醒、不必再確認');
  confirmed(null);
  assert.equal(await reminded(), undefined, '從沒確認過的不算有更新');
  confirmed('2026-12-27g', '2026-12-27T10:00:00.000Z');
  const notice = await reminded();
  assert.deepEqual(notice.items.map(item => [/LINE ID.*所有幹部/, /證件姓名.*對帳/, /意見信箱.*AI/].findIndex(text => text.test(item))), [0, 1, 2]);
  assert.equal(notice.action.url, '/members?part=privacy');
  assert.deepEqual((await ask('/api/me/privacy')).updates, notice.items);
  const settled = await ask('/api/me/privacy', { version: privacyVersion });
  assert.deepEqual([settled.updates, Boolean(settled.acknowledged_at), await reminded()], [[], true, undefined], '看過就不再提醒');

  // 有人註冊時只通知超管，連結直接打開那個帳號。
  const told = db.prepare("SELECT n.title,n.body,n.target_url,a.role FROM notifications n JOIN accounts a ON a.id=n.account_id WHERE n.type='member.registered'").all();
  assert.ok(told.length && told.every(item => item.role === 'super'));
  assert.ok(told.some(item => item.target_url === '/central?admin=accounts&account=' + member.id && item.body.startsWith('新隊員')), JSON.stringify(told));
}
{
  // 設定新密碼的第二格：只在畫面比對，不一樣就不送出，改成一致後提示馬上收掉。
  const heard = {};
  const page = vm.createContext({ document: { addEventListener: (type, run) => { heard[type] = run; } } });
  vm.runInContext(browserI18n(), page);
  const html = vm.runInContext(readFileSync(new URL('shared/new-password.js', root), 'utf8') + ";newPasswordFields.again('再輸入一次')", page);
  assert.match(html, /autocomplete="new-password"/);
  assert.doesNotMatch(html, / name=/, '沒有 name 才不會送到伺服器');
  const note = { textContent: '' };
  const first = { value: 'abcd1234' }, second = { value: 'abcd1235', setAttribute() {}, removeAttribute() {}, focus() {} };
  const form = { elements: { password: first }, querySelector: selector => selector === '[data-password-again]' ? second : note };
  first.form = second.form = form;
  const submit = () => { let stopped = false; heard.submit({ target: form, preventDefault() {}, stopImmediatePropagation() { stopped = true; } }); return stopped; };
  assert.equal(submit(), true);
  assert.equal(note.textContent, '兩次輸入的密碼不一樣');
  first.value = 'abcd1235';
  heard.input({ target: first });
  assert.equal(note.textContent, '', '改第一格成一致也會收掉');
  assert.equal(submit(), false);
  assert.doesNotThrow(() => heard.submit({ target: { querySelector: () => null } }), '沒有第二格的表單不受影響');
}
console.log('通過：LINE 註冊、全隊註冊連結、認領、本人資料與照片隔離、帳號連結主檔、解除 LINE、停用、社群移轉、證號保護與合成資料。');
