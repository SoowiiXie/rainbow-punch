// 2.0 第六階段：以公測合成資料做整合驗證（角色、資料隔離、導覽、LINE Bot），並演練重複建立與清除。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { seedSql, cleanupSql, demoStaffSql, demoAccounts, previewSql, disableStaffSql, objectsSql, syntheticId, syntheticNationalId, passwordHashOf } from '../scripts/synthetic/members.mjs';

// 固定時鐘，與合成資料的建立時間一致；否則練習日與活動過期後測試會自己失敗。
const RealDate = Date;
let clock = RealDate.parse('2026-12-22T10:00:00.000Z');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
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
const row = (query, ...args) => db.prepare(query).get(...args);
const preview = () => Object.values(row(previewSql()));
const env = { DB: { prepare: statement, batch }, LINE_CHANNEL_SECRET: 'synthetic', LINE_CHANNEL_ACCESS_TOKEN: 'synthetic', RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
const replies = [];
globalThis.fetch = async (url, init) => {
  const summary = /^https:\/\/api\.line\.me\/v2\/bot\/group\/([^/]+)\/summary$/.exec(String(url)); if (summary) return Response.json({groupId:decodeURIComponent(summary[1]),groupName:'合成群組'}); assert.equal(String(url), 'https://api.line.me/v2/bot/message/reply', '測試期間不得呼叫其他外部服務');
  replies.push(JSON.parse(init.body)); return new Response('{}');
};

// ---- 先有真實資料 ----
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const n of [1, 2]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',1,'',?)").run('real-' + n, '【模擬】真實同名' + n, '模擬真人' + n, n);
db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,'real-owner','','super',1,?,0)").run(uuid(1), passwordHashOf('real-password'));
db.prepare("INSERT INTO account_line_logins(account_id,line_sub,line_name,linked_at) VALUES (?,'U-real','真','t')").run(uuid(1));
db.prepare("INSERT INTO race_events(id,name,created_at,updated_at) VALUES (?,'【模擬】同名真實賽事','t','t')").run(uuid(70));
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'real-1','t','t')").run(uuid(71), uuid(70));
db.prepare("INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES (?,'真實隊費',500,'t','t')").run(uuid(80));
db.prepare("INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at) VALUES (?,'real-1','t','t')").run(uuid(80));
db.prepare("INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,viewer_scope) VALUES (?,'【模擬】同名真實公告','內容','其他','2026-01-01',0,1,'t','real-owner','t','real-owner','public')").run(uuid(90));
// 已知群組預先存在：公測資料的清除不能刪除群組設定；此測試的 LINE 訊息在同一日。
db.prepare("INSERT INTO site_settings(key,value) VALUES (?,?)").run('line.group:G',JSON.stringify({name:'合成群組',state:'joined',firstSeenAt:'2026-12-22T10:00:00.000Z',membershipAt:'2026-12-22T10:00:00.000Z',joinedAt:null,leftAt:null,nameCheckedAt:'2026-12-22T10:00:00.000Z'}));
const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").all().map(({ name }) => name);
const snapshot = () => JSON.stringify(tables.filter(name => !['audit_log', 'sessions', 'login_limits'].includes(name)).map(name => [name, db.prepare('SELECT * FROM ' + name).all().map(item => JSON.stringify(item)).sort()]));
const original = snapshot();

