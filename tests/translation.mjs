// 2.0 第七階段 7-12：公告與活動的動態翻譯。以假的模型測試儲存、去重、失敗、額度、權限、個資與顯示；真實模型的結果見 modules/translation/README.md。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { cleanupSql, passwordHashOf, seedSql } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let clock = RealDate.parse('2027-01-04T10:00:00+08:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const later = minutes => { clock += minutes * 60000; };
const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8') + '\nexport { translationPrivate, translationKeepsFacts, translateText, translationTerms, i18nLanguages };';
const { default: worker, translationPrivate, translationKeepsFacts, translateText, translationTerms, i18nLanguages } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(item => ({ ...item })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  return { bind: (...values) => statement(query, values), run: async () => run(), all: async () => run(), first: async () => run().results[0] ?? null, now: run };
};
const batch = async statements => { db.exec('BEGIN'); try { const result = statements.map(item => item.now()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };

// 假的模型：保留數字與網址，其餘換成該語言的字。calls 記錄送出的內容。
const words = { English: 'text', Japanese: 'ぶん', Thai: 'คำ', Korean: '글' };
const calls = [];
let behave = null;
const fake = async (model, input) => {
  const [{ content: system }, { content: text }] = input.messages;
  const language = Object.keys(words).find(name => system.includes('into natural ' + name));
  calls.push({ model, language, system, text });
  if (behave) { const result = await behave({ language, text, calls }); if (result !== undefined) return result; }
  return { choices: [{ message: { content: text.split('\n').map(line => { const [, number, rest] = line.match(/^\[(\d+)\] (.*)$/); return '[' + number + '] ' + words[language] + ' ' + (rest.match(/https?:\S+|[\d:/.,]*\d/g) ?? []).join(' '); }).join('\n') } }], usage: { prompt_tokens: 300, completion_tokens: 150 } };
};
const env = { DB: { prepare: statement, batch }, AI: { run: fake }, RP_MCP_OWNER_EMAIL: 'owner@test.invalid', LINE_CHANNEL_SECRET: 'x', LINE_CHANNEL_ACCESS_TOKEN: 'x' };
const row = (query, ...args) => { const found = db.prepare(query).get(...args); return found && { ...found }; };
const all = (query, ...args) => db.prepare(query).all(...args).map(item => ({ ...item }));

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('m1','合成真名','合成隊員',60,'L',1,'',1)");
const people = { owner: ['super', null], one: ['member', 'm1'], notices: ['admin', null, 'administration'], activity: ['admin', null, 'activity'], race: ['admin', null, 'race'], officer: ['admin', null], finance: ['admin', null, 'finance'] };
const hash = passwordHashOf('synthetic-pass');
const accountId = name => uuid(Object.keys(people).indexOf(name) + 1);
for (const [name, [role, member, ...codes]] of Object.entries(people)) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(accountId(name), 'user-' + name, role, hash, member);
  for (const code of codes) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(accountId(name), code);
}
const cookies = {};
async function call(actor, path, status = 200, body, method = body === undefined ? 'GET' : 'POST', language) {
  const headers = new Headers({ 'Sec-Fetch-Site': 'same-origin', Origin: 'https://test.invalid', Cookie: [cookies[actor], language && 'rp_lang=' + language].filter(Boolean).join('; ') });
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await worker.fetch(new Request('https://test.invalid' + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const text = await response.text();
  assert.equal(response.status, status, [actor, method, path, text.slice(0, 300)].join(' '));
  if (response.headers.has('Set-Cookie')) cookies['#'] = response.headers.get('Set-Cookie').split(';')[0];
  return text.startsWith('{') ? JSON.parse(text) : text;
}
for (const name of Object.keys(people)) { await call(null, '/api/session', 200, { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies['#']; }
db.exec('UPDATE sessions SET expires_at=9999999999999');
const cron = () => worker.scheduled({}, env);
const path = (type, id) => '/api/admin/translations/' + type + '/' + id;
const translate = (actor, type, id, status = 200, extra = {}) => call(actor, path(type, id), status, { confirmed: true, ...extra });
const statuses = state => Object.fromEntries(state.translations.map(item => [item.language, item.status]));

// ---- 檢查規則 ----
for (const text of ['A123456789 的證件', '聯絡 0912-345-678', '電話 (02) 2345-6789', '+886 912 345 678', 'a@example.com', '轉帳到 123456789012']) assert.ok(translationPrivate(text), text);
for (const text of ['1/9（六）早上 8:30 集合，NT$ 1,200', '2027-01-20 23:59 前', 'https://example.com/0912345678', '2027/01/02 0830 到 1030']) assert.ok(!translationPrivate(text), text);
assert.ok(translationKeepsFacts('１/９ 8:30 NT$ 1,200', '1/9 at 8.30, NT$ 1200, 1 person'));
assert.ok(!translationKeepsFacts('6/12 至 6/13', '12/6 to 13/6'), '月日對調不可接受');
assert.ok(!translationKeepsFacts('見 https://a.example/1', 'see https://a.example/2'));
assert.ok(translationTerms.every(terms => terms.length === i18nLanguages.length && terms.every(Boolean)), '用語表每列都有全部語言');

// ---- 明確不翻譯仍能發布；手動補譯及權限 ----
const noticeBody = { title: '1/9（六）練習集合', body: '早上 8:30 在百齡碼頭集合。\n\n報名費 NT$ 1,200，詳情 https://example.com/a', category: '練習通知', publish_date: '2027-01-01', pinned: false, visible: true, viewer_scope: 'member' };
const { id: notice } = await call('notices', '/api/admin/notices', 201, { ...noticeBody, translate: false });
assert.deepEqual([calls.length, row('SELECT count(*) n FROM content_translations').n], [0, 0], '明確取消就不翻譯');
await cron();
assert.equal(calls.length, 0, '排程不會自動翻譯既有內容');
for (const actor of ['one', 'activity', 'race', 'finance']) { await translate(actor, 'notice', notice, 403); await call(actor, path('notice', notice), 403); }
await call(null, path('notice', notice), 401);
await call('notices', path('notice', notice), 400, {});
await call('notices', path('notice', uuid(99)), 404);
await call('notices', '/api/admin/translations/member/' + uuid(1), 404);
await translate('notices', 'notice', notice, 400, { languages: ['zh-TW'] });
await translate('notices', 'notice', notice, 400, { languages: ['fr'] });
let state = await translate('notices', 'notice', notice);
assert.deepEqual(statuses(state), { en: 'done', ja: 'done', th: 'done', ko: 'done' });
assert.equal(calls.length, 4);
assert.match(calls[0].text, /^\[1\] 1\/9（星期六）練習集合\n\[2\] 早上 8:30 在百齡碼頭集合。\n\[4\] /, '逐行編號，星期寫清楚');
assert.match(calls.find(item => item.language === 'Thai').system, /練習 = ซ้อม/);
assert.doesNotMatch(calls[0].system, /舵手/, '只附上出現過的用語');
assert.deepEqual(state.translations[0].body.split('\n').map(Boolean), [true, false, true], '保留段落');
// 送出的只有標題與內文。
assert.ok(calls.every(item => !/練習通知|user-|合成隊員|2027-01-01/.test(item.text)));

// ---- 顯示：依語言附上譯文，原文與可見範圍不變 ----
const home = async (actor, language) => (await call(actor, '/api/me/home', 200, undefined, 'GET', language)).notices.items[0];
let shown = await home('one', 'en');
assert.deepEqual([shown.title, shown.body, shown.category], [noticeBody.title, noticeBody.body, '練習通知'], '原文欄位不變');
assert.deepEqual([shown.translation.title, shown.translation.origin], ['text 1/9', 'ai']);
assert.equal((await home('one')).translation, undefined, '繁體中文只有原文');
assert.deepEqual((await call(null, '/api/notices', 200, undefined, 'GET', 'en')).notices, []);
const mcp = async (name, args) => JSON.stringify(await (await worker.fetch(new Request('https://test.invalid/mcp', { method: 'POST', headers: { Cookie: 'rp_lang=en', 'Content-Type': 'application/json', 'oai-authenticated-user-email': 'owner@test.invalid', 'oai-authenticated-user-id': 'x' },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }), env)).json());
for (const [name, args] of [['site_query', { section: 'notices' }], ['site_export', { action: 'download' }]]) assert.doesNotMatch(await mcp(name, args), /translation":|text 1\/9|content_translations|translation\.usage/, name + ' 維持原文');

// ---- 去重、重新產生與人工修正 ----
await translate('notices', 'notice', notice);
await Promise.all([translate('notices', 'notice', notice), translate('notices', 'notice', notice)]);
assert.equal(calls.length, 4, '內容沒變不重複翻譯');
await call('notices', '/api/admin/notices/' + notice, 200, { pinned: true }, 'PATCH');
assert.ok((await home('one', 'en')).translation, '只改置頂不影響譯文');
const itemOf = (current, language) => current.translations.find(item => item.language === language);
const edit = (current, language, change = {}, status = 200) => call('notices', path('notice', notice), status, { language, version: itemOf(current, language).version, title: '<b>Checked</b>', body: 'Checked body', source: current.source, ...change }, 'PUT');
await edit(state, 'en', { version: 99 }, 409);
await edit(state, 'en', { source: { title: 'x', body: 'y' } }, 409);
await edit(state, 'en', { title: ' ' }, 400);
state = await edit(state, 'en');
assert.deepEqual([itemOf(state, 'en').origin, itemOf(state, 'en').title], ['staff', '<b>Checked</b>']);
await translate('notices', 'notice', notice);
assert.equal((await home('one', 'en')).translation.origin, 'staff', '產生缺少的翻譯不會覆蓋人工修正');
state = await translate('notices', 'notice', notice, 200, { languages: ['en'], regenerate: true });
assert.deepEqual([itemOf(state, 'en').origin, calls.length], ['ai', 5]);
// 重新產生失敗時，仍保留並顯示原本的譯文。
behave = () => { throw new Error('3040: Capacity temporarily exceeded'); };
state = await translate('notices', 'notice', notice, 200, { languages: ['en'], regenerate: true });
assert.deepEqual([itemOf(state, 'en').status, itemOf(state, 'en').error, (await home('one', 'en')).translation.title], ['pending', 'busy', 'text 1/9']);
behave = null;
await cron();
assert.equal(itemOf(await call('notices', path('notice', notice)), 'en').status, 'pending', '還沒到重試時間');
later(11); await cron();
assert.equal(itemOf(await call('notices', path('notice', notice)), 'en').status, 'done', '排程重試完成');

// ---- 原文修改後，舊譯文立即失效 ----
await call('notices', '/api/admin/notices/' + notice, 200, { body: '改到 9:00 集合。', translate: false }, 'PATCH');
assert.equal((await home('one', 'ja')).translation, undefined);
state = await call('notices', path('notice', notice));
assert.ok(state.translations.every(item => item.status === 'outdated' && item.title));
state = await translate('notices', 'notice', notice);
assert.deepEqual([statuses(state).ja, (await home('one', 'ja')).translation.body], ['done', 'ぶん 9:00']);
state = await call('notices', path('notice', notice), 200, { language: 'ja', version: itemOf(state, 'ja').version }, 'DELETE');
assert.deepEqual([statuses(state).ja, (await home('one', 'ja')).translation], ['none', undefined]);
// 翻譯途中原文被改：結果不會冒充最新版。
behave = ({ language }) => { if (language === 'Japanese') db.prepare("UPDATE notices SET body='改到 10:00 集合。',updated_at='2027-01-04T09:00:00.000Z' WHERE id=?").run(notice); };
await translate('notices', 'notice', notice, 200, { languages: ['ja'] });
behave = null;
assert.equal((await home('one', 'ja')).translation, undefined);

// ---- 不合格的結果、逾時、額度 ----
const text = (language, change) => ({ response: change, usage: { prompt_tokens: 10, completion_tokens: 10 } });
let before = calls.length;
behave = ({ language }) => text(language, '[1] 1/9 title\n[2] 11:00');
state = await translate('notices', 'notice', notice, 200, { languages: ['en'] });
assert.deepEqual([itemOf(state, 'en').status, itemOf(state, 'en').error, calls.length - before], ['failed', 'output', 2], '時間不符：重試一次後失敗');
later(60); before = calls.length; await cron();
assert.equal(calls.length, before, '不合格不會無限重試');
behave = ({ language, text: sent }) => text(language, sent.split('\n').map(line => line.replace('（星期六）', '')).join('\n'));
state = await translate('notices', 'notice', notice, 200, { languages: ['ko'] });
assert.deepEqual([itemOf(state, 'ko').status, itemOf(state, 'ko').needs_review], ['done', true], '殘留中文時標示要檢查');
behave = () => { throw new Error('InferenceUpstreamError: 3036: you have used up your daily free allocation of 10,000 neurons'); };
state = await translate('notices', 'notice', notice, 200, { languages: ['th'] });
assert.deepEqual([itemOf(state, 'th').status, itemOf(state, 'th').error, row("SELECT next_attempt_at n FROM content_translations WHERE language='th'").n], ['pending', 'quota', '2027-01-05T00:05:00.000Z']);
await call('notices', '/api/admin/notices', 201, { ...noticeBody, title: '額度用完仍可發布', translate: false });
assert.equal((await home('one', 'th')).translation, undefined);
for (let day = 0; day < 4; day += 1) { later(24 * 60); await cron(); }
assert.deepEqual(row("SELECT status,error,attempts FROM content_translations WHERE language='th'"), { status: 'failed', error: 'quota', attempts: 3 }, '最多三次');
behave = null;
// 自己的每日上限先於平台上限。
db.prepare("INSERT INTO site_settings(key,value) VALUES ('translation.usage',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify({ day: new Date(clock).toISOString().slice(0, 10), neurons: 8000 }));
before = calls.length;
state = await translate('notices', 'notice', notice, 200, { languages: ['th'] });
assert.deepEqual([itemOf(state, 'th').error, calls.length], ['quota', before]);
db.exec("UPDATE site_settings SET value=json_object('day','2000-01-01','neurons',8000) WHERE key='translation.usage'");
await translate('notices', 'notice', notice, 200, { languages: ['en'] });
assert.equal(JSON.parse(row("SELECT value FROM site_settings WHERE key='translation.usage'").value).neurons, 7, '隔天重新累計');
// 執行途中中斷：租約到期後由排程接手，連續三次中斷則停止。
db.exec("UPDATE content_translations SET status='pending',attempts=2,next_attempt_at='2027-01-01T00:00:00.000Z',error=NULL WHERE language='en'");
await cron();
assert.equal(row("SELECT status FROM content_translations WHERE language='en'").status, 'done');
db.exec("UPDATE content_translations SET status='pending',attempts=3,next_attempt_at='2027-01-01T00:00:00.000Z' WHERE language='en'");
await cron();
assert.equal(row("SELECT status FROM content_translations WHERE language='en'").status, 'failed');
// 沒有回應：逾時後釋放。
const realTimeout = globalThis.setTimeout;
globalThis.setTimeout = (run, delay, ...args) => realTimeout(run, delay > 1000 ? 5 : delay, ...args);
await assert.rejects(translateText({ AI: { run: () => new Promise(() => {}) } }, { title: '集合', body: '' }, 'en'), error => error.kind === 'busy');
globalThis.setTimeout = realTimeout;
// 長文分段。
const parts = [];
const long = await translateText({ AI: { run: async (model, input) => { parts.push(input.messages[1].content.length); return fake(model, input); } } }, { title: '長公告', body: Array.from({ length: 12 }, (_, i) => (i + 1) + ' ' + '說明'.repeat(120)).join('\n') }, 'en');
assert.ok(parts.length >= 4 && Math.max(...parts) < 1200 && long.body.split('\n').length === 12);

// ---- 個資：不送出 ----
before = calls.length;
await call('notices', '/api/admin/notices/' + notice, 200, { body: '請聯絡 0912-345-678' }, 'PATCH');
assert.equal((await translate('notices', 'notice', notice, 400)).code, 'translation.looks_like_personal_data');
assert.equal(calls.length, before);
state = await call('notices', path('notice', notice));
state = await edit(state, 'en', { body: 'Call 0912-345-678' });
assert.equal(itemOf(state, 'en').status, 'done', '仍可自行填寫翻譯');
delete env.AI;
await call('notices', '/api/admin/notices/' + notice, 200, { body: '一般內容' }, 'PATCH');
await translate('notices', 'notice', notice, 503);
await cron();
env.AI = { run: fake };

// ---- 活動與賽事 ----
const admin = '/api/admin/activities';
const make = async (actor, kind, title, description) => (await call(actor, admin, 201, { kind, title, description, venue: '秘密地點', start_date: '2027-05-01', registration_closes_at: '2027-04-10T23:59', translate: false })).activity;
const party = await make('activity', 'general', '春酒 2/27', '18:00 開始，每人 NT$ 800');
const cup = await make('race', 'race', '端午龍舟賽 2027', '');
for (const actor of ['notices', 'race', 'one', 'officer']) await translate(actor, 'activity', party.id, 403);
for (const actor of ['notices', 'activity', 'one', 'officer']) await translate(actor, 'activity', cup.id, 403);
await call('owner', '/api/admin/races/' + cup.race_id + '/officers', 200, { account_ids: [accountId('officer')] }, 'PUT');
await translate('officer', 'activity', cup.id);
before = calls.length;
await translate('activity', 'activity', party.id);
assert.ok(calls.slice(before).every(item => !item.text.includes('秘密地點')), '地點不送出');
for (const [actor, item] of [['activity', party], ['race', cup]]) await call(actor, admin + '/' + item.id + '/status', 200, { status: 'published', version: item.version, notify: false });
const list = async language => (await call('one', '/api/activities', 200, undefined, 'GET', language)).activities;
const plain = await list();
const thai = await list('th');
assert.deepEqual(thai.map(({ translation, ...item }) => item), plain, '日期、費用、狀態、分類與名稱都不變');
assert.deepEqual(thai.map(item => item.translation.title).sort(), ['คำ 2/27', 'คำ 2027']);
let detail = (await call('one', '/api/activities/' + party.id, 200, undefined, 'GET', 'en')).activity;
assert.deepEqual([detail.title, detail.translation.body], ['春酒 2/27', 'text 18:00 800']);
detail = (await call('one', '/api/me/activities/' + party.id + '/registration', 200, { status: 'joined', version: 0 }, 'PUT', 'en')).activity;
assert.deepEqual([detail.my_status, detail.translation.title], ['joined', 'text 2/27']);
assert.equal((await call('one', '/api/me/home', 200, undefined, 'GET', 'en')).activities.items.find(item => item.id === party.id).translation.body, undefined, '首頁卡片只帶標題');
const draft = await make('activity', 'general', '草稿', '說明');
await translate('activity', 'activity', draft.id);
await call('one', '/api/activities/' + draft.id, 404, undefined, 'GET', 'en');
await call('activity', admin + '/' + draft.id, 200, { version: draft.version }, 'DELETE');
assert.equal(row('SELECT count(*) n FROM content_translations WHERE activity_id=?', draft.id).n, 0, '刪除內容時一併刪除譯文');
await call('notices', '/api/admin/notices/' + notice, 200, {}, 'DELETE');
assert.equal(row('SELECT count(*) n FROM content_translations WHERE notice_id=?', notice).n, 0);

// ---- 合成資料清除、稽核、頻率限制 ----
db.exec(seedSql({ registered: 4, unregistered: 2, password: 'synthetic-password' }));
const synthetic = row("SELECT id FROM notices WHERE title LIKE '【模擬】%' LIMIT 1").id;
await translate('owner', 'notice', synthetic);
await translate('owner', 'activity', row("SELECT id FROM activities WHERE title LIKE '【模擬】%' LIMIT 1").id);
const kept = row('SELECT count(*) n FROM content_translations').n;
db.exec(cleanupSql());
assert.equal(row('SELECT count(*) n FROM content_translations').n, kept - 8, '清除合成資料時譯文一併移除，其他保留');
assert.deepEqual(all('PRAGMA foreign_key_check'), []);
const audits = JSON.stringify(all("SELECT * FROM audit_log WHERE action LIKE 'translation.%'"));
for (const action of ['requested', 'edited', 'removed']) assert.ok(audits.includes('translation.' + action));
assert.doesNotMatch(audits, /Checked|text |集合/, '稽核不含內容');
// ---- 所有原文儲存入口預設翻譯，不依賴第二個請求 ----
const done = { en: 'done', ja: 'done', th: 'done', ko: 'done' };
const checkDone = async (actor, type, id) => assert.deepEqual(statuses(await call(actor, path(type, id))), done);
const automaticNotice = await call('notices', '/api/admin/notices', 201, noticeBody);
assert.equal(automaticNotice.translation_status, 'queued');
await checkDone('notices', 'notice', automaticNotice.id);
before = calls.length;
const unchanged = await call('notices', '/api/admin/notices/' + automaticNotice.id, 200, { pinned: true }, 'PATCH');
assert.equal(unchanged.translation_status, 'unchanged');
assert.equal(calls.length, before);
await call('notices', '/api/admin/notices/' + automaticNotice.id, 200, { body: '新說明 8:30' }, 'PATCH');
await checkDone('notices', 'notice', automaticNotice.id);
before = calls.length;
const privateNotice = await call('notices', '/api/admin/notices', 201, { ...noticeBody, body: '電話 0912-345-678' });
assert.equal(privateNotice.translation_status, 'private');
assert.equal(calls.length, before);
assert.ok(Object.values(statuses(await call('notices', path('notice', privateNotice.id)))).every(value => value === 'none'));

const automaticActivity = await call('activity', admin, 201, { kind: 'general', title: '合成聚餐', description: '集合時間 18:30', start_date: '2027-05-01', registration_closes_at: '2027-04-10T23:59' });
assert.equal(automaticActivity.translation_status, 'queued');
await checkDone('activity', 'activity', automaticActivity.activity.id);
const { id: aId, version: aVersion } = automaticActivity.activity;
await call('activity', admin + '/' + aId, 200, { title: '改名聚餐', description: '集合時間 19:00', start_date: '2027-05-01', registration_closes_at: '2027-04-10T23:59', version: aVersion, notify: false }, 'PATCH');
await checkDone('activity', 'activity', aId);
const automaticRace = await call('race', admin, 201, { kind: 'race', title: '合成賽事' });
const raceId = automaticRace.activity.race_id;
const raceVersion = row('SELECT version FROM race_events WHERE id=?', raceId).version;
await call('race', '/api/admin/races/' + raceId, 200, { name: '新合成賽事', version: raceVersion }, 'PATCH');
await checkDone('race', 'activity', automaticRace.activity.id);

// 原文已排程，但關閉翻譯並修改後不能再送出過時原文。
const pending = [];
const savedWithContext = await worker.fetch(new Request('https://test.invalid/api/admin/notices', { method: 'POST', headers: { Origin: 'https://test.invalid', Cookie: cookies.notices, 'Content-Type': 'application/json' }, body: JSON.stringify(noticeBody) }), { ...env, AI: { run: async () => { throw new Error('busy'); } } }, { waitUntil: task => pending.push(task) });
assert.equal(savedWithContext.status, 201);
const savedPending = await savedWithContext.json();
await Promise.all(pending);
await call('notices', '/api/admin/notices/' + savedPending.id, 200, { body: '不送出', translate: false }, 'PATCH');
later(16); before = calls.length; await cron();
assert.equal(calls.length, before, '過時的待翻原文不再送出');

let limited = 0;
for (let i = 0; i < 25; i += 1) if ((await worker.fetch(new Request('https://test.invalid' + path('activity', party.id), { method: 'POST', headers: { Origin: 'https://test.invalid', Cookie: cookies.activity, 'Content-Type': 'application/json' }, body: '{"confirmed":true}' }), env)).status === 429) limited += 1;
assert.ok(limited > 0, '限制同一帳號的頻率');

console.log('通過：內容翻譯的產生、去重、修正、重新產生、失效與回退，不合格／忙碌／逾時／額度用完的處理，權限、個資、可見範圍、跳脫，以及 MCP 與匯出維持原文。');
