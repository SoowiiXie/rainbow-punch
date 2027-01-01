// 2.0 第七階段 7-7：隊員首頁摘要、待確認賽事、費用、活動與公告範圍、導覽與畫面。全部使用合成資料與固定時鐘。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-01-09T07:30:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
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
const env = { DB: { prepare: statement, batch: statements => { db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } } } };
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
for (const n of [1, 2, 3]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,61.5,'L',?,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, Number(n !== 3), n);
const people = { one: ['member', 'm1'], two: ['member', 'm2'], paused: ['member', 'm3'], plain: ['admin', 'm2'], unlinked: ['admin', null], owner: ['super', null] };
db.exec('DROP INDEX IF EXISTS accounts_member_id_unique');
const hash = passwordHashOf('synthetic-pass');
Object.entries(people).filter(([name]) => name !== 'plain').forEach(([name, [role, member]], index) => db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), 'user-' + name, role, hash, member));
const cookies = {};
async function call(actor, path, status = 200, method = 'GET', body) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin' });
  if (cookies[actor]) headers.set('Cookie', cookies[actor]);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies.last = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
for (const name of ['one', 'two', 'paused', 'unlinked', 'owner']) { await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies.last; }
const home = (name, query = '') => call(name, '/api/me/home' + query);

// ---- 空狀態與權限 ----
await call(null, '/api/me/home', 401);
await call('one', '/api/me/home', 405, 'POST', {});
let view = await home('one');
assert.deepEqual([view.member.nickname, view.next_practice, view.pending_races, view.fees, view.activities, view.notices, view.reminders], ['暱稱1', { state: 'none' }, 0, { count: 0, total: 0 }, { items: [], total: 0 }, { items: [], total: 0 }, []]);
view = await home('unlinked');
assert.deepEqual([view.member, view.next_practice, view.pending_races, view.fees, view.account], [null, null, null, null, { username: 'user-unlinked', staff: true }], '沒有連結主檔');