// ---- 建立：數量、分布、可重複 ----
const seed = () => db.exec(seedSql({ password: 'member-password', staffPassword: 'staff-password', now: '2026-12-22T10:00:00.000Z' }));
seed();
const created = preview();
assert.deepEqual(created.slice(0, 10), [100, 80, 3, 6, 4, 5, 3, 83, 85 + 29 + 21 + 82, 80]);
seed();
assert.deepEqual(preview(), created, '重跑不重複新增');
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
const members = db.prepare("SELECT * FROM dispatch_members WHERE id GLOB 'ffff2026-*' ORDER BY serial_no").all();
assert.deepEqual([members[0].serial_no, members.at(-1).serial_no], [3, 102], '接續既有流水號');
assert.equal(new Set(members.map(item => item.nickname)).size, 100);
assert.ok(new Set(members.map(item => item.weight)).size > 20 && new Set(members.map(item => item.preference)).size === 6);
for (const { member_id, national_id } of db.prepare('SELECT member_id,national_id FROM member_profiles WHERE national_id IS NOT NULL').all()) assert.equal(national_id, syntheticNationalId(Number(member_id.slice(-12))), '證號檢查碼不成立');
assert.equal(row("SELECT count(*) n FROM account_line_logins WHERE account_id GLOB 'ffff2026-*' AND line_sub NOT GLOB 'SYNTHETIC-U*'").n, 0, '不會是真實 LINE user ID（U 加 32 位十六進位）');
assert.equal(row("SELECT count(*) n FROM accounts WHERE role='super'").n, 1, '不新增超級管理員');
const avatars = row("SELECT sum(line_picture IS NULL) none,sum(line_picture IS NOT NULL) some FROM account_line_logins WHERE account_id GLOB 'ffff2026-*'");
assert.ok(avatars.none > 0 && avatars.some > 0);
assert.equal(row('SELECT count(*) n FROM push_subscriptions').n, 0);

// ---- 各角色 ----
async function call(cookie, path, { method, body, status } = {}) {
  const headers = new Headers({ Origin: 'https://test.invalid' });
  if (cookie) headers.set('Cookie', cookie);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { headers, method: method ?? (body === undefined ? 'GET' : 'POST'), body: body === undefined ? undefined : JSON.stringify(body) }), env);
  if (status !== undefined) assert.equal(response.status, status, path + ' ' + (await response.clone().text()).slice(0, 160));
  return response;
}
const data = async (...args) => (await call(...args)).json();
const login = async (username, password, status = 200) => (await call(null, '/api/session', { body: { username, password }, status })).headers.get('Set-Cookie')?.split(';')[0];
const as = Object.fromEntries(await Promise.all(['plain', 'dispatch', 'race', 'finance', 'administration', 'member_management', 'multi', 'officer']
  .map(async (name, index) => [name, await login('syn-member-' + String(index + 3).padStart(3, '0'), 'staff-password')])));
as.activity = await login('syn-member-014', 'staff-password');
as.coach = await login('syn-member-013', 'staff-password');
as.one = await login('syn-member-001', 'member-password');
as.two = await login('syn-member-002', 'member-password');
as.paused = await login('syn-member-012', 'member-password');
as.owner = await login('real-owner', 'real-password');
await login('syn-member-011', 'member-password', 401);
await login('syn-member-004', 'member-password', 401);
const races = id => '/api/admin/races/' + syntheticId('race', id) + '/entries';
const matrix = {
  '/api/admin/dispatch/state': ['dispatch', 'multi', 'coach'], '/api/admin/training/seasons': ['dispatch', 'multi', 'coach'], '/api/admin/activities': ['activity', 'race', 'multi', 'officer'], '/api/admin/fees': ['finance', 'multi'], '/api/admin/notices': ['administration'],
  '/api/admin/member-profiles': ['plain', 'dispatch', 'race', 'finance', 'administration', 'member_management', 'multi', 'officer', 'activity', 'coach'], [races(1)]: ['race', 'multi'], [races(2)]: ['race', 'multi', 'officer'],
  '/api/admin/accounts': [], '/api/admin/audit': [], '/api/admin/export': [],
};
for (const [path, allowed] of Object.entries(matrix)) for (const [name, cookie] of Object.entries(as)) {
  assert.equal((await call(cookie, path)).status, allowed.includes(name) || name === 'owner' ? 200 : 403, name + ' ' + path);
}
for (const name of ['one', 'two', 'paused']) for (const path of ['/api/admin/schedule', '/api/admin/river', '/api/admin/races']) await call(as[name], path, { status: 403 });
// 後台可用合成帳號的識別碼操作（路由只接受 UUID 格式）。
await call(as.owner, '/api/admin/accounts/' + syntheticId('account', 3), { method: 'PATCH', body: { position: '【模擬】改職稱' }, status: 200 });

