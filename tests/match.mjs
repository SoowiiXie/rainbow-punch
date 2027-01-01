// 配對：開放範圍、資格、標籤過濾、同時互滑、不洩漏、解除、隱藏、重滑、退出、照片與停用。全部為合成資料。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import vm from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-01-04T10:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const bundle = readFileSync(new URL('dist/server/index.js', root), 'utf8');
const load = async source => (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))).default;
const currentWorker = await load(bundle);
// 告知說明了這個功能的版本，才能開放給全部隊員；兩種情況都測。
const privacy = bundle.match(/const privacyVersion = '([^']+)'/)[1];
const listedVersions = bundle.match(/const matchPrivacyVersions = \[.*\];/)[0];
assert.ok(listedVersions.includes("'" + privacy + "'"), '目前的告知版本要列入，否則會自動退回指定帳號');
const readyWorker = currentWorker;
const unlistedWorker = await load(bundle.replace(listedVersions, 'const matchPrivacyVersions = [];')); // 告知換了新版本、還沒列入
let worker = unlistedWorker;
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const row = (query, ...args) => { const found = db.prepare(query).get(...args); return found && { ...found }; };
const all = (query, ...args) => db.prepare(query).all(...args).map(item => ({ ...item }));
const count = table => row('SELECT count(*) AS n FROM ' + table).n;
let beforeBatch = null; // 在下一個交易前插入「別人剛好做了什麼」
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(item => ({ ...item })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = async statements => {
  if (beforeBatch) { const action = beforeBatch; beforeBatch = null; await action(); }
  db.exec('BEGIN');
  try { const result = statements.map(item => item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; }
};
const files = new Map();
let storageDown = false;
const ATTACHMENTS = { put: async (key, value) => { files.set(key, Buffer.from(value)); }, get: async key => files.has(key) ? { body: files.get(key) } : null,
  delete: async keys => { if (storageDown) throw new Error('synthetic outage'); for (const key of [keys].flat()) files.delete(key); } };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, RP_MCP_OWNER_EMAIL: 'owner@test.invalid', RP_PRIVACY_NOTICE: privacy, RP_REGISTRATION: 'open' };
const fetched = [];
let lineImage = () => new Response('line-image', { headers: { 'Content-Type': 'image/jpeg' } });
globalThis.fetch = async url => { fetched.push(String(url)); return lineImage(); };
const logs = [];
console.error = (...args) => logs.push(args.join(' '));

// 代號 → [標籤（左右偏好）, 生日, 角色]
const people = { boss: ['L', '1990-01-01', 'super'], left: ['L', '1990-01-01'], leftish: ['L>R', '1990-01-01'], both: ['both', '1990-01-01'], rightish: ['R>L', '1990-01-01'], right: ['R', '1990-01-01'], blank: ['', '1990-01-01'],
  young: ['R', '2009-01-05'], eighteen: ['R', '2009-01-04'], unborn: ['R', null], captain: ['R', '1990-01-01', 'super'], staff: ['R', '1990-01-01', 'admin'], outsider: ['R', '1990-01-01'] };
const names = Object.keys(people);
const id = name => uuid(names.indexOf(name) + 1);
const hash = passwordHashOf('synthetic-pass');
names.forEach((name, index) => {
  const [preference, birthday, role = 'member'] = people[name];
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,line_contact_id,instagram_account,serial_no) VALUES (?,?,?,?,?,1,'',?,?,?)").run('member-' + name, '真名' + name, '暱稱' + name, 60 + index, preference, 'line-' + name, 'ig-' + name, 900 + index);
  db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,created_at,updated_at) VALUES (?,'',?,'t','t')").run('member-' + name, birthday);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(id(name), 'user-' + name, role, hash, 'member-' + name);
});
// 模擬隊員：一個完整、一個沒填生日。
for (const [n, birthday] of [[1, '1990-01-01'], [2, null]]) {
  const member = 'ffff2026-0001-4000-8000-00000000000' + n;
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,70,'R>L',1,'',?)").run(member, '模擬真名' + n, '模擬' + n, 800 + n);
  db.prepare("INSERT INTO member_profiles(member_id,contact,birthday,created_at,updated_at) VALUES (?,'',?,'t','t')").run(member, birthday);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'','member',1,?,0,?)").run(uuid(80 + n), 'user-sim' + n, hash, member);
}
db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,'user-nobody','','member',1,?,0)").run(uuid(99), hash);

const cookies = {};
async function raw(actor, path, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin', Origin: 'https://test.invalid' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  const form = body instanceof FormData;
  if (body !== undefined && !form) headers.set('Content-Type', 'application/json');
  return worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : form ? body : JSON.stringify(body) }), env);
}
async function call(actor, path, status = 200, body, method = body === undefined ? 'GET' : 'POST') {
  const response = await raw(actor, path, method, body);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 400)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies[actor] = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
