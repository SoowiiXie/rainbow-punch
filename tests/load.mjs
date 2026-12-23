// 2.0 第七階段 7-9：百人規模的通知批次。以合成帳號、模擬推播服務與正式的 AccountRealtime 程式，
// 計算每次執行的 D1 查詢與子請求數，確認低於 Workers 免費方案單次上限，並驗證分批、不重複與推播失敗隔離。
// CPU 時間只列出供參考：Node 與正式環境不同，不作為通過條件。
import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

// 免費方案單次執行上限（Cloudflare Workers limits）：對外請求 50、Cloudflare 服務 1,000。
const freeLimits = { external: 50, internal: 1000 };
const people = 150, devices = 3;
const RealDate = Date;
let clock;
const at = local => { clock = RealDate.parse(local + ':00+08:00'); };
at('2027-01-04T10:00');
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [clock++])); } static now() { return clock++; } };
const root = new URL('../', import.meta.url);
const { default: worker, AccountRealtime } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));

// 每次 Worker 或 Durable Object 執行各自計數；上限是各自計算的。
const scope = new AsyncLocalStorage();
const invocations = [];
const invoke = (kind, task) => { const usage = { kind, d1: 0, objects: 0, external: 0 }; invocations.push(usage); return scope.run(usage, task); };
const statement = (query, args = []) => {
  const exec = () => {
    const handle = db.prepare(query);
    if (handle.columns().length) return { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(handle.run(...args).changes) } };
  };
  const run = async () => { scope.getStore().d1++; return exec(); };
  return { bind: (...values) => statement(query, values), exec, run, all: run, first: async () => (await run()).results[0] ?? null };
};
const batch = async statements => { scope.getStore().d1++; db.exec('BEGIN'); try { const result = statements.map(s => s.exec()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
globalThis.WebSocketRequestResponsePair = class {};
const objects = new Map();
const REALTIME = { idFromName: name => name, get: name => ({ fetch: (url, init) => {
  scope.getStore().objects++;
  if (!objects.has(name)) objects.set(name, new AccountRealtime({ setWebSocketAutoResponse() {}, getWebSockets: () => [] }, env));
  return invoke('object', () => objects.get(name).fetch(new Request(url, init)));
} }) };
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const env = { DB: { prepare: statement, batch }, REALTIME, VAPID_PRIVATE_KEY: JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)), RP_MCP_OWNER_EMAIL: 'owner@test.invalid' };
let pushes = 0;
globalThis.fetch = async url => { // 模擬推播：每人第 1 台正常、第 2 台服務異常、第 3 台已失效
  scope.getStore().external++; pushes++;
  if (String(url).endsWith('-2')) throw new TypeError('synthetic outage');
  return new Response(null, { status: String(url).endsWith('-3') ? 410 : 201 });
};
const errors = [];
console.error = (...args) => errors.push(args.join(' '));
const logs = [];
const log = console.log; console.log = (...args) => logs.push(args.join(' '));

const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
db.exec('BEGIN');
for (let n = 1; n <= people + 2; n++) { // 最後兩人：停用帳號、停用隊員
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,60,'L',?,'',?)").run('m' + n, '合成真名' + n, '合成' + n, Number(n !== people + 2), n);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'','member',?,'x',0,?)").run(uuid(n), 'u' + n, Number(n !== people + 1), 'm' + n);
  for (let d = 1; d <= devices; d++) db.prepare("INSERT INTO push_subscriptions(account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES (?,?,?,?,0,'s','t','t')").run(uuid(n), 'https://fcm.googleapis.com/send/' + n + '-' + d, 'k'.repeat(87), 'a'.repeat(22));
}
// 三個同時到期的事件：練習意願開放、活動與賽事開放，合計 450 人次，超過單次 300 則的分批上限。
const due = '2027-01-10T02:00:00.000Z', from = '2027-01-05T00:00:00.000Z', closes = '2027-01-20T02:00:00.000Z';
db.prepare("INSERT INTO seasons(id,name,start_date,end_date,status,deadline_rule_json,version,created_at,updated_at) VALUES ('s','冬季','2027-01-01','2027-02-28','active','{}',0,'t','t')").run();
for (let d = 0; d < 8; d++) db.prepare("INSERT INTO practice_days(id,season_id,practice_date,venue,status,opens_at,closes_at,auto_notify_from,version,created_at,updated_at) VALUES (?,'s',?,'碼頭','scheduled',?,?,?,0,'t','t')").run('d' + d, '2027-02-' + String(d + 1).padStart(2, '0'), due, closes, from);
for (const a of ['a1', 'a2']) db.prepare("INSERT INTO activities(id,kind,title,start_date,end_date,status,registration_opens_at,registration_closes_at,auto_notify_from,version,created_at,updated_at) VALUES (?,'general',?,'2027-02-20','2027-02-20','published',?,?,?,0,'t','t')").run(a, '活動' + a, due, closes, from);
db.prepare("INSERT INTO site_settings(key,value) VALUES ('schedule.notifications',?)").run(JSON.stringify({ mode: 'on', since: from, test_account: null, version: 1 }));
db.exec('COMMIT');

