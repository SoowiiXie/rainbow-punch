// 清除模擬資料 → 導入真實資料的預演（合成資料）。經由網站 API 讓模擬隊員與「真人」用過所有功能，再執行 cleanup：
// 除了下方 unaffected 列出的表，每張資料表清除前都必須有模擬資料，清除後必須回到只有真人資料的樣子。
// 新增資料表時這裡會先失敗：在「各功能」讓模擬隊員用一次新功能，並把清除補進 scripts/synthetic/members.mjs。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { seedSql, cleanupSql, objectsSql, previewSql, leftoverSql, syntheticId, passwordHashOf } from '../scripts/synthetic/members.mjs';
import { demoImage } from '../scripts/synthetic/covers.mjs';
import { completeRaceData } from './race-ready.mjs';

// 與清除無關的表：全站設定、固定清單，或依規定保留的紀錄。
const unaffected = {
  audit_log: '操作紀錄一律保留', site_settings: '全站設定', river_cameras: '河道鏡頭清單', fee_methods: '付款方式清單', notice_categories: '公告分類清單',
  match_settings: '全站設定', member_tags: '標籤名稱是幹部自己取的；貼在模擬隊員上的會隨隊員清除', registration_links: '全隊註冊連結，沒有隊員資料；preview 會提醒',
};

