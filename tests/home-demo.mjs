// 隊員首頁展示資料：在公測合成資料上建立、以網站程式核對首頁各摘要、走一次展示操作，再清除。時鐘固定在展示當天。
// 傳入資料庫檔案路徑時，改為核對該檔案（例如匯出的正式站合成資料），不重新建立。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { seedSql, cleanupSql, objectsSql, previewSql, syntheticId, passwordHashOf } from '../scripts/synthetic/members.mjs';
import { demoImages, homeDemoSql, homeDemoClearSql, homeDemoObjectsSql } from '../scripts/synthetic/home-demo.mjs';
import { completeRaceData } from './race-ready.mjs';
import { demoImage } from '../scripts/synthetic/covers.mjs';

const RealDate = Date;
let clock = RealDate.parse('2026-12-23T14:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const existing = process.argv[2];
const db = new DatabaseSync(existing ?? ':memory:');
db.exec('PRAGMA foreign_keys=ON');
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(item => ({ ...item })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const files = new Map(), pushed = [];
const env = { DB: { prepare: statement, batch: list => { db.exec('BEGIN'); try { const result = list.map(item => item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } } },
  ATTACHMENTS: { get: async key => files.has(key) ? { body: files.get(key) } : null, put: async (key, value) => { files.set(key, value); }, delete: async key => { files.delete(key); } } };
globalThis.fetch = async url => { pushed.push(String(url)); throw new Error('展示資料不得呼叫外部服務'); };
const get = (query, ...args) => db.prepare(query).get(...args);

const images = await Promise.all(demoImages.map((_, index) => demoImage(index)));
for (const [index, image] of images.entries()) {
  assert.deepEqual([...image.slice(0, 4)], [137, 80, 78, 71]);
  assert.ok(image.length < 100000);
  files.set(demoImages[index], image);
}
const sizes = images.map(image => image.length);
const apply = () => db.exec(homeDemoSql({ sizes, now: '2026-12-23T06:00:00.000Z' }));
let before;
if (!existing) {
  for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
  db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('real-1','真人','真人',60,'L',1,'',1)");
  db.exec("INSERT INTO river_cameras(id,location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active) VALUES ('pb048','百齡','百齡','','','','https://example.invalid/i','https://example.invalid/w','','','image',1,1)");
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES ('real-account','real-user','','member',1,?,0,'real-1')").run(passwordHashOf('local-check'));
  db.exec("INSERT INTO fee_items(id,name,default_amount,created_at,updated_at) VALUES ('00000000-0000-4000-8000-000000000001','真實隊費',500,'t','t');INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at) VALUES ('00000000-0000-4000-8000-000000000001','real-1','t','t')");
  db.exec(seedSql({ password: 'member-password', now: '2026-12-22T10:00:00.000Z' }));
  // 正式站的批次沒有賽季、活動與計費：移除 seed 的這一部分，船次的教練、舵手也改回只有姓名。
  db.exec(homeDemoClearSql().split('\n').filter(text => !text.includes('notices') && !text.includes('notifications')).join('\n').replaceAll('05-0000000009??', '05-0000000000[12]?').replaceAll('03-0000000009??', '03-000000000003').replaceAll('0000000009??', '0000000000??').replaceAll('synthetic-demo', 'none'));
  db.exec(`UPDATE dispatch_boats SET details=json_remove(details,'$.coachId','$.helmId') WHERE id='${syntheticId('boat', 1)}'`);
  for (const n of [4, 5]) db.exec(`DELETE FROM dispatch_publications WHERE id='${syntheticId('publication', n)}';DELETE FROM dispatch_boats WHERE id='${syntheticId('boat', n)}';DELETE FROM dispatch_practices WHERE id='${syntheticId('practice', n - 1)}'`);
  assert.deepEqual([get('SELECT count(*) n FROM seasons').n, get('SELECT count(*) n FROM activities').n, get("SELECT count(*) n FROM race_events").n], [0, 0, 2]);
  assert.throws(() => homeDemoSql({ sizes: [1] }));
  before = Object.values(get(previewSql()));
  apply();
}
const tables = ['practice_intentions', 'practice_attendance', 'activity_registrations', 'fee_entries', 'fee_entry_changes', 'notifications', 'notices', 'dispatch_publications', 'content_translations', 'race_entries', 'member_race_attachments'];
const counts = () => tables.map(name => get('SELECT count(*) n FROM ' + name).n);
if (!existing) { const first = counts(); apply(); assert.deepEqual(counts(), first, '重跑不重複新增'); }
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);

// ---- 真人不受影響：應收、意願、報名、出席與通知都只有合成隊員，沒有推播訂閱與自動通知 ----
for (const [table, scope] of [['fee_entries', "fee_id GLOB '*-0000000009??'"], ['fee_entry_changes', "fee_id GLOB '*-0000000009??'"], ['practice_intentions', '1'], ['practice_attendance', '1'], ['activity_registrations', '1']]) assert.equal(get(`SELECT count(*) n FROM ${table} WHERE ${scope} AND member_id NOT GLOB 'ffff2026-*'`).n, 0, table);
assert.equal(get("SELECT count(*) n FROM notifications WHERE event_key GLOB 'synthetic:home:*' AND account_id NOT GLOB 'ffff2026-*'").n, 0);
assert.equal(get('SELECT count(*) n FROM push_subscriptions').n, 0);
assert.equal(get('SELECT (SELECT count(*) FROM practice_days WHERE auto_notify_from IS NOT NULL)+(SELECT count(*) FROM activities WHERE auto_notify_from IS NOT NULL) n').n, 0);
assert.equal(get("SELECT count(*) n FROM site_settings WHERE key='schedule.notifications' AND json_extract(value,'$.mode')<>'off'").n, 0, '自動通知維持停用');
for (const [table, column] of [['activities', 'title'], ['seasons', 'name'], ['race_events', 'name'], ['notices', 'title'], ['fee_items', 'name']]) assert.equal(get(`SELECT count(*) n FROM ${table} WHERE id GLOB 'ffff2026-*' AND ${column} NOT LIKE '【模擬】%'`).n, 0, table + ' 標示為模擬');

// ---- 以網站程式核對 ----
for (const n of [1, 18]) db.prepare("UPDATE accounts SET password_hash=? WHERE id=?").run(passwordHashOf('local-check'), syntheticId('account', n));
db.prepare("UPDATE accounts SET role='super' WHERE id=?").run(syntheticId('account', 18));
clock = RealDate.parse('2026-12-25T10:00:00+08:00');
async function call(cookie, path, body, method, language) {
  const headers = new Headers({ Origin: 'https://test.invalid', 'Sec-Fetch-Site': 'same-origin' });
  if (cookie) headers.set('Cookie', cookie + (language ? '; rp_lang=' + language : ''));
  if (body) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { headers, method: method ?? (body ? 'POST' : 'GET'), body: body && JSON.stringify(body) }), env);
  assert.ok(response.ok, path + ' ' + response.status + ' ' + (response.ok ? '' : await response.clone().text()).slice(0, 300));
  return response;
}
const data = async (...args) => (await call(...args)).json();
const login = async n => (await call(null, '/api/session', { username: typeof n === 'string' ? n : get('SELECT username FROM accounts WHERE id=?', syntheticId('account', n)).username, password: 'local-check' })).headers.get('Set-Cookie').split(';')[0];
const me = await login(1), captain = await login(18);
const home = () => data(me, '/api/me/home');
let view = await home();
assert.deepEqual([view.next_practice.state, view.next_practice.date, view.next_practice.starts, view.next_practice.boat], ['published', '2026-12-26', '07:00', '模擬甲船']);
assert.deepEqual([view.pending_races, view.fees], [2, { count: 1, total: 600 }], '兩場待確認賽事、三次練習 600 元');
assert.equal(view.next_practice.forecast_place?.name, '百齡', '天氣地點');
assert.deepEqual(view.activities.items.map(item => [item.title.slice(4), item.kind, item.my_status, item.state]), [['兩天一夜隊遊', 'general', null, 'open'], ['陸上體能工作坊', 'general', null, 'open'], ['春季龍舟錦標賽', 'race', null, 'open'], ['端午盃龍舟賽', 'race', null, 'open'], ['新年迎新茶會', 'general', 'joined', 'open'], ['冬季聚餐', 'general', 'joined', 'open']], '還沒回覆的在前');
const titled = name => view.activities.items.find(item => item.title === '【模擬】' + name);
for (const [index, item] of [...view.activities.items].sort((a, b) => a.start_date.localeCompare(b.start_date)).entries()) {
  const cover = await call(me, item.cover_url);
  assert.equal(cover.headers.get('Content-Type'), 'image/png');
  assert.equal(Number(cover.headers.get('Content-Length')), existing ? get('SELECT cover_size n FROM activities WHERE cover_key=?', demoImages[index + 1]).n : sizes[index + 1]);
}
const stats = await data(me, '/api/me/training/stats');
assert.deepEqual([stats.days, stats.stats.season_rate, stats.stats.excused], [{ held: 6, pending: 0, cancelled: 0 }, { count: 5, days: 6, percent: 83.3 }, 1], '出席率 5/6');
assert.deepEqual(stats.live, { count: 8, days: 10, percent: 80, present: 5, planned: 3 }, '即時出席率：已出席 5 日＋會到 3 日，不參加 1 日');
const { boats: [boat, ...more] } = await data(me, '/api/me/boats');
assert.deepEqual([more.length, boat.name, boat.roles, boat.coach, boat.helm, boat.seats.length, boat.weights.missing], [0, '模擬甲船', ['L1'], '模擬阿豆', '模擬大豆', 20, 0]);
assert.ok(boat.helm_weight > 0 && boat.seats.every(seat => seat.weight > 0));
const calendar = async () => (await data(me, '/api/me/calendar?from=2026-12-01&to=2027-01-31')).entries;
let entries = await calendar();
assert.deepEqual(entries.filter(item => item.source === 'practice' && item.date < '2026-12-25').map(item => item.attendance), ['present', 'present', 'present', 'excused', 'present', 'present'], '過去的練習日帶出席結果');
const states = () => entries.filter(item => item.source === 'practice' && item.date > '2026-12-25').map(item => item.status === 'cancelled' ? 'cancelled' : item.intention.response);
assert.deepEqual(states(), ['yes', 'no', 'yes', 'maybe', 'cancelled', 'cancelled', 'yes', null, null, null, null, null], '四種意願與停練');
assert.deepEqual(entries.filter(item => item.source !== 'practice').map(item => [item.source, item.date]), [['boat', '2026-12-26'], ['activity', '2027-01-02'], ['activity', '2027-01-08']], '活動只列已報名');
const notes = await data(me, '/api/notifications');
assert.deepEqual([notes.items.filter(item => item.title.startsWith('【模擬】') && !item.title.includes('通知 ')).length], [5]);
assert.ok(notes.items.some(item => item.read_at) && notes.items.some(item => !item.read_at));
assert.ok((await data(me, '/api/me/notices')).notices.filter(item => item.id.endsWith('90' + item.id.slice(-1))).length === 4);
// 應收與網站計算一致：以相同設定重新套用沒有任何變動。
const [season] = (await data(captain, '/api/admin/fees/seasons')).seasons;
assert.equal((await data(captain, '/api/admin/fees/seasons/' + season.id, { daily_rate: season.daily_rate, season_cap: season.season_cap, active: true, version: season.version, preview: true }, 'PUT')).effect.changed, 0);
assert.equal(get("SELECT count(*) n FROM activity_registrations g JOIN fee_activities f ON f.activity_id=g.activity_id LEFT JOIN fee_entries e ON e.fee_id=f.fee_id AND e.member_id=g.member_id WHERE COALESCE(e.amount_override,0)<>CASE WHEN g.status='joined' THEN COALESCE(g.fee_amount,0) ELSE 0 END").n, 0);
assert.equal((await data(captain, '/api/me/home')).pending_races, 2);

