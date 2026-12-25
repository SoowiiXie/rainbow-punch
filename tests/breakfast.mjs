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
const { places, dateOf, open, draw } = new Function(placesSource + '\nreturn { places: breakfastPlaces, dateOf: breakfastDate, open: openBreakfasts, draw: drawBreakfast };')();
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
assert.match(readFileSync(new URL('dist/server/index.js', root), 'utf8'), /function drawBreakfast\(date, previous = null\)/, 'Worker 也有抽籤函式');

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
  assert.match(page, /src="\/breakfast\.js" defer/);
  assert.match(page, /id="breakfast-app"/);
  for (const path of ['/home', '/official', '/members', '/central']) {
    const links = [...(await (await get(path, cookie)).text()).replace(/<svg[^]*?<\/svg>/g, '').matchAll(/<a href="([^"]+)"[^>]*>(?:LINE Bot|抽早餐)<\/a>/g)].map(([, href]) => href);
    assert.deepEqual(links.slice(-2), ['https://line.me/R/ti/p/@838rusyp', '/breakfast'], name + ' ' + path + ' 排在 LINE Bot 下面');
    assert.equal(links.filter(href => href === '/breakfast').length, 1, name + ' ' + path + ' 只有選單一個入口');
  }
}
assert.match((await get('/breakfast.css')).headers.get('Content-Type'), /^text\/css/);

// ---- 分享文字、重抽次數、幾點後才開 ----
function page(code) {
  const parts = {};
  const part = selector => parts[selector] ??= { innerHTML: '', textContent: '', focus() {} };
  let click;
  const shared = [];
  const app = { ...part('app'), classList: { contains: () => false }, querySelector: part, addEventListener: (_, handler) => { click = handler; } };
  part('[data-panel]').querySelector = part;
  const context = { document: { querySelector: () => app }, matchMedia: () => ({ matches: true }), scrollTo() {}, crypto, navigator: { share: async ({ text }) => { shared.push(text); } } };
  vm.runInNewContext(browserI18n(code) + placesSource + '\n;const draws = []; drawBreakfast = () => draws.shift();' + readFileSync(new URL('modules/breakfast/client.js', root), 'utf8') + '\n;globalThis.queue = draws; globalThis.list = breakfastPlaces;', context);
  const press = name => click({ target: { closest: selector => selector === '[data-' + name + ']' } });
  return { press, shared, panel: () => part('[data-panel]').innerHTML, queue: list => context.queue.push(...list.map(name => context.list.find(place => place.name === name))) };
}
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
console.log('通過：早餐名單、公休、台灣日期、公平、不連續重複、登入限制、選單入口與分享文字。');