// ---- 下一次練習：意願、已公布船次、當天結束、取消 ----
db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,created_at,updated_at) VALUES (?,'合成賽季','2027-01-01','2027-03-31','active','{}','t','t')").run(uuid(90));
const day = (n, date, status = 'scheduled') => db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,status,closes_at,created_at,updated_at) VALUES (?,?,?,'合成碼頭',?,?,'t','t')").run(uuid(100 + n), uuid(90), date, status, new RealDate(date + 'T00:00:00+08:00').toISOString());
day(1, '2027-01-09'); day(2, '2027-01-10'); day(3, '2027-01-16'); day(4, '2027-01-17', 'cancelled'); day(5, '2027-01-23');
assert.deepEqual((await home('one')).next_practice, { state: 'unfilled', count: 3 }, '只算還能填的日期');
assert.equal((await home('paused')).next_practice.state, 'none', '停用隊員不能填寫，不提示');
const reply = (member, n, response) => db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,responded_at,updated_at) VALUES (?,?,?,'t','t')").run(uuid(100 + n), member, response);
reply('m1', 2, 'no'); reply('m1', 3, 'yes'); reply('m1', 4, 'yes'); reply('m2', 2, 'maybe');
assert.deepEqual((await home('one')).next_practice, { state: 'pending', date: '2027-01-16', venue: '合成碼頭', forecast_place: null, live_place: null }, '不參加與已取消的日期不算；地點對不上時不猜天氣');
assert.equal((await home('two')).next_practice.state, 'unfilled', '尚未確定不算參加');
const boat = (id, date, starts, ends, members, visible = 1) => {
  db.prepare("INSERT OR IGNORE INTO dispatch_practices(id,date,venue,venue_key,starts,ends,notes) VALUES (?,?,'大佳','大佳',?,?,'')").run('p' + date + starts, date, starts, ends);
  const seats = members.map((member, index) => ({ side: 'L', row: index + 1, name: '暱稱', memberId: member, weight: 61.5, preference: 'L' }));
  db.prepare("INSERT INTO dispatch_boats(id,practice_id,name_key,details,seats,snapshot_id) VALUES (?,?,?,'{}','[]',?)").run(id, 'p' + date + starts, id, 's' + id);
  db.prepare("INSERT INTO dispatch_publications VALUES (?,?,'t',?,?)").run('s' + id, id, visible, JSON.stringify({ boat: { id, name: id, rows: 5, seats }, practice: { id: 'p' + id, date, venue: '大佳', starts, ends, notes: '' } }));
};
boat('早船', '2027-01-09', '08:00', '09:30', ['m1']); boat('晚船', '2027-01-09', '10:00', '11:30', ['m1']); boat('別人的船', '2027-01-09', '08:00', '09:30', ['m2']); boat('未公開船', '2027-01-10', '08:00', '09:30', ['m1'], 0);
const next = async () => { const { state, date, starts, boat: name } = (await home('one')).next_practice; return [state, date, starts, name]; };
assert.deepEqual(await next(), ['published', '2027-01-09', '08:00', '早船']);
at('2027-01-09T09:40'); assert.deepEqual(await next(), ['published', '2027-01-09', '10:00', '晚船']);
at('2027-01-09T12:00'); assert.deepEqual(await next(), ['pending', '2027-01-16', undefined, undefined], '當天的船都結束後換下一次');
db.exec(`UPDATE practice_days SET status='cancelled' WHERE id='${uuid(101)}'`);
at('2027-01-09T07:30'); assert.equal((await next())[1], '2027-01-16', '練習取消的船次不算');
// ---- 天氣地點：沿用河道監控的地點與座標，超出預報範圍、停用或同時符合兩處都不提供 ----
const place = async venue => { db.prepare('UPDATE practice_days SET venue=? WHERE id=?').run(venue, uuid(103)); return (await home('one')).next_practice.forecast_place; };
const camera = (id, location, active = 1) => db.prepare("INSERT INTO river_cameras(id,location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active) VALUES (?,?,?,'','','','','','','','pending',0,?)").run(id, location, location + '測試點', active);
db.exec('DELETE FROM river_cameras'); camera('pb048', '百齡'); camera('dajia', '大佳'); camera('pb113', '三腳渡', 0); camera('other', '沒有座標');
assert.equal((await place('百齡碼頭')).name, '百齡');
assert.ok(Number.isFinite((await place('大佳')).latitude));
for (const venue of ['三腳渡', '沒有座標', '其他地點', '', '百齡或大佳']) assert.equal(await place(venue), null, venue);
// 「現場」要開的河道分頁：涵蓋所有啟用中的地點，也不受預報天數限制。
const live = async venue => { await place(venue); return (await home('one')).next_practice.live_place; };
assert.deepEqual([await live('百齡碼頭'), await live('沒有座標'), await live('三腳渡'), await live('其他地點'), await live(''), await live('百齡或大佳')], ['百齡', '沒有座標', null, null, null, null]);
await place('百齡碼頭');
at('2026-12-31T08:00'); { const { forecast_place, live_place } = (await home('one')).next_practice; assert.deepEqual([forecast_place, live_place], [null, '百齡'], '超過 16 天沒有預報，但仍開對分頁'); }
at('2027-01-09T07:30');

