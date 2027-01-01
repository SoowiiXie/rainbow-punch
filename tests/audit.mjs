// 操作紀錄：編號換成名稱、明細換成句子、已刪除與看不懂的格式，以及只有超級管理員看得到。全部使用合成資料。
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import vm from 'node:vm';
import { browserI18n } from './i18n-context.mjs';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const root = new URL('../', import.meta.url);
const source = readFileSync(new URL('dist/server/index.js', root), 'utf8');
const { default: worker } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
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

for (let n = 1; n <= 4; n++) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES (?,?,?,61,'L',1,'',?)").run('m' + n, '合成真名' + n, '暱稱' + n, n);
const people = { a1: ['member', 'm1'], a2: ['member', 'm2'], boss: ['super', null], coach: ['admin', null, 'training'] };
const hash = passwordHashOf('synthetic-pass');
Object.entries(people).forEach(([name, [role, member, code]], index) => {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change,member_id) VALUES (?,?,'',?,1,?,0,?)").run(uuid(index + 1), 'user-' + name, role, hash, member);
  if (code) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(uuid(index + 1), code);
});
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
for (const name of Object.keys(people)) { await call(null, '/api/session', 200, 'POST', { username: 'user-' + name, password: 'synthetic-pass' }); cookies[name] = cookies.last; }

const activity = uuid(301), gone = uuid(999);
db.prepare("INSERT INTO activities(id,kind,title,status,created_at,updated_at) VALUES (?,'general','合成聚餐','draft','t','t')").run(activity);
db.prepare('DELETE FROM audit_log').run();
const add = (actor, action, target, detail) => db.prepare('INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,?)').run(actor, '2027-03-10T04:00:00.000Z', action, target, detail === undefined ? null : typeof detail === 'string' ? detail : JSON.stringify(detail));
add('user-a1', 'training.intention_updated', 'm1', { staff: false, days: [{ date: '2027-01-17', before: null, after: 'yes' }] });
add('user-boss', 'activity.registration_updated', activity, { source: 'staff', changes: [{ member_id: 'm2', before: null, after: 'joined', items: '隊服上衣 M×2' }, { member_id: gone, before: 'joined', after: 'declined' }] });
add('user-coach', 'training.attendance_marked', '2027-01-09', { via: 'web', changes: [{ member_id: 'm1', before: { expected: true, status: 'pending' }, after: { expected: true, status: 'excused' } }] });
add('system', 'training.attendance_finalized', '2027-01-09', { expected: 2, present: 1, no_show: 0, excused: 1 });
add('user-boss', 'activity.updated', gone);
add('user-boss', 'something.new', 'site_setting', '{壞掉');
add('user-boss', 'training.exception_granted', '2027-01-17:m2');
add('user-boss', 'notice_category.created', '<b>分類</b>');
add('user-a2', 'route.replaced', '2027-01-09 合成一號', { previous: 'user-a1', distance_m: 1200 });
add('user-a2', 'route.replaced', '2027-01-09 合成一號', { previous: null, distance_m: 1200 });

const page = await call('boss', '/api/admin/audit?limit=10');
assert.deepEqual(page.names, { 'user-a1': '#001 暱稱1', 'user-a2': '#002 暱稱2', m1: '#001 暱稱1', m2: '#002 暱稱2', [activity]: '合成聚餐' }, '只有本頁用到的名稱，不含真名與已刪除的項目');
await call('coach', '/api/admin/audit', 403); await call('a1', '/api/admin/audit', 403); await call(null, '/api/admin/audit', 401);
assert.equal(db.prepare('SELECT count(*) n FROM audit_log').get().n, 10, '查看不會寫入');