const RealDate = Date;
let clock = RealDate.parse('2026-12-23T14:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const bundle = readFileSync(new URL('dist/server/index.js', root), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(bundle).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const all = (query, ...args) => db.prepare(query).all(...args).map(item => ({ ...item }));
const row = (query, ...args) => all(query, ...args)[0];
const count = (table, where = '1') => row(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).n;
const statement = (query, args = []) => {
  const run = () => { const handle = db.prepare(query); return handle.columns().length ? { results: handle.all(...args).map(item => ({ ...item })), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } }; };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = async list => { db.exec('BEGIN'); try { const result = list.map(item => item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const files = new Map();
const ATTACHMENTS = { put: async (key, value) => { files.set(key, value); }, get: async key => files.has(key) ? { body: files.get(key) } : null, delete: async keys => { for (const key of [keys].flat()) files.delete(key); } };
const env = { DB: { prepare: statement, batch }, ATTACHMENTS, RP_MCP_OWNER_EMAIL: 'owner@test.invalid', RP_PRIVACY_NOTICE: bundle.match(/const privacyVersion = '([^']+)'/)[1], RP_REGISTRATION: 'invite',
  LINE_LOGIN_CHANNEL_ID: 'channel', LINE_LOGIN_CHANNEL_SECRET: 'synthetic' };
let subject, nonce; // LINE 登入的假端點；其他外部服務一律不得呼叫
globalThis.fetch = async url => {
  if (String(url).endsWith('/token')) return Response.json({ id_token: 'x' });
  assert.match(String(url), /^https:\/\/api\.line\.me\/oauth2\/v2\.1\/verify/);
  return Response.json({ iss: 'https://access.line.me', aud: 'channel', sub: subject, nonce, name: 'LINE ' + subject, exp: Math.floor(clock / 1000) + 600 });
};

const origin = 'https://test.invalid';
function browser(name) {
  const jar = new Map();
  const raw = async (path, method = 'GET', body, crossSite = false) => {
    const headers = new Headers(crossSite ? {} : { Origin: origin, 'Sec-Fetch-Site': 'same-origin' });
    if (jar.size) headers.set('Cookie', [...jar].map(pair => pair.join('=')).join('; '));
    const form = body instanceof FormData;
    if (body !== undefined && !form) headers.set('Content-Type', 'application/json');
    const response = await worker.fetch(new Request(new URL(path, origin), { method, headers, redirect: 'manual', body: body === undefined || form ? body : JSON.stringify(body) }), env);
    for (const cookie of response.headers.getSetCookie()) { const [, key, value] = cookie.match(/^([^=]+)=([^;]*)/); if (value) jar.set(key, value); else jar.delete(key); }
    return response;
  };
  const call = async (path, body, method = body === undefined ? 'GET' : 'POST') => {
    const response = await raw(path, method, body), text = await response.text();
    assert.ok(response.ok, [name, method, path, response.status, text.slice(0, 300)].join(' '));
    return text.startsWith('{') ? JSON.parse(text) : text;
  };
  const line = async sub => {
    subject = sub;
    const target = new URL((await raw('/line/login?next=/home')).headers.get('Location'), origin);
    nonce = target.searchParams.get('nonce');
    return (await raw('/line/login/callback?code=x&state=' + target.searchParams.get('state'), 'GET', undefined, true)).headers.get('Location');
  };
  return { raw, call, line };
}
const signIn = async (username, password) => { const client = browser(username); await client.call('/api/session', { username, password }); return client; };
const image = await demoImage(0);
const png = name => new File([image], name, { type: 'image/png' });
const formOf = values => { const form = new FormData(); for (const [key, value] of Object.entries(values)) form.set(key, value); return form; };

// ---- 真人：站主與兩位隊員，各有完整資料與正式項目 ----
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
const real = ['boss', 'alice', 'bob'], hash = passwordHashOf('real-password');
real.forEach((name, index) => {
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,?,1,'',?)").run('real-' + name, '真名' + name, '真人' + name, name === 'bob' ? 'R' : 'L', index + 1);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), name, name === 'boss' ? 'super' : 'member', hash, 'real-' + name);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,line_name,linked_at) VALUES (?,?,?,'t')").run(uuid(index + 1), 'U-' + name, name);
  db.prepare("INSERT INTO privacy_acknowledgements(account_id,version,language,acknowledged_at) VALUES (?,?,'zh-TW','t')").run(uuid(index + 1), env.RP_PRIVACY_NOTICE);
});
completeRaceData(db);
db.exec("UPDATE match_settings SET mode='all'; INSERT INTO site_settings VALUES ('fee_registration_enabled','1') ON CONFLICT(key) DO UPDATE SET value='1'");
const [boss, alice, bob] = await Promise.all(real.map(name => signIn(name, 'real-password')));
const { id: realFee } = await boss.call('/api/admin/fees/items', { name: '正式隊費', default_amount: 500, fee_kind: 'required' }).catch(() => ({}));
if (!realFee) db.exec(`INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES ('${uuid(80)}','正式隊費',500,'t','t')`);
db.exec(`INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at,proof_key) SELECT id,'real-alice','t','t','fee-proofs/keep' FROM fee_items WHERE name='正式隊費';
  INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,viewer_scope) VALUES ('${uuid(90)}','正式公告','內容','其他','2026-01-01',0,1,'t','boss','t','boss','member');
  INSERT INTO race_events(id,name,created_at,updated_at) VALUES ('${uuid(70)}','正式賽事','t','t');
  INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES ('${uuid(71)}','${uuid(70)}','real-alice','t','t')`);
const joinGrinder = async (person, photo) => {
  await person.call('/api/match/profile', { consent: true }, 'PUT');
  await person.call('/api/match/photo', formOf({ file: png(photo) }));
};
const recordChart = async person => {
  const { birthday } = await person.call('/api/synastry');
  await person.call('/api/synastry', { consent: true, date: birthday, time: '10:17', offset: 8, latitude: 25.038, longitude: 121.564, angles: [280, 15, 290, 55, 90, 120, 320, 310, 300, 250, 30, 210] }, 'PUT');
};
await recordChart(alice);
await joinGrinder(alice, 'a.png'); await joinGrinder(bob, 'b.png');
await alice.call('/api/match/cards'); await bob.call('/api/match/cards'); // 建立真人的卡片
const route = (date, label, extra = {}) => ({ date, label, started_at: date + 'T00:00:00Z', points: Array.from({ length: 41 }, (_, index) => [Number((25 + index * 0.00027).toFixed(5)), 121.5, index * 10]), ...extra });
const { id: tagId } = await boss.call('/api/admin/member-tags', { name: '正式公開 A' });
await boss.call('/api/admin/member-tags/' + tagId + '/members', { add: ['real-bob'] }, 'PUT');
await alice.call('/api/routes', route('2026-12-19', '正式船'));
await alice.call('/api/feedback', { text: '真人的具名意見', anonymous: false });
await alice.call('/api/feedback', { text: '真人的匿名意見', anonymous: true });
const keyColumns = all("SELECT m.name AS tbl,c.name AS col FROM sqlite_master m,pragma_table_info(m.name) c WHERE m.type='table' AND m.name NOT LIKE 'sqlite_%' AND c.name LIKE '%\\_key' ESCAPE '\\'");
const referenced = () => new Set(keyColumns.flatMap(({ tbl, col }) => all(`SELECT "${col}" AS k FROM "${tbl}" WHERE "${col}" LIKE '%/%' AND "${col}" NOT LIKE '/%'`)).map(item => item.k));
for (const key of referenced()) if (!files.has(key)) files.set(key, 'x');

const tables = all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'").map(item => item.name);
// 會隨操作變動、與清除無關的內容：登入與限流、操作紀錄、不連到任何內容的「收到一則新意見」。
const snapshot = () => Object.fromEntries(tables.map(name => [name, all(`SELECT * FROM "${name}"`).filter(item => item.type !== 'feedback.received').map(item => JSON.stringify(item)).sort()]));
db.exec('DELETE FROM login_limits');
const original = snapshot(), originalFiles = [...files.keys()].sort();

// ---- 各功能：模擬隊員都用過一次，真人也參與模擬項目 ----
db.exec(seedSql({ password: 'member-password', staffPassword: 'staff-password', now: new Date().toISOString() }));
const one = await signIn('syn-member-001', 'member-password'), two = await signIn('syn-member-002', 'member-password');
const staff = Object.fromEntries(await Promise.all([[4, 'dispatch'], [5, 'race'], [6, 'finance'], [13, 'coach'], [14, 'activity']].map(async ([n, name]) => [name, await signIn('syn-member-0' + String(n).padStart(2, '0'), 'staff-password')])));
const syn = (kind, n) => syntheticId(kind, n);
completeRaceData(db, `id IN ('${syn('member', 1)}','${syn('member', 2)}')`);

// 意願、活動、採買、賽事、繳費（含證明）
const joinActivity = async (person, id, body) => { const { activity } = await person.call('/api/activities/' + id); return person.call('/api/me/activities/' + id + '/registration', { version: activity.my_version, status: 'joined', ...body }, 'PUT'); };
const days = (await alice.call('/api/me/training')).days.filter(day => day.state === 'open').slice(0, 3);
for (const person of [alice, bob]) await person.call('/api/me/training/intentions', { items: days.map(day => ({ day_id: day.id, response: 'yes', version: 0 })) }, 'PUT');
const { activity: trip } = await alice.call('/api/activities/' + syn('activity', 5));
const tripFee = { fee_option_id: trip.fee.options[0].id, fee_amount: trip.fee.options[0].amount };
await joinActivity(alice, trip.id, tripFee);
await joinActivity(alice, syn('activity', 2), {});
db.exec(readFileSync(new URL('scripts/synthetic/demo-order.sql', root), 'utf8'));
const pay = async (person, feeId, amount) => person.call('/api/fees', formOf({ fee_id: feeId, method_id: 'line_pay', amount: String(amount), paid_amount: String(amount), file: png('p.png') }));
await pay(alice, syn('fee', 15), tripFee.fee_amount);
await pay(two, syn('fee', 1), 1200);
// 標籤：同一個標籤貼在真人與模擬隊員上，清除後只剩真人
await staff.dispatch.call('/api/admin/member-tags/' + tagId + '/members', { add: [syn('member', 1)] }, 'PUT');
// 點名、公布船次、通知、重新開放意願
await staff.coach.call('/api/admin/training/days/' + syn('day', 10) + '/attendance').catch(() => null);
db.exec(`INSERT INTO practice_attendance(practice_day_id,member_id,expected,status,source,created_at,updated_at) VALUES ('${syn('day', 10)}','real-bob',0,'present','manual','t','t');
  INSERT INTO practice_intention_exceptions(practice_day_id,member_id,expires_at,granted_by_account_id,created_at) VALUES ('${syn('day', 1)}','real-bob','2027-01-01T00:00:00.000Z','${syn('account', 13)}','t'),('${syn('day', 2)}','${syn('member', 2)}','2027-01-01T00:00:00.000Z',NULL,'t')`);
await staff.dispatch.call('/api/admin/dispatch/publish', { id: syn('boat', 3), version: 1, practiceVersion: 1, visible: true });
const notifyBoss = (type, url, key) => db.prepare("INSERT INTO notifications(account_id,type,title,body,target_url,event_key,created_at) VALUES (?,?,'t','b',?,?,'t')").run(uuid(1), type, url, key);
notifyBoss('notice.published', '/home?notice=' + syn('notice', 2), 'notice.published:' + syn('notice', 2) + ':t');
notifyBoss('fee.registered', '/fees?fee=' + syn('fee', 1), 'fee.registered:' + syn('fee', 1) + ':t');
// 照片與待刪檔案、認領、補件、忘記密碼、推播、同意告知
await one.call('/api/me/photo', formOf({ file: png('x.png') }));
db.exec(`INSERT INTO race_file_deletions(object_key,member_id,requested_at) VALUES ('race-attachments/members/pending.png','${syn('member', 1)}','t');
  INSERT INTO content_translations(notice_id,language,source_title,source_body,status,next_attempt_at,created_at,updated_at) VALUES ('${syn('notice', 1)}','en','t','b','pending','t','t','t');
  INSERT INTO push_subscriptions(account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES ('${syn('account', 1)}','https://fcm.googleapis.com/x','${'p'.repeat(87)}','${'a'.repeat(22)}',0,'x','t','t');
  INSERT INTO account_password_resets(token_hash,account_id,line_sub,auth_version,expires_at) VALUES ('${'d'.repeat(64)}','${syn('account', 1)}','SYNTHETIC-U001',0,9999999999999);
  INSERT INTO privacy_acknowledgements(account_id,version,language,acknowledged_at) VALUES ('${syn('account', 1)}','x','zh-TW','t');
  INSERT INTO line_bindings(line_user_id,member_id,bound_at) VALUES ('SYNTHETIC-U001','${syn('member', 1)}','t');
  UPDATE activities SET cover_key='activity-covers/x.png',cover_type='image/png',cover_size=1 WHERE id='${syn('activity', 1)}'`);
const claimPath = async (person, member) => new URL((await person.call('/api/admin/member-profiles/' + member + '/claim', {})).url).pathname;
const visitor = browser('visitor');
await visitor.raw(await claimPath(boss, syn('member', 81)));
assert.equal(await visitor.line('U-visitor'), '/register');
await boss.call('/api/admin/races/' + syn('race', 1) + '/links', { member_id: syn('member', 2), days: 7 });
// 舊賽事欄位與附件：網站不再寫入，資料表仍在
db.exec(`INSERT INTO race_fields(id,race_id,label,field_type,created_at,updated_at) VALUES ('f1','${syn('race', 1)}','舊欄位','text','t','t');
  INSERT INTO race_field_values(id,entry_id,field_id,value,created_at,updated_at) VALUES ('v1','${syn('entry', 1001)}','f1','x','t','t');
  INSERT INTO race_attachments(id,entry_id,field_id,object_key,filename,content_type,size,uploaded_by,created_at,updated_at) VALUES ('ra','${syn('entry', 1001)}','f1','race-attachments/old/x.pdf','x.pdf','application/pdf',1,'x','t','t')`);
// Grinder：互相有興趣，並有人隱藏
await recordChart(one);
await joinGrinder(one, 'c.png'); await joinGrinder(two, 'd.png');
const swipe = async (person, target) => { await person.call('/api/match/cards'); return person.call('/api/match/swipes', { ref: row('SELECT ref FROM match_people WHERE account_id=?', target).ref, like: true }); };
await swipe(alice, syn('account', 2)); await swipe(two, uuid(2));
await swipe(alice, uuid(3));
db.exec(`INSERT INTO match_access VALUES ('${syn('account', 1)}'); INSERT INTO match_hidden VALUES ('${uuid(3)}','${syn('account', 1)}','hide','t')`);
// 划船路線：模擬隊員上傳的、真人掛在模擬船次的
await one.call('/api/routes', route('2026-12-20', '模擬路線'));
await bob.call('/api/routes', route('2026-12-18', '模擬甲船'));
db.exec(`UPDATE row_routes SET boat_id='${syn('boat', 1)}' WHERE label='模擬甲船'`);
db.exec(`INSERT INTO ai_connections(id,account_id,auth_version,client_name,client_hash,redirect_uri,created_at) VALUES ('ai-sim','${syn('account', 1)}',1,'合成 AI','h','https://ai.invalid/cb','2099-01-01'),('ai-real','${uuid(3)}',1,'合成 AI','h','https://ai.invalid/cb','2099-01-01')`);
original.ai_connections.push(...all("SELECT * FROM ai_connections WHERE id='ai-real'").map(item => JSON.stringify(item)));
await one.call('/api/feedback', { text: '模擬隊員的具名意見', anonymous: false });
for (const key of referenced()) if (!files.has(key)) files.set(key, 'x');

// 真人互相有興趣、真人的路線是真人之間的資料，要保留；先記到比對基準。
const kept = snapshot();
original.match_swipes.push(...kept.match_swipes.filter(item => !item.includes('ffff2026')));
original.row_routes.push(...all("SELECT * FROM row_routes WHERE label='模擬甲船'").map(item => JSON.stringify({ ...item, boat_id: null })));
original.row_routes.sort();
db.exec("DELETE FROM login_limits WHERE scope NOT GLOB '*ffff2026*' AND scope NOT GLOB 'account:syn-*'");

// ---- 涵蓋範圍 ----
const touched = tables.filter(name => kept[name].some(item => !original[name].includes(item)));
assert.deepEqual(tables.filter(name => !touched.includes(name) && !unaffected[name]), [], '這些資料表沒有模擬資料，無法確認會不會漏清；請在上方讓模擬隊員用一次');
assert.deepEqual(Object.keys(unaffected).filter(name => !tables.includes(name)), []);

// ---- 清除：先列檔案，再清資料庫 ----
const listed = all(objectsSql).map(item => Object.values(item)[0]);
db.exec(cleanupSql());
for (const key of listed) files.delete(key);
const cleaned = snapshot();
for (const name of tables.filter(name => name !== 'audit_log')) assert.deepEqual(cleaned[name], original[name], name + '：模擬資料沒清乾淨，或動到真人資料');
assert.deepEqual(all('PRAGMA foreign_key_check'), []);
assert.deepEqual([...files.keys()].sort(), originalFiles, 'R2 只剩真人的檔案');
assert.deepEqual([...referenced()].filter(key => !files.has(key)), [], '沒有刪到還在使用的檔案');
assert.ok(Object.values(row(previewSql())).every(value => value === 0));
const { 划船路線: leftRoutes, ...leftItems } = row(leftoverSql);
assert.deepEqual(leftRoutes.split('、').sort(), ['2026-12-18 模擬甲船', '2026-12-19 正式船']);
assert.deepEqual(leftItems, { 公告: '正式公告', 活動與採買: null, 活動分類: null, 賽事: '正式賽事', 收費項目: '正式隊費', 賽季: null, 練習日: null, 船次的場次: null,
  '意見（則）': 2, 有效的全隊註冊連結: 0, '隊員（人）': 3, '帳號（個）': 3 });
db.exec(cleanupSql()); // 重複執行沒有作用
assert.deepEqual(snapshot().dispatch_members, original.dispatch_members);
// D1 一次最多合併 5 段 SELECT，SQLite 本身不會擋。
for (const part of objectsSql.split(/\bUNION SELECT\b/)) assert.ok(part.split('UNION').length <= 5);

// ---- 導入：先用全隊註冊連結註冊，再匯入名單，最後認領 ----
await alice.call('/api/me/home');
const invite = new URL((await boss.call('/api/admin/registration-link', { days: 30 })).url).pathname;
const person = n => ({ name: '合成名單' + String(n).padStart(3, '0'), nickname: '名單' + n });
async function register(path, n, extra = {}) {
  const client = browser('person-' + n);
  await client.raw(path);
  assert.equal(await client.line('U-person-' + n), '/register');
  const { claim } = await client.call('/api/register');
  await client.call('/api/register', { username: 'person-' + n, password: 'person-password', privacy_version: env.RP_PRIVACY_NOTICE, ...person(n), weight: '60', preference: 'L', contact: '0900000000', nationality: 'TW', sex: 'female', birthday: '1995-05-05',
    ...(claim ? { member_version: claim.member_version } : {}), ...extra });
  return client;
}
for (const n of [1, 2, 3]) await register(invite, n);
assert.equal(count('dispatch_members'), 6);
// 與後台「匯入隊員」相同：一次送出，伺服器處理不完的自動續送。
const list = Array.from({ length: 100 }, (_, index) => ({ ...person(index + 1), weight: '60', preference: 'L', update: false }));
const refused = [];
let requests = 0;
for (let queue = list; queue.length; requests++) {
  const { results } = await boss.call('/api/admin/dispatch/members/import', { items: queue.slice(0, 80) });
  refused.push(...results.filter(item => item.error && !item.unprocessed).map(item => queue[item.index].nickname));
  const left = new Set(results.filter(item => item.unprocessed).map(item => item.index));
  assert.ok(left.size < results.length);
  queue = [...queue.slice(0, 80).filter((_, index) => left.has(index)), ...queue.slice(80)];
}
assert.deepEqual(refused, ['名單1', '名單2', '名單3'], '已註冊的人不會再多一份主檔，匯入結果逐一列出');
assert.equal(count('dispatch_members'), 103);
// 名單上還沒註冊的人用認領連結，接上匯入的主檔。
for (const n of [50, 100]) {
  const member = row('SELECT id,serial_no FROM dispatch_members WHERE nickname=?', person(n).nickname);
  await register(await claimPath(boss, member.id), n);
  assert.deepEqual([row('SELECT member_id FROM accounts WHERE username=?', 'person-' + n).member_id, row('SELECT serial_no FROM dispatch_members WHERE id=?', member.id).serial_no], [member.id, member.serial_no]);
}
assert.deepEqual([count('dispatch_members'), count('accounts'), row('SELECT count(*)-count(DISTINCT name) AS n FROM dispatch_members').n, row('SELECT count(*)-count(DISTINCT serial_no) AS n FROM dispatch_members').n], [103, 8, 0, 0], '沒有重複隊員');
assert.deepEqual(all('PRAGMA foreign_key_check'), []);
console.log(`通過：清除模擬資料（${tables.length} 張表、${listed.length} 個檔案）後只剩真人資料；註冊、匯入 100 人（${requests} 次請求）與認領沒有重複隊員。`);