// ---- 展示操作 ----
const fill = async (date, response) => { const entry = (await calendar()).find(item => item.source === 'practice' && item.date === date); await data(me, '/api/me/training/intentions', { items: [{ day_id: entry.intention.day_id, response, version: entry.intention.version }] }, 'PUT'); return (await home()).fees.total; };
assert.deepEqual([await fill('2027-01-17', 'yes'), await fill('2027-01-23', 'yes'), await fill('2027-01-24', 'yes'), await fill('2027-01-24', null), await fill('2027-01-23', null)], [800, 1000, 1000, 1000, 800], '每次 200，封頂 1,000');
// 即時出席率：填寫的回應直接帶新的數字。
const live = async (date, response) => { const entry = (await calendar()).find(item => item.source === 'practice' && item.date === date); const { attendance } = await data(me, '/api/me/training/intentions', { items: [{ day_id: entry.intention.day_id, response, version: entry.intention.version }] }, 'PUT'); return [attendance.count, attendance.days, attendance.percent]; };
assert.deepEqual([await live('2027-01-17', 'yes'), await live('2027-01-23', 'yes'), await live('2027-01-24', 'yes'), await live('2027-01-24', 'no'), await live('2027-01-24', null), await live('2027-01-23', null)], [[9, 11, 81.8], [10, 12, 83.3], [11, 13, 84.6], [10, 13, 76.9], [10, 12, 83.3], [9, 11, 81.8]], '手卡的即時出席率');
const trip = titled('兩天一夜隊遊');
const join = async (activity, status, option) => { const { activity: current } = await data(me, '/api/activities/' + activity.id); await data(me, '/api/me/activities/' + activity.id + '/registration', { status, version: current.my_version, ...(option ? { fee_option_id: option.id, fee_amount: option.amount } : {}) }, 'PUT'); view = await home(); entries = await calendar(); return [view.fees.total, view.pending_races, entries.some(item => item.key === 'activity:' + activity.id)]; };
assert.deepEqual(await join(trip, 'joined', trip.fee.options.find(item => item.amount === 2400)), [3200, 2, true], '四人房 2,400 並進入行事曆');
assert.deepEqual(await join(trip, 'declined'), [800, 2, false]);
assert.deepEqual((await data(me, '/api/activities/' + titled('春季龍舟錦標賽').id)).activity.race.missing, ['居住地址', '身分證件正面', '身分證件反面'], '001 有證號與選手證照片，報名前還要補地址與證件');
completeRaceData(db, "id='" + db.prepare("SELECT member_id FROM accounts WHERE username='syn-member-001'").get().member_id + "'");
const race = titled('春季龍舟錦標賽');
assert.deepEqual((await join(race, 'joined', race.fee.options[0])).slice(0, 2), [1300, 1], '賽事報名後待確認減一');
await join(race, 'declined');
// 採買：另一份可重複執行的 SQL；登記、統計、還原 001 都與手卡的數字相同。
if (!existing) {
  const orderSql = readFileSync(new URL('scripts/synthetic/demo-order.sql', root), 'utf8'), resetSql = readFileSync(new URL('scripts/synthetic/demo-reset-001.sql', root), 'utf8');
  const paid = (await home()).fees.total;
  db.exec(orderSql); db.exec(orderSql);
  const gear = '/api/activities/ffff2026-0006-4000-8013-000000000907';
  const report = async () => { const { people, count, total } = (await data(captain, gear.replace('/api/', '/api/admin/'))).orders; return [people, count, total]; };
  assert.deepEqual(await report(), [12, 23, 22600]);
  assert.equal(get("SELECT count(*) n FROM activity_registrations g JOIN fee_activities f ON f.activity_id=g.activity_id JOIN fee_entries e ON e.fee_id=f.fee_id AND e.member_id=g.member_id WHERE g.activity_id LIKE '%8013-000000000907' AND e.amount_override=g.fee_amount AND g.fee_amount=(SELECT sum(unit_price*quantity) FROM activity_order_lines l WHERE l.activity_id=g.activity_id AND l.member_id=g.member_id)").n, 12, '合計、明細與應收一致');
  const { activity: order } = await data(me, gear);
  const [shirt, paddle] = order.fee.items;
  const lines = [{ item_id: shirt.id, size_id: shirt.sizes[1].id, quantity: 2 }, { item_id: paddle.id, size_id: paddle.sizes[1].id, quantity: 1 }];
  await data(me, gear.replace('/api/', '/api/me/') + '/registration', { status: 'joined', version: 0, lines, fee_amount: 3700 }, 'PUT');
  assert.deepEqual([(await home()).fees.total - paid, await report()], [3700, [13, 26, 26300]]);
  db.exec(orderSql); assert.deepEqual(await report(), [13, 26, 26300], '重跑不影響現場登記');
  db.exec(resetSql); assert.deepEqual([(await home()).fees.total, await report()], [600, [12, 23, 22600]], '還原 001');
}
for (const path of ['/api/admin/training/seasons', '/api/admin/dispatch/state', '/api/admin/activities', '/api/admin/fees', '/api/admin/notices', '/api/admin/member-profiles', '/api/admin/training/stats']) await call(captain, path);
// 幹部首頁「今天要處理」：件數與最早日期。
if (!existing) {
  const todo = async () => (await data(captain, '/api/admin/today')).items.map(item => [item.key, item.count, item.date]);
  assert.deepEqual(await todo(), [['attendance', 0, null], ['boats', 1, '2027-01-02'], ['fees', 0, null]]);
  const finalized = db.prepare("SELECT id,attendance_finalized_at AS at FROM practice_days WHERE practice_date IN ('2026-12-13','2026-12-20')").all();
  db.exec("UPDATE practice_days SET attendance_finalized_at=NULL WHERE practice_date IN ('2026-12-13','2026-12-20')");
  const reviewed = get('SELECT fee_id,member_id FROM fee_entries WHERE paid_at IS NOT NULL LIMIT 1');
  db.prepare("UPDATE fee_entries SET review_reason='amount_changed' WHERE fee_id=? AND member_id=?").run(reviewed.fee_id, reviewed.member_id);
  assert.deepEqual(await todo(), [['attendance', 2, '2026-12-13'], ['boats', 1, '2027-01-02'], ['fees', 1, null]], '還沒到的練習不算');
  for (const day of finalized) db.prepare('UPDATE practice_days SET attendance_finalized_at=? WHERE id=?').run(day.at, day.id);
  db.prepare('UPDATE fee_entries SET review_reason=NULL WHERE fee_id=? AND member_id=?').run(reviewed.fee_id, reviewed.member_id);
}
const translated = get("SELECT count(*) n FROM content_translations WHERE status='done' AND title IS NOT NULL").n;
if (translated) for (const language of ['en', 'ja', 'th', 'ko']) assert.ok((await data(me, '/api/me/home', undefined, 'GET', language)).notices.items.some(item => item.translation), language);
assert.deepEqual(pushed, []);

