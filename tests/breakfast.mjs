// 抽早餐：名單、公休、公平、不連續重複、登入限制、選單入口，以及分享文字。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import worker from '../dist/server/index.js';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { browserI18n } from './i18n-context.mjs';

const root = new URL('../', import.meta.url);
const placesSource = readFileSync(new URL('modules/breakfast/places.js', root), 'utf8');
// 單獨執行，沒有 document 也沒有 t：用到任何一個就會出錯，確保 Worker 也能用。
const { places, dateOf, open, draw, piers, normalize } = new Function(placesSource + '\nreturn { places: breakfastPlaces, dateOf: breakfastDate, open: openBreakfasts, draw: drawBreakfast, piers: breakfastPiers, normalize: breakfastWithPiers };')();
const names = list => list.map(({ name }) => name);

// ---- 名單 ----
assert.equal(places.length, 11);
assert.equal(new Set(names(places)).size, 11, '店名不重複，才能用店名當上一間');
for (const { name, address, map, opensAt, closedDays, note } of places) {
  assert.ok(name && address && typeof note === 'string', name);
  assert.match(map, /^https:\/\/maps\.(app\.goo\.gl|google\.com)\//, name);
  assert.ok(opensAt === null || /^\d{1,2}:\d{2}$/.test(opensAt), name);
  assert.ok(closedDays.every(day => Number.isInteger(day) && day >= 0 && day <= 6), name);
}
assert.deepEqual(Object.fromEntries(places.filter(place => place.opensAt).map(place => [place.name, place.opensAt])), { 五年九班: '7:30', 'INTRO Kitchen': '10:00' });

// ---- 碼頭：共用店仍只有一張籤，舊名單可無痛使用 ----
assert.deepEqual(piers, ['sanjiaodu', 'bailing', 'dajia']);
assert.ok(places.every(place => place.piers.length && place.piers.every(pier => piers.includes(pier))));
const sharedShop = places.find(place => place.piers.length > 1);
const saturday = '2026-12-26';
assert.equal(open(saturday).filter(place => place.name === sharedShop.name).length, 1);
for (const pier of sharedShop.piers) assert.equal(open(saturday, places, pier).filter(place => place.name === sharedShop.name).length, 1);
for (const pier of piers) {
  const pool = open(saturday, places, pier);
  assert.ok(pool.length);
  let last = null;
  for (let index = 0; index < 100; index++) {
    const next = draw(saturday, last, places, pier);
    assert.ok(pool.includes(next));
    if (pool.length > 1) assert.notEqual(next, last);
    last = next;
  }
}
const { piers: oldPiers, ...oldShop } = sharedShop;
assert.deepEqual(normalize(oldShop).piers, oldPiers);
const unknown = normalize({ ...oldShop, name: '舊自訂店' });
assert.deepEqual(unknown.piers, []);
assert.equal(open(saturday, [unknown]).length, 1);
assert.equal(draw(saturday, null, [unknown], 'dajia'), null);
assert.equal(draw('2026-12-30', null, [sharedShop], sharedShop.piers[0]), null);
assert.deepEqual(normalize({ ...oldShop, piers: [] }).piers, []);

// ---- 公休與台灣日期 ----
const closed = date => names(places).filter(name => !names(open(date)).includes(name));
assert.deepEqual(closed('2026-12-28'), ['永和中西豆漿'], '週一');
assert.deepEqual(closed('2026-12-29'), ['好晨食早午餐'], '週二');
assert.deepEqual(closed('2026-12-30'), ['小菠蘿3號店', '嚐聚，葫蘆 早午餐', '新四海永和豆漿大王'], '週三');
for (const date of ['2026-12-31', '2027-01-01', '2026-12-26', '2026-12-27']) assert.deepEqual(closed(date), [], date);
assert.equal(dateOf(Date.parse('2026-12-29T15:59:59Z')), '2026-12-29', '台灣 23:59');
assert.equal(dateOf(Date.parse('2026-12-29T16:00:00Z')), '2026-12-30', '台灣午夜就換日');

// ---- 抽籤：只抽有開的、機會相同、不連續重複 ----
const rounds = 22000;
const tally = {};
for (let index = 0; index < rounds; index++) { const { name } = draw('2026-12-26'); tally[name] = (tally[name] ?? 0) + 1; }
assert.equal(Object.keys(tally).length, 11);
for (const [name, count] of Object.entries(tally)) assert.ok(Math.abs(count - rounds / 11) < 300, name + ' 抽到 ' + count + ' 次，應接近 2000'); // 約 7 個標準差
let previous = null;
for (let index = 0; index < 3000; index++) {
  const next = draw('2026-12-30', index % 2 ? previous : previous?.name);
  assert.ok(!next.closedDays.includes(3), next.name + ' 週三公休');
  assert.notEqual(next.name, previous?.name, '物件或店名都能避開上一間');
  previous = next;
}
const only = list => new Function(placesSource.replace(/const breakfastPlaces = \[[\s\S]*?\n\];/, 'const breakfastPlaces = ' + JSON.stringify(list) + ';') + '\nreturn drawBreakfast;')();
assert.equal(only([{ name: '甲', closedDays: [] }])('2026-12-26', '甲').name, '甲', '只剩一間有開時才會重複');
assert.equal(only([{ name: '甲', closedDays: [6] }])('2026-12-26'), null, '都沒開');
assert.match(readFileSync(new URL('dist/server/index.js', root), 'utf8'), /function drawBreakfast\(date, previous = null, places = breakfastPlaces, pier = ''\)/, 'Worker 也有抽籤函式');

// ---- 登入才能看；入口只在個人選單 LINE Bot 下面 ----
const db = new DatabaseSync(':memory:');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => { const handle = db.prepare(query); return handle.columns().length ? { results: handle.all(...args), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } }; };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const env = { DB: { prepare: statement, batch: async list => list.map(item => item.run()) }, RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
[['member', 'member', 0], ['captain', 'super', 0], ['fresh', 'member', 1]].forEach(([name, role, change], index) => db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,'',?,1,?,?)").run('00000000-0000-4000-8000-00000000000' + index, name, role, passwordHashOf('synthetic-pass'), change));
const get = (path, cookie) => worker.fetch(new Request('https://test.invalid' + path, { headers: cookie ? { Cookie: cookie } : {} }), env);
const signIn = async username => (await worker.fetch(new Request('https://test.invalid/api/session', { method: 'POST', headers: { Origin: 'https://test.invalid', 'Sec-Fetch-Site': 'same-origin', 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password: 'synthetic-pass' }) }), env)).headers.get('Set-Cookie').split(';')[0];
for (const cookie of [null, await signIn('fresh')]) { // 還沒改初始密碼的人視同訪客
  const page = await (await get('/breakfast', cookie)).text();
  assert.match(page, /href="\/home\?next=\/breakfast"/);
  assert.doesNotMatch(page, /breakfast-app|breakfast\.(js|css)/, '沒登入看不到抽籤');
}
for (const name of ['member', 'captain']) {
  const cookie = await signIn(name);
  const page = await (await get('/breakfast', cookie)).text();
  assert.match(page, /src="\/breakfast\.js\?v=[0-9a-f]{12}" defer/);
  assert.match(page, /id="breakfast-app"/);
  for (const path of ['/home', '/official', '/members', '/central']) {
    const accountMenu = (await (await get(path, cookie)).text()).match(/data-account-menu[\s\S]*?<div class="account-panel">([\s\S]*?)<\/header>/)[1];
    const links = [...accountMenu.matchAll(/<a href="([^"]+)"/g)].map(([, href]) => href);
    assert.ok(links.includes('https://line.me/R/ti/p/@838rusyp'), name + ' ' + path + ' 保留 LINE Bot 入口');
    assert.equal(links.filter(href => href === '/breakfast').length, 1, name + ' ' + path + ' 只有選單一個入口');
  }
}
assert.match((await get('/breakfast.css')).headers.get('Content-Type'), /^text\/css/);

