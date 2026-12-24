// 2.0 第七階段 7-9：跨模組整合。同一批合成隊員依序走過賽季、意願、排船、公布、點名、結案、統計、活動與賽事，
// 比對網站各頁、行事曆、LINE Bot 與通知是否一致，最後驗證停用、權限變更與改綁。各模組細節由各自的測試負責。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { completeRaceData } from './race-ready.mjs';

const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-04T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => { db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
let published = [];
const REALTIME = { idFromName: name => name, get: id => ({ fetch: async () => { published.push(id); return new Response(null, { status: 204 }); } }) };
const env = { DB: { prepare: statement, batch }, REALTIME, LINE_CHANNEL_SECRET: 'synthetic', LINE_CHANNEL_ACCESS_TOKEN: 'synthetic', RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
let replies = [];
globalThis.fetch = async (url, init) => { assert.equal(String(url), 'https://api.line.me/v2/bot/message/reply', '只使用 Reply API'); replies.push(...JSON.parse(init.body).messages); return new Response('{}'); };

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const names = { m1: '阿水', m2: '小海', m3: '大浪', m4: '阿教', m5: '岸上' };
Object.entries(names).forEach(([id, nickname], index) => db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,?,'L',1,'',?)").run(id, '合成真名' + (index + 1), nickname, 60 + index, index + 1));
for (const id of Object.keys(names)) db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,emergency_contact_name,emergency_contact_phone,created_at,updated_at) VALUES (?,'0900111222','1990-01-01','聯絡人','0900333444','t','t')").run(id);
const people = { one: ['member', 'm1'], two: ['member', 'm2'], three: ['member', 'm3'], coach: ['admin', 'm4', 'training', 'dispatch'], shore: ['member', 'm5'], race: ['admin', null, 'race', 'activity'], owner: ['super', null] };
const hash = passwordHashOf('synthetic-pass');
const accountId = name => uuid(Object.keys(people).indexOf(name) + 1);
for (const [name, [role, member, ...codes]] of Object.entries(people)) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(accountId(name), 'user-' + name, role, hash, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(accountId(name), 'U-' + name);
  for (const code of codes) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(accountId(name), code);
}
const cookies = {};
async function call(actor, path, status = 200, body, method = body === undefined ? 'GET' : 'POST') {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 400)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies['#'] = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
const login = async name => { await call(null, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies['#']; };
for (const name of Object.keys(people)) await login(name);
db.exec('UPDATE sessions SET expires_at=9999999999999');
async function say(text, name, groupId) {
  const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source: groupId ? { type: 'group', groupId, userId: 'U-' + name } : { type: 'user', userId: 'U-' + name }, message: { type: 'text', text } }] });
  replies = [];
  await worker.fetch(new Request('https://test.invalid/line/webhook', { method: 'POST', body, headers: { 'x-line-signature': createHmac('sha256', 'synthetic').update(body).digest('base64') } }), env);
  return JSON.stringify(replies);
}
const received = (name, type) => db.prepare('SELECT count(*) n FROM notifications WHERE account_id=? AND type=?').get(accountId(name), type).n;
const cron = async () => { published = []; const jobs = []; await worker.scheduled({}, env, { waitUntil: job => jobs.push(job) }); await Promise.all(jobs); };
const home = name => call(name, '/api/me/home');
const calendar = async (name, from = '2027-01-01', to = '2027-03-31') => (await call(name, `/api/me/calendar?from=${from}&to=${to}`)).entries;

// ---- 賽季 → 意願 ----
const seasons = '/api/admin/training/seasons';
let season = await call('coach', seasons, 201, { name: '冬季', start_date: '2027-01-01', end_date: '2027-01-31', deadline_rule: { mode: 'weekly', weekday: 3, time: '23:59' } });
season = await call('coach', seasons + '/' + season.season.id + '/days', 200, { version: season.season.version, dates: ['2027-01-09', '2027-01-10', '2027-01-16'], venue: '百齡碼頭' });
season = await call('coach', seasons + '/' + season.season.id + '/status', 200, { status: 'active', version: season.season.version });
assert.deepEqual(['one', 'race'].map(name => received(name, 'practice.signup_opened')), [1, 0], '沒有隊員主檔的幹部不收練習通知');
const day = date => season.days.find(item => item.practice_date === date);
const answer = (name, date, response, version = 0) => call(name, '/api/me/training/intentions', 200, { items: [{ day_id: day(date).id, response, version, note: '' }] }, 'PUT').catch(error => { throw new Error(name + error.message); });
await answer('one', '2027-01-09', 'yes'); await answer('two', '2027-01-09', 'yes'); await answer('shore', '2027-01-09', 'no');
assert.deepEqual([(await home('one')).next_practice.state, (await calendar('one')).find(item => item.date === '2027-01-09').timePending], ['pending', true]);
assert.match(await say('我的練習', 'one'), /1\/9（六）[\s\S]*參加/);