// ---- 自動計費：合成資料與網站計算完全一致，重新套用同一設定不會有任何變動 ----
{
  const { seasons } = await data(as.finance, '/api/admin/fees/seasons');
  const [season] = seasons;
  assert.deepEqual([season.daily_rate, season.season_cap, season.active], [200, 1000, true]);
  const response = await call(as.finance, '/api/admin/fees/seasons/' + season.id, { method: 'PUT', body: { daily_rate: 200, season_cap: 1000, active: true, version: season.version, preview: true } });
  assert.equal((await response.json()).effect.changed, 0);
  assert.equal(row("SELECT count(*) n FROM activity_registrations g JOIN fee_activities f ON f.activity_id=g.activity_id JOIN activities a ON a.id=g.activity_id LEFT JOIN fee_entries e ON e.fee_id=f.fee_id AND e.member_id=g.member_id WHERE COALESCE(e.amount_override,0)<>CASE WHEN g.status='joined' AND a.status<>'cancelled' THEN COALESCE(g.fee_amount,0) ELSE 0 END").n, 0);
  assert.deepEqual([(await data(as.one, '/api/me/home')).fees.total, (await data(as.two, '/api/fees')).items.some(item => item.source)], [0, false], '001 練習費已登記；002 沒有意願也沒有報名');
}

// ---- 本人資料、提醒、繳費與賽事 ----
const reminders = async cookie => (await data(cookie, '/api/me/reminders', { status: 200 })).reminders;
assert.deepEqual((await reminders(as.one)).map(item => item.key), ['races'], '001 已繳費，只缺參賽照片');
const two = await reminders(as.two);
assert.deepEqual(two.map(item => item.key), ['training', 'fees', 'races']);
assert.match(JSON.stringify(two), /年度隊費：NT\$ 1,200/);
assert.doesNotMatch(JSON.stringify(two), /[A-Z][12]\d{8}|停用項目|自願/);
assert.equal((await data(as.two, '/api/me/races')).races.length, 2);
assert.equal((await data(as.two, '/api/fees')).items.length, 2);
assert.equal((await data(as.paused, '/api/fees')).registration_enabled, false, '停用隊員不能登記');
assert.equal((await data(as.paused, '/api/me')).member.active, false);
assert.equal((await data(as.two, '/api/notifications')).items.length, 20);
const officerEntries = await data(as.officer, races(2));
assert.doesNotMatch(JSON.stringify(officerEntries), new RegExp(syntheticNationalId(21)), '名單證號遮罩');
const scopes = async cookie => (await data(cookie, '/api/notices')).notices.filter(item => item.id.startsWith('ffff2026')).map(item => item.viewer_scope).sort().join();
assert.deepEqual([await scopes(null), await scopes(as.one), await scopes(as.plain)], ['public', 'member,public', 'member,public,staff']);
// 船次只給同船隊員：001 在甲船，021 之後在乙船；草稿與匿名都看不到。
assert.equal((await call(null, '/api/me/boats')).status, 401);
const mine = await data(as.one, '/api/me/boats');
assert.deepEqual(mine.boats.map(item => [item.name, item.roles, item.seats.length]), [['模擬甲船', ['L1'], 20]]);
const state = await data(as.dispatch, '/api/admin/dispatch/state');
const boat = state.boats.find(item => item.id === syntheticId('boat', 1));
assert.deepEqual([boat.seats.length, boat.visible, boat.weights.missing], [20, true, 0]);
await call(as.dispatch, '/api/admin/dispatch/publish', { body: { id: syntheticId('boat', 3), version: 1, practiceVersion: 1, visible: false }, status: 200 });

// ---- 認領未註冊主檔 ----
const claim = await data(as.owner, '/api/admin/member-profiles/' + syntheticId('member', 81) + '/claim', { body: {}, status: 201 });
assert.equal((await call(null, new URL(claim.url).pathname)).status < 400, true);

