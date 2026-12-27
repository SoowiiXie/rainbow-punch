// 通用 MCP 入口：授權流程、權杖換發與失效、依帳號權限使用工具。合成帳號，不連任何 AI 服務。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';

const RealDate = Date;
let shift = 0;
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [RealDate.now() + shift])); } static now() { return RealDate.now() + shift; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
const statement = (query, args = []) => {
  const run = () => { const handle = db.prepare(query); return handle.columns().length ? { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } }; };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => { db.exec('BEGIN'); try { const result = statements.map(s => s.run()); db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const env = { DB: { prepare: statement, batch }, RP_CLOUDFLARE_HOSTED: '1' };
const row = (query, ...args) => { const found = db.prepare(query).get(...args); return found && { ...found }; };
const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const origin = 'https://rp.invalid';
const people = { boss: ['super'], admin: ['admin', 'administration'], coach: ['admin', 'training', 'dispatch'], money: ['admin', 'finance'], officer: ['admin'], fun: ['admin', 'activity'], plain: ['admin'], member: ['member'] };
const hash = passwordHashOf('synthetic-pass');
const idOf = name => uuid(Object.keys(people).indexOf(name) + 1);
for (const [name, [role, ...codes]] of Object.entries(people)) {
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,'',?,1,?,0)").run(idOf(name), 'user-' + name, role, hash);
  for (const code of codes) db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(idOf(name), code);
}
db.exec(`INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('m1','合成真名','合成甲',60,'L',1,'',1);
  INSERT INTO race_events(id,name,created_at,updated_at) VALUES ('${uuid(70)}','甲賽','t','t'),('${uuid(71)}','乙賽','t','t');
  INSERT INTO race_officers VALUES ('${uuid(70)}','${idOf('officer')}','t','t')`);

const raw = (path, init = {}) => worker.fetch(new Request(origin + path, init), env);
const cookies = {};
for (const name of Object.keys(people)) cookies[name] = (await raw('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ username: 'user-' + name, password: 'synthetic-pass' }) })).headers.get('Set-Cookie').split(';')[0];
const site = async (name, path, method = 'GET', body, status = 200, extra = {}) => {
  const response = await raw(path, { method, headers: { ...(cookies[name] ? { Cookie: cookies[name] } : {}), 'Sec-Fetch-Site': 'same-origin', ...(body ? { 'Content-Type': 'application/json' } : {}), ...extra }, body: body && JSON.stringify(body) });
  const data = await response.json();
  assert.equal(response.status, status, [name, method, path, JSON.stringify(data)].join(' '));
  return data;
};
const form = (path, values) => raw(path, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://ai.invalid' }, body: new URLSearchParams(values).toString() });

// ---- 探索與註冊 ----
const challenge = await raw('/mcp', { method: 'POST', body: '{}' });
assert.deepEqual([challenge.status, challenge.headers.get('WWW-Authenticate')], [401, `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp"`]);
assert.equal((await raw('/mcp', { headers: { Accept: 'text/html,*/*' } })).headers.get('Location'), '/connect', '用瀏覽器打開時帶到說明頁');
assert.equal((await raw('/mcp', { headers: { Accept: 'text/event-stream' } })).status, 401);
for (const suffix of ['', '/mcp']) assert.deepEqual([(await (await raw('/.well-known/oauth-protected-resource' + suffix)).json()).resource, (await (await raw('/.well-known/oauth-authorization-server' + suffix)).json()).authorization_endpoint], [origin + '/mcp', origin + '/connect']);
const callback = 'https://ai.invalid/callback?keep=1';
const register = async (body, status = 201) => { const response = await raw('/oauth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); assert.equal(response.status, status); return response.json(); };
const client = await register({ client_name: '合成 AI', redirect_uris: [callback, 'http://localhost:1234/cb'] });
assert.equal(client.token_endpoint_auth_method, 'none');
for (const uri of ['http://ai.invalid/cb', 'javascript:alert(1)', 'https://user:pass@ai.invalid/', 'https://ai.invalid/#x', 7]) await register({ redirect_uris: [uri] }, 400);
assert.equal(row('SELECT count(*) n FROM ai_connections').n, 0, '匿名註冊不留資料');

// ---- 同意 ----
const verifier = 'v'.repeat(50);
const request = { client_id: client.client_id, redirect_uri: callback, response_type: 'code', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', state: 's t', resource: origin + '/mcp' };
assert.deepEqual(await site('coach', '/api/ai-connections', 'POST', { ...request, preview: true }), { client_name: '合成 AI', host: 'ai.invalid' });
await site(null, '/api/ai-connections', 'POST', request, 401);
await site('member', '/api/ai-connections', 'POST', request, 403);
await site('coach', '/api/ai-connections', 'POST', request, 403, { Origin: 'https://evil.invalid', 'Sec-Fetch-Site': 'cross-site' });
for (const bad of [{ redirect_uri: 'https://evil.invalid/' }, { redirect_uri: callback + '2' }, { code_challenge_method: 'plain' }, { code_challenge: '' }, { client_id: 'x' }, { response_type: 'token' }, { resource: 'https://evil.invalid/mcp' }]) await site('coach', '/api/ai-connections', 'POST', { ...request, ...bad }, 400);
const denied = new URL((await site('coach', '/api/ai-connections', 'POST', { ...request, deny: true })).location);
assert.deepEqual([denied.searchParams.get('error'), denied.searchParams.get('keep')], ['access_denied', '1']);
assert.equal(row('SELECT count(*) n FROM ai_connections').n, 0);
await site('coach', '/api/ai-connections', 'POST', { ...request, redirect_uri: 'http://localhost:9999/cb', preview: true });
const authorize = async name => { const back = new URL((await site(name, '/api/ai-connections', 'POST', request)).location); assert.deepEqual([back.origin, back.searchParams.get('state'), back.searchParams.get('iss')], ['https://ai.invalid', 's t', origin]); return back.searchParams.get('code'); };

// ---- 換發：一次性、PKCE、期限 ----
const exchange = (code, extra = {}) => form('/oauth/token', { grant_type: 'authorization_code', code, code_verifier: verifier, client_id: client.client_id, redirect_uri: callback, ...extra });
const connect = async name => { const response = await exchange(await authorize(name)); assert.equal(response.status, 200); return response.json(); };
let code = await authorize('coach');
assert.deepEqual((await site('coach', '/api/ai-connections')).connections, [], '還沒完成的不列');
for (const extra of [{ code_verifier: 'x'.repeat(50) }, { redirect_uri: 'https://evil.invalid/' }, { client_id: 'other' }]) assert.equal((await exchange(code, extra)).status, 400);
assert.equal((await exchange(code)).status, 200);
assert.equal((await exchange(code)).status, 400, '代碼只能用一次');
code = await authorize('coach'); shift += 6 * 60000;
assert.equal((await exchange(code)).status, 400, '五分鐘後失效');

// ---- 使用 ----
const tokens = {};
for (const name of Object.keys(people)) if (name !== 'member') tokens[name] = await connect(name);
assert.ok(!JSON.stringify(db.prepare('SELECT * FROM ai_connections').all()).includes(tokens.boss.access_token), '只存雜湊');
const rpc = async (token, method, params, status = 200, headers = {}) => { const response = await raw('/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); assert.equal(response.status, status, method); return response.status === 202 ? null : response.json(); };
const access = name => tokens[name].access_token;
assert.equal((await rpc(access('coach'), 'initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18');
assert.equal((await rpc(access('coach'), 'initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25');
assert.ok((await rpc(access('coach'), 'server/discover')).result.supportedVersions.includes('2026-07-28'));
assert.equal((await rpc(access('coach'), 'tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } }, 400)).error.code, -32022);
assert.equal((await raw('/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + access('coach') }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' })).status, 202);
assert.equal((await raw('/mcp', { headers: { Authorization: 'Bearer ' + access('coach') } })).status, 405);
const names = async name => (await rpc(access(name), 'tools/list')).result.tools;
const expected = { admin: ['site_query', 'content_manage'], coach: ['site_query', 'dispatch_manage', 'dispatch_import', 'training_query', 'training_manage'], money: ['site_query', 'fee_query', 'fee_manage'], officer: ['site_query', 'race_query', 'race_manage', 'activity_query', 'activity_manage'], fun: ['site_query', 'activity_query', 'activity_manage'], plain: ['site_query'],
  boss: ['site_query', 'content_manage', 'member_manage', 'dispatch_manage', 'dispatch_import', 'account_query', 'account_manage', 'race_query', 'race_manage', 'fee_query', 'fee_manage', 'training_query', 'training_manage', 'activity_query', 'activity_manage', 'site_export'] };
for (const [name, tools] of Object.entries(expected)) {
  const list = await names(name);
  assert.deepEqual(list.map(tool => tool.name), tools, name);
  assert.doesNotMatch(JSON.stringify(list), /站主/);
}
assert.deepEqual((await names('plain'))[0].inputSchema.properties.section.enum, ['overview', 'members']);
const callTool = async (name, tool, args) => { const { result, error } = await rpc(access(name), 'tools/call', { name: tool, arguments: args }); return error ? { denied: error.message } : { failed: result.isError, data: result.content[0].type === 'text' && result.content.length === 1 ? JSON.parse(result.content[0].text) : result.content }; };
assert.equal((await callTool('plain', 'site_query', { section: 'members' })).data.items[0].nickname, '合成甲');
for (const section of ['settings', 'notices', 'boats']) assert.ok((await callTool('plain', 'site_query', { section })).failed, section);
for (const [name, tool, args] of [['plain', 'fee_query', { section: 'items' }], ['coach', 'content_manage', { kind: 'notice', action: 'delete', id: 'x' }], ['money', 'site_export', { action: 'download' }], ['admin', 'account_manage', { action: 'reset', id: idOf('money'), version: 1, generatePassword: true }]]) assert.match((await callTool(name, tool, args)).denied, /沒有使用這項工具的權限/, name + tool);
for (const name of ['coach','money','plain','officer']) assert.match((await callTool(name, 'account_manage', {action:'create', username:'forbidden',role:'super',generatePassword:true})).denied,/沒有使用這項工具的權限/);
assert.equal(row("SELECT count(*) n FROM accounts WHERE username='forbidden'").n,0);
const createdAccount = await callTool('boss','account_manage',{action:'create',username:'synthetic-ai-account',position:'合成職位',role:'admin',generatePassword:true});
assert.ok(!createdAccount.failed);
const createdId = createdAccount.data.id;
assert.equal(row('SELECT username FROM accounts WHERE id=?',createdId).username,'synthetic-ai-account');
assert.ok(createdAccount.data.temporaryPassword);
const queriedAccount = await callTool('boss','account_query',{id:createdId});
assert.equal(queriedAccount.data.items[0].version,1);
assert.doesNotMatch(JSON.stringify(queriedAccount.data),/password_hash|temporaryPassword/);
assert.ok(!(await callTool('boss','account_manage',{action:'update',id:createdId,version:1,position:'合成異動',role:'super'})).failed);
assert.equal(row('SELECT role FROM accounts WHERE id=?',createdId).role,'super');
assert.equal((await callTool('boss','account_manage',{action:'update',id:createdId,version:1,active:false})).data.status,409);
const resetAccount = await callTool('boss','account_manage',{action:'reset',id:createdId,version:2,generatePassword:true});
assert.ok(!resetAccount.failed && resetAccount.data.temporaryPassword);
assert.equal(row('SELECT version FROM accounts WHERE id=?',createdId).version,3);
assert.ok(!(await callTool('boss','account_manage',{action:'update',id:createdId,version:3,active:false})).failed);
assert.equal(row('SELECT active FROM accounts WHERE id=?',createdId).active,0);
assert.equal(row("SELECT count(*) n FROM audit_log WHERE actor='user-boss' AND action='account.password_reset' AND target='synthetic-ai-account'").n,1);
assert.match((await callTool('boss', 'nothing', {})).denied, /找不到/);
assert.deepEqual((await callTool('officer', 'race_query', { section: 'races' })).data.items.map(item => item.name), ['甲賽'], '單場賽務只看得到自己的');
for (const section of ['entries', 'readiness']) assert.ok((await callTool('officer', 'race_query', { section, race_id: uuid(71) })).failed);
const lacking = (await callTool('officer', 'race_query', { section: 'readiness', race_id: uuid(70) })).data.items;
assert.deepEqual([lacking.length, lacking[0].name], [1, '合成甲']);
assert.ok(['生日', '選手證照片', '身分證件正面'].every(label => lacking[0].missing.includes(label)));
assert.doesNotMatch(JSON.stringify(lacking), /合成真名/);
for (const [name, tries] of [['coach', ['coach']], ['officer', ['race']], ['plain', []], ['boss', ['coach', 'notice', 'activity', 'race', 'finance']]]) assert.deepEqual((await site(name, '/api/ai-connections')).tries, tries, name);
assert.ok((await callTool('officer', 'race_manage', { action: 'create_race', name: '不可建立' })).failed);
assert.ok((await callTool('coach', 'dispatch_manage', { items: [{ action: 'deleteDraft', target: 'member', id: 'm1', version: 1 }] })).data.results[0].error);
assert.equal(row('SELECT count(*) n FROM dispatch_members').n, 1);
const made = await callTool('admin', 'content_manage', { kind: 'notice', action: 'create', fields: { title: '合成公告', body: '內容', category: '其他', publish_date: '2026-12-27' } });
assert.ok(!made.failed, JSON.stringify(made));
assert.equal(row("SELECT count(*) n FROM audit_log WHERE actor='user-admin' AND action GLOB 'notice.*'").n, 1, '記在本人名下');
assert.equal(row("SELECT target FROM audit_log WHERE action='ai.tool_used' AND actor='user-admin'").target, '合成 AI：content_manage');
assert.ok(!(await callTool('money', 'fee_manage', { action: 'create_item', name: '合成隊費', default_amount: 100 })).failed);
assert.ok(!(await callTool('boss', 'member_manage', { items: [{ nickname: '合成乙' }] })).failed);
assert.ok((await callTool('boss', 'member_manage', { items: [{ nickname: '合成甲' }] })).data.results[0].error, '同名不自動更新');
assert.ok(!(await callTool('boss', 'site_export', { action: 'download' })).failed);

// ---- 練習、出席與活動 ----
db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,notes,serial_no) VALUES ('m2','合成真名二','合成丙',60,'R',1,'',22),('m3','合成真名三','合成丁',60,'R',1,'',23)");
const ok = async (name, tool, args) => { const result = await callTool(name, tool, args); assert.ok(!result.failed && !result.denied, JSON.stringify([tool, args, result])); return result.data; };
const fails = async (name, tool, args, status) => { const result = await callTool(name, tool, args); assert.ok(result.failed || result.denied, JSON.stringify([tool, args, result])); if (status) assert.equal(result.data.status, status, JSON.stringify(result)); };
const day = offset => new Date(Date.now() + 8 * 3600000 + offset * 86400000).toISOString().slice(0, 10);
const [today, next, later] = [day(0), day(20), day(27)];
const season = (await ok('coach', 'training_manage', { action: 'create_season', name: '合成賽季', start_date: day(-1), end_date: day(60) })).season;
assert.deepEqual(season.deadline_rule, { mode: 'weekly', weekday: 4, time: '12:00' });
const season_id = season.id;
let current = (await ok('coach', 'training_manage', { action: 'update_season', season_id, version: season.version, notes: '只改備註' })).season;
assert.deepEqual([current.name, current.notes, current.end_date], ['合成賽季', '只改備註', day(60)], '沒提到的欄位不變');
await fails('coach', 'training_manage', { action: 'update_season', season_id, version: season.version, notes: '舊版本' }, 409);
for (const status of ['closed', 'active']) current = (await ok('coach', 'training_manage', { action: 'set_season_status', season_id, version: current.version, status, notify: false })).season;
await fails('coach', 'training_manage', { action: 'add_days', season_id, version: current.version, dates: [next] }, 400);
let added = await ok('coach', 'training_manage', { action: 'add_days', season_id, version: current.version, dates: [today, next, later], venue: '合成碼頭', notify: false });
assert.deepEqual(added.days.map(item => item.date), [today, next, later]);
await fails('coach', 'training_manage', { action: 'set_intention', date: day(21), member_id: 'm1', response: 'yes' }, 404);
await ok('coach', 'training_manage', { action: 'set_intention', date: next, member_id: 'm1', response: 'yes', note: '合成私事' });
await ok('coach', 'training_manage', { action: 'set_intention', date: next, member_id: 'm2', response: 'no' });
await ok('coach', 'training_manage', { action: 'set_intention', date: next, member_id: 'm2', response: 'maybe' });
const going = await ok('coach', 'training_query', { section: 'day', date: next, response: 'yes' });
assert.deepEqual(going.members, [{ member_id: 'm1', serial_no: 1, name: '合成甲', response: 'yes', by_staff: true, has_note: true }]);
assert.deepEqual([going.counts.yes, going.counts.maybe, going.counts.no], [1, 1, 0]);
assert.doesNotMatch(JSON.stringify(going), /合成私事|合成真名/);
assert.equal((await ok('coach', 'training_query', { section: 'day', date: next })).members.length, 2);
await ok('coach', 'training_manage', { action: 'set_intention', date: next, member_id: 'm2', response: 'none' });
assert.equal((await ok('coach', 'training_query', { section: 'day', date: next })).members.length, 1);
const preview = await ok('coach', 'training_manage', { action: 'update_days', dates: [next, later], change: { status: 'cancelled' }, notify: false, preview: true });
assert.equal((await ok('coach', 'training_query', { section: 'season', season_id, from: next, to: next })).days[0].status, 'scheduled', JSON.stringify(preview));
await ok('coach', 'training_manage', { action: 'update_days', dates: [later], change: { status: 'cancelled' }, notify: false });
assert.equal((await ok('coach', 'training_query', { section: 'season', season_id, from: later })).days[0].status, 'cancelled');
db.exec(`UPDATE accounts SET member_id='m3' WHERE id='${idOf('member')}'`);
await ok('coach', 'training_manage', { action: 'grant_extension', date: next, member_id: 'm3', expires_at: next + 'T06:00', notify: false });
await ok('coach', 'training_manage', { action: 'revoke_extension', date: next, member_id: 'm3' });
// 當天：甲有填、丙臨時補位、甲改為未到再改回。
db.prepare("INSERT INTO practice_intentions(practice_day_id,member_id,response,note,version,updated_at,responded_at) SELECT id,'m1','yes','',1,'t','t' FROM practice_days WHERE practice_date=?").run(today);
const roll = items => ok('coach', 'training_manage', { action: 'mark_attendance', date: today, items });
await roll([{ member_id: 'm2', status: 'substitute' }, { member_id: 'm1', status: 'no_show', note: '合成原因' }]);
await fails('coach', 'training_manage', { action: 'mark_attendance', date: today, items: [{ member_id: 'm3', status: 'present' }] }, 409);
await roll([{ member_id: 'm1', status: 'present' }]);
await fails('coach', 'training_manage', { action: 'mark_attendance', date: next, items: [{ member_id: 'm1', status: 'no_show' }] });
let sheet = await ok('coach', 'training_query', { section: 'attendance', date: today });
assert.deepEqual(sheet.entries.map(entry => [entry.member_id, entry.status]).sort(), [['m1', 'present'], ['m2', 'present']]);
assert.doesNotMatch(JSON.stringify(sheet), /合成原因|合成真名/);
await ok('coach', 'training_manage', { action: 'finalize_attendance', date: today, version: sheet.day.version, roster_key: sheet.day.roster_key });
assert.equal((await roll([{ member_id: 'm2', status: 'excused' }])).corrected, true);
const stats = await ok('coach', 'training_query', { section: 'stats', season_id });
assert.ok(stats.members.some(member => member.name === '合成甲'));
assert.doesNotMatch(JSON.stringify(stats), /合成真名/);
await ok('coach', 'training_query', { section: 'stats', season_id, member_id: 'm1' });
assert.ok((await ok('coach', 'training_query', { section: 'seasons' })).seasons.some(item => item.id === season_id));

const dinner = (await ok('fun', 'activity_manage', { action: 'create', kind: 'general', title: '合成聚餐', venue: '合成餐廳', start_date: next, start_time: '18:30', registration_closes_at: day(15) + 'T12:00' })).activity;
assert.deepEqual([dinner.status, dinner.registration_closes_at], ['draft', day(15) + 'T12:00']);
const activity_id = dinner.id;
let party = (await ok('fun', 'activity_manage', { action: 'set_fees', activity_id, fee_version: 0, mode: 'priced', options: [{ name: '餐費', amount: 500 }] })).activity;
assert.equal(party.fee.options[0].amount, 500);
party = (await ok('fun', 'activity_manage', { action: 'update', activity_id, version: party.version, title: '合成大聚餐', notify: false })).activity;
assert.deepEqual([party.title, party.venue, party.start_time, party.registration_closes_at], ['合成大聚餐', '合成餐廳', '18:30', day(15) + 'T12:00'], '沒提到的欄位不變');
await fails('fun', 'activity_manage', { action: 'update', activity_id, version: party.version, category: '沒有的分類', notify: false }, 400);
await fails('fun', 'activity_manage', { action: 'set_status', activity_id, version: party.version, status: 'published' }, 400);
party = (await ok('fun', 'activity_manage', { action: 'set_status', activity_id, version: party.version, status: 'published', notify: false })).activity;
await ok('fun', 'activity_manage', { action: 'set_registration', activity_id, version: 0, member_id: 'm1', registration: 'joined' });
const joined = await ok('fun', 'activity_query', { section: 'activity', activity_id });
assert.deepEqual(joined.members.map(member => [member.member_id, member.name, member.fee, member.amount]), [['m1', '合成甲', '餐費', 500]]);
assert.equal(row("SELECT count(*) n FROM fee_entries WHERE member_id='m1' AND fee_id=(SELECT fee_id FROM fee_activities WHERE activity_id=?)", activity_id).n, 1, '報名就有應收');
await fails('fun', 'activity_manage', { action: 'set_registration', activity_id, version: 0, member_id: 'm1', registration: 'declined' }, 409);
await ok('fun', 'activity_manage', { action: 'set_registration', activity_id, version: joined.members[0].version, member_id: 'm1', registration: 'declined' });
assert.ok((await ok('fun', 'activity_query', { section: 'activities', q: '大聚餐' })).items[0].id === activity_id);
const shop = (await ok('fun', 'activity_manage', { action: 'create', kind: 'order', title: '合成團購', registration_closes_at: day(15) + 'T12:00' })).activity;
assert.equal(shop.kind, 'order');
const priced = (await ok('fun', 'activity_manage', { action: 'set_fees', activity_id: shop.id, fee_version: 0, products: [{ name: '隊服', amount: 300, sizes: [{ name: 'M' }] }] })).activity;
await ok('fun', 'activity_manage', { action: 'set_status', activity_id: shop.id, version: priced.version, status: 'published', notify: false });
const [item] = priced.fee.items;
await ok('fun', 'activity_manage', { action: 'set_registration', activity_id: shop.id, version: 0, member_id: 'm2', registration: 'joined', lines: [{ item_id: item.id, size_id: item.sizes[0].id, quantity: 2 }], fee_amount: 600 });
assert.equal((await ok('fun', 'activity_query', { section: 'activity', activity_id: shop.id })).orders.total, 600);
const draft = (await ok('fun', 'activity_manage', { action: 'create', kind: 'general', title: '合成草稿' })).activity;
await ok('fun', 'activity_manage', { action: 'delete_draft', activity_id: draft.id, version: draft.version });
await fails('fun', 'activity_manage', { action: 'create', kind: 'race', title: '不可建立賽事' });
await fails('officer', 'activity_query', { section: 'activity', activity_id });
await fails('officer', 'activity_manage', { action: 'create', kind: 'general', title: '不可建立' });
assert.deepEqual((await ok('officer', 'activity_query', { section: 'activities' })).items, []);
await fails('fun', 'training_query', { section: 'seasons' });
await fails('money', 'activity_query', { section: 'activities' });

// ---- 到期、換發、外流與失效 ----
const refresh = (token, extra = {}) => form('/oauth/token', { grant_type: 'refresh_token', refresh_token: token, client_id: client.client_id, ...extra });
shift += 61 * 60000;
await rpc(access('coach'), 'ping', {}, 401);
assert.equal((await refresh(tokens.coach.refresh_token, { client_id: 'other' })).status, 400);
const second = await (await refresh(tokens.coach.refresh_token)).json();
await rpc(second.access_token, 'ping');
const third = await (await refresh(tokens.coach.refresh_token)).json(); // 回應遺失時可再換一次
await rpc(second.access_token, 'ping', {}, 401); await rpc(third.access_token, 'ping');
shift += 6 * 60000;
assert.equal((await refresh(tokens.coach.refresh_token)).status, 400);
await rpc(third.access_token, 'ping', {}, 401);
assert.equal((await refresh(third.refresh_token)).status, 400, '舊權杖再次出現就整個作廢');

const boss = await connect('boss');
const { connections: mine, muse_client_id: museId } = await site('boss', '/api/ai-connections');
assert.deepEqual(await site('boss', '/api/ai-connections', 'POST', { ...request, client_id: museId, redirect_uri: 'https://agent.meta.ai/api/hatch/oauth/callback', preview: true }), { client_name: 'Muse', host: 'agent.meta.ai' });
assert.deepEqual([mine.length, mine[0].client_name, mine[0].host], [2, '合成 AI', 'ai.invalid']);
await site('money', '/api/ai-connections/' + mine[0].id, 'DELETE', undefined, 409);
await site('boss', '/api/ai-connections/' + mine[0].id, 'DELETE');
await rpc(boss.access_token, 'ping', {}, 401);
const money = await connect('money');
assert.equal((await form('/oauth/revoke', { token: money.refresh_token })).status, 200);
await rpc(money.access_token, 'ping', {}, 401);
// 停用、移除權限、改密碼都會改 auth_version；待改密碼的也不能用。
for (const change of ['auth_version=auth_version+1', 'active=0', 'must_change=1', "role='member'"]) {
  db.exec("UPDATE accounts SET active=1,must_change=0,role='admin' WHERE username='user-plain'");
  cookies.plain = (await raw('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ username: 'user-plain', password: 'synthetic-pass' }) })).headers.get('Set-Cookie').split(';')[0];
  const plain = await connect('plain');
  await rpc(plain.access_token, 'ping');
  db.exec('UPDATE accounts SET ' + change + " WHERE username='user-plain'");
  await rpc(plain.access_token, 'ping', {}, 401);
  if (change !== "role='member'") assert.equal((await refresh(plain.refresh_token)).status, 400, change);
}
db.exec(`DELETE FROM account_roles WHERE account_id='${idOf('plain')}'; DELETE FROM sessions WHERE account_id='${idOf('plain')}'; DELETE FROM accounts WHERE id='${idOf('plain')}'`);
assert.equal(row('SELECT count(*) n FROM ai_connections WHERE account_id=?', idOf('plain')).n, 0);
assert.match(await (await raw('/connect')).text(), /connect-app/);
assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
console.log('通過：授權流程、PKCE 與一次性代碼、權杖換發與作廢、依帳號權限列出與使用工具、練習出席與活動的查詢和修改、本人紀錄與中斷連線。');
