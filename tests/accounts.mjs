import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { seedSql, cleanupSql, passwordHashOf, syntheticId } from '../scripts/synthetic/members.mjs';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root));
const { default: worker } = await import('data:text/javascript;base64,' + source.toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const migrations = readdirSync(new URL('drizzle/', root)).sort();
const apply = name => {
  db.exec('BEGIN');
  db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
  db.exec('COMMIT');
};
const split = migrations.indexOf('0028_member_accounts.sql');
migrations.slice(0, split).forEach(apply);

// migration 前先放入舊版資料與所有 accounts 子表。
const hash = passwordHashOf('legacy-password');
for (const [id, role] of [['old-super', 'super'], ['old-admin', 'admin']]) {
  db.prepare('INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,auth_version,version) VALUES (?,?,?,?,1,?,0,3,5)')
    .run(id, id, '合成職位', role, role === 'admin' ? passwordHashOf('old1234') : hash);
  db.prepare('INSERT INTO sessions VALUES (?,?,3,?)').run('token-' + id, id, Date.now() + 100000);
}
db.prepare("INSERT INTO account_line_logins(account_id,line_sub,line_name,linked_at) VALUES ('old-super','U-old','舊','t')").run();
db.prepare("INSERT INTO race_events(id,name,created_at,updated_at) VALUES ('race','合成賽事','t','t')").run();
db.prepare("INSERT INTO race_officers(race_id,account_id,assigned_by,created_at) VALUES ('race','old-admin','t','t')").run();
db.prepare("INSERT INTO dispatch_members(id,name,nickname,preference,active,notes,serial_no) VALUES ('real','真','真','',1,'',1)").run();

const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(row => row.name);
const snapshot = () => Object.fromEntries(tables.map(name => [name, db.prepare(`SELECT * FROM "${name}"`).all()
  .map(row => JSON.stringify(Object.entries(row).filter(([key]) => !(name === 'accounts' && key === 'member_id')).sort())).sort()]));
const before = snapshot();
apply(migrations[split]);
assert.deepEqual(snapshot(), before, 'migration 不得改變既有資料');
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
migrations.slice(split + 1).forEach(apply);
for (const table of ['sessions', 'race_officers', 'account_line_logins', 'account_roles']) {
  assert.ok(db.prepare(`PRAGMA foreign_key_list(${table})`).all().some(key => key.table === 'accounts'), table);
}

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
const env = { DB: { prepare: statement, batch } };
async function call(path, { cookie, body, method } = {}) {
  const headers = new Headers();
  if (cookie) headers.set('Cookie', cookie);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  return worker.fetch(new Request('https://test.invalid' + path, { headers, method: method ?? (body === undefined ? 'GET' : 'POST'),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env);
}
async function signIn(username, password) {
  const response = await call('/api/session', { body: { username, password } });
  assert.equal(response.status, 200, username);
  return response.headers.get('Set-Cookie').split(';')[0];
}
const owner = await signIn('old-super', 'legacy-password');
const staff = await signIn('old-admin', 'old1234'); // 既有 7 字元密碼不強制更換
assert.equal((await call('/api/admin/accounts', { cookie: owner })).status, 200);
assert.equal((await call('/api/session', { cookie: staff })).status, 200);
assert.equal((await call('/api/admin/dispatch/state', { cookie: staff })).status, 403, '既有一般幹部不自動取得功能權限');
// 舊短密碼仍可登入；異動時必須符合新的 8–128 字元規則。
const oldAdmin = () => db.prepare("SELECT password_hash,auth_version,version FROM accounts WHERE id='old-admin'").get();
const oldAdminBefore = oldAdmin();
for (const password of ['bad1234', 'x'.repeat(129)]) {
  assert.equal((await call('/api/password', { cookie: staff, body: { current: 'old1234', password } })).status, 400);
  assert.deepEqual(oldAdmin(), oldAdminBefore);
  assert.equal((await call('/api/session', { cookie: staff })).status, 200);
}
assert.equal((await call('/api/password', { cookie: staff, body: { current: 'old1234', password: 'good1234' } })).status, 200);
assert.equal((await call('/api/session', { cookie: staff })).status, 401);
assert.equal((await call('/api/session', { body: { username: 'old-admin', password: 'old1234' } })).status, 401);
const changedStaff = await signIn('old-admin', 'good1234');
assert.equal((await call('/api/admin/dispatch/state', { cookie: changedStaff })).status, 403);


// 合成資料：2 位已註冊、1 位僅有主檔。
db.exec(seedSql({ registered: 2, unregistered: 1, password: 'synthetic-password' }));
assert.equal(db.prepare("SELECT count(*) n FROM dispatch_members WHERE id GLOB 'ffff2026-*'").get().n, 3);
assert.equal(db.prepare('SELECT count(DISTINCT line_sub) n FROM account_line_logins').get().n, 3);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
const member = await signIn('syn-member-001', 'synthetic-password');
const me = (await (await call('/api/session', { cookie: member })).json()).account;
assert.deepEqual([me.role, me.memberId], ['member', syntheticId('member', 1)]);

// member 打任何後台 API 都是 403，且不能自行解除 LINE。
const id = '00000000-0000-4000-8000-000000000000';
for (const path of ['schedule', 'accounts', 'audit', 'notices', 'river', 'export', 'races', 'races/' + id, 'races/' + id + '/entries',
  'races/' + id + '/fields', 'races/' + id + '/officers', 'races/' + id + '/export', 'races/seed-demo', 'member-profiles',
  'member-profiles/real', 'member-profiles/real/races', 'member-profiles/real/attachments', 'member-profiles/real/line-binding',
  'fees', 'fees/settings', 'fees/' + id + '/export', 'fees/' + id + '/entries/real/proof', 'dispatch/state', 'dispatch/members']) {
  for (const method of ['GET', 'POST', 'PATCH', 'DELETE']) {
    const response = await call('/api/admin/' + path, { cookie: member, method, ...(method === 'GET' ? {} : { body: {} }) });
    assert.equal(response.status, 403, method + ' ' + path);
  }
}
assert.equal((await call('/api/line-login/unlink', { cookie: member, body: {} })).status, 403);
assert.equal((await call('/api/line-login', { cookie: member })).status, 200);

// 帳號管理：不能經由 API 新增 member 帳號。
assert.equal((await call('/api/admin/accounts', { cookie: owner, body: { username: 'x-member', position: 'x', role: 'member', password: 'abcd1234' } })).status, 400);
const created = await (await call('/api/admin/accounts', { cookie: owner, body: { username: 'new-admin', position: '合成', role: 'admin', password: 'abcd1234' } })).json();
assert.equal((await call('/api/admin/accounts/' + created.id, { cookie: owner, method: 'PATCH', body: { role: 'member' } })).status, 400, '幹部不可改為 member');
assert.equal(db.prepare('SELECT role FROM accounts WHERE id=?').get(created.id).role, 'admin');

// 超管清單顯示連結主檔的暱稱與姓名；未連結的帳號仍可管理。
const accountList = async () => (await (await call('/api/admin/accounts', { cookie: owner })).json()).accounts;
const linked = (await accountList()).find(a => a.id === me.id);
const record = db.prepare('SELECT nickname,name FROM dispatch_members WHERE id=?').get(me.memberId);
assert.equal(linked.member.nickname, record.nickname);
assert.equal(linked.member.name, record.name);
assert.equal((await accountList()).find(a => a.id === created.id).member, null);
assert.equal((await call('/api/admin/accounts', { cookie: changedStaff })).status, 403);

// 用實際建置的管理介面檢查摘要、展開詳情和搜尋；不同語系均使用既有標點。
const adminSource = await (await call('/admin.js')).text();
for (const lang of ['zh-TW', 'en', 'ja', 'th', 'ko']) {
  const panel = {};
  const context = vm.createContext({ document: { querySelector: () => panel, querySelectorAll: () => [], addEventListener() {}, body: { dataset: {} } },
    window: { addEventListener() {} }, location: { search: '?admin=accounts' }, URLSearchParams, Intl });
  vm.runInContext(browserI18n(lang), context);
  vm.runInContext(adminSource.slice(0, adminSource.indexOf("app.addEventListener('submit'")), context);
  vm.runInContext("session.account = { id: 'owner', role:'super' }", context);
  const base = { ...linked, position: '公關', role: 'admin', permissions: [], active: true, mustChange: false };
  const render = changes => {
    context.fixture = { ...base, ...changes };
    return vm.runInContext('accountRow(fixture)', context);
  };
  const summary = html => html.match(/<summary>(.*?)<\/summary>/s)[1];
  const full = render({ member: { serial_no: 1, nickname: '暱稱甲', name: '姓名甲' } });
  assert.match(summary(full), /公關.*暱稱甲.*姓名甲/, lang);
  assert.ok(!summary(full).includes(base.username), lang);
  assert.ok(full.split('</summary>')[1].includes(base.username), lang);
  assert.match(full, /data-action="edit-account"/);
  assert.match(full, /data-action="reset"/);
  for (const role of ['admin', 'super', 'member']) {
    const html = render({ role, position: role === 'member' ? '模擬隊員' : '公關', member: { nickname: '暱稱甲', name: '姓名甲' } });
    const label = vm.runInContext(`roleName('${role}')`, context);
    assert.ok(!summary(html).includes(label), lang);
    assert.ok(html.split('</summary>')[1].includes(label), lang);
    if (role === 'member') {
      assert.doesNotMatch(summary(html), /模擬隊員|admin-fold-meta/);
      assert.match(summary(html), /暱稱甲.*姓名甲/);
    }
  }
  assert.doesNotMatch(summary(render({ role: 'member', position: '隊員' })), /<strong>隊員<\/strong>/);

  assert.match(summary(render({ member: { nickname: '暱稱甲', name: '姓名乙' } })), /公關.*暱稱甲.*姓名乙/);
  for (const member of [{ nickname: '單名', name: '' }, { nickname: '', name: '單名' }, { nickname: '單名', name: '單名' }]) {
    const short = summary(render({ member }));
    assert.equal(short.match(/單名/g)?.length, 1, lang);
    assert.ok(!short.includes(base.username), lang);
  }
  assert.match(summary(render({ position: '', member: { nickname: '暱稱甲', name: '姓名甲' } })), /暱稱甲.*姓名甲/);
  assert.match(render({ member: null }), /data-action="account-member"/);
  assert.ok(summary(render({ member: null })).includes(vm.runInContext("t('auth.not_linked')", context)));
  assert.ok(summary(render({ position: '', member: null })).includes(base.username));
  assert.ok(summary(render({ active: false })).includes(vm.runInContext("t('common.inactive_2')", context)));
  assert.ok(summary(render({ mustChange: true })).includes(vm.runInContext("t('auth.must_change_password')", context)));
  assert.match(summary(render({ member: { nickname: '<暱稱>', name: '姓名&' } })), /&lt;暱稱&gt;.*姓名&amp;/);
  context.fixture = { ...base, member: { nickname: '暱稱甲', name: '另一姓名', serial_no: 1 } };
  for (const keyword of ['另一姓名', '暱稱甲', '#001', base.username]) {
    context.keyword = keyword;
    assert.equal(vm.runInContext('filterAccounts([fixture], keyword).length', context), 1);
  }
}

// 約束：一隊員一帳號、外鍵、角色值、職務複合主鍵。
assert.throws(() => db.prepare("UPDATE accounts SET member_id=? WHERE id='old-super'").run(syntheticId('member', 1)), /UNIQUE/);
assert.throws(() => db.prepare("UPDATE accounts SET member_id='missing' WHERE id='old-super'").run(), /FOREIGN KEY/);
assert.throws(() => db.prepare("UPDATE accounts SET role='root' WHERE id='old-super'").run(), /CHECK/);
assert.throws(() => db.prepare("DELETE FROM dispatch_members WHERE id=?").run(syntheticId('member', 1)), /FOREIGN KEY/);
const role = db.prepare("INSERT INTO account_roles VALUES ('old-super',?)");
role.run('captain'); role.run('treasurer');
assert.throws(() => role.run('captain'), /UNIQUE/);

// 清除只移除合成資料。
db.exec(cleanupSql());
assert.equal(db.prepare("SELECT count(*) n FROM accounts WHERE id GLOB 'ffff2026-*'").get().n, 0);
assert.deepEqual(db.prepare('SELECT id FROM dispatch_members').all().map(row => row.id), ['real']);
assert.equal(db.prepare('SELECT count(*) n FROM account_line_logins').get().n, 1);
assert.equal(db.prepare('SELECT count(*) n FROM race_officers').get().n, 1);
assert.equal((await call('/api/session', { cookie: owner })).status, 200);
console.log('通過：2.0 帳號 migration 完整性、member 權限隔離、約束、合成資料與清除。');