// ---- 清除 ----
if (!existing) {
  assert.deepEqual(db.prepare(homeDemoObjectsSql).all().map(item => item.object_key).sort(), [...demoImages].sort());
  assert.ok(demoImages.every(key => db.prepare(objectsSql).all().some(item => Object.values(item)[0] === key)), '既有 cleanup 也會列出檔案');
  db.exec(homeDemoClearSql());
  const left = Object.values(get(previewSql()));
  assert.deepEqual(left.slice(0, 9), before.slice(0, 9), '只移除展示資料，合成隊員、帳號、賽事與船次保留');
  assert.equal(get("SELECT (SELECT count(*) FROM seasons)+(SELECT count(*) FROM activities)+(SELECT count(*) FROM fee_seasons)+(SELECT count(*) FROM activity_categories) n").n, 0);
  // 真人經網站操作展示內容：照一般規則產生應收，三處金額一致；清除後應收、異動、繳費證明、報名與通知都不殘留，正式收費項目不動。
  const orderSql = readFileSync(new URL('scripts/synthetic/demo-order.sql', root), 'utf8');
  apply(); db.exec(orderSql);
  const person = await login('real-user'), realFees = () => db.prepare("SELECT * FROM fee_entries WHERE member_id='real-1' ORDER BY fee_id").all().map(item => ({ ...item }));
  const untouched = realFees();
  assert.equal(untouched.length, 1);
  const owes = async () => { const [own, fees] = [await data(person, '/api/me/home'), await data(person, '/api/fees')]; assert.deepEqual(own.fees, fees.summary); return [own.fees.count, own.fees.total - 500, fees.items.map(item => item.name).filter(name => !name.startsWith('【模擬】')).length]; };
  const days = (await data(person, '/api/me/training')).days.filter(day => day.state === 'open').slice(0, 6);
  const answered = await data(person, '/api/me/training/intentions', { items: days.map(day => ({ day_id: day.id, response: 'yes', version: 0 })) }, 'PUT');
  assert.deepEqual([days.length, answered.fees.map(fee => fee.amount), await owes()], [6, [1000], [2, 1000, 1]], '練習費照一般規則，封頂 1,000');
  const signUp = async (id, body) => { const { activity } = await data(person, '/api/activities/' + id); await data(person, '/api/me/activities/' + id + '/registration', { version: activity.my_version, ...body }, 'PUT'); return owes(); };
  const plan = trip.fee.options[0], raceFee = race.fee.options[0];
  assert.deepEqual(await signUp(trip.id, { status: 'joined', fee_option_id: plan.id, fee_amount: plan.amount }), [3, 1000 + plan.amount, 1]);
  // 報名賽事要先有完整參賽資料。
  db.exec("INSERT INTO member_profiles(member_id,contact,created_at,updated_at) VALUES ('real-1','','t','t') ON CONFLICT DO NOTHING; UPDATE member_profiles SET contact='0000000009',nationality='TW',sex='male',birthday='1990-01-01',emergency_contact_name='合成',emergency_contact_phone='0000000008' WHERE member_id='real-1'");
  completeRaceData(db, "id='real-1'");
  assert.deepEqual(await signUp(race.id, { status: 'joined', fee_option_id: raceFee.id, fee_amount: raceFee.amount }), [4, 1000 + plan.amount + raceFee.amount, 1], '賽事');
  assert.deepEqual(await signUp(race.id, { status: 'declined' }), [3, 1000 + plan.amount, 1]);
  const gearId = 'ffff2026-0006-4000-8013-000000000907', [shirt] = (await data(person, '/api/activities/' + gearId)).activity.fee.items;
  const lines = quantity => ({ status: 'joined', lines: [{ item_id: shirt.id, size_id: shirt.sizes[0].id, quantity }], fee_amount: shirt.amount * quantity });
  assert.deepEqual(await signUp(gearId, lines(2)), [4, 1000 + plan.amount + shirt.amount * 2, 1]);
  assert.deepEqual(await signUp(gearId, lines(1)), [4, 1000 + plan.amount + shirt.amount, 1], '改數量不重複計費');
  // 先前（12/23～12/25）報名而沒有應收的真人：重新套用同一段計算補上，跑幾次都一樣。
  const charged = realFees();
  db.exec("DELETE FROM fee_entries WHERE member_id='real-1' AND fee_id GLOB 'ffff2026-*'; DELETE FROM fee_entry_changes WHERE member_id='real-1'");
  let [rule] = (await data(captain, '/api/admin/fees/seasons')).seasons;
  for (let times = 0; times < 2; times++) { await data(captain, '/api/admin/fees/seasons/' + rule.id, { daily_rate: 200, season_cap: 1000, active: true, version: rule.version }, 'PUT'); [rule] = (await data(captain, '/api/admin/fees/seasons')).seasons; }
  assert.deepEqual([realFees().map(item => item.amount_override), get("SELECT count(*) n FROM fee_entry_changes WHERE member_id='real-1'").n], [[untouched[0].amount_override, 1000], 1], '補算一次');
  await signUp(trip.id, { status: 'declined' }); await signUp(trip.id, { status: 'joined', fee_option_id: plan.id, fee_amount: plan.amount });
  await signUp(gearId, lines(3)); await signUp(gearId, lines(1));
  assert.deepEqual(realFees().map(item => [item.fee_id, item.amount_override]), charged.map(item => [item.fee_id, item.amount_override]));
  await call(captain, '/api/admin/fees/' + syntheticId('fee', 1) + '/entries', { member_ids: ['real-1'] });
  // 真人在模擬項目與正式項目都上傳了證明：清除時只列出模擬項目的檔案。
  db.prepare("UPDATE fee_entries SET paid_at='t',paid_amount=1000,proof_key='fee-proofs/demo-real' WHERE member_id='real-1' AND fee_id=?").run(syntheticId('fee', 910));
  db.prepare("UPDATE fee_entries SET proof_key='fee-proofs/keep' WHERE member_id='real-1' AND fee_id=?").run(untouched[0].fee_id);
  untouched[0].proof_key = 'fee-proofs/keep';
  for (const query of [homeDemoObjectsSql, objectsSql]) { const keys = db.prepare(query).all().map(item => Object.values(item)[0]); assert.ok(keys.includes('fee-proofs/demo-real') && !keys.includes('fee-proofs/keep')); }
  assert.ok(get("SELECT count(*) n FROM fee_entry_changes WHERE member_id='real-1'").n > 0);
  // 現場以後台替展示活動新設收費：收費項目是新編號，仍要一併清除。
  const free = titled('新年迎新茶會'), detail = (await data(captain, '/api/admin/activities/' + free.id)).activity;
  await data(captain, '/api/admin/activities/' + free.id + '/fees', { mode: 'priced', version: detail.fee?.version ?? 1, options: [{ name: '現場新增', amount: 100 }] }, 'PUT');
  assert.equal(get("SELECT count(*) n FROM fee_items WHERE id NOT GLOB 'ffff2026-*'").n, 2);
  db.prepare("INSERT INTO notifications(account_id,type,title,body,target_url,event_key,created_at) VALUES ('real-account','activity.published','t','b',?,'k','t'),('real-account','other','t','b','/home','keep','t')").run('/activities?id=' + trip.id);
  db.exec(homeDemoClearSql());
  for (const table of ['seasons', 'practice_days', 'practice_intentions', 'practice_attendance', 'fee_seasons', 'fee_activities', 'fee_activity_options', 'activities', 'activity_registrations', 'activity_registration_changes']) assert.equal(get('SELECT count(*) n FROM ' + table).n, 0, table);
  assert.deepEqual([db.prepare("SELECT id FROM fee_items WHERE id NOT GLOB 'ffff2026-*'").all().map(item => item.id), get("SELECT count(*) n FROM fee_items WHERE id GLOB '*-0000000009??' OR name GLOB 'synthetic:*'").n, realFees().filter(item => item.fee_id !== syntheticId('fee', 1))], [['00000000-0000-4000-8000-000000000001'], 0, untouched]);
  assert.equal(get("SELECT count(*) n FROM fee_entry_changes WHERE member_id='real-1'").n + get('SELECT count(*) n FROM activity_order_lines').n, 0, '異動與採買明細一併清除');
  assert.deepEqual(db.prepare("SELECT event_key FROM notifications WHERE account_id='real-account'").all().map(item => item.event_key), ['keep']);
  apply();
  db.exec(cleanupSql());
  assert.ok(Object.values(get(previewSql())).every(value => value === 0), '既有 cleanup 一併清除');
  assert.deepEqual(db.prepare('SELECT id FROM dispatch_members').all().map(item => item.id), ['real-1']);
  assert.deepEqual(realFees(), untouched, 'cleanup 後真人只剩正式收費項目，內容不變');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
}
console.log('通過：隊員首頁展示資料的摘要一致性、現場操作與清除。' + (existing ? '（既有資料庫）譯文 ' + translated + ' 種' : ''));
