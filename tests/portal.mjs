// 2.0 第四階段：公告可見範圍、隊員首頁提醒、登入返回路徑與以 LINE 重設密碼。全部使用合成資料。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());
for (const name of readdirSync(new URL('drizzle/', root)).sort()) {
  // 既有公告在移轉後維持公開，其他內容不變。
  if (name.startsWith('0030_')) db.prepare("INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,audience) VALUES ('old','既有公告','內容','其他','2025-01-01',0,1,'t','t','t0','t','shared')").run();
  db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
}
const row = (query, ...args) => db.prepare(query).get(...args);
assert.deepEqual({ ...row("SELECT viewer_scope,audience,visible,updated_at FROM notices WHERE id='old'") }, { viewer_scope: 'public', audience: 'shared', visible: 1, updated_at: 't0' });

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
const privacyVersion = readFileSync(new URL('modules/members/privacy-notice.js', root), 'utf8').match(/privacyVersion = '([^']+)'/)[1];
const env = { RP_PRIVACY_NOTICE: privacyVersion, RP_REGISTRATION: 'open', DB: { prepare: statement, batch }, LINE_LOGIN_CHANNEL_ID: '1234567890', LINE_LOGIN_CHANNEL_SECRET: 'synthetic-secret', RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const origin = 'https://test.invalid';
let subject;
let nonce;
let authTime;
globalThis.fetch = async url => String(url).endsWith('/token') ? Response.json({ id_token: 'synthetic' })
  : Response.json({ sub: subject, aud: '1234567890', nonce, name: '合成 LINE', ...(authTime === undefined ? {} : { auth_time: authTime }) });
const seconds = () => Math.floor(Date.now() / 1000);

// 簡易瀏覽器：跨站導回時不帶 Strict 的登入 Cookie。
function browser() {
  const jar = new Map();
  const client = {
    jar,
    async raw(path, { method, body, crossSite } = {}) {
      const headers = new Headers({ Cookie: [...jar].filter(([name]) => !crossSite || name !== '__Host-rp_session').map(pair => pair.join('=')).join('; ') });
      if (body) { headers.set('Content-Type', 'application/json'); headers.set('Origin', origin); }
      const response = await worker.fetch(new Request(origin + path, { method: method ?? (body ? 'POST' : 'GET'), headers, body: body && JSON.stringify(body) }), env);
      for (const cookie of response.headers.getSetCookie()) {
        const [pair] = cookie.split(';');
        const at = pair.indexOf('=');
        if (/Max-Age=0\b/.test(cookie)) jar.delete(pair.slice(0, at)); else jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      return response;
    },
    async json(path, status, body, method) {
      const response = await client.raw(path, { body, method });
      const text = await response.text();
      assert.equal(response.status, status, (method ?? '') + path + ' ' + text.slice(0, 200));
      return JSON.parse(text);
    },
    async line(sub, query = '') {
      const start = await client.raw('/line/login?' + query);
      const target = new URL(start.headers.get('Location'), origin);
      if (target.origin === origin) return target.pathname + target.search;
      subject = sub;
      client.request = target.searchParams;
      nonce = target.searchParams.get('nonce');
      return (await client.raw('/line/login/callback?code=x&state=' + target.searchParams.get('state'), { crossSite: true })).headers.get('Location');
    },
  };
  return client;
}

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const n of [1, 2]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',1,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, n);
const people = { owner: ['super', null], plain: ['admin', 'm2'], member: ['member', 'm1'] };
Object.entries(people).forEach(([name, [role, member]], index) => {
  db.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,?,?,1,?,0,?)').run(uuid(index + 1), 'user-' + name, '合成職位', role, passwordHashOf('synthetic-pass'), member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,line_name,linked_at) VALUES (?,?,'合成 LINE','t')").run(uuid(index + 1), 'U-' + name);
});
const signIn = async (name, password = 'synthetic-pass') => { const client = browser(); await client.json('/api/session', 200, { username: 'user-' + name, password }); return client; };
const visitor = browser();
const [owner, plain, member] = await Promise.all(['owner', 'plain', 'member'].map(name => signIn(name)));

// ---- 公告可見範圍 ----
const post = (fields, status = 201) => owner.json('/api/admin/notices', status, { body: '內容', category: '其他', publish_date: '2026-01-01', link_url: '', link_label: '', pinned: false, visible: true, ...fields });
await post({ title: '未指定' });
await post({ title: '公開', viewer_scope: 'public' });
await post({ title: '幹部', viewer_scope: 'staff', pinned: true });
await post({ title: '未來隊內', publish_date: '2999-01-01' });
await post({ title: '停用隊內', visible: false });
await post({ title: '錯誤', viewer_scope: 'everyone' }, 400);
assert.equal(row("SELECT viewer_scope FROM notices WHERE title='未指定'").viewer_scope, 'member', '新增預設隊內公告');
const titles = async (client, path = '/api/notices') => (await client.json(path, 200)).notices.map(notice => notice.title);
assert.deepEqual(await titles(visitor), ['公開', '既有公告']);
assert.deepEqual((await titles(member)).sort(), ['公開', '既有公告', '未指定'].sort());
assert.deepEqual((await titles(plain)).slice(0, 1), ['幹部'], '置頂在前；沒有功能權限的幹部也看得到');
assert.equal((await titles(plain)).length, 4);
for (const client of [visitor, member, plain]) for (const path of ['/', '/official']) assert.doesNotMatch(await (await client.raw(path)).text(), /既有公告|未指定|幹部公告|隊內公告/, '外面不顯示任何公告');
await plain.json('/api/admin/notices', 403);
await member.json('/api/admin/notices', 403);
// 編輯未帶可見範圍時保留原值；改變範圍立即生效。
const noticeRow = title => row('SELECT * FROM notices WHERE title=?', title);
const edit = (title, fields) => owner.json('/api/admin/notices/' + noticeRow(title).id, 200, { ...fields, expectedUpdatedAt: noticeRow(title).updated_at }, 'PATCH');
await edit('幹部', { body: '修改' });
assert.equal(noticeRow('幹部').viewer_scope, 'staff');
await edit('公開', { viewer_scope: 'staff' });
assert.deepEqual(await titles(visitor), ['既有公告']);
// ---- 勾選才通知：看得到的人各一則；沒勾、還沒發布、隱藏或到期都不發 ----
{
  const sent = () => db.prepare("SELECT a.username,n.title,n.body,n.target_url FROM notifications n JOIN accounts a ON a.id=n.account_id WHERE n.type='notice.published' ORDER BY n.id").all().map(item => ({ ...item }));
  const names = list => list.map(item => item.username).sort();
  const active = where => db.prepare('SELECT username FROM accounts a WHERE active=1 AND ' + where + ' ORDER BY username').all().map(item => item.username);
  const staff = active("role IN ('super','admin')");
  const everyone = active("(role IN ('super','admin') OR EXISTS (SELECT 1 FROM dispatch_members m WHERE m.id=a.member_id AND m.active=1))");
  assert.ok(everyone.length > staff.length);
  await post({ title: '不通知' }); await post({ title: '不通知二', notify: false });
  assert.deepEqual(sent(), [], '沒勾選不通知');
  const created = await post({ title: '通知全隊', notify: true });
  assert.equal(created.notified, everyone.length);
  assert.deepEqual(names(sent()), everyone, '隊員與幹部各一則');
  assert.deepEqual([sent()[0].title, sent()[0].body, sent()[0].target_url], ['新公告', '「通知全隊」', '/home?notice=' + created.id]);
  await edit('通知全隊', { body: '小修改' });
  assert.equal(sent().length, everyone.length, '編輯沒勾選不再通知');
  assert.equal((await edit('通知全隊', { body: '重要修改', notify: true })).notified, everyone.length, '編輯勾選可再通知一次');
  db.exec("DELETE FROM notifications WHERE type='notice.published'");
  assert.equal((await post({ title: '通知幹部', viewer_scope: 'staff', notify: true })).notified, staff.length);
  assert.deepEqual(names(sent()), staff, '幹部公告只通知幹部');
  for (const fields of [{ publish_date: '2999-01-01' }, { visible: false }, { end_date: '2026-01-02' }]) assert.equal((await post({ title: '還看不到', notify: true, ...fields })).notified, 0);
  await post({ title: '錯誤', notify: 'yes' }, 400);
  assert.equal(sent().length, staff.length); assert.equal(noticeRow('錯誤'), undefined);
  db.exec("DELETE FROM notifications WHERE type='notice.published'; DELETE FROM notices WHERE title IN ('不通知','不通知二','通知全隊','通知幹部','還看不到')");
}
// ---- 自動下架與歷史公告 ----
{
  const day = offset => new Date(Date.parse(today) + offset * 86400000).toISOString().slice(0, 10);
  const end = title => noticeRow(title).end_date;
  assert.equal(end('既有公告'), null, '既有公告不自動下架');
  assert.equal(end('未指定'), null, '新增未指定期限時不自動下架');
  await post({ title: '長期', end_date: '' });
  assert.equal(end('長期'), null, '留空不自動下架');
  await post({ title: '當天', publish_date: day(-5), end_date: today, pinned: true });
  await post({ title: '到期', publish_date: day(-5), end_date: day(-1), pinned: true });
  await post({ title: '到期幹部', publish_date: day(-5), end_date: day(-1), viewer_scope: 'staff' });
  await post({ title: '到期停用', publish_date: day(-5), end_date: day(-1), visible: false });
  for (const end_date of [day(-6), '2026-02-30', 'x', 5]) await post({ title: '錯誤', publish_date: day(-5), end_date }, 400);
  const current = await titles(member);
  assert.ok(current.includes('當天') && current.includes('長期') && !current.includes('到期'), '到期當天仍顯示，置頂到期也下架');
  const all = async client => (await client.json('/api/me/notices', 200)).notices;
  const past = async client => (await all(client)).filter(notice => notice.ended).map(notice => notice.title);
  assert.deepEqual(await past(member), ['到期'], '已結束的沿用可見範圍，不含手動停用');
  await visitor.json('/api/me/notices', 401);
  const listed = await all(member);
  assert.deepEqual(listed.filter(notice => !notice.ended).map(notice => notice.title), await titles(member), '現行公告在前，順序與首頁相同');
  assert.equal(listed.at(-1).title, '到期', '已結束的排在最後，置頂也一樣');
  const home = async client => (await client.json('/api/me/home', 200)).notices;
  for (let n = 0; n < 60; n++) await post({ title: '大量' + n, publish_date: day(-20), end_date: n < 55 ? day(-10) : '' });
  const { items, total } = await home(member);
  assert.deepEqual(items.map(notice => notice.title), (await titles(member)).slice(0, 5), '首頁只有五則，置頂在前且算在內');
  assert.equal(items[0].title, '當天');
  assert.equal(total, (await all(member)).length, '總數含已結束');
  const open = (client, title, status = 200) => client.json('/api/me/notices/' + noticeRow(title).id, status);
  assert.equal((await open(member, '大量0')).notice.ended, true, '通知連到較舊或已結束的公告也打得開');
  assert.equal((await open(member, '大量59')).notice.ended, undefined);
  await open(member, '到期幹部', 404); await open(member, '到期停用', 404); await open(plain, '到期幹部'); await open(visitor, '大量0', 401);
  assert.equal((await past(member)).length, 56, '已結束的不限 50 則');
  assert.match(await (await visitor.raw('/notices')).text(), /id="notices-app"/, '從 LINE 點進來先給外框，內容由 API 檢查登入');
  db.exec("DELETE FROM notices WHERE title LIKE '大量%'");
  assert.deepEqual((await past(plain)).sort(), ['到期', '到期幹部'].sort());
  await edit('到期', { body: '改內文' });
  assert.equal(end('到期'), day(-1), '編輯未帶期限時保留原值');
  await edit('到期', { end_date: day(3) });
  assert.ok((await titles(member)).includes('到期'), '延長後重新顯示'); assert.deepEqual(await past(member), []);
  await owner.json('/api/admin/notices/' + noticeRow('到期').id, 400, { publish_date: day(9), expectedUpdatedAt: noticeRow('到期').updated_at }, 'PATCH');
  db.exec("DELETE FROM notices WHERE title IN ('長期','當天','到期','到期幹部','到期停用')");
}

const mcp = async (name, args) => {
  const response = await (await worker.fetch(new Request(origin + '/mcp', { method: 'POST', headers: { 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).json();
  assert.ok(!response.result.isError, JSON.stringify(response));
  return JSON.parse(response.result.content[0].text);
};
const viaMcp = await mcp('content_manage', { kind: 'notice', action: 'create', fields: { title: 'MCP 公告', body: 'x', category: '其他', publish_date: today, visible: true }, notify: false });
assert.ok(!(await titles(visitor)).includes('MCP 公告'), 'MCP 新增同樣預設隊內');
assert.equal(noticeRow('MCP 公告').end_date, null, 'MCP 新增同樣預設不自動下架');
assert.ok(JSON.stringify(await mcp('site_query', { section: 'notices' })).includes('"viewer_scope":"staff"'), '站主可查全部公告');
await mcp('content_manage', { kind: 'notice', action: 'update', id: viaMcp.id, expectedUpdatedAt: noticeRow('MCP 公告').updated_at, fields: { viewer_scope: 'public' }, notify: false });
assert.ok((await titles(visitor)).includes('MCP 公告'));
await mcp('content_manage', { kind: 'notice', action: 'update', id: viaMcp.id, expectedUpdatedAt: noticeRow('MCP 公告').updated_at, fields: { end_date: null }, notify: false });
assert.equal(noticeRow('MCP 公告').end_date, null);

// ---- 個人提醒 ----
const reminders = client => client.json('/api/me/reminders', 200);
assert.deepEqual(await reminders(member), { member: { serial_no: 1, nickname: '暱稱1', active: true }, reminders: [], incomplete: false });
assert.deepEqual(await reminders(owner), { member: null, reminders: [], incomplete: false }, '沒有主檔的幹部');
await visitor.json('/api/me/reminders', 401);
const fee = (n, name, { kind = 'required', active = 1, amount = 500 } = {}) => db.prepare("INSERT INTO fee_items(id,name,default_amount,fee_kind,active,created_at,updated_at) VALUES (?,?,?,?,?,'t','t')").run(uuid(n), name, amount, kind, active);
const owe = (n, id, { paid = null, override = null } = {}) => db.prepare("INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at,paid_at,paid_amount,amount_override) VALUES (?,?,'t','t',?,?,?)").run(uuid(n), id, paid, paid && 500, override);
fee(80, '合成隊費'); fee(81, '合成已繳'); fee(82, '合成自願', { kind: 'voluntary' }); fee(83, '合成停用', { active: 0 }); fee(84, '合成免繳'); fee(85, '他人費用');
owe(80, 'm1', { override: 1200 }); owe(81, 'm1', { paid: 't' }); owe(82, 'm1'); owe(83, 'm1'); owe(84, 'm1', { override: 0 }); owe(85, 'm2');
assert.deepEqual((await reminders(member)).reminders, [{ key: 'fees', title: '待繳款項（1 筆）', items: ['合成隊費：NT$ 1,200'], action: { label: '前往繳費', url: '/fees' } }]);
db.prepare("INSERT INTO race_events(id,name,created_at,updated_at) VALUES (?,'合成賽事','t','t')").run(uuid(70));
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m1','t','t')").run(uuid(71), uuid(70));
db.prepare("INSERT INTO member_profiles(member_id,contact,national_id,created_at,updated_at) VALUES ('m1','0900111222','A100000000','t','t')").run();
let personal = await reminders(member);
assert.deepEqual(personal.reminders.map(item => item.key), ['fees', 'races']);
assert.match(personal.reminders[1].items[0], /^合成賽事：尚缺.*選手證照片、身分證件正面、身分證件反面$/);
assert.doesNotMatch(JSON.stringify(personal), /0900111222|A100000000|證號|他人費用/);
assert.deepEqual((await reminders(plain)).reminders.map(item => item.items), [['他人費用：NT$ 500']], '各自只看到自己的提醒');
// 停用隊員保留登入與歷史資料。
db.exec("UPDATE dispatch_members SET active=0 WHERE id='m1'");
personal = await reminders(member);
assert.deepEqual([personal.member.active, personal.reminders.length], [false, 2]);
db.exec("UPDATE dispatch_members SET active=1 WHERE id='m1'");
// 單一來源失敗時其他提醒照常，並標示不完整。
db.exec('ALTER TABLE race_events RENAME TO race_events_x');
const errorLog = console.error; console.error = () => {};
personal = await reminders(member);
console.error = errorLog;
assert.deepEqual([personal.incomplete, personal.reminders.map(item => item.key)], [true, ['fees']]);
db.exec('ALTER TABLE race_events_x RENAME TO race_events');

// ---- 登入返回路徑 ----
assert.equal(await browser().line('U-member'), '/home');
assert.equal(await browser().line('U-plain'), '/central');
assert.equal(await browser().line('U-plain', 'next=/home'), '/central', '幹部仍進後台');
assert.equal(await browser().line('U-member', 'next=' + encodeURIComponent('/fees?fee=' + uuid(80))), '/fees?fee=' + uuid(80));
assert.equal(await browser().line('U-plain', 'next=/race-entry'), '/race-entry');
assert.equal(await browser().line('U-member', 'next=/central'), '/home', '隊員不導向後台');
for (const next of ['https://evil.invalid/', '//evil.invalid/home', '/\\evil.invalid', '/\t/evil.invalid', 'javascript:alert(1)', '/api/logout', '/line/login', '/home/../api/me', 'home']) {
  assert.equal(await browser().line('U-member', 'next=' + encodeURIComponent(next)), '/home', next);
}
// 竄改暫存 Cookie 裡的返回頁也會再檢查一次。
const tampered = browser();
const started = new URL((await tampered.raw('/line/login?next=/fees')).headers.get('Location')).searchParams;
tampered.jar.set('__Host-rp_line', tampered.jar.get('__Host-rp_line').replace(/[^.]*$/, Buffer.from('//evil.invalid').toString('base64url')));
subject = 'U-member'; nonce = started.get('nonce');
assert.equal((await tampered.raw('/line/login/callback?code=x&state=' + started.get('state'), { crossSite: true })).headers.get('Location'), '/home');
assert.equal(await browser().line('U-new', 'next=/race-entry'), '/register?next=%2Frace-entry');
// 補件連結指定的隊員還沒有帳號：不直接註冊，避免多出一份主檔。
db.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES ('m3','','未註冊','',1,'',3)").run();
const invited = browser();
const raceLink = await owner.json('/api/admin/races/' + uuid(70) + '/links', 201, { member_id: 'm3' });
assert.equal(raceLink.registered, false);
await invited.raw(new URL(raceLink.url).pathname);
assert.equal(await invited.line('U-invited', 'next=/race-entry'), '/home?line=need_claim');
assert.equal(row("SELECT count(*) n FROM line_registrations WHERE line_sub='U-invited'").n, 0);

// ---- 忘記密碼 ----
const identity = () => ({ ...row("SELECT a.id,a.role,a.member_id,a.active,l.line_sub,l.linked_at FROM accounts a JOIN account_line_logins l ON l.account_id=a.id WHERE a.username='user-member'") });
const before = identity();
authTime = seconds();
const forgot = browser();
await forgot.json('/api/password-reset', 401, { password: 'new-pass' });
assert.equal((await forgot.json('/api/password-reset', 200)).pending, null);
assert.equal(await forgot.line('U-member', 'mode=reset&next=https://evil.invalid'), '/reset-password');
assert.deepEqual([forgot.request.get('prompt'), forgot.request.get('max_age')], ['login', '600'], '要求重新登入 LINE');
assert.equal(forgot.jar.has('__Host-rp_session'), false, '驗證後還不算登入');
const grantCookie = forgot.jar.get('__Host-rp_reset');
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM account_password_resets').all()).includes(grantCookie), '只存雜湊');
assert.deepEqual((await forgot.json('/api/password-reset', 200)).pending, { username: 'user-member', name: '合成 LINE', picture: null });
for (const extra of [{ username: 'user-owner' }, { account_id: uuid(1) }]) await forgot.json('/api/password-reset', 400, { password: 'new-pass', ...extra });
await forgot.json('/api/password-reset', 400, { password: 'bad1234' });
assert.equal((await forgot.json('/api/password-reset', 200, { password: 'new-pass' })).account.username, 'user-member');
assert.equal((await forgot.json('/api/me', 200)).member.serial_no, 1);
await member.json('/api/session', 401); // 原有登入全部失效
await browser().json('/api/session', 401, { username: 'user-member', password: 'synthetic-pass' });
await signIn('member', 'new-pass');
assert.deepEqual(identity(), before, 'LINE 綁定、帳號、角色與主檔不變');
assert.equal(row("SELECT count(*) n FROM audit_log WHERE action='account.password_reset_line' AND actor='user-member'").n, 1);
// 重複使用。
const replay = browser();
replay.jar.set('__Host-rp_reset', grantCookie);
await replay.json('/api/password-reset', 401, { password: 'replayed' });
// 逾時、期間密碼已變更、LINE 已解除、帳號已停用：授權都失效。
const verified = async () => { const client = browser(); authTime = seconds(); assert.equal(await client.line('U-member', 'mode=reset'), '/reset-password'); return client; };
for (const [change, restore] of [
  ['UPDATE account_password_resets SET expires_at=1', null],
  ["UPDATE accounts SET auth_version=auth_version+1 WHERE username='user-member'", null],
  ["UPDATE account_line_logins SET line_sub='U-changed' WHERE line_sub='U-member'", "UPDATE account_line_logins SET line_sub='U-member' WHERE line_sub='U-changed'"],
  ["UPDATE accounts SET active=0 WHERE username='user-member'", "UPDATE accounts SET active=1 WHERE username='user-member'"],
]) {
  const client = await verified();
  db.exec(change);
  await client.json('/api/password-reset', 401, { password: 'should-not' });
  if (restore) db.exec(restore);
}
const [older, newer] = [await verified(), await verified()];
await older.json('/api/password-reset', 401, { password: 'should-not' }); // 重新驗證後舊授權作廢
await newer.json('/api/password-reset', 200, { password: 'newest-pass' });
// 沒有剛剛重新登入 LINE 的證明（auth_time 過舊或缺少）時拒絕。
for (const value of [seconds() - 3600, undefined]) { authTime = value; assert.equal(await browser().line('U-member', 'mode=reset'), '/reset-password?line=failed'); }
authTime = seconds();
assert.equal(await browser().line('U-unknown', 'mode=reset'), '/reset-password?line=reset_unlinked');
assert.equal(row("SELECT count(*) n FROM line_registrations WHERE line_sub='U-unknown'").n, 0, '不會變成註冊');
assert.equal(await plain.line('U-member', 'mode=reset'), '/reset-password?line=reset_mismatch', '已登入時不能改到別人的密碼');
db.exec("UPDATE accounts SET active=0 WHERE username='user-member'");
assert.equal(await browser().line('U-member', 'mode=reset'), '/reset-password?line=inactive');
assert.equal(await browser().line('U-member'), '/central?line=inactive');
db.exec("UPDATE accounts SET active=1 WHERE username='user-member'");
assert.equal(row('SELECT count(*) n FROM account_password_resets WHERE expires_at>?', Date.now()).n, 0);

// ---- 頁面 ----
for (const path of ['/home', '/members', '/race-entry', '/register', '/reset-password']) {
  const text = await (await visitor.raw(path)).text();
  assert.match(text, /id="member-app"/, path);
  assert.doesNotMatch(text, /暱稱\d|合成真名|合成賽事|合成隊費/, path);
}
console.log('通過：公告可見範圍、個人提醒、返回路徑白名單、補件導引與以 LINE 驗證設定新密碼。');