// ---- 導覽 ----
const links = async (cookie, path = '/official') => {
  const html = await (await call(cookie, path)).text();
  const nav = html.match(/<nav aria-label="網站導覽">([\s\S]*?)<\/nav>/)[1];
  const visible = text => text.match(/<a [\s\S]*?<\/a>/g).filter(link => !/^<a [^>]* hidden/.test(link)).map(link => link.match(/href="([^"?]+)/)[1]);
  return { nav: visible(nav).filter(url => url.startsWith('/')), html };
};
const guest = await links(null);
assert.deepEqual(guest.nav.sort(), ['/home', '/official', '/river'], '訪客不列出隊內功能');
// 登入後頁首只留隊員專區與幹部後台，其餘功能收進個人選單。
const memberLinks = ['/home'];
const menu = html => [...html.match(/data-account-menu[\s\S]*?<div class="account-panel">([\s\S]*?)<\/header>/)[1].matchAll(/<a href="(\/[^"?]+)"/g)].map(match => match[1]);
const member = await links(as.one);
assert.deepEqual(member.nav, memberLinks);
for (const name of ['plain', 'finance', 'owner']) assert.deepEqual((await links(as[name])).nav.sort(), ['/central', ...memberLinks], name + ' 保留個人功能並多出後台');
assert.deepEqual((await links(as.paused)).nav, memberLinks);
const memberMenu = menu(member.html);
for (const path of ['/activities', '/attendance', '/breakfast', '/calendar', '/dispatch', '/feedback', '/fees', '/friendly-shops', '/members', '/race-entry', '/river', '/routes', '/synastry', '/training']) assert.ok(memberMenu.includes(path), path + ' 功能入口不得遺失');
assert.ok(!memberMenu.includes('/official'), '公開首頁已刻意移除，阿水 2026/12/26');
assert.match(guest.html, /data-account-menu data-viewer="member" hidden/);
assert.match(member.html, /data-account-menu data-viewer="member">/);
const synastry = (await links(as.one, '/synastry')).html;
assert.match(synastry, /id="synastry-app"/);
assert.match(synastry, /src="\/synastry\.js\?v=[0-9a-f]{12}" defer/);
assert.match((await links(null, '/synastry')).html, /data-login-needed/);
assert.doesNotMatch((await links(null, '/synastry')).html, /id="synastry-app"/);
const shops = (await links(as.one, '/friendly-shops')).html;
assert.match(shops, /data-friendly-shop/);
assert.match(shops, /VoiLa Viet 法菲利 歐越料理/);
assert.match(shops, /彩重隊員可以得到老闆友善的點頭打招呼優惠/);
assert.match(shops, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&amp;query=/);
assert.match(shops, /tel:\+886223020207/);
assert.ok(menu(shops).includes('/friendly-shops'), '個人選單保留友好店家入口');
assert.doesNotMatch(shops, /data-shop-editor|friendly-shops\.js/);
assert.doesNotMatch((await links(as.finance, '/friendly-shops')).html, /data-shop-editor/);
for (const actor of [as.administration, as.owner]) assert.match((await links(actor, '/friendly-shops')).html, /data-shop-editor/);
const shopGuest = (await links(null, '/friendly-shops')).html;
assert.match(shopGuest, /data-login-needed/);
assert.doesNotMatch(shopGuest, /data-friendly-shop|VoiLa Viet 法菲利/);