// ---- 排船 → 整船公布 → 只有同船看得到，各入口時間一致 ----
const dispatch = '/api/admin/dispatch/';
const seat = (side, id) => ({ side, row: 1, name: names[id], memberId: id, weight: 60, preference: side });
const saveBoat = (name, seats, extra = {}) => call('coach', dispatch + 'boat', 200, { name, rows: 5, practice: { date: '2027-01-09', venue: '百齡碼頭', starts: '09:00', ends: '10:30' }, seats, ...extra });
await saveBoat('甲船', [seat('L', 'm1'), seat('R', 'm2')], { coach: '阿教', coachId: 'm4' });
await saveBoat('乙船', [seat('L', 'm3')]);
const publish = async visible => { const { boats, practices } = await call('coach', dispatch + 'state'); return call('coach', dispatch + 'publish', 200, { items: boats.map(boat => ({ id: boat.id, version: boat.version, practiceVersion: practices.find(p => p.id === boat.practiceId).version })), ...(visible === undefined ? {} : { visible }) }); };
assert.equal((await home('one')).next_practice.state, 'pending', '草稿不影響首頁');
await publish();
for (const [name, boat, role] of [['one', '甲船', 'L1'], ['coach', '甲船', 'coach'], ['three', '乙船', 'L1']]) {
  assert.deepEqual((await call(name, '/api/me/boats')).boats.map(item => [item.name, item.starts, item.roles]), [[boat, '09:00', [role]]]);
  const { next_practice: next } = await home(name);
  assert.deepEqual([next.state, next.starts, next.boat], ['published', '09:00', boat]);
  assert.deepEqual((await calendar(name)).filter(item => item.source === 'boat').map(item => [item.date, item.startsAt, item.location]), [['2027-01-09', '09:00', '百齡碼頭']]);
  const text = await say('我的排船', name) + await say('我的行事曆', name) + await say('我的練習', name);
  assert.match(text, new RegExp(boat)); assert.doesNotMatch(text, boat === '甲船' ? /乙船|大浪/ : /甲船|阿水|小海/);
  assert.equal(received(name, 'dispatch.published'), 1);
}
assert.deepEqual([(await call('shore', '/api/me/boats')).boats, received('shore', 'dispatch.published')], [[], 0]);
// 公布後改意願不影響已公布的船。
await answer('two', '2027-01-09', 'no', 1);
assert.equal((await call('two', '/api/me/boats')).boats.length, 1);

// ---- LINE 群組點名 → 網站結案 → 更正 → 本人統計 ----
const group = 'C' + 'f'.repeat(32);
await say('啟用點名', 'owner', group);
at('2027-01-09T09:30');
assert.match(await say('小海未到', 'coach', group), /已登記/);
const attendance = '/api/admin/training/days/' + day('2027-01-09').id + '/attendance';
let sheet = await call('coach', attendance);
assert.deepEqual(sheet.entries.map(item => [names[item.member_id], item.status]).sort(), [['大浪', 'pending'], ['小海', 'no_show'], ['阿水', 'pending'], ['阿教', 'pending']].sort(), 'LINE 與網站看到同一份名單，教練也在應到之列');
await call('coach', attendance + '/finalize', 200, { version: sheet.day.version, roster_key: sheet.roster_key });
assert.match(await say('小海到了', 'coach', group), /已更正/);
const stats = async name => (await call(name, '/api/me/training/stats')).stats;
for (const name of ['one', 'two', 'three', 'coach']) {
  assert.deepEqual([(await stats(name)).present, (await stats(name)).season_rate.percent], [1, 100], name);
  assert.match(await say('我的出席', name), /只看已完成的練習　100%（1／1 日）/);
}
assert.deepEqual([(await stats('shore')).present, (await stats('shore')).season_rate.percent, (await stats('shore')).expected_rate.percent], [0, 0, null]);
assert.equal(db.prepare("SELECT count(*) n FROM audit_log WHERE action='training.attendance_corrected' AND target='2027-01-09'").get().n, 1);
// 已有正式紀錄後改船，歷史出席不變。
const before = JSON.stringify(db.prepare('SELECT * FROM practice_attendance ORDER BY member_id').all());
await publish(false);
assert.equal(JSON.stringify(db.prepare('SELECT * FROM practice_attendance ORDER BY member_id').all()), before);