const report = [];
async function cron(label) {
  invocations.length = 0; pushes = 0;
  const jobs = [], cpu = process.cpuUsage(), before = db.prepare('SELECT count(*) n FROM notifications').get().n;
  await invoke('cron', async () => { await worker.scheduled({}, env, { waitUntil: job => jobs.push(job) }); await Promise.all(jobs); });
  const { user, system } = process.cpuUsage(cpu);
  const [main, ...rest] = invocations;
  assert.equal(main.external, 0, '排程本身不直接連外');
  assert.ok(main.d1 + main.objects <= 20, '排程只做少量子請求，不隨人數增加，避免超過免費方案 10ms CPU');
  assert.ok(rest.every(item => item.objects + item.d1 < freeLimits.internal && item.external <= 10 && item.external < freeLimits.external), '轉送與每個帳號的推播各自計算上限');
  const added = db.prepare('SELECT count(*) n FROM notifications').get().n - before;
  report.push(`${label}：新增 ${added} 則、D1 ${main.d1} 次、直接呼叫 Durable Object ${main.objects} 次、共喚醒 ${rest.length} 次、推播 ${pushes} 次、Node CPU 合計 ${Math.round((user + system) / 1000)}ms`);
  return { added, ...main, pushes };
}
at('2027-01-10T10:00');
const first = await cron('第 1 次');
assert.deepEqual([first.added, first.objects], [300, 2], '達到單次上限時其餘留待下次');
assert.ok(logs.some(text => /deferred/.test(text)));
assert.ok(first.pushes <= 300 * devices, '同一次執行的事件並行送出');
at('2027-01-10T10:15');
const second = await cron('第 2 次');
assert.deepEqual([second.added, second.pushes], [150, 150 * (devices - 1)], '下一次補完，不重複已發出的；收到 410 的裝置已移除');
at('2027-01-10T10:30');
assert.deepEqual(await cron('第 3 次').then(({ added, objects, pushes: sent }) => [added, objects, sent]), [0, 0, 0], '補償期間內重複掃描不重發');
assert.deepEqual({ ...db.prepare('SELECT count(DISTINCT account_id) people, max(n) most, min(n) least FROM (SELECT account_id,count(*) n FROM notifications GROUP BY 1)').get() }, { people, most: 3, least: 3 }, '每人每個事件剛好一則');
assert.equal(db.prepare('SELECT count(*) n FROM notifications WHERE account_id IN (?,?)').get(uuid(people + 1), uuid(people + 2)).n, 0, '停用帳號與停用隊員不通知');
assert.equal(db.prepare("SELECT count(*) n FROM push_subscriptions WHERE endpoint LIKE '%-3' AND account_id NOT IN (?,?)").get(uuid(people + 1), uuid(people + 2)).n, 0);
assert.ok(errors.length && errors.every(text => /^Push failed fcm\.googleapis\.com/.test(text)), '只有模擬的推播異常，且不影響其他人：' + errors.find(text => !/^Push failed/.test(text)));
// 事件來源的查詢都用得到索引，不逐列掃描通知。
assert.ok(db.prepare("EXPLAIN QUERY PLAN SELECT count(*) FROM notifications WHERE account_id='x' AND read_at IS NULL").all().every(step => !/^SCAN/.test(step.detail)));
log('通過：' + people + ' 人、每人 ' + devices + ' 台裝置的通知分批與免費方案單次上限。\n  ' + report.join('\n  '));