// ---- 待確認賽事與缺件提醒是兩件事 ----
const activity = (n, kind, title, fields = {}) => { const row = { id: uuid(200 + n), kind, title, venue: '集合地點', status: 'published', registration_closes_at: '2027-02-01T00:00:00.000Z', created_at: 't', updated_at: 't', cancelled_at: fields.status === 'cancelled' ? 't' : null, ...fields };
  db.prepare(`INSERT INTO activities(${Object.keys(row).join(',')}) VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values(row));
  if (kind === 'race') db.prepare("INSERT INTO race_events(id,name,activity_id,created_at,updated_at) VALUES (?,?,?,'t','t')").run(uuid(300 + n), title, row.id);
  return row.id; };
const joined = activity(1, 'race', '已報名賽事', { start_date: '2027-03-01' });
const declined = activity(2, 'race', '不參加賽事', { start_date: '2027-03-02' });
activity(3, 'race', '未回覆賽事', { start_date: '2027-03-03' });
activity(4, 'race', '尚未開放', { start_date: '2027-03-04', registration_opens_at: '2027-01-20T00:00:00.000Z' });
activity(5, 'race', '已截止', { start_date: '2027-03-05', registration_closes_at: '2027-01-02T00:00:00.000Z' });
activity(6, 'race', '草稿賽事', { status: 'draft' });
activity(7, 'race', '取消賽事', { status: 'cancelled', start_date: '2027-03-06' });
for (const [id, status] of [[joined, 'joined'], [declined, 'declined']]) db.prepare("INSERT INTO activity_registrations(activity_id,member_id,status,responded_at,updated_at) VALUES (?,'m1',?,'t','t')").run(id, status);
db.prepare("INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES (?,?,'m1','t','t')").run(uuid(400), uuid(301));
view = await home('one');
assert.equal(view.pending_races, 1, '只算開放中且沒有回覆的賽事');
assert.match(view.reminders.find(item => item.key === 'races').items[0], /已報名賽事：尚缺/, '缺件留在提醒');
assert.equal((await home('two')).pending_races, 3);

// ---- 活動：最多八張、排序、已結束與取消、圖片與無圖 ----
activity(8, 'general', '昨日聚餐', { start_date: '2027-01-08' });
activity(9, 'general', '今日聚餐', { start_date: '2027-01-09', description: '內部說明' });
db.prepare("UPDATE activities SET cover_key='activity-covers/abcdef123456.png',cover_type='image/png',cover_size=9 WHERE id=?").run(uuid(209));
activity(10, 'general', '日期未定');
view = await home('one');
assert.deepEqual([view.activities.items.map(item => item.title), view.activities.total], [['今日聚餐', '未回覆賽事', '日期未定', '已報名賽事', '不參加賽事', '尚未開放', '已截止'], 7], '還沒回覆的在前，其餘由近到遠');
assert.match(view.activities.items[0].cover_url, /^\/api\/activities\//);
assert.equal(view.activities.items[1].cover_url, null);
assert.equal((await home('unlinked')).activities.total, 7);
db.prepare("INSERT INTO activity_registrations(activity_id,member_id,status,responded_at,updated_at) VALUES (?,'m1','joined','t','t')").run(uuid(207));
assert.equal((await home('one')).activities.total, 8, '報名過的活動取消後仍看得到');

// ---- 費用：沿用財務判斷 ----
const fee = (n, name, amount, kind = 'required', active = 1) => db.prepare("INSERT INTO fee_items(id,name,default_amount,fee_kind,active,created_at,updated_at) VALUES (?,?,?,?,?,'t','t')").run(uuid(n), name, amount, kind, active);
const owe = (n, member, { paid = null, override = null } = {}) => db.prepare("INSERT INTO fee_entries(fee_id,member_id,created_at,updated_at,paid_at,paid_amount,amount_override) VALUES (?,?,'t','t',?,?,?)").run(uuid(n), member, paid, paid && 500, override);
fee(80, '隊費', 1200); fee(81, '已繳', 500); fee(82, '自願', 600, 'voluntary'); fee(83, '停用', 300, 'required', 0); fee(84, '免繳', 100); fee(85, '調整', 900);
owe(80, 'm1'); owe(81, 'm1', { paid: 't' }); owe(82, 'm1'); owe(83, 'm1'); owe(84, 'm1', { override: 0 }); owe(85, 'm1', { override: 250 }); owe(80, 'm2');
assert.deepEqual([(await home('one')).fees, (await home('two')).fees], [{ count: 2, total: 1450 }, { count: 1, total: 1200 }], '自願、已繳、停用與免繳都不算');
assert.deepEqual((await home('one')).dues.map(item => [item.name, item.due]), [['隊費', 1200], ['調整', 250]], '圖卡只列本人未登記的指定款項');

// ---- 公告範圍；單一來源失敗不影響其他 ----
for (const [scope, title, pinned] of [['public', '公開公告', 0], ['member', '隊內公告', 1], ['staff', '幹部公告', 0]]) db.prepare("INSERT INTO notices(id,title,body,category,publish_date,pinned,visible,created_at,created_by,updated_at,updated_by,audience,viewer_scope) VALUES (?,?,'內容','其他','2027-01-01',?,1,'t','t','t','t','shared',?)").run(scope, title, pinned, scope);
assert.deepEqual((await home('one')).notices.items.map(item => item.title), ['隊內公告', '公開公告'], '置頂在前');
assert.deepEqual((await home('unlinked')).notices.items.map(item => item.title).sort(), ['公開公告', '幹部公告', '隊內公告'].sort());
view = await home('one');
assert.doesNotMatch(JSON.stringify(view), /暱稱2|合成真名|61\.5|別人的船|未公開船|草稿賽事|內部說明|m2/, '不含他人與未公布資料');
db.exec('ALTER TABLE notices RENAME TO notices_x');
const errorLog = console.error; console.error = () => {};
view = await home('one');
console.error = errorLog;
db.exec('ALTER TABLE notices_x RENAME TO notices');
assert.deepEqual([view.notices, view.fees.count, view.next_practice.state], [null, 2, 'pending']);

// ---- 頁面與導覽 ----
const page = await call('one', '/home');
assert.match(await call(null, '/river'), /河道監控/);
assert.deepEqual([...page.matchAll(/<script src="\/(\w+)\.js\?v=[0-9a-f]{12}" defer>/g)].map(match => match[1]), ['navigation', 'notifications', 'home', 'boats', 'calendar', 'attendance', 'members'], 'members.js 最後執行');
assert.doesNotMatch(page, /暱稱|隊內公告|隊費|晚船/, 'HTML 不含個人資料');
for (const name of ['home', 'boats', 'calendar', 'attendance']) assert.ok((await call(null, '/' + name + '.js')).length > 500);
const header = html => html.match(/<header[\s\S]*?<\/header>/)[0];
const shown = html => [...header(html).match(/<nav aria-label="網站導覽">([\s\S]*?)<\/nav>/)[1].matchAll(/<a ([^>]*)>/g)].filter(([, attributes]) => !/ hidden/.test(attributes)).map(([, attributes]) => attributes.match(/href="([^"]+)"/)[1]);
assert.deepEqual([shown(await call(null, '/official')).length, shown(page), shown(await call('unlinked', '/home')), shown(await call('owner', '/central'))], [4, ['/home'], ['/home', '/central'], ['/home', '/central']]);
for (const [path, shown] of [['/', true], ['/official', true], ['/home', false], ['/training', false], ['/river', false]]) assert.equal(/<footer>/.test(await call('one', path)), shown, path + ' 的頁尾');
for (const path of ['/fees', '/training', '/attendance']) assert.match(header(await call('one', path)), /<a href="\/home" aria-current="page"/, path + ' 屬於隊員專區');
assert.doesNotMatch(header(await call('one', '/river')), /<a href="\/home" aria-current="page"/, '河道是公開頁面，不標為隊員專區');
assert.doesNotMatch(await call(null, '/official'), /id="notices"/);
assert.equal((await call('one', '/api/notifications/count')).name, '暱稱1');
assert.equal((await call('owner', '/api/notifications/count')).name, 'user-owner');

// ---- 畫面：以最小 DOM 檢查各區塊與元件掛載 ----
const source = browserI18n() + ['modules/translation/display.js', 'modules/activities/cards.js', 'modules/river/conditions.js', 'modules/river/forecast.js', 'modules/notices/view.js', 'modules/home/member-home.js'].map(path => readFileSync(new URL(path, root), 'utf8')).join('\n');
let weatherCalls = 0;
let weatherFails = false;
async function render(data, { search = '', one = null } = {}) {
  let opened = null;
  const mounted = [];
  const component = name => ({ mount: (target, options) => { mounted.push([name, JSON.stringify(options ?? null)]); } });
  const weather = { textContent: '', innerHTML: '' };
  const node = { innerHTML: '', closest: () => ({ classList: { add() {} } }), querySelector: selector => selector === '[data-home-weather]' ? weather : selector, addEventListener() {} };
  const context = { window: { rpBoats: component('boats'), rpCalendar: component('calendar'), rpAttendance: component('attendance') }, document: { body: { dataset: {} }, addEventListener() {} }, URL, URLSearchParams, AbortSignal, Date, console,
    location: { search }, fetch: async url => { if (String(url).startsWith('/api')) { const single = url.startsWith('/api/me/notices/'); assert.ok(single || url === '/api/me/home', '首頁不載入全部公告：' + url); return { ok: !single || Boolean(one), json: async () => single ? { notice: one } : data }; } weatherCalls++; return { ok: !weatherFails, json: async () => ({ daily: { weather_code: [61], temperature_2m_min: [15], temperature_2m_max: [18], precipitation_probability_max: [70], wind_gusts_10m_max: [30] } }) }; } };
  context.window.window = context.window;
  vm.runInNewContext(source, context);
  const notices = context.window.rpNotices;
  context.window.rpNotices = { ...notices, open: (dialog, item) => { opened = item.id; } };
  await context.window.rpHome.mount(node);
  await new Promise(resolve => setImmediate(resolve));
  return { notices, opened, html: node.innerHTML, mounted, weather: weather.innerHTML || weather.textContent };
}
let { html, mounted, weather } = await render(await home('one'));
assert.match(weather, /小雨 15–18 °C<\/strong><small>降雨 70% · <a href="https:\/\/open-meteo\.com\/"/, '天氣旁一定要有來源連結'); assert.match(html, /class="home-live" href="\/river\?place=%E7%99%BE%E9%BD%A1" aria-label="現場（河道監控）"/);
assert.doesNotMatch(html, /iframe|river-weather|camera/, '首頁不嵌入攝影機');
weatherFails = true; assert.equal((await render(await home('one'))).weather, '天氣預報暫時無法取得'); weatherFails = false;
assert.match((await render({ ...await home('one'), next_practice: { state: 'none' } })).html, /class="home-live" href="\/river" /, '沒有下一次練習就開第一頁');
weatherCalls = 0; assert.equal((await render({ ...await home('one'), next_practice: { state: 'pending', date: '2027-01-16', venue: '其他', forecast_place: null } })).weather, ''); assert.equal(weatherCalls, 0, '沒有對應地點就不查詢');
assert.deepEqual(mounted, [['boats', '{"days":7,"history":false,"compact":true}'], ['calendar', 'null'], ['attendance', '{"compact":true}']]);
({ html, mounted } = await render(await home('one')));
assert.match(html, /嗨，暱稱1[\s\S]*1\/16（六）[\s\S]*時間待公布/);
assert.match(html, /待確認賽事<\/span><strong>1</); assert.match(html, /NT\$ 1,450/);
// 活動與繳費：應繳款項與要回覆的活動交錯，最多八張；公告只在下面逐行列出，不佔圖卡。
const cards = [...html.matchAll(/class="news-card" data-kind="(\w+)"[\s\S]*?<strong>([^<]*)<\/strong>[\s\S]*?class="news-action" data-state="\w+">([^<]*)</g)].map(match => match.slice(1));
assert.deepEqual(cards.map(([kind, title]) => kind + title).slice(0, 4), ['due隊費', 'general今日聚餐', 'due調整', 'race未回覆賽事']); assert.equal(cards.length, 8); assert.match(html, /news-amount">NT\$ 1,200</); assert.match(html, /href="\/fees\?fee=/);
assert.match(html, /隊內公告<\/h2>[\s\S]*class="home-notice-row"[\s\S]*活動與繳費/, '公告在活動與繳費之前（阿水 2026/12/26）');
assert.match(html, /全部活動（8）/); assert.match(html, /<img src="\/api\/activities\//); assert.match(html, /class="home-todo" href="\/race-entry"/); assert.doesNotMatch(html, /class="home-todo" href="\/fees"/);
({ html, mounted } = await render(await home('unlinked')));
// 沒有連結主檔（含舊的超管帳號）：區塊與入口都在，只是沒有本人資料。
assert.deepEqual(mounted, [['boats', '{"days":7,"history":false,"compact":true}'], ['calendar', 'null'], ['attendance', '{"compact":true}']]);
for (const text of ['還沒有連結隊員資料', '本週槳次表', '個人行事曆', '練習意願', '查看練習日']) assert.match(html, new RegExp(text));
assert.doesNotMatch(html, /其他功能/, '首頁不再放其他功能區，入口都在個人選單（2026/12/26）');
assert.doesNotMatch(html, /未繳費用|暱稱\d/);
({ html } = await render({ ...await home('one'), activities: { items: [], total: 0 }, notices: { items: Array.from({ length: 5 }, (_, n) => ({ title: '<b>標題' + n + '</b>', body: '字'.repeat(80), category: '其他', publish_date: '2027-01-01', viewer_scope: 'member' })), total: 5 }, fees: null, pending_races: null }));
assert.match(html, /全部活動（0）/); assert.equal((html.match(/class="home-notice-row"/g) ?? []).length, 5); assert.match(html, /class="home-todo" href="\/fees"/, '小卡讀不到金額時才在待辦列出'); assert.doesNotMatch(html, /<b>標題/);
assert.match(html, /未繳費用<\/span><strong>—</, '讀取失敗不顯示 0 元'); assert.match(html, /查看全部公告/, '有公告就永遠顯示全部公告連結（阿水 2026/12/26）');
const one = { id: 'n1', title: '<b>新</b>', body: '內容', category: '其他', publish_date: '2026-01-01', viewer_scope: 'member' };
const crowded = { ...await home('one'), notices: { items: [one], total: 8 } };
({ html } = await render(crowded));
assert.match(html, /<a class="home-notice-all" href="\/notices">查看全部公告（共 8 則）/); assert.doesNotMatch(html, /<b>新/);
// 點通知：首頁五則內、較舊或已結束的都打得開；看不到的停在首頁。
const older = { ...one, id: 'n9', ended: true };
assert.equal((await render(crowded, { search: '?notice=n1' })).opened, 'n1');
assert.equal((await render(crowded, { search: '?notice=n9', one: older })).opened, 'n9');
assert.equal((await render(crowded, { search: '?notice=gone' })).opened, null);

// ---- 公告搜尋與標示 ----
const { notices: noticeView } = await render(crowded);
const camp = { title: '寒訓 Camp 集合', body: '第一行\n早上六點到<碼頭>集合，自備 ＡＢＣ 水壺', category: '練習通知', translation: { title: 'Winter training', body: 'Meet at the dock at six' } };
const hit = (query, item = camp) => noticeView.matches(item, noticeView.terms(query));
for (const query of ['', '  ', 'camp', 'CAMP 水壺', '練習　碼頭', 'abc', 'winter 碼頭', 'dock']) assert.ok(hit(query), query + ' 找得到：原文、譯文、分類，不分大小寫與全形半形');
for (const query of ['camp 泳池', '水 壺 夏訓']) assert.ok(!hit(query), query + ' 要每個詞都符合');
assert.equal(noticeView.mark('<碼頭>集合碼頭', noticeView.terms('碼頭 頭>')), '&lt;<mark>碼頭&gt;</mark>集合<mark>碼頭</mark>');
assert.equal(noticeView.mark('帶 ＡＢＣ&', noticeView.terms('abc')), '帶 <mark>ＡＢＣ</mark>&amp;');
assert.equal(noticeView.mark('<i>', []), '&lt;i&gt;');
assert.match(noticeView.excerpt(camp, noticeView.terms('水壺')), /lang="zh-Hant-TW">…[\s\S]*<mark>水壺<\/mark>/, '只有原文符合時改列原文');
assert.match(noticeView.excerpt(camp, noticeView.terms('dock')), /^<span class="notice-excerpt">[\s\S]*<mark>dock<\/mark>/);
assert.match(noticeView.excerpt(camp, []), /Meet at the dock at six/);
assert.match(noticeView.tags({ pinned: 1, ended: true }), /已結束/); assert.doesNotMatch(noticeView.tags({ pinned: 1, ended: true }), /置頂/);
console.log('通過：首頁摘要、下一次練習、待確認賽事與缺件區別、費用、活動與公告範圍、未連結帳號、簡化導覽、元件整合與空狀態。');