// ---- 活動與賽事：報名、名單、行事曆、提醒與 LINE 一致 ----
completeRaceData(db);
at('2027-01-11T10:00');
const activities = '/api/admin/activities';
async function event(kind, title, date) {
  const { activity } = await call('race', activities, 201, { kind, title, venue: '集合地點', start_date: date, registration_closes_at: '2027-02-01T12:00' });
  return (await call('race', activities + '/' + activity.id + '/status', 200, { status: 'published', version: activity.version })).activity;
}
const party = await event('general', '春酒', '2027-02-06');
const cup = await event('race', '合成盃', '2027-02-20');
assert.equal((await home('one')).pending_races, 1);
const register = (name, id, status, version) => call(name, '/api/me/activities/' + id + '/registration', 200, { status, version }, 'PUT');
await register('one', cup.id, 'joined', 0); await register('one', party.id, 'joined', 0); await register('two', cup.id, 'declined', 0);
const roster = () => db.prepare('SELECT member_id FROM race_entries e JOIN race_events r ON r.id=e.race_id WHERE r.activity_id=? ORDER BY 1').all(cup.id).map(item => item.member_id);
assert.deepEqual(roster(), ['m1']);
assert.deepEqual([(await home('one')).pending_races, (await home('two')).pending_races, (await home('three')).pending_races], [0, 0, 1]);
db.exec("UPDATE member_profiles SET contact=NULL WHERE member_id='m1'"); // 舊名單可能有缺件，仍要提醒
assert.ok((await home('one')).reminders.some(item => item.key === 'races' && /合成盃/.test(JSON.stringify(item))), '缺件提醒');
assert.deepEqual((await calendar('one')).filter(item => ['activity', 'race'].includes(item.source)).map(item => item.title), ['春酒', '合成盃']);
assert.equal((await calendar('two')).filter(item => ['activity', 'race'].includes(item.source)).length, 0, '未報名者的行事曆不顯示');
assert.match(await say('我的活動', 'one'), /已報名 2 項/); assert.match(await say('我的賽事', 'one'), /合成盃/);
await register('one', cup.id, 'declined', 1);
assert.deepEqual([roster(), (await calendar('one')).some(item => item.title === '合成盃'), (await home('one')).reminders.some(item => item.key === 'races')], [[], false, false]);
assert.deepEqual(db.prepare('SELECT previous_status,next_status FROM activity_registration_changes WHERE activity_id=? AND member_id=? ORDER BY id').all(cup.id, 'm1').map(item => ({ ...item })), [{ previous_status: null, next_status: 'joined' }, { previous_status: 'joined', next_status: 'declined' }]);
await call('race', attendance, 403); await call('coach', activities, 403);

// ---- 自動通知：正式啟用後只提醒仍需處理的人 ----
await answer('one', '2027-01-16', 'yes');
await call('owner', '/api/admin/schedule', 200, { mode: 'on', version: 0 }, 'PUT');
at('2027-01-12T23:59'); await cron();
assert.deepEqual(['one', 'two', 'three', 'coach', 'shore', 'race', 'owner'].map(name => received(name, 'practice.closing')), [0, 1, 1, 1, 1, 0, 0]);
await cron(); assert.equal(published.length, 0, '重跑不重發');

// ---- 停用、權限變更、改綁：所有入口同時生效 ----
db.exec("DELETE FROM notifications");
const patch = async (name, fields) => { const { accounts } = await call('owner', '/api/admin/accounts'); const target = accounts.find(item => item.id === accountId(name)); return call('owner', '/api/admin/accounts/' + target.id, 200, { version: target.version, ...fields }, 'PATCH'); };
await patch('coach', { permissions: ['dispatch'] });
await call('coach', attendance, 401);
await login('coach');
await call('coach', attendance, 403); await call('coach', dispatch + 'state', 200);
at('2027-01-16T09:00');
assert.match(await say('阿水未到', 'coach', group), /訓練管理/, 'LINE 點名同時失去權限');
await patch('three', { active: false });
for (const path of ['/api/me', '/api/me/home', '/api/me/boats', '/api/me/calendar', '/api/notifications', '/api/fees']) await call('three', path, 401);
for (const text of ['我的練習', '我的排船', '我的出席', '我的繳費']) assert.match(await say(text, 'three'), /帳號已停用/);
db.prepare("UPDATE dispatch_members SET active=0,version=version+1 WHERE id='m5'").run();
assert.equal((await call('shore', '/api/me')).member.active, false, '停用隊員仍可登入查看');
await call('shore', '/api/me/activities/' + party.id + '/registration', 403, { status: 'joined', version: 0 }, 'PUT');
at('2027-01-31T12:00'); await cron();
assert.deepEqual(['one', 'two', 'three', 'shore'].map(name => received(name, 'activity.closing')), [0, 1, 0, 0], '已回覆者、停用帳號與停用隊員都不通知');
db.exec("UPDATE account_line_logins SET line_sub='U-new' WHERE account_id='" + accountId('one') + "'");
assert.match(await say('我的資料', 'one'), /還不認得你/); assert.match(await say('我的資料', 'new'), /阿水/);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
console.log('通過：賽季至統計、活動與賽事的跨模組一致性，網站／行事曆／LINE／通知同步，以及停用、權限變更與改綁後的行為。');
