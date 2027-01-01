// 7-11 國際化：語系資源一致、缺漏回退、語系切換，以及切換語言不影響權限、業務資料、金額與既有契約。
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { browserI18n, i18n, manifest, root, usedKeys } from './i18n-context.mjs';

const read = path => readFileSync(root + '/' + path, 'utf8');
const { languages, texts, keys } = i18n;
const codes = languages.map(language => language.code);
const others = codes.filter(code => code !== 'zh-TW');

// ---- 語系資源 ----
assert.deepEqual(codes, ['zh-TW', 'en', 'ja', 'th', 'ko'], '第一個語言是預設與回退語言');
const parameters = text => [...new Set([...text.matchAll(/\{(\w+)/g)].map(match => match[1]))].sort().join();
const tags = text => [...text.matchAll(/<\/?\w+/g)].map(match => match[0]).sort().join();
const problems = [];
for (const [key, values] of Object.entries(texts)) {
  if (!/^[a-z]+\.[a-z0-9_]+$/.test(key)) problems.push(key + '：代號格式不符');
  if (values.length !== codes.length) problems.push(key + '：應有 ' + codes.length + ' 個語言');
  values.forEach((value, index) => {
    if (!value) problems.push(key + '：缺少 ' + codes[index]);
    else if (parameters(value) !== parameters(values[0])) problems.push(key + '：' + codes[index] + ' 的參數與繁體中文不同');
    else if (tags(value) !== tags(values[0])) problems.push(key + '：' + codes[index] + ' 的標籤與繁體中文不同');
    if (/[①-⑳]|undefined|\bTODO\b/.test(value)) problems.push(key + '：' + codes[index] + ' 有未完成的內容');
  });
}
assert.deepEqual(problems, [], '五個語言都有相同的 key、參數與標籤');
const used = new Set([...keys.front, ...keys.admin, ...keys.server, ...keys.match]);
assert.deepEqual(Object.keys(texts).filter(key => !used.has(key)), [], '沒有用不到的翻譯；不再使用時一併刪除');
assert.deepEqual([...used].filter(key => !texts[key]), [], '程式使用的 key 都有翻譯');
for (const file of readdirSync(root + '/i18n').filter(name => name !== 'languages.json')) {
  for (const key of Object.keys(JSON.parse(read('i18n/' + file)))) assert.equal(key.split('.')[0] + '.json', file, key + ' 應放在自己的模組檔案');
}

// ---- 新增介面文字必須經過 t() 或 msg() ----
// 會存進資料庫、用來解析試算表，或刻意不翻譯的固定文字；新增前先確認它真的不是介面文字。
const fixed = [/defaultRaceDivisions = /, /name: '報名費'/, /=== '姓名'/, / 副本'/, /const practiceVenues = /, /\|\| '排船測試'/, /範例晨船|範例午船|大競速|虛構|百齡碼頭|左重|左>右|左<右/, /map: 'https:.*closedDays: \[/]; // 最後一項是早餐名單的店名與地址
const parsers = ['modules/dispatch/table.js', 'shared/i18n-core.js', 'modules/synastry/iztro.min.js']; // 上游紫微排盤庫的內建多語資源不受本地 t() 規則限制
const withoutComments = source => source.replace(/\/\*.*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
const { styles: _styles, matchStyles: _matchStyles, serviceWorkerScript: _worker, ...pages } = manifest.assets;
for (const file of new Set(Object.values(pages).flat())) {
  if (parsers.includes(file)) continue;
  const left = withoutComments(read(file)).split('\n').filter(line => /[\u3400-\u9fff]/.test(line) && !fixed.some(pattern => pattern.test(line)));
  assert.deepEqual(left, [], file + ' 有沒經過 t() 的介面文字');
}
for (const file of manifest.server.filter(file => !/^(modules\/line|mcp)\//.test(file) && file !== 'worker/index.js')) {
  const left = withoutComments(read(file)).split('\n').filter(line => /(requireValue|RequestError)\(.*'[^']*[\u3400-\u9fff]/.test(line) && !/INSERT|SELECT/.test(line));
  assert.deepEqual(left, [], file + ' 的錯誤訊息要用 msg()');
}
assert.deepEqual([...usedKeys("t('a.b') + msg('c.d', { x }) + format('e.f') + object.t('g.h')")], ['a.b', 'c.d']);

// ---- 前端：代入參數、缺漏回退、日期與金額 ----
const browser = code => {
  const warnings = [];
  const context = vm.createContext({ console: { warn: text => warnings.push(text) } });
  vm.runInContext(browserI18n(code), context);
  return { run: source => vm.runInContext(source, context), warnings };
};
// 常用地點顯示與資料值分離：五語沿用早餐的固定譯名，其他地點不動。
for (const [index, code] of codes.entries()) {
  const locale = browser(code);
  for (const [name, key] of [['三腳渡', 'sanjiaodu'], ['百齡碼頭', 'bailing'], ['大佳', 'dajia']]) {
    assert.equal(locale.run('practiceVenueLabel(' + JSON.stringify(name) + ')'), texts['common.venue_' + key][index]);
  }
  assert.equal(locale.run("practiceVenueLabel('自訂地點')"), '自訂地點');
  assert.equal(locale.run("practiceVenueLabel('')"), '');
  assert.equal(locale.run("practiceVenueLabel('【模擬】百齡碼頭')"), texts['common.venue_simulated'][index].replace('{venue}', texts['common.venue_bailing'][index]));
  assert.deepEqual(locale.warnings, []);
  const checkbox = locale.run(read('modules/translation/admin.js') + '\ntranslationCheckbox()');
  assert.match(checkbox, /<input type="checkbox" name="translate" checked>/);
}
const english = browser('en');
assert.equal(english.run("t('common.count_person', { count: 1 })"), '1 person');
assert.equal(english.run("t('common.count_person', { count: 12 })"), '12 people');
assert.equal(english.run("t('不存在')"), '', '找不到 key 時不顯示代號');
assert.equal(english.warnings.length, 1);
assert.equal(english.run("i18nFill('{list}、{gone}', { list: ['a', 'b'] }, value => value.join('+'))"), 'a+b、');
assert.equal(english.run("t('common.note_note', { note: '{count} <b>' })"), 'Note: {count} <b>', '參數內容不會再被代換');
const dates = Object.fromEntries(codes.map(code => [code, browser(code).run("[i18nDate('2027-01-09'), i18nMoment('2027-01-08T16:30:00.000Z'), i18nMonth('2027-01')].join('|')")]));
assert.equal(dates['zh-TW'], '1/9（六）|1/9（六） 00:30|2027 年 1 月');
assert.equal(dates.en, 'Sat, Jan 9|Sat, Jan 9 00:30|January 2027');
for (const code of codes) assert.match(dates[code], /9.*\|.*9.*00:30\|.*2027/, code + ' 仍是台灣日期與時間，年份為西元');
// 缺漏：建置時補上繁體中文，伺服器與前端都不會出現空白。
{
  const { pick } = (await import('node:module')).createRequire(import.meta.url)('../scripts/i18n.cjs');
  assert.deepEqual(pick({ 'x.a': ['儲存', '', '保存'] }, ['x.a'], 1), { 'x.a': '儲存' });
  assert.deepEqual(pick({ 'x.a': ['儲存', '', '保存'] }, ['x.a'], 2), { 'x.a': '保存' });
  assert.throws(() => pick({}, ['x.b'], 0), /不存在的翻譯 key：x\.b/);
}

// ---- 網站 ----
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(root + '/dist/server/index.js').toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(root + '/drizzle').sort()) db.exec(read('drizzle/' + name));
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => { db.exec('BEGIN'); try { const result = statements.map(item => item.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const env = { DB: { prepare: statement, batch }, LINE_CHANNEL_SECRET: 'synthetic', LINE_CHANNEL_ACCESS_TOKEN: 'synthetic' };
let replies = [];
globalThis.fetch = async (url, init) => { replies.push(...JSON.parse(init.body).messages); return new Response('{}'); };

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('m1','合成真名','取消',60,'L',1,'',1)").run();
const hash = passwordHashOf('synthetic-pass');
for (const [n, name, role, member] of [[1, 'one', 'member', 'm1'], [2, 'owner', 'super', null], [3, 'staff', 'admin', null]]) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(n), 'user-' + name, role, hash, member);
  db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(uuid(n), 'U-' + name);
}
const jars = {};
// 每個人一個 Cookie 罐，與瀏覽器一樣同時保存登入與語言。
async function call(who, path, status = 200, body, method = body === undefined ? 'GET' : 'POST') {
  const jar = jars[who] ??= {};
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin', Cookie: Object.entries(jar).map(pair => pair.join('=')).join('; ') });
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [who, method, path, text.slice(0, 300)].join(' '));
  for (const cookie of response.headers.getSetCookie()) { const [name, value] = cookie.split(';')[0].split('='); if (value) jar[name] = value; else delete jar[name]; }
  return { text, headers: response.headers, data: text.startsWith('{') ? JSON.parse(text) : null };
}
const use = (who, code) => call(who, '/language?to=' + code + '&next=/home', 303);
const login = who => call(who, '/api/session', 200, { username: 'user-' + who, password: 'synthetic-pass' });
const snapshot = () => JSON.stringify(db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite%' AND name NOT IN ('sessions','login_attempts') ORDER BY name").all().map(({ name }) => [name, db.prepare('SELECT * FROM "' + name + '"').all()]));

// 預設繁體中文；切換後重新整理、跳頁、登入與登出都保留；不支援的值回到繁體中文；不會導到外站。
assert.match((await call('guest', '/official')).text, /<html lang="zh-Hant-TW">[\s\S]*一起划槳/);
assert.equal((await call('guest', '/language?to=ja&next=%2Ffees%3Ffee%3Da', 303)).headers.get('Location'), '/fees?fee=a');
const cookie = (await use('guest', 'ja')).headers.get('Set-Cookie');
assert.match(cookie, /^rp_lang=ja; Path=\/; Max-Age=\d{8}; Secure; SameSite=Lax$/);
for (const path of ['/', '/official', '/home', '/river', '/register']) assert.match((await call('guest', path)).text, /<html lang="ja">/, path);
for (const next of ['https://evil.invalid/', '//evil.invalid', '/api/logout', '/nope', '']) assert.equal((await call('guest', '/language?to=en&next=' + encodeURIComponent(next), 303)).headers.get('Location'), '/official');
await use('guest', 'zh-CN');
assert.equal(jars.guest.rp_lang, 'zh-TW');
for (const value of ['xx', '../en', '%00', 'constructor']) { jars.guest.rp_lang = value; assert.match((await call('guest', '/official')).text, /<html lang="zh-Hant-TW">/); }
await call('guest', '/language?to=en', 405, {});
await use('one', 'ko');
await login('one');
assert.match((await call('one', '/home')).text, /<html lang="ko">/);
await call('one', '/api/logout', 200, {});
assert.match((await call('one', '/home')).text, /<html lang="ko">/, '登出後保留語言');

// ---- 沒選過時跟隨系統 ----
{
  const fetchAs = async (path, accept, cookie = '', init = {}) => { const headers = new Headers(init.headers); if (accept !== null) headers.set('Accept-Language', accept); if (cookie) headers.set('Cookie', cookie); return worker.fetch(new Request('https://test.invalid' + path, { ...init, headers }), env); };
  const shown = async (accept, cookie) => (await (await fetchAs('/official', accept, cookie)).text()).match(/<html lang="([^"]+)">/)[1];
  for (const [accept, expected] of [
    ['en-US,en;q=0.9', 'en'], ['ja-JP', 'ja'], ['th', 'th'], ['ko-KR,ko;q=0.9,en-US;q=0.8', 'ko'], ['zh-TW,zh;q=0.9,en;q=0.8', 'zh-Hant-TW'], ['zh-CN,zh;q=0.9,en;q=0.8', 'zh-Hant-TW'], ['zh-Hans', 'zh-Hant-TW'], ['ZH-hk', 'zh-Hant-TW'],
    ['fr-FR,fr;q=0.9,en;q=0.8', 'en'], ['en;q=0.4,ja;q=0.8', 'ja'], ['en;q=0,ko;q=0.1', 'ko'], ['en ; q=0.5 , th ; q=0.6', 'th'], ['fr,de;q=0.5', 'zh-Hant-TW'], ['*', 'zh-Hant-TW'], ['*;q=0.5,ja;q=0.3', 'ja'], ['', 'zh-Hant-TW'], [null, 'zh-Hant-TW'], ['en;q=abc', 'zh-Hant-TW'], ['english', 'zh-Hant-TW'],
  ]) assert.equal(await shown(accept), expected, String(accept));
  assert.equal(await shown('ja', 'rp_lang=ko'), 'ko', '自己選的優先於系統'); assert.equal(await shown('ja', 'rp_lang=zh-TW'), 'zh-Hant-TW'); assert.equal(await shown('ja', 'rp_lang=xx'), 'ja', '不支援的值等於沒選過');
  // 選單：最上面是跟隨系統，看得出目前是跟隨還是自己選的；選了就清掉 Cookie 並回到原頁。
  const menus = async cookie => [...(await (await fetchAs('/fees', 'en', cookie)).text()).matchAll(/<div class="language-links" role="group" aria-label="Language">([\s\S]*?)<\/div>/g)].map(([, links]) => [links.match(/to=([\w-]+)/)[1], [...links.matchAll(/to=([\w-]+)[^>]*aria-current/g)].map(match => match[1]).join(), links.match(/<small>([^<]*)/)?.[1]]);
  assert.deepEqual(await menus(''), [['auto', 'auto', 'English'], ['auto', 'auto', 'English']], '訪客選單與個人選單都有'); assert.deepEqual(await menus('rp_lang=en'), [['auto', 'en', undefined], ['auto', 'en', undefined]]);
  const back = await fetchAs('/language?to=auto&next=%2Friver%3Fplace%3Da', 'ja', 'rp_lang=en');
  assert.deepEqual([back.headers.get('Location'), back.headers.get('Set-Cookie')], ['/river?place=a', 'rp_lang=; Path=/; Max-Age=0; Secure; SameSite=Lax']);
  // API 訊息與推播文字跟著同一個判斷。
  assert.equal((await (await fetchAs('/api/me/home', 'ja')).json()).message, texts['common.log_in_first'][2]);
  assert.notEqual(await (await fetchAs('/sw.js', 'en')).text(), await (await fetchAs('/sw.js', 'zh-CN')).text());
  // 分享預覽固定繁體中文；分頁標題仍是介面語言。
  const preview = text => [...text.matchAll(/property="og:(?:title|description)" content="([^"]*)"/g)].map(match => match[1]);
  for (const path of ['/', '/official', '/river', '/activities', '/register', '/claim', '/join/' + 'a'.repeat(40), '/nope']) {
    const [plain, english] = await Promise.all(['zh-TW', 'en'].map(async accept => (await fetchAs(path, accept)).text()));
    assert.match(english, /<html lang="en">/, path); assert.equal(preview(english).length, 2); assert.deepEqual(preview(english), preview(plain), path); assert.match(preview(english)[1], /[\u3400-\u9fff]/);
  }
  assert.match(await (await fetchAs('/river', 'en')).text(), /og:title" content="河道監控｜[\s\S]*<title>River cams｜/);
  // AI 工具與 LINE 的端點不看語言標頭。
  for (const [path, init] of [['/mcp', { method: 'POST', body: 'x' }], ['/oauth/register', { method: 'POST', body: '{' }], ['/line/webhook', { method: 'POST', body: 'x' }]]) assert.equal(await (await fetchAs(path, 'en', 'rp_lang=en', init)).text(), await (await fetchAs(path, null, '', init)).text(), path);
}

// 五個語言的每一頁：語言屬性、對應的翻譯檔、原生名稱的語言選單；沒有未代換的參數或代號。
await login('one'); await login('owner'); await login('staff');
const paths = { guest: ['/', '/official', '/home', '/river', '/register', '/reset-password', '/fees'], one: ['/home', '/members', '/calendar', '/training', '/attendance', '/activities', '/fees', '/race-entry', '/dispatch'], owner: ['/central', '/official'] };
for (const { code, html } of languages) for (const [who, list] of Object.entries(paths)) {
  await use(who, code);
  for (const path of list) {
    const { text } = await call(who, path);
    assert.match(text, new RegExp('<html lang="' + html + '">'), code + path);
    for (const { name } of languages) assert.ok(text.includes('>' + name + '</a>'), code + path + ' 語言選單');
    assert.match(text, new RegExp('<script src="/i18n/' + code + '/front\\.js\\?v=[0-9a-f]{12}" defer></script>(<script src="/i18n/' + code + '/admin\\.js[^>]+></script>)?<script src="/navigation\\.js\\?v=[0-9a-f]{12}"'), '翻譯檔排在其他腳本前');
    assert.equal(text.includes('/i18n/' + code + '/admin.js?v='), path === '/central', '只有後台載入後台文字');
    assert.doesNotMatch(text, /undefined|\[object|\{[a-z_]+\}/, code + path);
    assert.match(text, /apple-mobile-web-app-title" content="Punch"/, '主畫面名稱維持中性');
    if (code !== 'zh-TW' && code !== 'ja') assert.doesNotMatch(text.replace(/<meta property="og:[^>]*>|彩虹重擊|繁體中文|日本語|語言 · Language/g, ''), /[\u3400-\u9fff]/, code + path + ' 有未翻譯的文字');
  }
}
for (const code of codes) for (const group of ['front', 'admin']) {
  const path = '/i18n/' + code + '/' + group + '.js';
  const { text, headers } = await call('guest', path + '?v=' + i18n.assets[code][group].hash);
  assert.equal((await call('guest', path)).headers.get('Cache-Control'), 'no-store');
  assert.equal((await call('guest', path + '?v=old')).headers.get('Cache-Control'), 'no-store');
  assert.equal(text, i18n.assets[code][group].source);
  assert.match(headers.get('Cache-Control'), /immutable/);
}
await call('guest', '/i18n/zh-CN/front.js', 404);
assert.equal(JSON.parse((await call('guest', '/manifest.webmanifest')).text).name, 'Punch');

// ---- 錯誤：error 維持繁體中文，code 固定；其他語言另附 message ----
for (const code of codes) {
  await use('stranger', code);
  const { data } = await call('stranger', '/api/me/home', 401);
  assert.equal(data.error, '請先登入。');
  assert.equal(data.code, 'common.log_in_first');
  assert.equal(data.message, code === 'zh-TW' ? undefined : texts['common.log_in_first'][codes.indexOf(code)]);
  // 權限與狀態碼不受語言影響。
  await use('one', code); await use('staff', code);
  await call('one', '/api/admin/accounts', 403);
  const denied = (await call('staff', '/api/admin/training/seasons', 403)).data;
  assert.match(denied.error, /需要「訓練管理」/);
  if (code !== 'zh-TW') assert.ok(denied.message.includes(texts[Object.keys(texts).find(key => texts[key][0] === '訓練管理')][codes.indexOf(code)]), '訊息內的名稱也換成同一語言');
}

// ---- 業務流程：各語言得到相同的資料與金額 ----
const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const day = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
await use('owner', 'th');
let season = (await call('owner', '/api/admin/training/seasons', 201, { name: '取消', start_date: day(0), end_date: day(40), deadline_rule: { mode: 'days_before', days: 0, time: '23:59' } })).data;
season = (await call('owner', '/api/admin/training/seasons/' + season.season.id + '/days', 200, { version: season.season.version, dates: [day(5), day(6), day(7), day(8), day(9), day(10)], venue: '通知', notify: false })).data;
await call('owner', '/api/admin/fees/seasons/' + season.season.id, 200, { version: 0, daily_rate: 200, season_cap: 1000, active: true }, 'PUT');
const days = (await call('one', '/api/me/training')).data.days;
const expected = [200, 400, 600, 800, 1000, 1000];
for (const [index, item] of days.entries()) {
  await use('one', codes[index % codes.length]); // 每填一天換一個語言，應繳金額公式不變
  await call('one', '/api/me/training/intentions', 200, { items: [{ day_id: item.id, response: 'yes', note: '取消', version: 0 }] }, 'PUT');
  assert.equal((await call('one', '/api/fees')).data.summary.total, expected[index], codes[index % codes.length]);
}
db.prepare("INSERT INTO notifications (account_id,type,title,body,target_url,event_key,created_at) VALUES (?,'practice.cancelled','練習取消','「取消」1/9（六）。','/training','k','2027-01-01T00:00:00.000Z')").run(uuid(1));

const views = ['/api/me/home', '/api/me/training', '/api/me/calendar?from=' + day(0) + '&to=' + day(40), '/api/fees', '/api/me', '/api/me/training/stats', '/api/activities', '/api/notifications', '/api/me/boats', '/api/river'];
// 介面文字之外的內容（姓名、備註、日期、金額、狀態）逐項相同。
const labels = new Set(Object.values(texts).flat());
const facts = value => JSON.stringify(value, (key, item) => ['reminders', 'missing', 'google', 'label', 'note'].includes(key) && item !== '取消' ? undefined : labels.has(item) && item !== '取消' && item !== '通知' ? '介面文字' : item);
const before = snapshot();
const baseline = {};
for (const code of codes) for (const path of views) {
  await use('one', code);
  const { data } = await call('one', path);
  if (code === 'zh-TW') baseline[path] = facts(data); else assert.equal(facts(data), baseline[path], code + ' ' + path);
}
assert.equal(snapshot(), before, '切換語言與瀏覽不寫入任何資料');
for (const code of others) {
  await use('one', code);
  const text = JSON.stringify((await call('one', '/api/me/training')).data);
  assert.ok(text.includes('"season_name":"取消"') || text.includes('"name":"取消"'), '使用者輸入的「取消」不翻譯');
  assert.equal((await call('one', '/api/notifications')).data.items[0].title, '練習取消', '已儲存的通知維持原文');
  const fee = (await call('one', '/api/fees')).data.items[0];
  assert.match(fee.note, /NT\$ 200.*NT\$ 1,000/, '金額與幣別不變');
  assert.doesNotMatch(fee.note.replace(/[ぁ-んァ-ヶ]/g, ''), code === 'ja' ? /每日|本季/ : /[\u3400-\u9fff]/);
}

// ---- LINE Bot 與 MCP 契約：不受語言 Cookie 影響 ----
const body = JSON.stringify({ events: [{ type: 'message', replyToken: 'r', source: { type: 'user', userId: 'U-one' }, message: { type: 'text', text: '我的綁定' } }] });
const say = async language => {
  replies = [];
  await worker.fetch(new Request('https://test.invalid/line/webhook', { method: 'POST', body, headers: { Cookie: 'rp_lang=' + language, 'Accept-Language': language, 'x-line-signature': createHmac('sha256', 'synthetic').update(body).digest('base64') } }), env);
  return JSON.stringify(replies);
};
const chinese = await say('zh-TW');
assert.match(chinese, /綁定/);
assert.equal(await say('en'), chinese);
assert.doesNotMatch(chinese, /[a-z]+\.[a-z]+_[a-z_]+"/, '不會出現翻譯代號');

console.log('通過：' + Object.keys(texts).length + ' 則文字五語一致、參數與缺漏回退、語言切換與保留、各頁面、錯誤代碼、權限與金額不變、使用者內容不翻譯、LINE 契約不變。');