for (const name of [...names, 'nobody']) await call(name, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' });
db.exec('UPDATE sessions SET expires_at=9999999999999');
const mode = value => db.prepare('UPDATE match_settings SET mode=?').run(value);
const open = (...list) => { db.exec('DELETE FROM match_access'); for (const name of list) db.prepare('INSERT INTO match_access VALUES (?)').run(id(name)); };
const missing = { error: '找不到這個功能。', code: 'common.feature_wasnt_found' };

// ---- 開放範圍：沒開放時與不存在的網址完全相同 ----
const generic = (await call('captain', '/api/no-such-feature', 404));
assert.equal(generic.code, 'common.feature_wasnt_found');
const uuidRef = '7'.repeat(32);
const endpoints = [['GET', ''], ['PUT', '/profile', { consent: true }], ['DELETE', '/profile'], ['GET', '/photo/' + uuidRef], ['POST', '/photo', new FormData()], ['GET', '/cards'], ['POST', '/swipes', { ref: uuidRef, like: true }], ['GET', '/matches'],
  ['DELETE', '/matches/' + uuidRef], ['POST', '/hide', { ref: uuidRef }], ['POST', '/reset'], ['POST', '/undo'], ['PUT', '/card', { visible: false }], ['GET', '/settings'], ['PUT', '/settings', { mode: 'all' }], ['GET', '/nothing'], ['PATCH', '']];
const closed = async (who, note) => {
  for (const [method, path, body] of endpoints) assert.deepEqual(await call(who, '/api/match' + path, 404, body, method), generic, note + ' ' + who + ' ' + method + path);
  for (const path of ['/match', '/match.js', '/match.css']) assert.ok((await call(who, path, 404)).replaceAll(path.slice(1), 'nope') === await call(who, '/nope', 404), note + ' ' + who + ' ' + path);
  assert.equal(Object.hasOwn(await call(who, '/api/notifications/count'), 'match'), false, note + ' ' + who);
};
const statusKeys = ['signed_in', 'viewer', 'name', 'unread', 'realtime', 'session'];
const pages = {};
for (const who of ['left', 'captain']) pages[who] = await Promise.all(['/home', '/official', '/members', '/api/session', '/api/me/home'].map(path => call(who, path)));
assert.deepEqual(row('SELECT * FROM match_settings'), { id: 1, mode: 'off', show_weight: 1 }, '預設關閉，體重預設顯示');
open('boss');
for (const who of ['boss', 'left', 'captain', 'staff', 'nobody']) await closed(who, '關閉');
mode('listed');
for (const who of ['left', 'captain', 'staff', 'nobody']) await closed(who, '指定帳號'); // captain 也是超管，沒有例外
assert.equal((await call(null, '/api/match', 401)).code, 'common.log_in_first', '未登入與其他 API 相同');
assert.deepEqual(await call(null, '/api/notifications/count'), { signed_in: false });
await call(null, '/match', 404);
for (const who of ['left', 'captain']) {
  assert.deepEqual(Object.keys(await call(who, '/api/notifications/count')), statusKeys, '登入狀態 API 沒有多任何欄位');
  assert.deepEqual(await Promise.all(['/home', '/official', '/members', '/api/session', '/api/me/home'].map(path => call(who, path))), pages[who], '選單、頁面與登入資料完全沒變');
}
assert.deepEqual(await call('boss', '/api/notifications/count').then(({ match, ...rest }) => [match, Object.keys(rest)]), [true, statusKeys]);
assert.match(await call('boss', '/match'), /src="\/match\.js"[\s\S]*<h1>Ginder<\/h1>/);
assert.match(await call('boss', '/match.js'), /i18nLoad\([\s\S]*match-app/);
await call('boss', '/match.css');
assert.doesNotMatch(await call('boss', '/match'), /page-transition\.css/);
assert.equal((await raw('boss', '/match.js?v=old')).headers.get('Cache-Control'), 'no-store');
assert.match((await call('boss', '/api/synastry')).notice, /Ginder/);
assert.equal((await call('left', '/api/synastry')).notice, undefined);
await call(null, '/api/synastry', 401);
assert.doesNotMatch(await call('left', '/synastry.js'), /Ginder|配對/);

// 所有人都能下載的檔案不得出現功能名稱、網址或文字代號。
for (const path of ['/i18n/zh-TW/front.js', '/i18n/en/front.js', '/i18n/zh-TW/admin.js', '/navigation.js', '/notifications.js', '/members.js', '/home.js', '/admin.js', '/site.css', '/sw.js', '/official', '/home'])
  assert.doesNotMatch(await call('left', path), /Ginder|左右為男|Left or Right|\/match\b|match\.(?:title|coming)|match-page|配對/, path);

// ---- 指定帳號：只發模擬隊員與指定帳號 ----
const cards = async who => (await call(who, '/api/match/cards')).cards;
const seen = async who => (await cards(who)).map(card => card.nickname.replace('暱稱', '')).sort();
const refOf = name => row('SELECT ref FROM match_people WHERE account_id=?', id(name))?.ref;
const join = (who, body = {}) => call(who, '/api/match/profile', 200, { consent: true, ...body }, 'PUT');
const show = (who, visible) => call(who, '/api/match/card', 200, { visible }, 'PUT');
const first = await call('boss', '/api/match');
assert.deepEqual(first, { demo: true, joined: false, eligible: true, reason: null, visible: true, nickname: '暱稱boss', weight: 60, show_weight: true, side: 'L', suggested_label: 'L', available: { line_photo: false, line: true, instagram: true }, profile: null });
assert.equal(count('match_profiles') + count('match_people'), 0, '查看不會加入，也不寫入');
for (const path of ['/cards', '/matches']) await call('boss', '/api/match' + path, 409);
await call('boss', '/api/match/swipes', 409, { ref: uuidRef, like: true });
for (const body of [{}, { consent: false }, { consent: 'yes' }, { consent: true, label: 'X' }, { consent: true, share_line: 1 }, { consent: true, photo: 'race' }]) await call('boss', '/api/match/profile', 400, body, 'PUT');
for (const photo of ['line', 'upload']) await call('boss', '/api/match/profile', 409, { consent: true, photo }, 'PUT');
assert.equal(count('match_profiles'), 0);
const simulated = () => JSON.stringify([all("SELECT * FROM dispatch_members WHERE id GLOB 'ffff2026-*'"), all("SELECT * FROM member_profiles WHERE member_id GLOB 'ffff2026-*'"), all('SELECT * FROM accounts WHERE id IN (?,?)', uuid(81), uuid(82)), count('notifications')]);
const untouched = simulated();
await join('boss');
const [sim, ...none] = await cards('boss');
assert.deepEqual([sim, none], [{ ref: sim.ref, nickname: '模擬1', weight: 70, side: 'R>L' }, []], '不發其他真實隊員；沒填生日的不出現；基本卡沒有照片與標籤');
assert.match(sim.ref, /^[a-f0-9]{32}$/);
assert.equal(count('match_people'), 2, '不替其他真實隊員建立卡片');
open('boss', 'right');
assert.deepEqual(await seen('boss'), ['right', '模擬1']);
open('boss');
assert.deepEqual(await call('boss', '/api/match/swipes', 200, { ref: sim.ref, like: true }), { matched: false, match: null });
assert.equal(simulated(), untouched, '不改模擬隊員資料，也不寫入通知');
// 就算模擬隊員那邊也有興趣，只通知真人。
db.prepare("INSERT INTO match_profiles(account_id,photo,share_line,share_instagram,consented_at,updated_at) VALUES (?,'none',0,0,'t','t')").run(uuid(81));
db.prepare('INSERT INTO match_swipes VALUES (?,?,1,?)').run(uuid(81), id('boss'), 't');
assert.equal((await call('boss', '/api/match/swipes', 200, { ref: sim.ref, like: true })).matched, true);
assert.deepEqual(all("SELECT account_id FROM notifications WHERE type='message.new'").map(item => item.account_id), [id('boss')]);

// ---- 全站設定：體重、開放給全部隊員的條件 ----
const settings = (body, status = 200) => call('boss', '/api/match/settings', status, body, body && 'PUT');
assert.deepEqual(await settings(), { mode: 'listed', show_weight: true, blockers: ['privacy_notice', 'registration_open'] });
const refused = async (code, blockers) => {
  const result = await settings({ mode: 'all' }, 409);
  assert.deepEqual([result.code, result.blockers, row('SELECT mode FROM match_settings').mode], [code, blockers, 'listed']);
  assert.match(result.error, /還不能開放給全部隊員/);
};
await refused('match.all_needs_both', ['privacy_notice', 'registration_open']);
env.RP_REGISTRATION = 'invite';
await refused('match.all_needs_notice', ['privacy_notice']);
mode('all');
await closed('left', '直接改資料庫也不會開放');
assert.deepEqual((await call('boss', '/api/match')).demo, true);
mode('listed');
worker = readyWorker; env.RP_REGISTRATION = 'open';
await refused('match.all_needs_invite_only', ['registration_open']);
env.RP_REGISTRATION = 'invite';
await settings({ mode: 'everyone' }, 400);
assert.deepEqual(await settings({ mode: 'all' }), { mode: 'all', show_weight: true, blockers: [] });
assert.deepEqual(await call('left', '/api/match/settings', 404), generic, '不是指定帳號的人看不到設定');
env.RP_REGISTRATION = 'open';
await closed('left', '註冊重新開放後自動退回指定帳號');
env.RP_REGISTRATION = 'invite';
// 正式站目前的設定（wrangler.jsonc）配上「全部隊員」：一般隊員看得到，停用的隊員看不到。
const production = JSON.parse(readFileSync(new URL('wrangler.jsonc', root), 'utf8').replace(/^\s*\/\/.*$/gm, '')).vars;
Object.assign(env, { RP_REGISTRATION: production.RP_REGISTRATION, RP_PRIVACY_NOTICE: production.RP_PRIVACY_NOTICE });
worker = currentWorker;
assert.deepEqual(await settings(), { mode: 'all', show_weight: true, blockers: [] });
assert.equal((await call('left', '/api/notifications/count')).match, true);
await call('left', '/match'); assert.equal((await call('left', '/api/match')).demo, false);
db.exec("UPDATE dispatch_members SET active=0 WHERE id='member-left'");
await closed('left', '停用的隊員');
db.exec("UPDATE dispatch_members SET active=1 WHERE id='member-left'");
db.exec("UPDATE accounts SET active=0 WHERE username LIKE 'user-sim%'"); // 後面只看真人

// ---- 基本卡：不必加入就有，可以自己關掉 ----
assert.equal((await call('left', '/api/match')).demo, false, 'demo 只在指定帳號模式');
await closed('nobody', '全部隊員：沒有連結隊員的帳號');
for (const [who, reason] of [['young', 'age'], ['unborn', 'birthday']]) {
  const self = await call(who, '/api/match');
  assert.deepEqual([self.eligible, self.visible, self.reason], [false, false, reason]);
  assert.equal((await call(who, '/api/match/profile', 403, { consent: true }, 'PUT')).code, { age: 'match.need_adult', birthday: 'match.need_birthday' }[reason]);
}
db.prepare('UPDATE accounts SET must_change=1 WHERE id=?').run(id('outsider'));
await join('both');
const everyone = ['blank', 'boss', 'captain', 'eighteen', 'left', 'leftish', 'right', 'rightish', 'staff'];
assert.deepEqual(await seen('both'), everyone, '啟用、已註冊、滿 18 歲的都有卡片；未滿 18 歲、沒填生日、還沒完成註冊的沒有');
assert.deepEqual((await cards('both')).find(card => card.nickname === '暱稱right'), { ref: refOf('right'), nickname: '暱稱right', weight: 65, side: 'R' });
assert.equal((await cards('both')).find(card => card.nickname === '暱稱blank').side, null);
await settings({ show_weight: false });
assert.ok((await cards('both')).every(card => !Object.hasOwn(card, 'weight')), '全站關閉體重後，整個欄位不回傳');
assert.equal((await call('both', '/api/match')).show_weight, false);
await settings({ show_weight: true });
await join('left');
assert.deepEqual(await seen('left'), everyone.filter(name => !['boss', 'left'].includes(name)).concat('both').sort(), '還沒加入的人用槳側過濾：L 不配 L');
// 沒加入就關掉：別人對我的滑卡一併刪除，換新 ref；可以再打開。
const swipe = (who, target, like = true, status = 200) => call(who, '/api/match/swipes', status, { ref: refOf(target), like });
const nothing = { matched: false, match: null };
assert.deepEqual(await swipe('both', 'captain'), nothing);
const captainRef = refOf('captain');
assert.deepEqual(await show('captain', false).then(self => [self.visible, self.joined]), [false, false]);
assert.ok(!(await seen('left')).includes('captain'));
assert.deepEqual([count(`match_swipes WHERE target_id='${id('captain')}'`), captainRef === refOf('captain')], [0, false]);
await call('both', '/api/match/swipes', 404, { ref: captainRef, like: true });
assert.equal((await show('captain', true)).visible, true);
assert.ok((await seen('both')).includes('captain'));
await call('captain', '/api/match/card', 400, { visible: 'no' }, 'PUT');
for (const who of ['boss', 'captain', 'staff']) await show(who, false);

// ---- 加入：同意、年滿 18 歲 ----
const joined = {};
for (const who of ['left', 'leftish', 'both', 'rightish', 'right', 'blank', 'eighteen']) joined[who] = (await join(who)).profile;
assert.equal(joined.eighteen.label, 'R', '生日當天滿 18 歲可以加入');
assert.deepEqual(Object.values(joined).slice(0, 6).map(profile => profile.label), ['L', 'L>R', 'both', 'R>L', 'R', null], '標籤以左右偏好預填，空白不顯示');
assert.ok(all('SELECT consented_at FROM match_profiles WHERE account_id<>?', uuid(81)).every(item => item.consented_at.startsWith('2027-01-04')), '記錄同意時間');
assert.deepEqual([joined.left.photo, joined.left.share_line, joined.left.share_instagram], ['none', false, false]);
assert.equal((await call('left', '/api/match/profile', 400, { consent: false }, 'PUT')).code, 'match.consent_required');

// ---- 完整卡：欄位、標籤過濾 ----
assert.deepEqual((await cards('left')).find(card => card.nickname === '暱稱right'), { ref: refOf('right'), nickname: '暱稱right', weight: 65, label: 'R', photo_url: null });
assert.equal((await call('eighteen', '/api/match/profile', 200, undefined, 'DELETE')).visible, false);
assert.deepEqual(await seen('left'), ['blank', 'both', 'leftish', 'right', 'rightish'], '退出後不會退回基本卡');
assert.deepEqual(await seen('both'), ['blank', 'left', 'leftish', 'right', 'rightish'], '不分看得到所有人');
assert.deepEqual(await seen('blank'), ['both', 'left', 'leftish', 'right', 'rightish'], '不顯示標籤的人不過濾');
await join('leftish', { label: 'L' });
assert.deepEqual(await seen('left'), ['blank', 'both', 'right', 'rightish'], '純左不配純左');
await join('rightish', { label: 'R' });
assert.deepEqual(await seen('right'), ['blank', 'both', 'left', 'leftish'], '純右不配純右');
await join('leftish', { label: null });
assert.ok((await seen('left')).includes('leftish'));
assert.deepEqual((await cards('left')).find(card => card.nickname === '暱稱leftish'), { ref: refOf('leftish'), nickname: '暱稱leftish', weight: 62, label: null, photo_url: null }, '不顯示標籤時也不給槳側');
assert.equal(row("SELECT preference FROM dispatch_members WHERE id='member-leftish'").preference, 'L>R', '不改隊員主檔');
db.exec("UPDATE dispatch_members SET weight=NULL WHERE id='member-rightish'");
assert.deepEqual(Object.keys((await cards('left')).find(card => card.nickname === '暱稱rightish')), ['ref', 'nickname', 'label', 'photo_url'], '沒填體重時沒有這個欄位');
const leak = JSON.stringify([await cards('left'), await call('left', '/api/match')]).replace(/[a-f0-9]{32}/g, 'ref'); // 隨機的 ref 可能剛好含有 900 等數字
for (const secret of ['真名', 'member-', '900', '1990', id('right'), 'line-', 'ig-']) assert.ok(!leak.includes(secret), '卡片不含 ' + secret);

// ---- 滑卡：不透露、同時互滑 ----
const notices = who => all("SELECT type,title,body,target_url FROM notifications WHERE account_id=? AND type='message.new'", id(who));
assert.deepEqual(await swipe('right', 'left', false), nothing);
const plain = await call('left', '/api/match/cards');
assert.deepEqual(await swipe('left', 'right'), nothing, '被拒絕與還沒滑過，回應相同');
assert.deepEqual(await swipe('left', 'both'), nothing);
assert.ok(plain.cards.some(card => card.nickname === '暱稱right'), '拒絕我的人仍照常出現');
assert.ok(!(await seen('left')).includes('both'), '滑過的不再出現');
assert.deepEqual(notices('both'), [], '單方面喜歡不通知');
assert.deepEqual((await cards('both')).find(card => card.nickname === '暱稱left'), { ref: refOf('left'), nickname: '暱稱left', weight: 61, label: 'L', photo_url: null }, '不透露誰滑過你');
await swipe('left', 'both', false);
assert.equal(row('SELECT liked FROM match_swipes WHERE account_id=? AND target_id=?', id('left'), id('both')).liked, 1, '重複送出不改變原本的選擇');
await join('left', { share_line: true });
await join('both', { share_line: false, share_instagram: true });
// 同時互滑：both 的交易送出前，另一個請求與 left 的重送搶先完成。
const race = [];
beforeBatch = async () => { race.push(await swipe('both', 'left'), await swipe('left', 'both')); };
race.push(await swipe('both', 'left'));
assert.deepEqual(race.map(result => result.matched), [true, true, true]);
assert.equal(count('match_pairs'), 1, '只成立一次');
// 本人可記錄生日資料；只有雙方勾選且已成立配對才回傳相位與宮位，不含原始資料。
const birth = { consent: true, date: '1990-01-01', time: '10:17', offset: 8, latitude: 25.038, longitude: 121.564, angles: [280, 15, 290, 55, 90, 120, 320, 310, 300, 250, 30, 210] };
const zContext=vm.createContext({}); zContext.self=zContext;
for (const name of ['iztro.min.js','ziwei.js']) vm.runInContext(readFileSync(new URL('modules/synastry/'+name,root),'utf8'),zContext);
const zApi=vm.runInContext('rpZiwei',zContext);
const cacheFor=(gender,time=birth.time)=>zApi.cache(zApi.calculate({...birth,time,gender},'en'));
const maleCache=cacheFor('male'), femaleCache=cacheFor('female','11:23');
const matchedWith=async(who,target)=>(await call(who,'/api/match/matches')).matches.find(x=>x.ref===refOf(target))?.synastry;
assert.equal((await call('left', '/api/synastry')).birthday, birth.date);
assert.equal((await call('left', '/api/synastry')).profile, null);
await call('left', '/api/synastry', 400, { ...birth, date: '1991-01-01' }, 'PUT');
await call('left', '/api/synastry', 400, { ...birth, consent: false }, 'PUT');
await call('left', '/api/synastry', 400, { ...birth, angles: [0] }, 'PUT');
await call('left', '/api/synastry', 400, { ...birth, gender: 'bad' }, 'PUT');
await call('left', '/api/synastry', 400, {...birth,gender:'male',ziwei:{p:[],m:[]}},'PUT');
await call('left', '/api/synastry', 400, {...birth,ziwei:maleCache},'PUT');
await call('left', '/api/synastry', 200, birth, 'PUT');
assert.equal((await call('left', '/api/synastry')).profile.gender, null);
await call('both', '/api/synastry', 200, birth, 'PUT');
assert.ok((await matchedWith('left','both')).aspects.length);
assert.equal((await matchedWith('left','both')).ziwei,undefined,'雙方均未填性別，只顯示西洋');
await call('both','/api/synastry',200,{...birth,time:'11:23',gender:'female',ziwei:femaleCache},'PUT');
assert.equal((await matchedWith('left','both')).ziwei,undefined,'只有對方性別');
await call('left', '/api/synastry', 200, { ...birth, gender: 'male' }, 'PUT');
assert.equal((await call('left', '/api/synastry')).profile.gender, 'male');
assert.equal((await call('left', '/api/match')).ziwei_pending,true);
assert.equal((await matchedWith('left','both')).ziwei,undefined,'舊資料有性別但尚未補算');
await call('left','/api/synastry',200,{...birth,gender:'male',time:'00:00',ziwei:maleCache},'PATCH');
assert.equal((await call('left','/api/synastry')).profile.ziweiPending,true,'錯誤時辰不補算');
await call('left','/api/synastry',200,{...birth,gender:'male',ziwei:maleCache},'PATCH');
assert.equal((await call('left','/api/synastry')).profile.ziweiPending,false);
assert.equal((await matchedWith('left','both')).ziwei.topics.length,7);
assert.equal((await matchedWith('left','both')).ziwei.ab.length,4);
assert.deepEqual((await matchedWith('left','both')).ziwei.ab,(await matchedWith('both','left')).ziwei.ba);
await call('left', '/api/synastry', 200, birth, 'PUT');
assert.equal((await call('left', '/api/synastry')).profile.gender, 'male');
assert.ok((await matchedWith('left','both')).ziwei,'舊客戶端同一出生資料不清除快取');
await call('left','/api/synastry',200,{...birth,time:'09:00',gender:'male'},'PUT');
assert.equal((await matchedWith('left','both')).ziwei,undefined,'出生時辰改變不沿用舊快取');
await call('left','/api/synastry',200,{...birth,gender:'male',ziwei:maleCache},'PUT');
assert.ok((await matchedWith('left','both')).ziwei);
await call('both','/api/synastry',200,undefined,'DELETE');
await call('both','/api/synastry',200,birth,'PUT');
assert.equal((await matchedWith('left','both')).ziwei,undefined,'只有本人性別');
await call('both','/api/synastry',200,undefined,'DELETE');

assert.equal((await call('left', '/api/match/matches')).matches[0].synastry, undefined, '只有單方同意');
assert.equal((await call('rightish', '/api/synastry')).profile, null, '另一人的本人 API 看不到');
await call('rightish', '/api/synastry', 200, { ...birth, time: '11:23', gender: 'female', ziwei: femaleCache }, 'PUT');
assert.equal((await call('rightish', '/api/synastry')).profile.gender, 'female');
assert.ok(!(await cards('rightish')).some(card => Object.hasOwn(card, 'synastry')), '未配對卡片不含合盤');
const parallel = await Promise.all([swipe('left', 'rightish'), swipe('rightish', 'left'), swipe('left', 'rightish'), swipe('rightish', 'left')]);
assert.ok(parallel.some(result => result.matched));
assert.equal(count('match_pairs'), 2);
assert.deepEqual(race[2].match, { ref: refOf('left'), nickname: '暱稱left', photo_url: null, line: 'line-left' }, '只給對方勾選的聯絡方式');
const pairWithChart = parallel.find(item => item.matched && item.match.synastry)?.match;
assert.ok(pairWithChart?.synastry.aspects.length, '剛成功的配對立即顯示');
assert.equal(pairWithChart.synastry.houses.length, 10);
assert.equal(pairWithChart.synastry.ziwei.topics.length,7);
assert.equal(pairWithChart.synastry.ziwei.ab.length,4);
// Render the production result template for both newly matched and existing pairs.
const matchClient=readFileSync(new URL('modules/match/client.js',root),'utf8');
const astroSource=matchClient.slice(matchClient.indexOf('  const astroLabels ='),matchClient.indexOf('  const toggle ='));
Object.assign(zContext,{t:key=>key,esc:value=>String(value),me:{nickname:'Test A'}});
for(const name of ['icons.js','interpret.js'])vm.runInContext(readFileSync(new URL('modules/synastry/'+name,root),'utf8'),zContext);
vm.runInContext(astroSource,zContext);
const renderAstro=vm.runInContext('astroResult',zContext);
const folded=renderAstro(pairWithChart);
assert.doesNotMatch(folded,/<details[^>]*\bopen\b/);
assert.ok(folded.includes('<h3 class="match-astro-title">synastry.title</h3>'));
assert.equal((folded.match(/<details class="match-astro-fold/g)||[]).length,2);
// 相位超過 5 組時，其餘收在「其他相位」，一組都不少。
const more=pairWithChart.synastry.aspects.length-5;
assert.equal(folded.includes('class="astro-more"'),more>0);
for(const title of ['synastry.zi_western','synastry.zi_title'])assert.ok(folded.includes('<summary>'+title),title);
for(const title of ['synastry.cross_aspects','match.synastry_my_houses','synastry.zi_pair','synastry.zi_mutual'])assert.ok(folded.includes('<h4>'+title),title);
assert.doesNotMatch(folded,/admin-card|synastry-result-fold|synastry\.pair_names/);
assert.doesNotMatch(matchClient,/astroResult\(person,\s*true\)/);
const westernOnly=renderAstro({...pairWithChart,synastry:{...pairWithChart.synastry,ziwei:undefined}});
assert.doesNotMatch(westernOnly,/synastry.zi_title|<details[^>]*\bopen\b/);
assert.equal((westernOnly.match(/<details class="match-astro-fold/g)||[]).length,1);
assert.equal(renderAstro({...pairWithChart,synastry:undefined}),'');

for (const secret of [birth.date, '10:17', '11:23', '25.038', '121.564', 'angles', 'gender', 'female', 'ziwei_cache']) assert.ok(!JSON.stringify(pairWithChart).includes(secret));
const matchedCharts = (await call('left', '/api/match/matches')).matches;
assert.ok(matchedCharts[0].synastry?.aspects.length);
assert.equal(matchedCharts[1].synastry, undefined);
assert.deepEqual(matchedCharts.map(({ synastry, ...contact }) => contact), [{ ref: refOf('rightish'), nickname: '暱稱rightish', photo_url: null }, { ref: refOf('both'), nickname: '暱稱both', photo_url: null, instagram: 'ig-both' }]);
// 取消紀錄、生日更正都立即停止分享；刪除只作用於本人。
db.prepare("UPDATE member_profiles SET birthday='1991-01-01' WHERE member_id=?").run('member-rightish');
assert.equal((await call('left', '/api/match/matches')).matches[0].synastry, undefined);
db.prepare("UPDATE member_profiles SET birthday='1990-01-01' WHERE member_id=?").run('member-rightish');
await call('rightish', '/api/synastry', 200, undefined, 'DELETE');
assert.equal((await call('rightish','/api/synastry')).profile,null);
assert.equal(row('SELECT chart_gender,ziwei_cache FROM synastry_profiles WHERE account_id=?',id('rightish')),undefined);
await call('rightish','/api/synastry',200,{...birth,time:'11:23',gender:'female',ziwei:femaleCache},'PATCH');
assert.equal((await call('rightish','/api/synastry')).profile,null,'補算不復活已刪記錄');
assert.equal((await call('left', '/api/match/matches')).matches[0].synastry, undefined);
assert.equal((await call('left', '/api/synastry')).profile.time, '10:17');
assert.equal((await call('left', '/api/synastry')).profile.gender, 'male');
await call('left', '/api/synastry', 200, undefined, 'DELETE');
assert.equal(count('synastry_profiles'), 0);
assert.equal((await call('left', '/api/synastry')).birthday, '1990-01-01');
await join('both', { share_instagram: false });
assert.ok(!JSON.stringify(await call('left', '/api/match/matches')).includes('ig-both'), '配對後才關閉也立即生效');
await join('both', { share_instagram: true });
for (const [who, amount] of [['both', 1], ['rightish', 1], ['left', 2]]) assert.deepEqual(notices(who), Array(amount).fill({ type: 'message.new', title: '你有一則新消息', body: '', target_url: '/home' }), who + ' 每次配對各一則通用通知');
const matchNotices = async () => (await call('left','/api/notifications')).items.filter(item=>item.type==='message.new');
assert.equal((await matchNotices()).length,2);
assert.ok((await matchNotices()).every(item=>item.title==='Ginder 配對成功' && item.body==='看配對清單' && item.target_url==='/match?tab=pairs'));
const prevCookie=cookies.left;
cookies.left += '; rp_lang=en';
assert.ok((await matchNotices()).every(item=>item.title==='New Ginder match'));
cookies.left=prevCookie;
mode('off');
assert.ok((await matchNotices()).every(item=>item.title==='你有一則新消息' && item.target_url==='/home'));
mode('all');


// ---- 拿別人的 ref、不存在的 ref ----
const gone = await call('left', '/api/match/swipes', 404, { ref: uuidRef, like: true });
assert.equal(gone.code, 'match.no_longer_available');
for (const ref of [refOf('left'), 'member-right', '', id('right')]) assert.deepEqual(await call('left', '/api/match/swipes', 404, { ref, like: true }), gone, '自己、隊員編號、帳號編號都一樣');
await join('leftish', { label: 'L' });
assert.deepEqual(await swipe('left', 'leftish', true, 404), gone, '標籤不合的人不能用 ref 直接滑');
assert.deepEqual(await call('blank', '/api/match/matches/' + refOf('left'), 404, undefined, 'DELETE'), gone, '不能解除別人的配對');
assert.equal(count('match_pairs'), 2);
await call('left', '/api/match/swipes', 400, { ref: refOf('blank') });

// ---- 照片：移除中繼資料、逐次驗權 ----
const segment = (marker, data) => Buffer.concat([Buffer.from([0xFF, marker, (data.length + 2) >> 8, (data.length + 2) & 255]), data]);
const exif = Buffer.concat([Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x02', 'latin1'), Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0x88, 0x25, 0, 4, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('GPS-SECRET')]);
const jpeg = Buffer.concat([Buffer.from([0xFF, 0xD8]), segment(0xE0, Buffer.from('JFIF\0')), segment(0xE1, exif), segment(0xE2, Buffer.from('MPF\0MPF-SECRET')), segment(0xE2, Buffer.from('ICC_PROFILE\0color')), segment(0xFE, Buffer.from('NOTE-SECRET')), segment(0xDB, Buffer.alloc(65)),
  segment(0xDA, Buffer.alloc(8)), Buffer.from([1, 2, 0xFF, 0, 3, 0xFF, 0xD0, 4]), Buffer.from([0xFF, 0xD9]), Buffer.from('TRAILER-SECRET')]);
const chunk = (type, data) => { const size = Buffer.alloc(4); size.writeUInt32BE(data.length); return Buffer.concat([size, Buffer.from(type), data, Buffer.alloc(4)]); };
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', Buffer.alloc(13)), chunk('eXIf', Buffer.from('GPS-SECRET')), chunk('tEXt', Buffer.from('NOTE-SECRET')), chunk('IDAT', Buffer.from('pixels')), chunk('IEND', Buffer.alloc(0)), Buffer.from('TRAILER-SECRET')]);
const upload = (who, bytes, type = 'image/jpeg', status = 201) => { const form = new FormData(); form.set('file', new Blob([bytes], { type }), '本人真名.jpg'); return call(who, '/api/match/photo', status, form); };
await upload('eighteen', jpeg, 'image/jpeg', 409);
for (const [bytes, type] of [[Buffer.from('%PDF-1'), 'application/pdf'], [Buffer.from('<svg/>'), 'image/svg+xml'], [Buffer.from([0xFF, 0xD8, 0xFF, 0xE0, 0, 200]), 'image/jpeg'], [png.subarray(0, 40), 'image/png'], [png, 'image/jpeg']]) await upload('right', bytes, type, 400);
assert.deepEqual([files.size, count('match_photos')], [0, 0], '不合格的檔案不留下任何東西');
const uploaded = (await upload('right', jpeg)).profile;
assert.equal(uploaded.photo, 'upload');
const [[key, stored]] = files;
assert.match(key, /^match-photos\/[a-f0-9-]{36}\.jpg$/);
assert.ok(!key.includes(id('right')) && !stored.includes('SECRET'), '不存拍攝地點、註解與檔尾內容');
assert.ok(stored.includes('ICC_PROFILE') && stored.includes(Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6])), '保留色彩與方向');
assert.ok(stored.subarray(-10).equals(Buffer.from([1, 2, 0xFF, 0, 3, 0xFF, 0xD0, 4, 0xFF, 0xD9])), '影像資料不變');
const photo = async (who, target, status = 200) => { const response = await raw(who, '/api/match/photo/' + refOf(target)); assert.equal(response.status, status, who + ' 看 ' + target); return response; };
const own = await photo('right', 'right');
assert.deepEqual([own.headers.get('Content-Type'), own.headers.get('Cache-Control'), own.headers.get('Content-Security-Policy')], ['image/jpeg', 'no-store', 'sandbox']);
assert.equal((await cards('blank')).find(card => card.nickname === '暱稱right').photo_url.split('?')[0], '/api/match/photo/' + refOf('right'));
await photo('blank', 'right');
await photo('rightish', 'right', 404); // 都是純右，互相看不到
await photo('left', 'right', 404); // 滑過但沒配對
await call('eighteen', '/api/match/photo/' + refOf('right'), 409);
await upload('right', png, 'image/png');
assert.deepEqual([files.size, count('match_photos')], [1, 1], '換照片後舊檔立即刪除');
assert.ok(![...files.values()][0].includes('SECRET'));
db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at,line_picture) VALUES (?,'U-both','t','https://profile.line-scdn.net/synthetic')").run(id('both'));
await join('both', { photo: 'line' });
assert.equal(await (await photo('left', 'both')).text(), 'line-image', '已配對的人看得到');
assert.deepEqual(fetched, ['https://profile.line-scdn.net/synthetic']);
assert.ok(!JSON.stringify([await call('left', '/api/match/matches'), await cards('blank')]).includes('line-scdn'), '不把 LINE 圖床網址交給別人');
lineImage = () => new Response('<html>', { headers: { 'Content-Type': 'text/html' } });
await photo('left', 'both', 404);
// 改用其他照片後，上傳的檔案刪除；R2 失敗由排程重試。
storageDown = true;
await join('right', { photo: 'none' });
assert.deepEqual([files.size, count('match_photos')], [1, 1]);
await photo('blank', 'right', 404);
storageDown = false;
const cron = () => worker.scheduled({}, env, { waitUntil: () => {} });
await cron();
assert.equal(files.size, 1, '一小時內可能是正在上傳的檔案，先不動');
clock += 2 * 3600000;
await cron();
assert.deepEqual([files.size, count('match_photos')], [0, 0], '排程補刪');

// ---- 解除配對、不想看到他：雙向永久，清空重滑與退出再加入後仍有效 ----
await call('left', '/api/match/matches/' + refOf('rightish'), 200, undefined, 'DELETE');
assert.deepEqual([(await call('left', '/api/match/matches')).matches.length, (await call('rightish', '/api/match/matches')).matches.length], [1, 0]);
for (const [a, b] of [['left', 'rightish'], ['rightish', 'left']]) {
  assert.deepEqual(await swipe(a, b, true, 404), gone, '解除後雙方都不能再滑');
  assert.ok(!(await seen(a)).includes(b), '解除後不再遇到');
}
await call('rightish', '/api/match/matches/' + refOf('left'), 404, undefined, 'DELETE');
const before = count('notifications');
await call('left', '/api/match/hide', 200, { ref: refOf('both') });
await call('left', '/api/match/hide', 404, { ref: refOf('both') });
await call('blank', '/api/match/hide', 200, { ref: refOf('right') });
assert.equal(count('notifications'), before, '解除與隱藏都不通知');
assert.deepEqual([(await call('left', '/api/match/matches')).matches, (await call('both', '/api/match/matches')).matches], [[], []]);
assert.ok(!(await seen('both')).includes('left') && !(await seen('right')).includes('blank') && !(await seen('blank')).includes('right'), '雙向隱藏');
assert.deepEqual(all('SELECT reason FROM match_hidden ORDER BY created_at').map(item => item.reason), ['unmatch', 'unmatch', 'hide'], '已配對時按不想看到他，同時解除配對');
assert.deepEqual(await swipe('both', 'left', true, 404), gone);
await photo('left', 'both', 404);

// ---- 一句介紹：字數以看到的為準，組合表情完整保留，純文字 ----
const save = (who, bio, status = 200) => call(who, '/api/match/profile', status, { bio }, 'PUT');
const bioOf = async who => (await call(who, '/api/match')).profile.bio;
assert.ok(!Object.hasOwn((await call('left', '/api/match')).profile, 'bio'), '沒填就沒有這個欄位');
const combined = ['🏳️‍🌈', '👨‍👩‍👧‍👦', '👋🏽', '👩🏽‍🚀', '🏴󠁧󠁢󠁥󠁮󠁧󠁿', '🇹🇼', '1️⃣', '❤️‍🔥', '🧑🏻‍❤️‍💋‍🧑🏿'];
for (const emoji of combined) {
  await save('left', emoji.repeat(100));
  assert.equal(await bioOf('left'), emoji.repeat(100), emoji + ' 算一個字，內容不被拆壞');
  assert.equal((await save('left', emoji.repeat(101), 400)).code, 'match.bio_too_long', emoji);
}
await save('left', '字'.repeat(100));
const tooLong = await save('left', '字'.repeat(101), 400);
assert.deepEqual([tooLong.code, tooLong.error], ['match.bio_too_long', '介紹太長了，最多 100 個字。']);
await save('left', 'e' + '\u0301'.repeat(2100), 400); // 看起來只有一個字，但超過位元組上限
assert.equal(await bioOf('left'), '字'.repeat(100), '失敗時維持原樣');
for (const [input, output] of [['  \n喜歡划船\r\n也喜歡\n\n海\u2028邊\t \u3000', '喜歡划船 也喜歡 海 邊'], ['a\u0000b\u200Bc\u202Ed\uFEFFe\u200Df\uD800g\u2066h', 'abcdefgh'], ['字\uFE0F\u200D🌈', '字🌈'],
  ['<b>嗨</b> &amp; <script>alert(1)</script> https://test.invalid', '<b>嗨</b> &amp; <script>alert(1)</script> https://test.invalid']]) {
  await save('left', input);
  assert.equal(await bioOf('left'), output);
}
for (const bio of [1, {}, ['a'], true]) assert.equal((await save('left', bio, 400)).code, 'common.invalid_data_format');
await join('left', { share_line: true });
assert.equal(await bioOf('left'), '<b>嗨</b> &amp; <script>alert(1)</script> https://test.invalid', '沒帶 bio 時維持原樣');
for (const empty of [null, '', ' \n\u200B ']) { await save('left', '有'); await save('left', empty); assert.equal(row('SELECT bio FROM match_profiles WHERE account_id=?', id('left')).bio, null); }
await save('left', '左邊 🏳️‍🌈'); await save('blank', '空白');
assert.equal((await cards('blank')).find(card => card.nickname === '暱稱left').bio, '左邊 🏳️‍🌈');
assert.ok(!Object.hasOwn((await cards('blank')).find(card => card.nickname === '暱稱leftish'), 'bio'));
await show('captain', true);
assert.ok(!Object.hasOwn((await cards('both')).find(card => card.nickname === '暱稱captain'), 'bio'), '基本卡沒有介紹');
await show('captain', false);

// ---- 重看跳過的人：只清左滑，右滑繼續有效 ----
const undo = (who, status = 200) => call(who, '/api/match/undo', status, undefined, 'POST');
const reset = who => call(who, '/api/match/reset', 200, undefined, 'POST');
const quiet = count('notifications');
db.prepare('DELETE FROM match_swipes WHERE account_id=?').run(id('left')); // 前面對 right 按過有興趣
await swipe('left', 'blank'); await swipe('left', 'right', false);
assert.deepEqual(await seen('left'), []);
assert.deepEqual(await reset('left'), { ok: true, count: 1 });
assert.deepEqual(await seen('left'), ['right'], '左滑的重新出現；右滑（blank）、已隱藏（both）、已解除（rightish）不受影響');
assert.deepEqual(await reset('left'), { ok: true, count: 0 }, '不限次數，沒有人重新出現時為 0');
await swipe('left', 'right', false); await show('right', false);
assert.deepEqual(await reset('left'), { ok: true, count: 0 }, '現在看不到的人不計入');
await join('right');
assert.equal(count('notifications'), quiet, '不通知對方');
assert.equal((await swipe('blank', 'left')).match.bio, '左邊 🏳️‍🌈', '清空後保留的右滑，對方再右滑仍會配對；配對後也有介紹');
assert.equal((await call('left', '/api/match/matches')).matches[0].bio, '空白');
assert.ok(!JSON.stringify([all('SELECT * FROM notifications'), all('SELECT * FROM audit_log')]).includes('左邊'), '介紹不進通知與操作紀錄');
assert.deepEqual((await reset('left')).count, 0);
assert.equal((await call('left', '/api/match/matches')).matches.length, 1, '已配對不受影響');

// ---- 上一步 ----
const noUndo = async (who, code) => assert.equal((await undo(who, 409)).code, code);
await noUndo('left', 'match.undo_matched');
await swipe('left', 'right', false);
const rightCard = { ref: refOf('right'), nickname: '暱稱right', weight: 65, label: 'R', photo_url: null };
assert.deepEqual(await undo('left'), { card: rightCard }, '退回左滑，格式同卡片');
assert.deepEqual(await cards('left'), [rightCard]);
await noUndo('left', 'match.undo_matched'); // 再往回就是已配對的 blank
assert.equal(count('match_pairs'), 1);
// 連續退回：左滑右滑都可以，由新到舊；不影響別人的紀錄，也不通知。
await show('captain', true); await show('staff', true);
await reset('both');
db.prepare('DELETE FROM match_swipes WHERE account_id=?').run(id('both'));
const order = ['right', 'captain', 'leftish', 'staff'], quietUndo = count('notifications');
for (const [index, name] of order.entries()) await swipe('both', name, index % 2 === 0);
await swipe('right', 'leftish');
const untouchedSwipes = all('SELECT * FROM match_swipes WHERE account_id<>? ORDER BY account_id,target_id', id('both'));
const undone = [];
for (const _ of order) undone.push((await undo('both')).card.nickname.slice(2));
assert.deepEqual(undone, [...order].reverse());
await noUndo('both', 'match.nothing_to_undo');
assert.deepEqual(all('SELECT * FROM match_swipes WHERE account_id<>? ORDER BY account_id,target_id', id('both')), untouchedSwipes, '拿不到別人的紀錄');
assert.equal(count('notifications'), quietUndo);
// 對方現在看不到：停用、隱藏、標籤不再合適都一樣，紀錄刪除、不說明原因。
await swipe('both', 'captain');
db.prepare('UPDATE accounts SET active=0 WHERE id=?').run(id('captain'));
assert.deepEqual(await undo('both'), { card: null });
db.prepare('UPDATE accounts SET active=1 WHERE id=?').run(id('captain'));
await noUndo('both', 'match.nothing_to_undo');
await swipe('both', 'staff'); await show('staff', false);
await noUndo('both', 'match.nothing_to_undo'); // 對方關掉卡片時，對他的滑卡已一併刪除
// 退回與對方右滑同時發生：先配對就不能退，先退就不會配對。
await swipe('both', 'right');
let result;
beforeBatch = async () => { result = await swipe('right', 'both'); };
await noUndo('both', 'match.undo_matched');
assert.deepEqual([result.matched, count('match_pairs')], [true, 2], '配對成立就不能退');
await call('both', '/api/match/hide', 200, { ref: refOf('right') });
await swipe('both', 'leftish');
beforeBatch = async () => { result = await undo('both'); };
assert.deepEqual(await swipe('leftish', 'both'), nothing, '先退了就不會配對');
assert.deepEqual([result.card.nickname, count('match_pairs')], ['暱稱leftish', 1]);
await undo('leftish'); await undo('right');
await show('captain', false);

// ---- 停用、變成未滿 18 歲、關閉功能 ----
db.prepare('UPDATE accounts SET active=0 WHERE id=?').run(id('blank'));
assert.deepEqual((await call('left', '/api/match/matches')).matches, [], '停用帳號不再出現在配對');
assert.ok(!(await seen('both')).includes('blank'));
await photo('left', 'blank', 404);
db.prepare('UPDATE accounts SET active=1 WHERE id=?').run(id('blank'));
db.exec("UPDATE dispatch_members SET active=0 WHERE id='member-blank'");
assert.deepEqual((await call('left', '/api/match/matches')).matches, [], '停用隊員也不出現');
open(); await closed('blank', '停用隊員');
db.exec("UPDATE dispatch_members SET active=1 WHERE id='member-blank'");
db.exec("UPDATE member_profiles SET birthday='2015-01-01' WHERE member_id='member-right'");
assert.ok(!(await seen('left')).includes('right'), '生日改成未滿 18 歲即不再出現');
await call('right', '/api/match/cards', 403);
db.exec("UPDATE member_profiles SET birthday=NULL WHERE member_id='member-right'");
assert.ok(!(await seen('left')).includes('right'), '生日清空後不出現');
assert.equal((await call('right', '/api/match/cards', 403)).code, 'match.need_birthday');
db.exec("UPDATE member_profiles SET birthday='1990-01-01' WHERE member_id='member-right'");
assert.ok((await seen('left')).includes('right'), '補填後恢復');
mode('listed'); open('boss', 'left');
assert.deepEqual([await seen('left'), (await call('left', '/api/match/matches')).matches], [[], []], '縮小開放範圍後，沒開放的人也不再出現');
mode('all');
assert.equal((await call('left', '/api/match/matches')).matches.length, 1, '資料保留，重新開放後恢復');

// ---- 後台、操作紀錄、匯出、MCP ----
assert.equal(count("audit_log WHERE action LIKE '%match%' OR detail LIKE '%match%' OR target LIKE '%match%'"), 0, '不寫操作紀錄');
for (const path of ['/api/admin/export', '/api/admin/accounts', '/api/admin/audit', '/api/admin/member-profiles']) assert.doesNotMatch(JSON.stringify(await call('captain', path)), /match_|"match|Ginder|左右為男|message\.new/, path);
for (const file of readdirSync(new URL('modules/', root), { recursive: true }).filter(name => name.endsWith('.js') && !name.startsWith('match/')).map(name => 'modules/' + name).concat('mcp/server.js', 'mcp/schema.js'))
  assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), /match_(?:people|profiles|swipes|pairs|hidden|photos|access|settings)/, file + ' 不得讀取配對資料');
assert.ok(logs.every(line => !names.some(name => line.includes(id(name)) || line.includes(refOf(name) ?? '不存在'))), '錯誤紀錄不含帳號與 ref');

// ---- 退出：全部清空 ----
await upload('left', jpeg);
const old = refOf('left');
await swipe('left', 'right'); await swipe('right', 'left', false);
await show('captain', true);
await call('left', '/api/match/hide', 200, { ref: refOf('captain') }); // 自己按的、沒有配對過
const kept = all('SELECT * FROM match_hidden');
const others = count('match_profiles');
beforeBatch = null;
assert.deepEqual((await call('left', '/api/match/profile', 200, undefined, 'DELETE')).profile, null);
assert.deepEqual([count('match_profiles'), files.size, count('match_photos')], [others - 1, 0, 0]);
assert.deepEqual(all('SELECT * FROM match_hidden'), kept, '不想看到他（自己與別人按的）與解除紀錄都保留');
for (const [table, ...columns] of [['match_swipes', 'account_id', 'target_id'], ['match_pairs', 'low_id', 'high_id']]) for (const column of columns)
  assert.equal(count(`${table} WHERE ${column}='${id('left')}'`), 0, table + ' 清空');
assert.deepEqual(notices('left'), []);
assert.equal(row('SELECT closed FROM match_people WHERE account_id=?', id('left')).closed, 1);
assert.ok(!(await seen('both')).includes('left'));
assert.deepEqual(await call('both', '/api/match/swipes', 404, { ref: old, like: true }), gone, '舊的 ref 失效');
await call('left', '/api/match/cards', 409);
// 可以立刻重新加入。
assert.ok(!JSON.stringify([all('SELECT * FROM match_profiles'), all('SELECT * FROM match_people')]).includes('左邊'));
await join('left');
assert.equal(await bioOf('left'), undefined, '退出後介紹已刪除');
assert.ok(!(await seen('left')).includes('captain'), '自己按過不想看到的人，重新加入後仍看不到');
await show('captain', false);
assert.notEqual(refOf('left'), old, '重新加入換新的 ref');
assert.equal((await call('left', '/api/match')).profile.photo, 'none');
// 退出再加入：對方按過不想看到他、解除過配對的，雙方仍看不到。
assert.deepEqual([(await seen('left')).filter(name => ['both', 'rightish'].includes(name)), (await seen('both')).includes('left'), (await seen('rightish')).includes('left')], [[], false, false], '解除紀錄');
await join('eighteen', { label: null }); await join('leftish', { label: null });
await call('eighteen', '/api/match/hide', 200, { ref: refOf('leftish') }); // A＝eighteen，B＝leftish
await call('leftish', '/api/match/profile', 200, undefined, 'DELETE');
await join('leftish', { label: null });
assert.deepEqual([(await seen('eighteen')).includes('leftish'), (await seen('leftish')).includes('eighteen')], [false, false], 'B 退出再加入後，A 看不到 B，B 也看不到 A');
await call('leftish', '/api/match/reset', 200, {});
assert.ok(!(await seen('leftish')).includes('eighteen'));
assert.deepEqual(await swipe('leftish', 'eighteen', true, 404), gone);
await photo('leftish', 'eighteen', 404);
// ---- 滑到還沒加入的人：不通知、不透露，對方加入後也有興趣才成立 ----
await show('staff', true); await join('blank', { label: null });
const pairs = count('match_pairs'), total = count('notifications');
assert.deepEqual(await swipe('blank', 'staff'), nothing);
assert.equal(count('notifications'), total);
const plainStaff = JSON.stringify(await call('staff', '/api/match'));
assert.doesNotMatch(plainStaff, /blank|swipe|like/);
await join('staff');
assert.equal(count('match_pairs'), pairs, '加入本身不會配對');
assert.ok((await seen('staff')).includes('blank'));
assert.equal((await swipe('staff', 'blank')).matched, true);
assert.equal(count('match_pairs'), pairs + 1);
assert.deepEqual([notices('staff').length, (await call('blank', '/api/match/matches')).matches.some(item => item.nickname === '暱稱staff')], [1, true]);
// 儲存設定的同時在別處退出：不會又加入。
beforeBatch = () => call('eighteen', '/api/match/profile', 200, undefined, 'DELETE');
await call('eighteen', '/api/match/profile', 409, { label: 'R' }, 'PUT');
assert.deepEqual([(await call('eighteen', '/api/match')).joined, (await call('eighteen', '/api/match')).visible], [false, false]);
// 上傳途中退出：檔案不留。
const put = ATTACHMENTS.put;
ATTACHMENTS.put = async (...args) => { await put(...args); await call('left', '/api/match/profile', 200, undefined, 'DELETE'); };
await upload('left', jpeg, 'image/jpeg', 409);
ATTACHMENTS.put = put;
assert.deepEqual([files.size, count('match_photos')], [0, 0]);
assert.deepEqual(all('PRAGMA foreign_key_check'), []);
console.log('通過：配對的開放範圍、基本卡、開放條件、年齡、標籤過濾、同時互滑、不洩漏、照片驗權與中繼資料、解除、隱藏、重看、上一步、停用與退出清空。');