const panel = { isConnected: true, innerHTML: '', querySelectorAll:()=>[] };
const context = { URLSearchParams, session:{account:{username:'user-boss'}}, document: { querySelector: () => panel }, api: async () => page, esc: value => String(value ?? '').replace(/[&<>"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]),
  events: { 'training.intention_updated': '隊員更新練習意願' }, permissionLabels: {}, console };
const auditContext = vm.createContext(context);
await vm.runInContext(browserI18n() + readFileSync(new URL('modules/audit/admin.js', root), 'utf8') + ';showAudit()', auditContext);
const strip = value => value.replace(/<\/?b>/g, '!').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const renderedRows = panel.innerHTML.split('<li>').slice(1).reverse();
const rows = renderedRows.map(row => {
  const [head,body] = row.split('<div class="admin-fold-body">'), [title,actor] = head.split('<span class="admin-fold-meta">');
  return [strip(title),strip(body.split('<details class="audit-raw">')[0]),strip(actor)].filter(Boolean).join(' ');
});
assert.equal(renderedRows.length,10);
assert.ok(renderedRows.every(row=>row.startsWith('<details class="admin-fold-row">')), '每筆紀錄預設收合');
assert.match(panel.innerHTML,/data-form="audit-filter"/);
assert.match(panel.innerHTML,/class="admin-card audit-filters"[\s\S]*class="admin-card audit-results"/);
assert.match(panel.innerHTML,/value="user-boss" checked>user-boss （自己）/);
assert.match(panel.innerHTML,/data-audit-select="all"/);
assert.match(panel.innerHTML,/data-audit-select="clear"/);
assert.ok([...panel.innerHTML.matchAll(/type="checkbox" name="(?:actors|categories)" value="[^"]+" ([^>]*)>/g)].every(match=>match[1]==='checked'));
const encoded = (name, values) => name + '=' + encodeURIComponent(JSON.stringify(values));
const query = (options) => '/api/admin/audit?limit=10&' + options.join('&');
const encodeSelection = boxes=>JSON.parse(vm.runInContext('JSON.stringify(auditSelectionParams("actors",'+JSON.stringify(boxes)+'))',auditContext));
assert.deepEqual(encodeSelection(['a','b','c'].map(value=>({value,checked:true}))),{});
assert.deepEqual(encodeSelection(['a','b','c'].map(value=>({value,checked:value!=='a'}))),{exclude_actors:'["a"]'});
assert.deepEqual(encodeSelection(['a','b','c'].map(value=>({value,checked:false}))),{actors:'[]'});
assert.match(vm.runInContext(`auditFilterForm([{actor:"user-boss",name:null},{actor:"user-coach",name:null}],{exclude_actors:'["user-boss"]'})`,auditContext),/value="user-boss" >/);
assert.match(rows[0], /^隊員更新練習意願 1\/17（日）：未填寫 → 參加 #001 暱稱1 · /, '操作本人時不重複寫對象');
assert.match(rows[1], /合成聚餐 #002 暱稱2：未登記 → 已登記 · 隊服上衣 M×2、找不到名稱（可能已刪除）：已報名 → 不參加/);
assert.match(rows[2], /1\/9（六） #001 暱稱1：預設有到 → 請假 user-coach/);
assert.match(rows[3], /已出席 1、未到 0、請假 1 系統自動/);
assert.match(rows[4], /找不到名稱（可能已刪除） user-boss/);
assert.match(rows[5], /^其他操作 user-boss · /, '看不懂的明細與設定代碼不顯示');
assert.match(rows[6], /1\/17（日） #002 暱稱2/);
assert.match(rows[8], /2027-01-09 合成一號 #001 暱稱1 → #002 暱稱2/, '誰取代了誰的');
assert.match(rows[9], /找不到名稱（可能已刪除） → #002 暱稱2/);
assert.ok(panel.innerHTML.includes('&lt;b&gt;分類&lt;/b&gt;') && !panel.innerHTML.includes('<b>分類'), '內容一律轉義');
assert.equal(panel.innerHTML.match(/<details class="audit-raw">/g).length, 10, '原文仍查得到');
// 跨頁篩選以台灣日期為準，組合條件先於分頁；舊呼叫仍可用。
const history = db.prepare("INSERT INTO audit_log(actor,occurred_at,action,target,detail) VALUES (?,?,?,?,'{}')");
history.run('user-boss','2027-03-09T16:00:00.000Z','fee_entry.updated','合成');
history.run('user-boss','2027-03-10T16:00:00.000Z','fee_entry.updated','隔天');
for (let i=0;i<23;i++) history.run('user-boss','2027-03-10T03:00:00.000Z','fee.payment_manual','合成'+i);
for (let i=0;i<12;i++) history.run('user-coach','2027-03-10T04:00:00.000Z','training.attendance_marked','其他'+i);
const filter = '/api/admin/audit?limit=10&category=fees&actor=user-boss&from=2027-03-10&to=2027-03-10';
const filtered1 = await call('boss',filter);
const filtered2 = await call('boss',filter+'&before='+filtered1.next);
const filtered3 = await call('boss',filter+'&before='+filtered2.next);
assert.deepEqual([filtered1.entries.length,filtered2.entries.length,filtered3.entries.length],[10,10,4]);
assert.equal(filtered3.next,null);
const filtered = [...filtered1.entries,...filtered2.entries,...filtered3.entries];
assert.equal(new Set(filtered.map(log=>log.id)).size,24);
assert.ok(filtered.every(log=>log.actor==='user-boss' && log.action.startsWith('fee')));
assert.ok(filtered.some(log=>log.occurred_at==='2027-03-09T16:00:00.000Z'));
assert.ok(!filtered.some(log=>log.target==='隔天'));
assert.ok(filtered1.actors.some(({actor})=>actor==='user-coach'));
assert.ok(filtered1.actors.some(({actor})=>actor==='system'));
assert.equal((await call('boss','/api/admin/audit?limit=10&category=other')).entries.some(log=>log.action==='something.new'),true);
assert.equal((await call('boss','/api/admin/audit?limit=10&actor=does-not-exist')).entries.length,0);
// Excel 式複選：排除自己、包含多類、清空為零，且分頁不會重新混入自己。
const exceptSelf = query([encoded('exclude_actors',['user-boss'])]);
const exceptFirst = await call('boss',exceptSelf);
const exceptNext = await call('boss',exceptSelf+'&before='+exceptFirst.next);
assert.ok(exceptFirst.next);
assert.ok([...exceptFirst.entries,...exceptNext.entries].every(log=>log.actor!=='user-boss'));
assert.equal(new Set([...exceptFirst.entries,...exceptNext.entries].map(log=>log.id)).size,17);
const multiple = await call('boss',query([encoded('actors',['user-boss','user-coach']),encoded('categories',['fees','training'])]));
assert.equal(multiple.entries.length,10);
assert.ok(multiple.entries.every(log=>['user-boss','user-coach'].includes(log.actor)&&/^(fee|training)/.test(log.action)));
const multiOther = await call('boss',query([encoded('categories',['notices','other'])]));
assert.ok(multiOther.entries.some(log=>log.action==='something.new'));
assert.ok(multiOther.entries.some(log=>log.action==='notice_category.created'));
const excludeCategory = await call('boss',query([encoded('exclude_categories',['fees','training'])]));
assert.ok(excludeCategory.entries.every(log=>! /^(fee|training)/.test(log.action)));
assert.equal((await call('boss',query([encoded('actors',[])]) )).entries.length,0);
assert.equal((await call('boss',query([encoded('categories',[])]) )).entries.length,0);
assert.equal((await call('boss',query([encoded('exclude_actors',[])]) )).entries.length,10);
await call('boss',query([encoded('actors',['x']),encoded('exclude_actors',['y'])]),400);
await call('boss',query([encoded('categories',['invalid'])]),400);
await call('boss',query([encoded('actors',[42])]),400);
await call('boss','/api/admin/audit?actors=broken',400);
await call('coach',exceptSelf,403);
await call('boss','/api/admin/audit?from=2027-02-30',400);
await call('boss','/api/admin/audit?from=2027-03-11&to=2027-03-10',400);
await call('boss','/api/admin/audit?category=invalid',400);
await call('coach',filter,403);
assert.equal((await call('boss','/api/admin/audit')).entries.length,47,'未指定 limit 的既有呼叫維持 50 筆');

// 游標不提供總頁數；頁碼由目前導覽路徑得出。
await vm.runInContext('showAudit({}, [null, "cursor-1", "cursor-2"])', auditContext);
assert.match(panel.innerHTML, /第 3 頁/);
assert.match(panel.innerHTML, /data-direction="latest"/);
await vm.runInContext('showAudit({}, [null, "cursor-1"])', auditContext);
assert.match(panel.innerHTML, /第 2 頁/);
assert.doesNotMatch(panel.innerHTML, /data-direction="latest"/);
console.log('通過：操作紀錄名稱、明細收合、台灣日期、操作者／類別多選、排除本人、清空選取、跨頁、權限及轉義。');