// ---- 分享文字、重抽次數、幾點後才開 ----
function page(code) {
  const parts = {};
  const part = selector => parts[selector] ??= { innerHTML: '', textContent: '', focus() {} };
  const handlers = {};
  const shared = [];
  const app = { ...part('app'), classList: { contains: () => false }, querySelector: part, addEventListener: (type, handler) => { handlers[type] = handler; } };
  part('[data-panel]').querySelector = part;
  const context = { document: { querySelector: () => app }, matchMedia: () => ({ matches: true }), scrollTo() {}, crypto, navigator: { share: async ({ text }) => { shared.push(text); } } };
  vm.runInNewContext(browserI18n(code) + placesSource + '\n;const draws = []; drawBreakfast = () => draws.shift();' + readFileSync(new URL('modules/breakfast/client.js', root), 'utf8') + '\n;globalThis.queue = draws; globalThis.list = breakfastPlaces;', context);
  const press = name => handlers.click({ target: { closest: selector => selector === '[data-' + name + ']' } });
  return { press, shared, selectPier: value => handlers.change({ target: { matches: selector => selector === '[data-pier]', value } }), panel: () => part('[data-panel]').innerHTML, queue: list => context.queue.push(...list.map(name => context.list.find(place => place.name === name))) };
}
const filtered = page('zh-TW');
assert.match(filtered.panel(), /<option value="">全部<\/option>/);
filtered.selectPier('dajia');
assert.match(filtered.panel(), /value="dajia" selected/);
filtered.queue(['五年九班']);
await filtered.press('draw');
assert.match(filtered.panel(), /五年九班/);
filtered.selectPier('');
assert.doesNotMatch(filtered.panel(), /五年九班/);
const zh = page('zh-TW');
zh.queue(['INTRO Kitchen', '五年九班', '永和中西豆漿']);
await zh.press('draw');
assert.match(zh.panel(), /INTRO Kitchen[\s\S]*10:00 後才開/);
assert.doesNotMatch(zh.panel(), /重抽/);
await zh.press('share');
assert.equal(zh.shared.pop(), '🥢 今天練完吃：INTRO Kitchen\n📍 基河路300巷21號 https://maps.google.com/maps?cid=14511622611058876583\n彩虹重擊抽早餐', '沒有重抽就不寫次數');
await zh.press('draw'); await zh.press('draw'); await zh.press('share');
assert.equal(zh.shared.pop(), '🥢 今天練完吃：永和中西豆漿\n📍 通河街11號 https://maps.google.com/maps?cid=14087897341630915984\n重抽 2 次才認命｜彩虹重擊抽早餐');
assert.match(zh.panel(), /已重抽 2 次/);
assert.doesNotMatch(zh.panel(), /後才開/);
for (const code of ['en', 'ja', 'th', 'ko']) {
  const other = page(code);
  other.queue(['小菠蘿3號店']);
  await other.press('draw'); await other.press('share');
  assert.match(other.shared[0], /小菠蘿3號店\n📍 華齡街70號 https:\/\/maps\.app\.goo\.gl\/z4XJqWHA1MrbnaEE7\n/, code + ' 店名與地址維持中文');
}
// ---- 幹部編輯名單：隊員只能看，新增、修改、刪除、重複、欄位與同時編輯 ----
const send = async (cookie, method = 'GET', body, origin = 'https://test.invalid') => { const response = await worker.fetch(new Request('https://test.invalid/api/breakfast', { method, headers: { ...(cookie ? { Cookie: cookie } : {}), Origin: origin, 'Sec-Fetch-Site': 'same-origin', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }), env); return { status: response.status, data: await response.json() }; };
const [member, captain] = [await signIn('member'), await signIn('captain')];
const shop = { name: '合成早餐店', address: '合成路1號', map: '合成早餐店\nhttps://maps.app.goo.gl/synthetic?g_st=ac', opensAt: '09:30', closedDays: [2, 1], note: '', piers: ['bailing', 'sanjiaodu', 'bailing'] };
assert.equal((await send(null)).status, 401);
const seen = (await send(member)).data;
assert.deepEqual([seen.places.length, seen.can_edit], [11, false], '還沒改過時是預設名單');
for (const method of ['PUT', 'DELETE']) assert.equal((await send(member, method, shop)).status, 403, '隊員不能改');
assert.equal((await send(captain, 'PUT', shop, 'https://evil.invalid')).status, 403);
const added = (await send(captain, 'PUT', shop)).data;
assert.deepEqual([added.can_edit, added.places.length, added.places.at(-1)], [true, 12, { name: '合成早餐店', address: '合成路1號', map: 'https://maps.app.goo.gl/synthetic?g_st=ac', opensAt: '9:30', closedDays: [1, 2], note: '', piers: ['sanjiaodu', 'bailing'] }], '只取網址，時間與公休整理過');
assert.equal((await send(captain, 'PUT', { ...shop, name: ' 合成早餐店 ' })).status, 409, '不重複新增');
for (const bad of [{ name: '' }, { address: '' }, { map: '' }, { map: 'http://x.test/' }, { map: 'javascript:alert(1)' }, { opensAt: '25:00' }, { closedDays: [7] }, { piers: ['fake'] }, { piers: 'dajia' }, { closedDays: [0, 1, 2, 3, 4, 5, 6] }, { name: '店'.repeat(25) }, { map: 'https://maps.google.com/' + '%E6'.repeat(200) }])
  assert.equal((await send(captain, 'PUT', { ...shop, name: '另一間', ...bad })).status, 400, JSON.stringify(bad).slice(0, 60));
const { piers: _shopPiers, ...shopWithoutPiers } = shop;
const changed = (await send(captain, 'PUT', { ...shopWithoutPiers, original: '合成早餐店', name: '合成新店名', opensAt: '', closedDays: [] })).data.places;
assert.deepEqual([changed.length, changed.at(-1).name, changed.at(-1).opensAt], [12, '合成新店名', null]);
assert.deepEqual(changed.at(-1).piers, ['sanjiaodu', 'bailing'], '舊客戶端未帶碼頭不清除分類');
assert.equal((await send(captain, 'PUT', { ...shop, original: '合成新店名', name: '五年九班' })).status, 409, '改名不能撞到別間');
assert.equal((await send(captain, 'PUT', { ...shop, original: '合成早餐店' })).status, 404);
assert.equal((await send(captain, 'DELETE', { name: '五年九班' })).data.places.length, 11);
assert.equal((await send(captain, 'DELETE', { name: '五年九班' })).status, 404);
assert.ok(!(await send(member)).data.places.some(({ name }) => name === '五年九班'), '隊員看到新的名單');
const batch = env.DB.batch; // 讀取後、寫入前被別人改過
env.DB.batch = async list => { env.DB.batch = batch; db.exec("UPDATE site_settings SET value='[]' WHERE key='breakfast.places'"); return batch(list); };
assert.equal((await send(captain, 'DELETE', { name: '合成新店名' })).status, 409, '不蓋掉別人剛改的');
assert.deepEqual((await send(member)).data.places, [], '全部刪掉就是空的，不會跑回預設');
assert.deepEqual(db.prepare("SELECT actor,action,target FROM audit_log WHERE action LIKE 'breakfast.%' ORDER BY id").all().map(row => Object.values(row).join()), ['captain,breakfast.saved,合成早餐店', 'captain,breakfast.saved,合成新店名', 'captain,breakfast.removed,五年九班']);
console.log('通過：早餐名單、公休、台灣日期、公平、不連續重複、登入限制、選單入口、分享文字與幹部編輯。');