assert.doesNotMatch((await links(null, '/dispatch')).html, /dispatch=1"(?! data-viewer="staff" hidden)/, '訪客看不到幹部排船管理入口');
for (const [cookie, viewer] of [[as.one, 'member'], [as.plain, 'staff']]) assert.equal((await data(cookie, '/api/notifications/count')).viewer, viewer);
// 未登入直接開啟受保護頁面：頁面不含資料，API 拒絕。
for (const path of ['/home', '/members', '/fees', '/race-entry', '/central']) assert.doesNotMatch((await links(null, path)).html, /模擬阿海|年度隊費|春季邀請賽/, path);
for (const path of ['/api/me', '/api/fees', '/api/me/races', '/api/me/reminders', '/api/notifications', '/api/push', '/api/admin/fees']) await call(null, path, { status: 401 });

// ---- LINE Bot：合成 LINE 身分只在本機模擬，不發送真實訊息 ----
const bot = async (text, source) => {
  const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source, message: { type: 'text', text } }] });
  replies.length = 0;
  await worker.fetch(new Request('https://test.invalid/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': createHmac('sha256', 'synthetic').update(body).digest('base64') } }), env);
  return JSON.stringify(replies);
};
const user = n => ({ type: 'user', userId: 'SYNTHETIC-U' + String(n).padStart(3, '0') });
assert.match(await bot('我的綁定', user(2)), /#004 模擬大海/);
assert.match(await bot('我的綁定', user(11)), /帳號已停用/);
assert.match(await bot('公告', user(3)), /幹部公告/);
assert.doesNotMatch(await bot('公告', { ...user(3), type: 'group', groupId: 'G' }), /幹部公告|隊內公告/);

// ---- 練習意願：四種狀態齊全，本人只看得到自己的 ----
const practiceDays = (await data(as.two, '/api/me/training', { status: 200 })).days;
assert.equal(practiceDays.filter(day => day.practice_date > '2026-12-22').length, 8);
assert.ok(practiceDays.every(day => day.response === null && !Object.hasOwn(day, 'counts')));
assert.ok((await data(as.one, '/api/me/training')).days.every(day => day.response === 'yes'));
const season = await data(as.coach, '/api/admin/training/seasons/' + syntheticId('season', 1), { status: 200 });
for (const { counts } of season.days) assert.ok(Object.values(counts).every(n => n > 0) && Object.values(counts).reduce((a, b) => a + b) === 101, '99 名啟用的合成隊員加 2 名既有隊員');

// ---- 出席：第 9 日已完成、第 10 日待登記；統計、教練身分與本人頁一致 ----
const summary = await data(as.one, '/api/me/training/stats', { status: 200 });
assert.deepEqual([summary.seasons[0].name, summary.days, summary.stats.season_rate.percent], ['【模擬】公測賽季', { held: 1, pending: 1, cancelled: 0 }, 100]);
const finished = db.prepare('SELECT status,count(*) n FROM practice_attendance WHERE practice_day_id=? GROUP BY status ORDER BY status').all(syntheticId('day', 9)).map(item => item.status + item.n);
assert.deepEqual(finished, ['excused1', 'no_show2', 'present20']);
assert.equal(row('SELECT count(*) n FROM practice_attendance WHERE practice_day_id=?', syntheticId('day', 10)).n, 0);
as.crew = await login('syn-member-041', 'member-password');
assert.deepEqual((await data(as.crew, '/api/me/boats')).boats.map(item => [item.name, item.roles]), [['模擬甲船', ['coach']]], '教練身分只看得到自己帶的船');
assert.equal(row("SELECT count(*) n FROM practice_days WHERE auto_notify_from IS NOT NULL").n + row("SELECT count(*) n FROM activities WHERE auto_notify_from IS NOT NULL").n, 0, '合成資料不會觸發自動通知');

// ---- 活動：各狀態齊全，賽事名單與報名一致 ----
const activities = (await data(as.two, '/api/activities', { status: 200 })).activities;
assert.deepEqual(activities.map(item => [item.kind, item.state, item.my_status]).sort(), [['general', 'cancelled', null], ...Array(3).fill(['general', 'open', null]), ['race', 'open', null]], '草稿不出現');
assert.deepEqual(activities.map(item => [item.title.slice(4), item.fee?.mode ?? null, item.fee?.options.length ?? 0]).sort(), [['免費體驗課', 'free', 0], ['兩天一夜隊遊', 'priced', 3], ['已取消活動', null, 0], ['新春聚餐', 'priced', 1], ['自主報名賽事', 'pending', 0]]);
const rosterOf = raceId => db.prepare('SELECT member_id FROM race_entries WHERE race_id=? ORDER BY member_id').all(raceId).map(item => item.member_id);
assert.deepEqual(rosterOf(syntheticId('race', 3)), db.prepare("SELECT member_id FROM activity_registrations WHERE activity_id=? AND status='joined' ORDER BY member_id").all(syntheticId('activity', 2)).map(item => item.member_id));
assert.ok((await data(as.activity, '/api/admin/activities')).activities.every(item => item.kind === 'general'), '活動幹部看不到賽事');

// ---- 使用後的資料也能清除 ----
await call(as.two, '/api/me', { method: 'PATCH', body: { weight: '66', member_version: 1, profile_version: 1 }, status: 200 });
seed();
assert.equal(row('SELECT weight FROM dispatch_members WHERE id=?', syntheticId('member', 2)).weight, 66, '重跑不覆蓋測試中的修改');
const m = n => syntheticId('member', n);
db.prepare("INSERT INTO member_race_attachments(id,member_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('photo',?,'race-attachments/synthetic','x.png','image/png',1,'x','t','t')").run(m(2));
db.prepare("UPDATE fee_entries SET proof_key='fee-proofs/synthetic' WHERE member_id=? AND fee_id=?").run(m(2), syntheticId('fee', 1));
db.prepare("INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at) VALUES (?,?,'t','t')").run(uuid(80), m(5));
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,?,'t','t')").run(uuid(72), uuid(70), m(5));
db.prepare("INSERT INTO push_subscriptions(account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES (?,'https://fcm.googleapis.com/x',?,?,0,'x','t','t')").run(syntheticId('account', 1), 'p'.repeat(87), 'a'.repeat(22));
db.prepare("UPDATE activities SET cover_key='activity-covers/synthetic',cover_type='image/png',cover_size=1 WHERE id=?").run(syntheticId('activity', 1));
assert.deepEqual(db.prepare(objectsSql).all().map(item => Object.values(item)[0]).sort(), ['activity-covers/synthetic', 'fee-proofs/synthetic', 'race-attachments/synthetic'], '先列出要刪的 R2 檔案');
// ---- 展示帳號：四種權限、本人資料、可重複執行，並納入停用與清除 ----
const demo = { usernames: ['show-one', 'show-two', 'show-three', 'show-four'], passwords: ['show-password-1', 'show-password-2', 'show-password-3', 'show-password-4'] };
{
  const real = () => JSON.stringify([db.prepare("SELECT * FROM accounts WHERE id NOT GLOB 'ffff2026-*'").all(), db.prepare("SELECT * FROM account_line_logins").all(), db.prepare('SELECT count(*) n FROM notifications').get()]);
  const untouched = real();
  assert.throws(() => demoStaffSql({}), /SYNTHETIC_DEMO_USERS/);
  assert.throws(() => demoStaffSql({ ...demo, passwords: ['short', 'short', 'short', 'short'] }), /SYNTHETIC_DEMO_PASSWORDS/);
  db.exec(demoStaffSql({ ...demo, usernames: ['real-owner', ...demo.usernames.slice(1)] }));
  assert.equal(row('SELECT role FROM accounts WHERE id=?', syntheticId('account', demoAccounts[0][0])).role, 'member', '名稱已被真實帳號使用時不變更');
  const total = row('SELECT count(*) n FROM accounts').n;
  db.exec(demoStaffSql(demo)); db.exec(demoStaffSql(demo));
  assert.deepEqual([row('SELECT count(*) n FROM accounts').n, real()], [total, untouched], '沿用既有合成帳號，不新增、不動真實帳號與 LINE、不發通知');
  const [captain, training, finance, activity] = await Promise.all(demo.usernames.map((name, index) => login(name, demo.passwords[index])));
  const access = { '/api/admin/accounts': [1, 0, 0, 0], '/api/admin/export': [1, 0, 0, 0], '/api/admin/audit': [1, 0, 0, 0], '/api/admin/schedule': [1, 0, 0, 0], '/api/admin/fees': [1, 0, 1, 0], '/api/admin/fees/seasons': [1, 0, 1, 0],
    '/api/admin/training/seasons': [1, 1, 0, 0], '/api/admin/training/stats': [1, 1, 0, 0], '/api/admin/dispatch/state': [1, 1, 0, 0], [races(1)]: [1, 1, 0, 0], ['/api/admin/member-profiles/' + syntheticId('member', 1)]: [1, 1, 1, 1],
    '/api/admin/activities': [1, 1, 0, 1], '/api/admin/notices': [1, 0, 0, 1], '/api/admin/river': [1, 0, 0, 1], '/api/admin/member-profiles': [1, 1, 1, 1] };
  for (const [path, allowed] of Object.entries(access)) for (const [index, cookie] of [captain, training, finance, activity].entries()) assert.equal((await call(cookie, path)).status, allowed[index] ? 200 : 403, demo.usernames[index] + ' ' + path);
  for (const [index, cookie] of [captain, training, finance, activity].entries()) {
    const { account } = await data(cookie, '/api/session');
    assert.deepEqual([account.mustChange, account.memberId, account.position.startsWith('【模擬】展示：')], [false, syntheticId('member', demoAccounts[index][0]), true]);
    const own = await data(cookie, '/api/me/home', { status: 200 });
    assert.ok(own.member.nickname.startsWith('模擬') && own.next_practice.state === 'published' && own.fees.total > 0, '首頁有船次與待繳金額');
    assert.ok((await data(cookie, '/api/me/calendar?from=2026-12-22&to=2027-01-31', { status: 200 })).entries.length > 0);
    assert.equal((await data(cookie, '/api/line-login')).linked.name.startsWith('模擬 LINE'), true);
    // 沒有隊員管理權限者不能匯入或停用（新增全體幹部都可以，見 permissions.mjs）；改寫入內容前就拒絕。
    for (const [path, body] of [['members/import', { items: [{ nickname: '展示匯入' }] }], ['member', { id: syntheticId('member', 5), version: 1, active: false }]]) {
      if (index) await call(cookie, '/api/admin/dispatch/' + path, { body, status: 403 });
    }
  }
}
// ---- 急用停用合成幹部：立即登出、不能再登入，隊員與真實帳號不受影響 ----
db.exec(disableStaffSql());
for (const name of ['plain', 'finance', 'coach', 'activity', 'officer']) await call(as[name], '/api/admin/fees', { status: 401 });
await login('syn-member-006', 'staff-password', 401);
for (const [index, name] of demo.usernames.entries()) await login(name, demo.passwords[index], 401);
await call(as.one, '/api/me', { status: 200 }); await call(as.owner, '/api/admin/accounts', { status: 200 });
seed();
assert.equal(row("SELECT count(*) n FROM accounts WHERE id GLOB 'ffff2026-*' AND role<>'member' AND active=1").n, 0, '重跑不會重新啟用');

// 真實帳號認領了合成隊員：保留並列出。真實隊員在合成賽事、活動與練習日的紀錄跟著項目清除，不留下名單、規則與應收。
db.prepare("UPDATE accounts SET member_id=? WHERE id=?").run(m(90), uuid(1));
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'real-2','t','t')").run(uuid(73), syntheticId('race', 1));
db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,responded_at,updated_at) VALUES (?,'real-1','yes','t','t')").run(syntheticId('day', 1));
for (const [day, member] of [[1, syntheticId('member', 1)], [2, 'real-1'], [2, syntheticId('member', 2)]]) db.prepare("INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,source,created_at,updated_at) VALUES (?,?,1,'present','roster','t','t')").run(syntheticId('day', day), member);
db.prepare("INSERT INTO activity_registrations(activity_id,member_id,status,responded_at,updated_at) VALUES (?,'real-1','joined','t','t')").run(syntheticId('activity', 1));
db.exec(cleanupSql());
assert.deepEqual([row('SELECT count(*) n FROM practice_days').n, row('SELECT count(*) n FROM practice_intentions').n, row('SELECT count(*) n FROM seasons').n, db.prepare('SELECT member_id FROM practice_attendance').all().map(item => item.member_id).join()], [0, 0, 0, ''], '合成賽季與練習日全部清除');
let left = preview();
assert.deepEqual([left[0], left[1], left[2]], [1, 0, 0], '只留下被真實帳號認領的一名隊員');
assert.deepEqual(left.slice(15, 17), [1, 0]);
assert.deepEqual([row('SELECT count(*) n FROM race_entries WHERE id=?', uuid(73)).n, row('SELECT count(*) n FROM race_entries WHERE id=?', uuid(71)).n], [0, 1], '真實賽事的名單不動');
assert.ok(row("SELECT 1 FROM account_line_logins WHERE line_sub='U-real'"));
// 人工處理後再次清除，回到原狀。
db.prepare('UPDATE accounts SET member_id=NULL WHERE id=?').run(uuid(1));
assert.deepEqual([row('SELECT count(*) n FROM activities').n, row('SELECT count(*) n FROM activity_registrations').n, row('SELECT count(*) n FROM activity_categories').n], [0, 0, 0]);
db.exec(cleanupSql());
assert.ok(preview().every(value => value === 0));
assert.equal(snapshot(), original, '真實帳號、LINE、隊員、賽事、繳費與同名公告完全不變');
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
await call(as.owner, '/api/admin/accounts', { status: 200 });
db.exec(cleanupSql());
console.log('通過：公測合成資料的建立、重跑、角色矩陣、資料隔離、導覽、LINE Bot 與安全清除。');
