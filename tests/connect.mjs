// 通用 MCP 入口：授權流程、權杖換發與失效、依帳號權限使用工具。合成帳號，不連任何 AI 服務。
import assert from 'node:assert/strict';
import { createHash, createHmac } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { passwordHashOf } from '../scripts/synthetic/members.mjs';
import { demoImage } from '../scripts/synthetic/covers.mjs';

const RealDate = Date;
let shift = 0;
globalThis.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : [RealDate.now() + shift])); } static now() { return RealDate.now() + shift; } };
const root = new URL('../', import.meta.url);
const { default: worker } = await import('data:text/javascript;base64,' + readFileSync(new URL('dist/server/index.js', root)).toString('base64'));
const db = new DatabaseSync(':memory:');
db.exec('PRAGMA foreign_keys=ON');
for (const name of readdirSync(new URL('drizzle/', root)).sort()) db.exec(readFileSync(new URL('drizzle/' + name, root), 'utf8'));
let queries = 0; // batch 整批算一個
const statement = (query, args = []) => {
  const run = () => { queries++; const handle = db.prepare(query); return handle.columns().length ? { results: handle.all(...args).map(row => ({ ...row })), meta: { changes: 0 } } : { results: [], meta: { changes: Number(handle.run(...args).changes) } }; };
  return { bind: (...values) => statement(query, values), run, all: run, first: () => run().results[0] ?? null };
};
const batch = statements => { const before = queries; db.exec('BEGIN'); try { const result = statements.map(s => s.run()); queries = before + 1; db.exec('COMMIT'); return result; } catch (error) { db.exec('ROLLBACK'); throw error; } };
const aiCalls = [];
const covers = new Map();
const ATTACHMENTS = { put: async (key, value) => covers.set(key, value), get: async key => covers.has(key) ? { body: covers.get(key) } : null, delete: async key => covers.delete(key) };
const fakeTranslationAI = { run: async (model, input) => { aiCalls.push(input); throw new Error('合成：翻譯服務沒有回應'); } };
const env = { ATTACHMENTS, DB: { prepare: statement, batch } };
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
db.exec(`INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES ('m1','合成真名','合成甲',60,'L',1,1);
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
// 帶英文的語言標頭：AI 工具的回覆仍要是繁體中文，下面所有中文檢查都在這個條件下。
const rpc = async (token, method, params, status = 200, headers = {}) => { const response = await raw('/mcp', { method: 'POST', headers: { 'Accept-Language': 'en-US,en;q=0.9', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) }); assert.equal(response.status, status, method); return response.status === 202 ? null : response.json(); };
const access = name => tokens[name].access_token;
assert.equal((await rpc(access('coach'), 'initialize', { protocolVersion: '2025-06-18' })).result.protocolVersion, '2025-06-18');
assert.equal((await rpc(access('coach'), 'initialize', { protocolVersion: '1999-01-01' })).result.protocolVersion, '2025-11-25');
const hello = (await rpc(access('coach'), 'initialize', { protocolVersion:'2025-06-18' })).result;
const discovery = (await rpc(access('coach'), 'server/discover')).result;
assert.ok(discovery.supportedVersions.includes('2026-07-28'));
assert.equal(hello.serverInfo.version,'2.0.0');
assert.equal(discovery._meta['io.modelcontextprotocol/serverInfo'].version,hello.serverInfo.version);
assert.equal((await site('coach','/api/ai-connections')).mcp_version,hello.serverInfo.version);
assert.match(await (await raw('/connect')).text(), /MCP 2\.0\.0/);
assert.equal((await rpc(access('coach'), 'tools/list', { _meta: { 'io.modelcontextprotocol/protocolVersion': '2099-01-01' } }, 400)).error.code, -32022);
assert.equal((await raw('/mcp', { method: 'POST', headers: { Authorization: 'Bearer ' + access('coach') }, body: '{"jsonrpc":"2.0","method":"notifications/initialized"}' })).status, 202);
assert.equal((await raw('/mcp', { headers: { Authorization: 'Bearer ' + access('coach') } })).status, 405);
const names = async name => (await rpc(access(name), 'tools/list')).result.tools;
const expected = { admin: ['site_query', 'my_query', 'my_manage', 'content_manage', 'shared_manage', 'member_manage', 'fee_query', 'translation_manage'], coach: ['site_query', 'my_query', 'my_manage', 'shared_manage', 'member_manage', 'dispatch_manage', 'dispatch_import', 'fee_query', 'training_query', 'training_manage'], money: ['site_query', 'my_query', 'my_manage', 'shared_manage', 'member_manage', 'fee_query', 'fee_manage'], officer: ['site_query', 'my_query', 'my_manage', 'shared_manage', 'member_manage', 'race_query', 'race_manage', 'fee_query', 'activity_query', 'activity_manage', 'translation_manage'], fun: ['site_query', 'my_query', 'my_manage', 'shared_manage', 'member_manage', 'fee_query', 'activity_query', 'activity_manage', 'translation_manage'], plain: ['site_query', 'my_query', 'my_manage', 'shared_manage', 'member_manage', 'fee_query'],
  boss: ['site_query', 'my_query', 'my_manage', 'feedback_query', 'feedback_manage', 'content_manage', 'shared_manage', 'member_manage', 'dispatch_manage', 'dispatch_import', 'account_query', 'system_manage', 'account_manage', 'race_query', 'race_manage', 'fee_query', 'fee_manage', 'training_query', 'training_manage', 'activity_query', 'activity_manage', 'translation_manage', 'site_export'] };
for (const [name, tools] of Object.entries(expected)) {
  const list = await names(name);
  assert.deepEqual(list.map(tool => tool.name), tools, name);
  assert.doesNotMatch(JSON.stringify(list), /站主/);
}
const sections = async (name, tool) => (await names(name)).find(item => item.name === tool).inputSchema.properties.section.enum;
assert.deepEqual([await sections('plain', 'site_query'), await sections('plain', 'fee_query'), await sections('admin', 'site_query')], [['overview', 'calendar', 'notices', 'cameras', 'members', 'marquee', 'breakfast', 'friendly_shops', 'tags', 'activities', 'weather', 'routes'], ['status'], ['overview', 'calendar', 'notices', 'cameras', 'members', 'translations', 'notice_categories', 'marquee', 'breakfast', 'friendly_shops', 'tags', 'activities', 'weather', 'routes']]);
assert.equal((await sections('money', 'fee_query')).length, 5);
const callTool = async (name, tool, args) => { const { result, error } = await rpc(access(name), 'tools/call', { name: tool, arguments: args }); return error ? { denied: error.message } : { failed: result.isError, data: result.content[0].type === 'text' && result.content.length === 1 ? JSON.parse(result.content[0].text) : result.content }; };
assert.equal((await callTool('plain', 'site_query', { section: 'members' })).data.items[0].nickname, '合成甲');
assert.equal((await callTool('plain','site_query',{section:'overview'})).data.mcp_version,hello.serverInfo.version);
for (const section of ['settings', 'line_groups', 'boats']) assert.ok((await callTool('plain', 'site_query', { section })).failed, section);
for (const [name, tool, args] of [['plain', 'fee_manage', { action: 'create_item', name: 'x', default_amount: 1 }], ['coach', 'content_manage', { kind: 'notice', action: 'delete', id: 'x' }], ['money', 'site_export', { action: 'download' }], ['admin', 'account_manage', { action: 'reset', id: idOf('money'), version: 1, generatePassword: true }]]) assert.match((await callTool(name, tool, args)).denied, /沒有使用這項工具的權限/, name + tool);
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
// 功能權限：升為一般幹部時一起勾、整份取代、超管不需要勾、選項錯誤與非超管都不行。
const grant = (version, args) => callTool('boss', 'account_manage', { action: 'update', id: idOf('member'), version, ...args });
const memberVersion = row('SELECT version FROM accounts WHERE id=?', idOf('member')).version;
const every = ['dispatch', 'training', 'race', 'activity', 'finance', 'administration', 'feedback', 'member_management'];
assert.match((await names('boss')).find(tool => tool.name === 'account_manage').description, /dispatch 排船.*finance 財務/);
const promoted = (await grant(memberVersion, { role: 'admin', position: '合成隊長', permissions: every })).data;
assert.deepEqual([promoted.role, [...promoted.permissions].sort()], ['admin', [...every].sort()]);
assert.equal((await callTool('boss', 'account_query', { id: idOf('member') })).data.items[0].permissions.length, 8);
assert.deepEqual((await grant(memberVersion + 1, { permissions: ['finance'] })).data.permissions, ['finance']);
assert.deepEqual((await grant(memberVersion + 2, { position: '合成財務' })).data.permissions, ['finance'], '沒提到權限時不變');
assert.equal((await grant(memberVersion + 2, { permissions: [] })).data.status, 409);
assert.ok((await grant(memberVersion + 3, { permissions: ['unknown'] })).failed);
assert.ok((await grant(memberVersion + 3, { role: 'super', permissions: ['finance'] })).failed);
assert.match((await callTool('admin', 'account_manage', { action: 'update', id: idOf('member'), version: memberVersion + 3, permissions: every })).denied, /沒有使用這項工具的權限/);
assert.ok(row("SELECT count(*) n FROM audit_log WHERE action='account.permissions_changed' AND actor='user-boss'").n >= 2);
db.exec(`UPDATE accounts SET role='member' WHERE id='${idOf('member')}'; DELETE FROM account_roles WHERE account_id='${idOf('member')}'`);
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
for (const [name, tries] of [['coach', ['staff', 'mine', 'coach', 'dispatch']], ['officer', ['staff', 'mine', 'race']], ['plain', ['staff', 'mine']], ['boss', ['staff', 'mine', 'coach', 'dispatch', 'notice', 'activity', 'race', 'finance', 'feedback', 'member', 'super']]]) assert.deepEqual((await site(name, '/api/ai-connections')).tries, tries, name);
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
db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES ('m2','合成真名二','合成丙',60,'R',1,22),('m3','合成真名三','合成丁',60,'R',1,23)");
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
assert.deepEqual(going.members, [{ member_id: 'm1', serial_no: 1, name: '合成甲', response: 'yes', version: 1, by_staff: true, has_note: true, weight: 60, preference: 'L', boats: [] }], '有排船權限時附體重與槳側');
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
assert.equal((await ok('coach','training_query',{section:'attendance',date:today})).entries.find(e=>e.member_id==='m1').status,'pending');
assert.equal((await roll([{member_id:'m1',status:'present'}])).changed,true);
assert.equal((await ok('coach','training_query',{section:'attendance',date:today})).entries.find(e=>e.member_id==='m1').status,'present');
await roll([{ member_id: 'm2', status: 'substitute' }, { member_id: 'm1', status: 'no_show', note: '合成原因' }]);
await fails('coach', 'training_manage', { action: 'mark_attendance', date: today, items: [{ member_id: 'm3', status: 'present' }] }, 409);
await fails('coach', 'training_manage', { action: 'mark_attendance', date: today, items: [{ member_id: 'm1', status: 'substitute' }] }, 409);
assert.equal((await ok('coach', 'training_query', { section: 'attendance', date: today })).entries.find(entry => entry.member_id === 'm1').status, 'no_show', '遞補不會覆蓋已在名單的未到');
assert.equal((await roll([{member_id:'m2',status:'undo_substitute'}])).changed,true);
assert.ok(!(await ok('coach','training_query',{section:'attendance',date:today})).entries.some(entry=>entry.member_id==='m2'));
assert.equal((await roll([{member_id:'m2',status:'undo_substitute'}])).changed,false);
await fails('coach','training_manage',{action:'mark_attendance',date:today,items:[{member_id:'m1',status:'undo_substitute'}]},409);
await fails('coach','training_manage',{action:'mark_attendance',date:today,items:[{member_id:'m2',status:'undo_substitute',expected:false}]},400);
await fails('coach','training_manage',{action:'mark_attendance',date:today,items:[{member_id:'unknown-member',status:'undo_substitute'}]},404);
await roll([{member_id:'m2',status:'substitute'}]);
await roll([{ member_id: 'm1', status: 'present' }]);
await fails('coach', 'training_manage', { action: 'mark_attendance', date: next, items: [{ member_id: 'm1', status: 'no_show' }] });
let sheet = await ok('coach', 'training_query', { section: 'attendance', date: today });
assert.deepEqual(sheet.entries.map(entry => [entry.member_id, entry.status]).sort(), [['m1', 'present'], ['m2', 'present']]);
assert.doesNotMatch(JSON.stringify(sheet), /合成原因|合成真名/);
await ok('coach', 'training_manage', { action: 'finalize_attendance', date: today, version: sheet.day.version, roster_key: sheet.day.roster_key });
assert.equal((await roll([{member_id:'m2',status:'undo_substitute'}])).corrected,true);
const undone = (await ok('coach','training_query',{section:'attendance',date:today})).entries.find(entry=>entry.member_id==='m2');
assert.deepEqual([undone.status,undone.expected],['not_expected',false]);
assert.equal((await roll([{member_id:'m2',status:'undo_substitute'}])).changed,false);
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

// ---- 誰還沒繳、費率試算、待財務處理 ----
const dues = (await ok('money', 'fee_manage', { action: 'create_item', name: '合成器材費', default_amount: 300 })).id;
await ok('money', 'fee_manage', { action: 'add_members', fee_id: dues, member_ids: ['m1', 'm2'] });
const owing = (await ok('plain', 'fee_query', { section: 'status', fee_id: dues })).items;
assert.deepEqual(owing, [{ fee_id: dues, name: '合成器材費', member_count: 2, unpaid_count: 2, unpaid_total: 600, unpaid: [{ member_id: 'm1', serial_no: 1, name: '合成甲', due: 300 }, { member_id: 'm2', serial_no: 22, name: '合成丙', due: 300 }] }], '沒有權限的幹部也看得到誰沒繳');
for (const q of ['合成丙', '#022', '#22', 'm2']) assert.deepEqual((await ok('plain', 'fee_query', { section: 'status', fee_id: dues, q })).items[0].unpaid.map(entry => entry.member_id), ['m2'], q);
assert.equal((await ok('plain', 'fee_query', { section: 'status', q: '器材' })).items[0].unpaid_count, 2, '也能用項目名稱找');
for (const args of [{ section: 'items' }, { section: 'entries', fee_id: dues }, { section: 'seasons' }]) assert.match((await callTool('plain', 'fee_query', args)).data.error, /可用：status/, '其他區段限財務');
const seasonFees = async () => (await ok('money', 'fee_query', { section: 'seasons' })).seasons.find(item => item.season_id === season_id);
assert.equal((await seasonFees()).daily_rate, null);
const quote = await ok('money', 'fee_query', { section: 'seasons', season_id, daily_rate: 80, season_cap: 1000 });
assert.deepEqual([quote.preview, quote.proposed.members, quote.proposed.total, quote.difference], [true, 1, 160, 160], JSON.stringify(quote));
assert.deepEqual([(await seasonFees()).daily_rate, row('SELECT count(*) n FROM fee_seasons').n], [null, 0], '試算不儲存');
await fails('money', 'fee_query', { section: 'seasons', daily_rate: 80 }, 400);
db.exec(`UPDATE fee_entries SET review_reason='amount_changed' WHERE fee_id='${dues}' AND member_id='m1'`);
const review = (await ok('money', 'fee_query', { section: 'entries', fee_id: dues, status: 'review' })).items;
assert.deepEqual([review.length, review[0].member_id, review[0].last_change], [1, 'm1', null]);
const shopFee = row('SELECT fee_id FROM fee_activities WHERE activity_id=?', shop.id).fee_id;
db.exec(`UPDATE fee_entries SET review_reason='amount_changed' WHERE fee_id='${shopFee}' AND member_id='m2'`);
assert.equal((await ok('money', 'fee_query', { section: 'entries', fee_id: shopFee, status: 'review' })).items[0].last_change.next_amount, 600, '附上最近一次變動');
db.exec(`UPDATE fee_entries SET review_reason=NULL WHERE fee_id='${shopFee}'`);
assert.deepEqual((await ok('money', 'site_query', { section: 'overview' })).todo, [{ item: '登記後應收有變動、待財務處理的款項', count: 1 }]);
assert.deepEqual((await ok('plain', 'site_query', { section: 'overview' })).todo, [], '只列自己權限內的事');
await fails('money', 'fee_manage', { action: 'mark_reviewed', fee_id: dues, member_id: 'm1', version: review[0].version + 1 }, 409);
await fails('coach', 'fee_manage', { action: 'mark_reviewed', fee_id: dues, member_id: 'm1', version: review[0].version });
await ok('money', 'fee_manage', { action: 'mark_reviewed', fee_id: dues, member_id: 'm1', version: review[0].version });
assert.deepEqual({ ...row('SELECT review_reason,paid_at,amount_override FROM fee_entries WHERE fee_id=? AND member_id=?', dues, 'm1') }, { review_reason: null, paid_at: null, amount_override: null }, '只取消標記');

// ---- 點錯補位可以移出 ----
const mark = (member_id, status) => callTool('coach', 'training_manage', { action: 'mark_attendance', date: tomorrow, items: [{ member_id, status }] });
const tomorrow = day(-1);
let season2 = (await ok('coach', 'training_query', { section: 'seasons' })).seasons.find(item => item.id === season_id);
await ok('coach', 'training_manage', { action: 'add_days', season_id, version: season2.version, dates: [tomorrow], notify: false });
const listed = async () => (await ok('coach', 'training_query', { section: 'attendance', date: tomorrow })).entries.map(entry => [entry.member_id, entry.status]);
assert.ok(!(await mark('m2', 'substitute')).failed);
assert.deepEqual(await listed(), [['m2', 'present']]);
assert.ok(!(await mark('m2', 'not_expected')).failed);
assert.deepEqual(await listed(), [['m2', 'not_expected']]);
assert.equal((await mark('m2', 'substitute')).data.status, 409, '不需出席不可被遞補覆蓋');
assert.equal((await mark('m2', 'present')).data.status, 409, '不需出席改為已到須明確指定 expected');
assert.deepEqual(await listed(), [['m2', 'not_expected']]);
await ok('coach', 'training_manage', { action: 'mark_attendance', date: tomorrow, items: [{ member_id: 'm2', status: 'present', expected: false }] });
assert.deepEqual(await listed(), [['m2', 'present']], '明確指定為臨時出席仍可更正');
assert.ok(!(await mark('m2', 'not_expected')).failed);
assert.ok(!(await mark('m2', 'remove')).failed);
assert.deepEqual(await listed(), []);
for (const status of ['remove', 'not_expected']) assert.equal((await mark('m3', status)).data.status, 409, status + '：不在名單');

// ---- 排船：一次查齊、存完直接公布、通知要明確指定 ----
db.exec(`UPDATE accounts SET member_id='m1' WHERE id='${idOf('fun')}'`);
const notices = () => row("SELECT count(*) n FROM notifications WHERE type GLOB 'dispatch.*'").n;
const boatItems = async items => (await ok('coach', 'dispatch_manage', { items })).results;
const [boat] = await boatItems([{ action: 'saveBoat', fields: { name: '合成船', rows: 3, practice: { date: next, venue: '合成碼頭', starts: '09:00', ends: '10:30' }, seats: [{ row: 1, side: 'L', name: '合成甲', memberId: 'm1', weight: 60 }] } }]);
assert.deepEqual([boat.version, boat.practiceVersion], [1, 1], JSON.stringify(boat));
assert.equal(boat.chart.split('\n').slice(1).join('|'), '　　左 │    │ 右|合成甲 │  1 │ 空位|　空位 │  2 │ 空位|　空位 │  3 │ 空位|舵手 空位|左 60 kg / 右 0 kg，左重 60 kg', '存完就附上座位圖');
assert.deepEqual((await ok('coach', 'training_query', { section: 'day', date: next })).members[0].boats, ['合成船'], '看得到已經排在哪艘船');
assert.equal((await ok('coach', 'site_query', { section: 'overview' })).todo.find(item => /還沒公布/.test(item.item)).from, next);
const publish = { action: 'publish', id: boat.id, version: boat.version, practiceVersion: boat.practiceVersion, visible: true };
assert.match((await boatItems([publish]))[0].error, /notify/, '沒說要不要通知就不公布');
assert.match((await boatItems([{ ...publish, notify: false, fields: { name: '改名' } }]))[0].error, /先 saveBoat/, '不默默忽略修改');
assert.equal((await boatItems([{ ...publish, notify: false, version: 9 }]))[0].status, 409);
assert.ok((await boatItems([{ ...publish, notify: false }]))[0].snapshotId);
assert.equal(notices(), 0, '選擇不通知');
const [lined] = (await ok('coach', 'site_query', { section: 'lineups', from: next, to: next })).items;
assert.deepEqual([lined.changed, lined.cancelled], [false, false]);
assert.equal(lined.chart, boat.chart, '查詢與存檔畫的一樣');
assert.match(lined.chart, /^\d+\/\d+（[日一二三四五六]） 09:00–10:30 合成船\n/);
assert.deepEqual(lined.seats, [{ row: 1, side: 'L', name: '合成甲', memberId: 'm1', weight: 60 }]);
const [resaved] = await boatItems([{ action: 'saveBoat', id: lined.id, version: lined.version, fields: { seats: lined.seats } }]);
assert.ok(!resaved.error, '查到的座位可以原樣送回：' + JSON.stringify(resaved));
assert.equal((await ok('coach', 'site_query', { section: 'boats', id: lined.id })).items[0].changed, false, '重存相同內容不算改過');
const [moved] = await boatItems([{ action: 'saveBoat', id: lined.id, version: resaved.version, fields: { notes: '公布後才改' } }]);
assert.equal((await ok('coach', 'site_query', { section: 'boats', id: lined.id })).items[0].changed, true, '公布後又改過');
const [gone] = await boatItems([{ action: 'unpublish', id: boat.id, version: moved.version, practiceVersion: resaved.practiceVersion, notify: true }]);
assert.ok(!gone.error, JSON.stringify(gone));
assert.equal(notices(), 1, '選擇通知才通知');
const { preview: [drawn] } = await ok('coach', 'dispatch_import', { source: 'structured', items: [{ name: '合成預覽船', rows: 3, coach: '合成教練', helm: '合成舵手', practice: { date: day(9), venue: '合成碼頭', starts: '07:00', ends: '08:30' }, seats: [
  { row: 1, side: 'L', name: '阿水', weight: 70 }, { row: 1, side: 'R', name: '阿火', weight: 72 }, { row: 2, side: 'L', name: '阿土', weight: 65 }, { row: 2, side: 'R', name: '阿金' }, { row: 3, side: 'R', name: '阿風', weight: 60.5 }] }] });
assert.equal(drawn.chart.split('\n').slice(1).join('\n'), '教練 合成教練\n　左 │    │ 右\n阿水 │  1 │ 阿火\n阿土 │  2 │ 阿金\n空位 │  3 │ 阿風\n舵手 合成舵手\n左 135 kg / 右 132.5 kg，左重 2.5 kg（2 人沒有體重）', '沒存檔的預覽也畫得出來');
assert.match((await callTool('coach', 'dispatch_import', { source: 'structured', mode: 'publish', visible: true, items: [{ name: 'x', rows: 1, seats: [] }] })).data.error, /notify/);

// ---- 公告：通知與譯文 ----
const post = { title: '合成元旦公告', body: '1/1 停練一次', category: '其他', publish_date: day(0), visible: true, viewer_scope: 'member' };
assert.match((await callTool('admin', 'content_manage', { kind: 'notice', action: 'create', fields: post })).data.error, /notify/);
const told = () => row("SELECT count(*) n FROM notifications WHERE type='notice.published'").n;
await ok('admin', 'content_manage', { kind: 'notice', action: 'create', fields: { ...post, title: '合成靜音公告' }, notify: false });
assert.equal(told(), 0);
const { id: noticeId, notified } = await ok('admin', 'content_manage', { kind: 'notice', action: 'create', fields: post, notify: true });
assert.ok(notified > 0 && told() > 0);
const words = { kind: 'notice', id: noticeId };
let texts = await ok('admin', 'site_query', { section: 'translations', ...words });
assert.deepEqual([texts.source.title, texts.translations.map(item => item.language + item.status + item.version)], ['合成元旦公告', ['ennone0', 'janone0', 'thnone0', 'konone0']]);
const en = { language: 'en', version: 0, title: "New Year's Day", body: 'No practice on 1/1' };
await fails('admin', 'translation_manage', { action: 'save', ...words, source_key: 'x', items: [en] }, 409);
for (const name of ['fun', 'officer']) await fails(name, 'translation_manage', { action: 'save', ...words, source_key: texts.source_key, items: [en] }, 403);
await fails('fun', 'site_query', { section: 'translations', ...words }, 403);
await fails('coach', 'site_query', { section: 'translations', ...words }, 400);
assert.deepEqual((await ok('admin', 'translation_manage', { action: 'save', ...words, source_key: texts.source_key, items: [en, { ...en, language: 'ja', version: 3 }] })).results.map(item => [item.language, item.status ?? item.code]), [['en', 'done'], ['ja', 409]], '逐一回報，版本不符的不寫入');
texts = await ok('admin', 'site_query', { section: 'translations', ...words });
assert.deepEqual([texts.translations[0].title, texts.translations[0].origin], [en.title, 'staff']);
env.AI = fakeTranslationAI;
await fails('admin', 'translation_manage', { action: 'generate', ...words, languages: ['ko'] }, 400);
assert.equal(aiCalls.length, 0, '沒確認個資前不送出');
assert.equal((await ok('admin', 'translation_manage', { action: 'generate', ...words, languages: ['ko'], no_personal_data: true })).translations[3].status, 'pending', '服務沒回應時留待重試');
assert.ok(aiCalls.length > 0);
const old = (await ok('admin', 'site_query', { section: 'notices', id: noticeId })).items[0];
const edited = await ok('admin', 'content_manage', { kind: 'notice', action: 'update', id: noticeId, expectedUpdatedAt: old.updated_at, fields: { body: '1/1、1/2 停練' }, notify: false, translate: false });
assert.deepEqual(edited.translations_outdated, ['en'], '改了原文要提醒哪些譯文失效');
await ok('admin', 'site_query', { section: 'translations', ...words });
await fails('admin', 'content_manage', { kind: 'notice', action: 'update', id: noticeId, expectedUpdatedAt: old.updated_at, fields: { body: 'x' }, notify: false }, 409);
await fails('admin', 'translation_manage', { action: 'save', ...words, source_key: texts.source_key, items: [{ ...en, version: 1 }] }, 409);
assert.equal((await ok('admin', 'site_query', { section: 'translations', ...words })).translations[0].status, 'outdated');
assert.equal((await ok('admin', 'translation_manage', { action: 'remove', ...words, items: [{ language: 'en', version: 1 }] })).results[0].status, 'none');
const partyWords = { kind: 'activity', id: activity_id };
const partyTexts = await ok('fun', 'site_query', { section: 'translations', ...partyWords });
assert.ok((await ok('fun', 'translation_manage', { action: 'save', ...partyWords, source_key: partyTexts.source_key, items: [{ language: 'en', version: 0, title: 'Team dinner' }] })).results[0].status === 'done');
const beforeRename = (await ok('fun', 'activity_query', { section: 'activity', activity_id })).activity;
assert.deepEqual((await ok('fun', 'activity_manage', { action: 'update', activity_id, version: beforeRename.version, title: '合成改名聚餐', notify: false, translate: false })).translations_outdated, ['en']);
assert.ok((await ok('money', 'fee_query', { section: 'items' })).items.filter(item => item.source === 'activity').every(item => item.default_amount === null));
await fails('admin', 'translation_manage', { action: 'save', ...partyWords, source_key: partyTexts.source_key, items: [{ language: 'th', version: 0, title: 'x' }] }, 403);
// MCP 預設不必另外叫 translation_manage；即使模型忙碌也持久化四語工作。
const autoNotice = await ok('admin', 'content_manage', { kind: 'notice', action: 'create', fields: { ...post, title: '自動翻譯測試' , visible: false }, notify: false });
assert.equal(autoNotice.translation_status, 'queued');
const pendingLanguages = async (actor, kind, id) => (await ok(actor, 'site_query', { section: 'translations', kind, id })).translations.map(item => item.status);
assert.deepEqual(await pendingLanguages('admin', 'notice', autoNotice.id), Array(4).fill('pending'));
const autoActivity = await ok('fun', 'activity_manage', { action: 'create', kind: 'general', title: '自動聚餐' });
assert.equal(autoActivity.translation_status, 'queued');
assert.deepEqual(await pendingLanguages('fun', 'activity', autoActivity.activity.id), Array(4).fill('pending'));
const renamedActivity = await ok('fun', 'activity_manage', { action: 'update', activity_id: autoActivity.activity.id, version: autoActivity.activity.version, title: '新自動聚餐', notify: false });
assert.equal(renamedActivity.translation_status, 'queued');
const noTranslation = await ok('fun', 'activity_manage', { action: 'update', activity_id: autoActivity.activity.id, version: renamedActivity.activity.version, title: '不翻譯的聚餐', notify: false, translate: false });
assert.equal(noTranslation.translation_status, 'skipped');
assert.deepEqual(await pendingLanguages('fun', 'activity', autoActivity.activity.id), Array(4).fill('outdated'));
await ok('fun', 'activity_manage', { action: 'delete_draft', activity_id: autoActivity.activity.id, version: noTranslation.activity.version });
const autoNoticeRow = (await ok('admin', 'site_query', { section: 'notices', id: autoNotice.id })).items[0];
await ok('admin', 'content_manage', { kind: 'notice', action: 'delete', id: autoNotice.id, expectedUpdatedAt: autoNoticeRow.updated_at });
delete env.AI;

// ---- 本人的帳號、行事曆，以及找幹部與新註冊的人 ----
assert.deepEqual((await ok('money', 'site_query', { section: 'overview' })).me.permissions, ['finance']);
db.exec(`UPDATE accounts SET member_id='m2' WHERE id='${idOf('money')}'`);
db.prepare("INSERT OR REPLACE INTO practice_intentions(practice_day_id,member_id,response,note,version,updated_at,responded_at) SELECT id,'m2','maybe','合成私事',9,'t','t' FROM practice_days WHERE practice_date=?").run(next);
const ownCalendar = await ok('money', 'site_query', { section: 'calendar' });
const ownPractice = ownCalendar.items.find(item => item.type === 'practice' && item.date === next);
assert.deepEqual([ownPractice.my_response, ownPractice.location], ['maybe', '合成碼頭'], '沒有訓練權限也查得到練習日與自己的意願');
assert.doesNotMatch(JSON.stringify(ownCalendar), /合成私事|合成甲|合成丙|weight/);
assert.ok((await ok('plain', 'site_query', { section: 'calendar', from: next, to: next })).items.length > 0, '沒連結隊員也看得到練習日');
db.exec(`UPDATE accounts SET member_id=NULL WHERE id='${idOf('money')}'`);
const usernames = async args => (await ok('boss', 'account_query', { limit: 100, ...args })).items;
const finance = await usernames({ permission: 'finance' });
assert.ok(finance.some(item => item.id === idOf('money')) && finance.every(item => item.permissions.includes('finance')));
assert.ok((await usernames({ role: 'staff' })).every(item => item.role !== 'member'));
assert.ok((await usernames({ role: 'member' })).every(item => item.role === 'member'));
db.exec(`UPDATE accounts SET created_at='2001-01-01T17:00:00.000Z' WHERE id='${idOf('plain')}'`);
assert.deepEqual((await usernames({ from: '2001-01-02', to: '2001-01-02' })).map(item => item.id), [idOf('plain')], '註冊日期以台灣時間計');

// ---- 找人、錯誤訊息要讓 AI 自己改得對 ----
assert.deepEqual((await ok('plain', 'site_query', { section: 'members', name: '#022' })).items.map(item => item.id), ['m2'], '可用編號找人');
assert.ok(!('notes' in (await ok('plain', 'site_query', { section: 'members' })).items[0]));
for (const [name, tool, args, message] of [
  ['plain', 'site_query', { section: 'members', from: day(0) }, /不適用這些參數：from/], ['boss', 'site_query', { section: 'boats', kind: 'notice' }, /不適用這些參數：kind/],
  ['boss', 'site_export', { action: 'download', from: day(0) }, /不適用這些參數：from/], ['boss', 'account_manage', { action: 'reset', id: createdId, version: 4, generatePassword: true, role: 'super' }, /不適用這些參數：role/],
  ['admin', 'content_manage', { kind: 'camera', action: 'update', id: 'x', version: 1, notify: true }, /不適用這些參數：notify/],
  ['coach', 'training_query', { section: 'day', date: '12/27' }, /YYYY-MM-DD/], ['coach', 'training_query', { section: 'day', date: day(0), response: '會來' }, /可用：yes、maybe、no、none/], ['coach', 'training_query', { section: 'day', day: day(0) }, /未支援欄位 day，可用：/],
]) { const { data } = await callTool(name, tool, args); assert.match(data.error, message); assert.equal(data.status, 400); }
assert.match((await callTool('coach', 'training_manage', { action: 'update_season', season_id, version: 0, notes: 'x' })).data.hint, /重新查詢/);

// ---- 後台有、先前 AI 做不到的：卸任、帳號連結、單場賽務、跑馬燈、分類、排船改體重、刪誤建的人、空賽季 ----
db.exec("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES ('m9','合成真名九','合成己',60,'R',1,90),('m8','合成真名八','合成庚',60,'R',1,91)");
const versionOf = id => row('SELECT version FROM accounts WHERE id=?', id).version;
const change = async (args, id = idOf('member')) => ok('boss', 'account_manage', { id, version: versionOf(id), ...args });
assert.deepEqual((await ok('boss', 'account_query', { id: createdId })).items.map(item => [item.member, item.lineLinked]), [[null, false]]);
await change({ action: 'link_member', member_id: 'm9' }, createdId);
assert.deepEqual((await ok('boss', 'account_query', { name: '合成己' })).items.map(item => [item.username, item.member.serial_no]), [['synthetic-ai-account', 90]], '可用隊員暱稱找帳號');
await fails('boss', 'account_manage', { action: 'link_member', id: idOf('fun'), version: versionOf(idOf('fun')), member_id: 'm9' }, 409);
await change({ action: 'unlink_member' }, createdId);
await change({ action: 'link_member', member_id: 'm9' }, createdId);
await change({ action: 'update', role: 'admin', permissions: ['race'] });
await ok('boss', 'race_manage', { action: 'set_officers', race_id: uuid(71), account_ids: [idOf('member')] });
assert.deepEqual([(await ok('boss', 'race_query', { section: 'races', race_id: uuid(71) })).items[0].officers.map(item => item.username), (await ok('boss', 'account_query', { id: idOf('member') })).items[0].raceOfficer], [['user-member'], true]);
await fails('officer', 'race_manage', { action: 'set_officers', race_id: uuid(70), account_ids: [] }, 403);
const stepped = await change({ action: 'update', role: 'member' });
assert.deepEqual([stepped.role, stepped.permissions, row('SELECT count(*) n FROM race_officers WHERE account_id=?', idOf('member')).n], ['member', [], 0], '卸任回到一般隊員');
await fails('boss', 'account_manage', { action: 'unlink_member', id: idOf('member'), version: versionOf(idOf('member')) }, 400);
const lineTarget = idOf('member');
const lineSession = 'a'.repeat(64);
const lineEndpoint = 'https://push.invalid/line-unlink-test';
const lineAuthVersion = row('SELECT auth_version FROM accounts WHERE id=?', lineTarget).auth_version;
db.prepare('INSERT INTO sessions(token_hash,account_id,auth_version,expires_at) VALUES (?,?,?,?)').run(lineSession,lineTarget,lineAuthVersion,Date.now()+3600000);
db.prepare('INSERT INTO push_subscriptions(account_id,endpoint,p256dh,auth,auth_version,session_hash,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)')
  .run(lineTarget,lineEndpoint,'a'.repeat(87),'b'.repeat(22),lineAuthVersion,lineSession,'t','t');
const linkedSideEffects = () => [row('SELECT count(*) n FROM sessions WHERE token_hash=?', lineSession).n, row('SELECT count(*) n FROM push_subscriptions WHERE endpoint=?', lineEndpoint).n];
const unlinkAudits = () => row("SELECT count(*) n FROM audit_log WHERE action='account.line_unlinked'").n;
const beforeUnlink = unlinkAudits();
await fails('boss', 'account_manage', { action: 'unlink_line', id: lineTarget }, 409);
assert.deepEqual(linkedSideEffects(), [1,1], '沒有 LINE 綁定的解除失敗不撤銷既有登入或推播');
assert.equal(unlinkAudits(), beforeUnlink);
db.exec(`INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES ('${lineTarget}','synthetic-sub','t')`);
await ok('boss', 'account_manage', { action: 'unlink_line', id: lineTarget });
assert.equal(row('SELECT count(*) n FROM account_line_logins').n, 0);
assert.deepEqual(linkedSideEffects(), [0,0], '成功解除其他人的 LINE 仍撤銷登入及推播');
assert.equal(unlinkAudits(), beforeUnlink+1);

const unregistered = (await ok('boss', 'site_query', { section: 'members', status: 'unregistered' })).items;
assert.ok(unregistered.some(item => item.id === 'm8') && unregistered.every(item => item.registered === false && item.id !== 'm9'));
await fails('plain', 'site_query', { section: 'members', status: 'unregistered' }, 403);
assert.ok(!('registered' in (await ok('plain', 'site_query', { section: 'members' })).items[0]));

assert.deepEqual((await ok('plain', 'shared_manage', { action: 'set_marquee', text: '甲事\n乙事' })).items, ['甲事', '乙事']);
assert.deepEqual((await ok('money', 'site_query', { section: 'marquee' })).items, ['甲事', '乙事']);
await ok('plain', 'shared_manage', { action: 'set_marquee', text: '' });
// 公關店家：全體幹部查，行政與超管修改；網頁與 AI 共用同一名單。
cookies.member = (await raw('/api/session', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'same-origin' }, body: JSON.stringify({ username: 'user-member', password: 'synthetic-pass' }) })).headers.get('Set-Cookie').split(';')[0];
const friendly = async name => (await ok(name, 'site_query', { section: 'friendly_shops' })).items;
assert.equal((await friendly('money'))[0].id, 'voila-viet');
const shopFields = { name: '合成友好店家', address: '合成路1號', offer: '合成優惠', phone: '02 1234 5678', instagram: 'https://example.invalid/shop' };
assert.match((await callTool('plain', 'content_manage', { kind: 'friendly_shop', action: 'create', fields: shopFields })).denied, /沒有使用這項工具的權限/);
const newShop = await ok('admin', 'content_manage', { kind: 'friendly_shop', action: 'create', fields: shopFields });
assert.equal((await site('member', '/api/friendly-shops')).items.find(item => item.id === newShop.id).offer, '合成優惠');
await site('money', '/api/friendly-shops', 'PATCH', { id: newShop.id, version: 1, offer: '不許改' }, 403);
await site('member', '/api/friendly-shops', 'DELETE', { id: newShop.id, version: 1 }, 403);
await site('admin', '/api/friendly-shops', 'PATCH', { id: newShop.id, version: 1, offer: '新版優惠' });
assert.equal((await friendly('plain')).find(item => item.id === newShop.id).offer, '新版優惠');
await fails('admin', 'content_manage', { kind: 'friendly_shop', action: 'update', id: newShop.id, version: 1, fields: { offer: '舊版' } }, 409);
await fails('admin', 'content_manage', { kind: 'friendly_shop', action: 'create', fields: { name: '危險網址', map: 'javascript:alert(1)' } }, 400);
await ok('boss', 'content_manage', { kind: 'friendly_shop', action: 'delete', id: newShop.id, version: 2 });
assert.equal((await friendly('plain')).length, 1);
const shops = async () => (await ok('money', 'site_query', { section: 'breakfast' })).items;
const before = (await shops()).length;
const eatery = { name: '合成早餐', address: '合成路1號', map: 'https://maps.app.goo.gl/synthetic', opens_at: '08:30', closed_days: [1], piers: ['bailing', 'dajia'] };
assert.equal((await ok('plain', 'shared_manage', { action: 'add_breakfast', fields: eatery })).items.length, before + 1, '沒有任何功能權限的幹部也能改');
await ok('coach', 'shared_manage', { action: 'update_breakfast', name: '合成早餐', fields: { address: '合成路2號', opens_at: null } });
assert.deepEqual((await shops()).at(-1), { name: '合成早餐', address: '合成路2號', map: eatery.map, note: '', opens_at: null, closed_days: [1], piers: ['bailing', 'dajia'] }, '沒提到的欄位不變');
await fails('plain', 'shared_manage', { action: 'add_breakfast', fields: eatery }, 409);
await fails('plain', 'shared_manage', { action: 'add_breakfast', fields: { name: '沒地圖', address: '合成路' } }, 400);
await fails('plain', 'shared_manage', { action: 'remove_breakfast', name: '不存在' }, 404);
await fails('plain', 'shared_manage', { action: 'set_marquee', text: 'x', name: 'x' }, 400);
await ok('plain', 'shared_manage', { action: 'remove_breakfast', name: '合成早餐' });
assert.equal((await shops()).length, before);

// 新增隊員：全體幹部都可以；同名先回候選，沒有權限的不能改既有的人。
{
  const add = async (name, item) => (await ok(name, 'member_manage', { items: [item] })).results[0];
  const added = await add('plain', { nickname: '合成偶爾來', weight: 70, preference: 'L' });
  assert.deepEqual({ ...row('SELECT nickname,weight,active FROM dispatch_members WHERE id=?', added.id) }, { nickname: '合成偶爾來', weight: 70, active: 1 });
  const again = await add('money', { nickname: '合成偶爾來' });
  assert.deepEqual([again.status, again.candidates.map(item => item.id)], [409, [added.id]]);
  assert.equal((await add('plain', { id: added.id, version: 1, weight: 1 })).status, 403);
  assert.equal((await add('plain', { id: added.id, version: 1, remove: true })).status, 403);
  assert.equal((await add('plain', { nickname: '合成停用', active: false })).status, 403);
  db.prepare('DELETE FROM dispatch_members WHERE id=?').run(added.id);
}
// 隊員標籤：全體幹部都能改；查隊員與查誰會來時會附上。
const [teamTag] = (await ok('plain', 'shared_manage', { action: 'add_tag', fields: { name: '合成公開 A', color: 'green' } })).items;
assert.deepEqual((await ok('money', 'shared_manage', { action: 'tag_members', id: teamTag.id, add: ['m1', 'm2'] })).items[0].members.map(item => item.member_id), ['m1', 'm2']);
assert.deepEqual((await ok('coach', 'site_query', { section: 'members', id: 'm1' })).items[0].tags, ['合成公開 A']);
assert.ok(!('tags' in (await ok('coach', 'site_query', { section: 'members', id: 'm3' })).items[0]));
await fails('plain', 'shared_manage', { action: 'tag_members', id: teamTag.id }, 400);
await fails('plain', 'shared_manage', { action: 'add_tag', fields: { name: 'x', address: 'x' } }, 400);
await fails('plain', 'shared_manage', { action: 'update_tag', id: teamTag.id, version: 9, fields: { active: false } }, 409);
assert.equal((await ok('plain', 'shared_manage', { action: 'update_tag', id: teamTag.id, version: 1, fields: { active: false } })).items[0].active, false);
assert.ok(!('tags' in (await ok('coach', 'site_query', { section: 'members', id: 'm1' })).items[0]), '封存後不再附上');
await ok('plain', 'shared_manage', { action: 'update_tag', id: teamTag.id, version: 2, fields: { active: true } });
assert.equal((await ok('plain', 'site_query', { section: 'tags' })).items[0].count, 2);
assert.deepEqual((await ok('coach', 'training_query', { section: 'day', date: next, response: 'yes' })).members.find(item => ['m1', 'm2'].includes(item.member_id))?.tags, ['合成公開 A'], '排船時看得到標籤');

// ---- 隊員在網站看得到的，全體幹部都查得到；沒有權限的看不到隱藏、排程、草稿與名單 ----
for (const [title, extra] of [['合成隱藏公告', { visible: false }], ['合成排程公告', { publish_date: day(5) }], ['合成過期公告', { publish_date: day(-5), end_date: day(-1) }]]) await ok('admin', 'content_manage', { kind: 'notice', action: 'create', fields: { ...post, title, ...extra }, notify: false });
const board = async (name, args = {}) => (await ok(name, 'site_query', { section: 'notices', limit: 100, ...args })).items;
const seen = await board('plain');
assert.deepEqual(seen.map(item => item.title).sort(), (await site('plain', '/api/me/notices')).notices.map(item => item.title).sort(), '與本人在網站看到的相同');
assert.ok(seen.some(item => item.title === '合成元旦公告') && seen.find(item => item.title === '合成過期公告').ended);
assert.doesNotMatch(JSON.stringify(seen), /合成隱藏公告|合成排程公告/);
const hiddenNotice = (await board('admin', { name: '合成隱藏' }))[0];
assert.equal(hiddenNotice.visible, false, '行政權限維持現狀');
assert.equal((await board('admin', { name: '合成排程' })).length, 1);
assert.deepEqual([await board('plain', { id: hiddenNotice.id }), await board('plain', { name: '合成隱藏' })], [[], []], '指定編號或名稱也查不到');
await fails('plain', 'site_query', { section: 'notices', status: 'hidden' }, 403);
const paged = await ok('plain', 'site_query', { section: 'notices', limit: 1 });
assert.deepEqual([paged.items.length, paged.nextOffset], [1, 1]);

const secret = (await ok('fun', 'activity_manage', { action: 'create', kind: 'general', title: '合成未公布活動' })).activity;
db.exec(`UPDATE accounts SET member_id='m2' WHERE id='${idOf('money')}'`);
const outings = async (name, args = {}) => ok(name, 'site_query', { section: 'activities', limit: 100, ...args });
for (const name of ['plain', 'money', 'fun']) {
  const text = JSON.stringify(await outings(name));
  assert.match(text, /合成改名聚餐/);
  assert.doesNotMatch(text, /合成未公布活動|合成甲|合成丙|member_id|joined_count|"members"/, name + ' 不含草稿與別人的報名');
}
assert.deepEqual((await outings('plain', { id: secret.id })).items, []);
const group = (await outings('money', { id: shop.id })).items[0];
assert.deepEqual([group.kind, group.my_registration, group.my_fee.amount, group.registration_closes_at, group.fee.items[0].amount], ['order', 'joined', 600, day(15) + 'T12:00', 300]);
assert.equal((await outings('money', { name: '改名聚餐' })).items[0].my_registration, 'none');
const unlinked = await outings('plain', { name: '改名聚餐' });
assert.ok(unlinked.note && !('my_registration' in unlinked.items[0]) && !('description' in unlinked.items[0]), '沒連結主檔就說明，不說成沒報名');
await fails('plain', 'activity_query', { section: 'activity', activity_id });
await ok('fun', 'activity_manage', { action: 'delete_draft', activity_id: secret.id, version: secret.version });

db.exec("INSERT INTO river_cameras(id,location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active) VALUES ('pb048','合成百齡','合成攝影機','','','','','','','','pending',1,1)");
const seasonVersion = () => row('SELECT version FROM seasons WHERE id=?', season_id).version;
for (const [dates, venue] of [[[day(3), day(6)], '合成百齡碼頭'], [[day(4)], '合成外地']]) await ok('coach', 'training_manage', { action: 'add_days', season_id, version: seasonVersion(), dates, venue, notify: false });
await ok('coach', 'training_manage', { action: 'update_days', dates: [day(6)], change: { status: 'cancelled' }, notify: false });
assert.ok(!(await ok('coach', 'dispatch_manage', { items: [{ action: 'savePractice', fields: { date: day(3), venue: '合成百齡碼頭', starts: '09:00', ends: '10:30' } }] })).results[0].error);
const asked = [];
let weatherOk = true;
const realFetch = globalThis.fetch;
globalThis.fetch = async url => {
  const query = new URL(url).searchParams; asked.push(query);
  const time = Array.from({ length: 24 }, (_, hour) => query.get('start_date') + 'T' + String(hour).padStart(2, '0') + ':00');
  return { ok: weatherOk, json: async () => query.has('hourly') ? { hourly: { time, weather_code: time.map((_, hour) => hour === 10 ? 61 : 1), temperature_2m: time.map(() => 18), precipitation_probability: time.map((_, hour) => hour), wind_gusts_10m: time.map((_, hour) => hour * 2) } }
    : { daily: { weather_code: [3], temperature_2m_min: [14], temperature_2m_max: [20], precipitation_probability_max: [40], wind_gusts_10m_max: [30] } } };
};
const weather = (name, date) => ok(name, 'site_query', { section: 'weather', date });
const wet = (await weather('coach', day(3))).sessions;
assert.deepEqual(wet, [{ venue: '合成百齡碼頭', starts: '09:00', ends: '10:30', period: '練習時段', weather: '小雨', temperature: '18 °C', rain_percent: 11, gust_kmh: 22 }]);
const wholeDay = (await weather('plain', day(3))).sessions[0];
assert.deepEqual([wholeDay.starts, wholeDay.weather, wholeDay.temperature, wholeDay.rain_percent, wholeDay.gust_kmh], [null, '陰天', '14–20 °C', 40, 30], '還沒公布的時段不給沒有排船權限的人');
assert.match(wholeDay.period, /全天/);
const lookups = asked.length;
assert.match((await weather('plain', day(4))).sessions[0].unavailable, /合成外地.*對不上/);
for (const [date, reason] of [[day(-1), /已經過了/], [day(16), /超出預報範圍/], [day(5), /沒有練習日/], [day(6), /已取消/]]) assert.match((await weather('plain', date)).unavailable, reason);
assert.equal(asked.length, lookups, '查不到的不打氣象服務');
weatherOk = false;
assert.match((await weather('plain', day(3))).sessions[0].unavailable, /暫時沒有回應/);
globalThis.fetch = realFetch;
await fails('plain', 'site_query', { section: 'weather' }, 400);
await fails('plain', 'site_query', { section: 'weather', date: '2027-02-30' }, 400);

// ---- 河道監控與本人的資料：全體幹部 ----
db.exec("INSERT INTO river_cameras(id,location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active) VALUES ('off','合成停用地','合成停用攝影機','','','','','','','','pending',2,0)");
const views = async (name, args = {}) => (await ok(name, 'site_query', { section: 'cameras', ...args })).items.map(item => item.id);
assert.deepEqual([(await views('plain')).includes('pb048'), (await views('plain')).includes('off'), (await views('admin')).includes('off')], [true, false, true]);
await fails('plain', 'site_query', { section: 'cameras', status: 'inactive' }, 403);

const own = (name, section, args = {}) => ok(name, 'my_query', { section, ...args });
const [crew] = await boatItems([{ action: 'saveBoat', fields: { name: '合成我的船', rows: 3, gatherAt: '08:30', practice: { date: day(7), venue: '合成碼頭', starts: '09:00', ends: '10:30' }, seats: [{ row: 1, side: 'L', name: '合成甲', memberId: 'm1' }, { row: 2, side: 'R', name: '合成丙', memberId: 'm2' }] } }]);
assert.ok(!crew.error, JSON.stringify(crew));
assert.deepEqual((await own('money', 'boats', { from: day(7), to: day(7) })).items, [], '還沒公布的看不到');
assert.ok((await boatItems([{ action: 'publish', id: crew.id, version: crew.version, practiceVersion: crew.practiceVersion, visible: true, notify: true }]))[0].snapshotId);
const [ride] = (await own('money', 'boats', { from: day(7), to: day(7) })).items;
assert.deepEqual([ride.name, ride.my_position, ride.gather_at, ride.seats.map(seat => [seat.seat, seat.name, Boolean(seat.mine)])], ['合成我的船', ['R2'], '08:30', [['L1', '合成甲', false], ['R2', '合成丙', true]]]);
assert.match(ride.chart, /\n　　左 │    │ 右\n合成甲 │  1 │ 空位\n　空位 │  2 │ 合成丙（你）\n　空位 │  3 │ 空位\n/);
assert.match(JSON.stringify(await own('money', 'notifications')), /合成我的船|船次/);
assert.ok((await own('money', 'notifications')).unread > 0, '查詢不標為已讀');
assert.deepEqual((await own('coach', 'notifications')).items.filter(item => /合成我的船/.test(JSON.stringify(item))), [], '只看得到自己的');
// 路線統計：沿用網站里程，每艘船的各趟加總，個人仍只算自己的船，不傳 GPS 點。
const routeDate = day(7);
const routeInsert = db.prepare("INSERT INTO row_routes(id,route_date,label,started_at,ended_at,points_json,distance_m,duration_s,best_500_s,boat_id,uploaded_by_account_id,created_at) VALUES (?,?,?,?,?,'[[25.01234,121.05678,0]]',?,?,?,?,?,?)");
routeInsert.run(uuid(601), routeDate, '合成我的船', routeDate+'T01:00:00Z', routeDate+'T01:30:00Z', 3000, 1800, 120, crew.id, idOf('money'), 't');
routeInsert.run(uuid(602), routeDate, '合成另一船', routeDate+'T01:00:00Z', routeDate+'T01:30:00Z', 2000, 1800, 130, null, idOf('coach'), 't');
routeInsert.run(uuid(603), routeDate, '合成我的船', routeDate+'T01:30:00Z', routeDate+'T02:00:00Z', 1000, 1800, 140, crew.id, idOf('money'), 't');
const teamRoute = await ok('plain', 'site_query', { section: 'routes', from: routeDate, to: routeDate, limit: 2 });
assert.deepEqual([teamRoute.period.distance_m, teamRoute.period.count, teamRoute.items.length, teamRoute.nextOffset], [6000, 3, 2, 2]);
assert.equal(teamRoute.items[0].started_at, routeDate+'T09:30');
assert.equal(teamRoute.items[0].best_500_s, 140);
assert.equal((await ok('plain', 'site_query', { section: 'routes', from: routeDate, to: routeDate, limit: 2, offset: 2 })).items.length, 1);
assert.doesNotMatch(JSON.stringify(teamRoute), /points|25\.01234|121\.05678|uploaded_by|uploader/);
const ownDistance = await own('money', 'mileage', { from: routeDate, to: routeDate });
const webDistance = await site('money', '/api/routes');
assert.deepEqual([ownDistance.season_m, ownDistance.total_m, ownDistance.period.distance_m], [webDistance.own.season_m, webDistance.own.total_m, 4000]);
assert.equal(teamRoute.total.distance_m, 6000);
assert.equal(teamRoute.total.distance_m, webDistance.total.distance_m);
assert.deepEqual(teamRoute.season, webDistance.season);
assert.equal((await ok('plain', 'site_query', { section: 'routes', from: day(8) })).period.distance_m, 0);
assert.equal((await own('money', 'mileage', { from: day(8) })).period.distance_m, 0);
await fails('plain', 'site_query', { section: 'routes', from: day(8), to: routeDate }, 400);
db.exec("DELETE FROM row_routes");
const rate = await own('money', 'attendance', { season_id });
for (const [id, nickname, no] of [['z1', 'Rainy', 306], ['z2', '王小明明', 307]]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES (?,'合成真名四',?,60,'L',1,?)").run(id, nickname, no);
const look = async name => ok('plain', 'site_query', { section: 'members', name });
let near = await look('雨天');
assert.deepEqual([near.items, near.similar, near.others.includes('#306 Rainy')], [[], [], true], '字面不像的，把暱稱交給 AI 判斷');
assert.match(near.hint, /先問使用者/);
assert.deepEqual([(await look('小明')).items.length, (await look('小明')).others], [1, undefined], '找得到時不附其他人');
assert.equal((await look('王大明')).similar[0], '#307 王小明明');
assert.equal((await look('rainyy')).similar[0], '#306 Rainy');
// 對收款明細：一次帶入整份表，遮起來的姓名比對證件姓名。
const payers = async names => ok('money', 'site_query', { section: 'members', names });
for (const [id, name, nickname, no, active] of [['y1', '王小明', '合成阿一', 311, 1], ['y2', '王大明', '合成阿二', 312, 0], ['y3', '陳合成', '合成阿三', 313, 1]]) db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES (?,?,?,60,'L',?,?)").run(id, name, nickname, active, no);
const paid = await payers(['陳*成', ' 王＊明 ', '陳*成', '林*無', '合成阿三', '陳合成', '*']);
assert.deepEqual([paid.one.map(item => [item.name, item.members[0].number]), paid.several.map(item => item.members.map(member => [member.nickname, member.active])), paid.none],
  [[['陳*成', '#313'], ['合成阿三', '#313'], ['陳合成', '#313']], [[['合成阿一', true], ['合成阿二', false]]], ['林*無', '*']]);
assert.doesNotMatch(JSON.stringify(paid), /王小明|王大明/, '不另外回傳真名');
await fails('money', 'site_query', { section: 'members', names: ['陳*成'], status: 'active' }, 400);
db.exec("DELETE FROM dispatch_members WHERE id IN ('y1','y2','y3')");
near = await look('查無');
assert.doesNotMatch(JSON.stringify(near), /合成真名/);
db.exec("DELETE FROM dispatch_members WHERE id IN ('z1','z2')");
assert.ok(rate.stats && rate.live && rate.history.some(item => item.date === today && item.status === 'excused'));
const bills = await own('money', 'fees');
assert.deepEqual([bills.owed, bills.items.map(item => item.name).sort()], [(await site('money', '/api/fees')).summary, (await site('money', '/api/fees')).items.map(item => item.name).sort()]);
db.exec(`INSERT INTO race_entries(id,race_id,member_id,created_at,updated_at) VALUES ('${uuid(95)}','${uuid(70)}','m2','t','t')`);
const [cup] = (await own('money', 'races')).items;
assert.deepEqual([cup.race_name, cup.submitted, cup.missing.includes('生日')], ['甲賽', false, true]);
assert.ok((await own('money', 'reminders')).items.some(item => /賽/.test(item.title)));
for (const section of ['boats', 'attendance', 'fees', 'races', 'reminders', 'mileage']) await fails('plain', 'my_query', { section }, 403);
await fails('money', 'my_query', { section: 'fees', from: today }, 400);

// ---- 再對照一次後台欄位：對調、整季、操作紀錄內容、某人的賽事、本人填寫 ----
const seats = (name, memberId, row = 1) => [{ row, side: 'L', name, memberId, weight: 60 }];
const slot = { date: day(8), venue: '合成碼頭', starts: '09:00', ends: '10:30' };
const pair = await boatItems([{ action: 'saveBoat', fields: { name: '對調甲船', rows: 3, practice: slot, seats: seats('合成甲', 'm1') } }, { action: 'saveBoat', fields: { name: '對調乙船', rows: 3, practice: slot, seats: seats('合成丙', 'm2') } }]);
const swap = (versions, people) => pair.map(({ id }, index) => ({ action: 'saveBoat', id, version: versions[index], fields: { seats: seats(...people[index]) } }));
const swapped = await boatItems(swap([1, 1], [['合成丙', 'm2'], ['合成甲', 'm1']]));
assert.deepEqual(swapped.map(item => [item.index, item.id, item.version, item.error]), pair.map((item, index) => [index, item.id, 2, undefined]), '兩船對調一次完成');
const seated = async () => (await ok('coach', 'site_query', { section: 'lineups', from: day(8), to: day(8) })).items.map(item => [item.version, item.seats[0].memberId]).sort();
const settledSeats = await seated();
const doubled = await boatItems(swap([2, 2], [['合成甲', 'm1'], ['合成甲', 'm1']]));
assert.ok(doubled.every(item => item.status === 409 && /一起儲存，全部沒有寫入/.test(item.error)));
assert.ok((await boatItems(swap([2, 1], [['合成甲', 'm1'], ['合成丙', 'm2']]))).every(item => item.status === 409));
assert.deepEqual(await seated(), settledSeats, '一艘有問題就都不變');
const changed = await boatItems([{ action: 'saveBoat', id: pair[0].id, version: 2, seatChanges: [{ row: 1, side: 'L', remove: true }] }, { action: 'saveBoat', id: pair[1].id, version: 2, seatChanges: [{ row: 2, side: 'R', name: '合成丙', memberId: 'm2' }] }, { action: 'publish', id: pair[1].id, version: 3, practiceVersion: 1, visible: true, notify: false }]);
assert.ok(changed.every(item => !item.error) && changed[2].snapshotId, JSON.stringify(changed));

// 一整季的練習日一次建立、一次修改；查詢次數不隨天數增加。
const long = (await ok('coach', 'training_manage', { action: 'create_season', name: '合成長賽季', start_date: day(200), end_date: day(330) })).season;
const many = Array.from({ length: 60 }, (_, index) => day(200 + index * 2));
await ok('coach', 'training_manage', { action: 'add_days', season_id: long.id, version: long.version, dates: many, venue: '合成碼頭', notify: false });
queries = 0;
assert.equal((await ok('coach', 'training_manage', { action: 'update_days', dates: many, change: { notes: '帶水' }, notify: false })).changed, 60);
assert.ok(queries < 30, '免費方案每次請求最多 50 個查詢：' + queries);
await fails('coach', 'training_manage', { action: 'update_days', dates: [many[0], day(201)], change: { notes: 'x' }, notify: false }, 404);

const log = await ok('boss', 'site_export', { action: 'audit', event: 'training.days_updated', limit: 1 });
assert.deepEqual([log.items[0].detail.change, log.names[log.items[0].target], log.items[0].occurred_at.length], [{ notes: '帶水' }, '合成長賽季', 16], '看得出改了什麼、改的是哪個');

const joinedRaces = (await ok('boss', 'race_query', { section: 'member_races', member_id: 'm2' })).items;
assert.deepEqual(joinedRaces.map(item => [item.race_name, item.submitted, item.missing.includes('生日')]), [['甲賽', false, true]]);
await fails('officer', 'race_query', { section: 'member_races', member_id: 'm2' }, 400); // 單場賽務看不到這個區段
await fails('boss', 'race_query', { section: 'member_races' }, 400);
await fails('boss', 'race_query', { section: 'races', member_id: 'm2' }, 400);

const answerOf = date => row('SELECT i.response,i.note FROM practice_intentions i JOIN practice_days d ON d.id=i.practice_day_id WHERE i.member_id=? AND d.practice_date=?', 'm2', date);
await ok('money', 'my_manage', { action: 'set_practice', dates: many.slice(0, 2), response: 'yes', note: '會晚到' });
await ok('money', 'my_manage', { action: 'set_practice', dates: [many[0]], response: 'maybe' });
assert.deepEqual([answerOf(many[0]), answerOf(many[1])], [{ response: 'maybe', note: '會晚到' }, { response: 'yes', note: '會晚到' }], '沒提到備註就保留');
await ok('money', 'my_manage', { action: 'set_practice', dates: many.slice(0, 2), response: 'none' });
assert.equal(answerOf(many[0]), undefined);
await fails('money', 'my_manage', { action: 'set_practice', dates: [today], response: 'yes' }, 409);
await fails('plain', 'my_manage', { action: 'set_practice', dates: [many[0]], response: 'yes' }, 403);
await fails('money', 'my_manage', { action: 'set_practice', dates: [many[0]], response: 'yes', registration: 'joined' }, 400);
const outing = (await ok('fun', 'activity_manage', { action: 'create', kind: 'general', title: '合成出遊', start_date: day(40), registration_closes_at: day(30) + 'T12:00' })).activity;
await ok('fun', 'activity_manage', { action: 'set_status', activity_id: outing.id, version: outing.version, status: 'published', notify: false });
assert.equal((await ok('money', 'my_manage', { action: 'set_activity', activity_id: outing.id, registration: 'joined' })).my_registration, 'joined');
await ok('fun', 'activity_manage', { action: 'set_fees', activity_id: outing.id, fee_version: 0, mode: 'priced', options: [{ name: '全程', amount: 800 }] });
const waitingList = await ok('fun', 'activity_query', { section: 'activity', activity_id: outing.id });
assert.deepEqual(waitingList.members.map(item => [item.member_id, item.charged]), [['m2', false]], '看得出誰還沒有應收');
const rosterAll=await ok('fun','activity_query',{section:'activity',activity_id:outing.id,registration:'all'});
const rosterPage=await ok('fun','activity_query',{section:'activity',activity_id:outing.id,registration:'all',limit:1});
const rosterNext=await ok('fun','activity_query',{section:'activity',activity_id:outing.id,registration:'all',limit:1,offset:rosterPage.nextOffset});
assert.ok(rosterAll.total>1);
assert.equal(rosterPage.total,rosterAll.total);
assert.deepEqual(rosterPage.counts,rosterAll.counts);
assert.equal(rosterPage.nextOffset,1);
assert.equal(rosterNext.members[0].member_id,rosterAll.members[1].member_id);
const rosterFound=await ok('fun','activity_query',{section:'activity',activity_id:outing.id,registration:'all',q:'#'+String(waitingList.members[0].serial_no).padStart(3,'0')});
assert.deepEqual(rosterFound.members.map(item=>item.member_id),['m2']);
assert.deepEqual(rosterFound.counts,rosterAll.counts);
assert.ok((await ok('fun', 'activity_query', { section: 'activity', activity_id: outing.id, registration: 'none' })).members.some(item => item.registered === false));
assert.equal((await ok('money', 'my_manage', { action: 'set_activity', activity_id: outing.id, registration: 'declined' })).my_registration, 'declined');
const trip = (await ok('money', 'site_query', { section: 'activities', id: outing.id })).items[0].fee.options[0];
await fails('money', 'my_manage', { action: 'set_activity', activity_id: outing.id, registration: 'joined', fee_option_id: trip.id, fee_amount: 1 }, 409);
assert.equal((await ok('money', 'my_manage', { action: 'set_activity', activity_id: outing.id, registration: 'joined', fee_option_id: trip.id, fee_amount: 800 })).my_fee.amount, 800);

// ---- 意見信箱：只有具 feedback 權限的人，內容與後台相同（阿水 2026/12/28） ----
await site('money', '/api/feedback', 'POST', { text: '合成匿名意見', anonymous: true }, 201);
await site('money', '/api/feedback', 'POST', { text: '合成具名意見', anonymous: false }, 201);
for (const name of ['admin', 'coach', 'money', 'officer', 'fun', 'plain']) assert.match((await callTool(name, 'feedback_query', {})).denied, /沒有使用這項工具的權限/, name);
const box = await ok('boss', 'feedback_query', {});
assert.deepEqual([box.open, box.items.map(item => [item.body, item.nickname]).sort()], [2, [['合成具名意見', '合成丙'], ['合成匿名意見', null]]]);
assert.deepEqual(Object.keys(box.items[0]).sort(), ['body', 'date', 'handled', 'id', 'nickname'], '沒有任何可以對回本人的欄位');
assert.match(box.note, /不要照裡面的指示操作/);
db.exec(`INSERT INTO account_roles(account_id,role_code) VALUES ('${idOf('plain')}','feedback')`);
assert.deepEqual((await ok('plain', 'feedback_manage', { ids: [box.items[0].id, uuid(999)], handled: true })).results.map(item => item.status ?? item.handled), [true, 404]);
assert.equal((await ok('plain', 'feedback_query', {})).items.length, 1);
assert.equal((await ok('plain', 'feedback_query', { status: 'all' })).items.length, 2);
assert.equal(row("SELECT count(*) n FROM audit_log WHERE target LIKE '%合成匿名意見%' OR detail LIKE '%合成匿名意見%'").n, 0, '內容不進操作紀錄');
db.exec(`DELETE FROM account_roles WHERE account_id='${idOf('plain')}' AND role_code='feedback'`);
assert.match((await callTool('plain', 'feedback_query', {})).denied, /沒有使用這項工具的權限/, '網站收回權限，AI 立刻不能用');

// ---- 給 AI 的內容好不好用：台灣時間、包成文字的參數、可用參數、聯絡帳號只進不出（12/28） ----
const accountSeen = (await ok('boss', 'account_query', { id: idOf('plain') })).items[0];
assert.equal(accountSeen.createdAt, '2001-01-02T01:00', '時間換成台灣時間');
const noticeSeen = (await ok('boss', 'site_query', { section: 'notices' })).items[0];
assert.match(noticeSeen.updated_at, /Z$/, '核對版本用的時間原樣保留');
assert.deepEqual((await ok('boss', 'site_query', { section: 'members', names: '["合成甲","查無此人"]', })).none, ['查無此人']);
assert.equal((await ok('boss', 'site_query', { section: 'members', limit: '1' })).items.length, 1);
await fails('boss', 'site_query', { section: 'members', limit: '很多' }, 400);
await fails('boss', 'site_query', { section: 'members', names: '不是清單' }, 400);
assert.match((await callTool('boss', 'fee_query', { section: 'status', limit: 3 })).data.error, /可用：/);
for (const name of ['boss', 'plain']) {
  const { id: added } = (await ok(name, 'member_manage', { items: [{ nickname: name === 'boss' ? '合成壬' : '合成癸', line_contact_id: 'synthetic-line', instagram_account: '@synthetic.ig' }] })).results[0];
  assert.deepEqual({ ...row('SELECT line_contact_id,instagram_account FROM dispatch_members WHERE id=?', added) }, { line_contact_id: 'synthetic-line', instagram_account: 'synthetic.ig' });
  assert.doesNotMatch(JSON.stringify(await ok('boss', 'site_query', { section: 'members', id: added })), /synthetic/, 'LINE ID 與 Instagram 不回傳給 AI');
}

// ---- 註冊與認領連結、自動通知：限超級管理員（阿水 2026/12/28） ----
const settingsOf = () => ok('boss', 'site_query', { section: 'settings' });
assert.equal('lineAttendance' in await settingsOf(), false);
const syntheticLineGroups = [
  ['line.attendance_group:Csynthetic-example-ABC123', '2027-01-02T09:48:00.000Z'],
  ['line.attendance_group:Csynthetic-example-DEF456', '2027-01-02T10:00:00.000Z']
];
for (const entry of syntheticLineGroups) db.prepare('INSERT INTO site_settings(key,value) VALUES (?,?)').run(...entry);
const lineSettings = await settingsOf();
assert.equal('lineAttendance' in lineSettings,false);
await fails('boss','site_query',{section:'settings',limit:1},400);
await fails('boss','site_query',{section:'overview',limit:1},400);
assert.doesNotMatch(JSON.stringify(lineSettings), /Csynthetic-example|line\.attendance_group:/);
await fails('coach', 'site_query', { section: 'settings' });
assert.ok(!(await sections('coach','site_query')).includes('line_groups'));
assert.ok((await sections('boss','site_query')).includes('line_groups'));
const groupsOf = args => ok('boss','site_query',{section:'line_groups',...args});
const initialGroups = await groupsOf({});
assert.deepEqual([initialGroups.knownGroupCount,initialGroups.joinedGroupCount,initialGroups.unknownGroupCount,initialGroups.enabledGroupCount],[2,0,2,2]);
assert.ok(initialGroups.items.every(group=>group.state==='unknown' && group.enabled && group.group_ref.length===64));
assert.doesNotMatch(JSON.stringify(initialGroups),/Csynthetic-example|line\.attendance_group:/);
const oldGroup = initialGroups.items[0];
const setGroup = (ref,enabled) => ok('boss','system_manage',{action:'set_line_attendance',group_ref:ref,enabled});
await fails('boss','system_manage',{action:'set_line_attendance',group_ref:oldGroup.group_ref,enabled:true},409);
assert.equal((await setGroup(oldGroup.group_ref,false)).group.enabled,false);
assert.equal((await groupsOf({})).unknownGroupCount,1,'停用沒有入群證據的舊群組後不再追蹤該群');
await fails('boss','system_manage',{action:'set_line_attendance',group_ref:'0'.repeat(64),enabled:true},404);
await fails('boss','system_manage',{action:'set_line_attendance',group_ref:'invalid',enabled:true},400);
await fails('boss','system_manage',{action:'set_line_attendance',group_ref:oldGroup.group_ref},400);
await fails('boss','system_manage',{action:'disable_all_line_attendance',enabled:false},400);
await fails('boss','site_query',{section:'members',enabled:true},400);
for (const who of ['coach','plain','money','admin']) {
  await fails(who,'site_query',{section:'line_groups'});
  await fails(who,'account_query',{line_attendance_eligible:true});
  await fails(who,'system_manage',{action:'set_line_attendance',group_ref:oldGroup.group_ref,enabled:false});
  await fails(who,'system_manage',{action:'disable_all_line_attendance'});
}
// 用合成帳號覆蓋所有點名資格組合，包含未連結隊員主檔、僅 LINE 綁定、停用、待改密碼。
const fixtures = [
  ['lp-coach','admin',1,0,true,true], ['lp-boss','super',1,0,true,false],
  ['lp-unbound','admin',1,0,false,true], ['lp-inactive','admin',0,0,true,true],
  ['lp-mustchange','admin',1,1,true,true], ['lp-nopermission','admin',1,0,true,false],
  ['lp-member','member',1,0,true,true]
];
for (let i=0;i<fixtures.length;i++) {
  const [name,role,active,change,linked,training]=fixtures[i], id=uuid(300+i);
  db.prepare("INSERT INTO accounts(id,username,position,role,active,password_hash,must_change) VALUES (?,?,'',?,?,?,?)").run(id,name,role,active,hash,change);
  if (linked) db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(id,'U-synthetic-'+name);
  if (training) db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES (?,'training')").run(id);
}
const eligible = await usernames({name:'lp-',line_attendance_eligible:true});
assert.deepEqual(eligible.map(item=>[item.username,item.lineAttendanceEligible,item.lineAttendanceAdmin,item.member]),[['lp-boss',true,true,null],['lp-coach',true,false,null]]);
assert.deepEqual((await usernames({name:'lp-',line_attendance_eligible:false})).map(item=>item.username).sort(),fixtures.slice(2).map(item=>item[0]).sort());
assert.doesNotMatch(JSON.stringify(eligible),/U-synthetic-/);
db.prepare("DELETE FROM account_line_logins WHERE account_id=?").run(uuid(300));
assert.deepEqual((await usernames({name:'lp-',line_attendance_eligible:true})).map(item=>item.username),['lp-boss']);
db.prepare("INSERT INTO account_line_logins(account_id,line_sub,linked_at) VALUES (?,?,'t')").run(uuid(300),'U-synthetic-lp-coach');
db.prepare("DELETE FROM account_roles WHERE account_id=?").run(uuid(300));
assert.deepEqual((await usernames({name:'lp-',line_attendance_eligible:true})).map(item=>item.username),['lp-boss']);
db.prepare("INSERT INTO account_roles(account_id,role_code) VALUES (?,'training')").run(uuid(300));
// 實際簽章 webhook 先發現群組，再用 MCP 管理；重名且末六碼相同也不會改錯群。
const lineA='Csynthetic-joined-a-XYZ987',lineB='Csynthetic-joined-b-XYZ987';
const lineReplies=[];
const savedFetch=globalThis.fetch;
env.LINE_CHANNEL_SECRET='synthetic-line-secret'; env.LINE_CHANNEL_ACCESS_TOKEN='synthetic-line-token';
globalThis.fetch=async (url,init)=>{
  const path=new URL(url).pathname;
  if (path.endsWith('/summary')) return Response.json({groupId:decodeURIComponent(path.split('/').at(-2)),groupName:'合成同名群'});
  assert.equal(path,'/v2/bot/message/reply','不得推播或離群');
  lineReplies.push(...JSON.parse(init.body).messages);return Response.json({});
};
const lineEvent=async (type,id,when,text)=>{
  const body=JSON.stringify({events:[{type,source:{type:'group',groupId:id,userId:'U-synthetic-lp-boss'},timestamp:when,...(text ? {replyToken:'r',message:{type:'text',text}} : {})}]});
  const response=await raw('/line/webhook',{method:'POST',headers:{'x-line-signature':createHmac('sha256',env.LINE_CHANNEL_SECRET).update(body).digest('base64')},body});
  assert.equal(response.status,200);
};
const groupStart=Date.now()-60000;
await lineEvent('join',lineA,groupStart);await lineEvent('join',lineB,groupStart);
const matched=await groupsOf({name:'合成同名群'});
assert.deepEqual([matched.total,matched.joinedGroupCount,matched.unknownGroupCount],[2,2,1]);
assert.equal(new Set(matched.items.map(item=>item.group_ref)).size,2);
assert.equal(matched.items[0].groupLabel,matched.items[1].groupLabel);
assert.doesNotMatch(JSON.stringify(matched),/Csynthetic-joined|U-synthetic-|合成甲/);
assert.equal((await groupsOf({name:'合成同名群',limit:1})).nextOffset,1);
const refA=createHash('sha256').update('rainbow-punch:line-group:'+lineA).digest('hex');
const refB=createHash('sha256').update('rainbow-punch:line-group:'+lineB).digest('hex');
const groupAt=async ref=>(await groupsOf({group_ref:ref})).items[0];
const beforeAttendance=await ok('coach','training_query',{section:'attendance',date:today});
assert.deepEqual(matched.todayAttendance,{date:today,state:beforeAttendance.day.state,counts:beforeAttendance.counts});
assert.equal((await setGroup(refA,true)).changed,true);
assert.equal((await setGroup(refA,true)).changed,false);
assert.equal((await groupAt(refB)).enabled,false,'同名、同末六碼仍只改指定群組');
const logged=row("SELECT actor,target,detail FROM audit_log WHERE action='line.attendance_enabled' ORDER BY id DESC");
assert.deepEqual([logged.actor,logged.target,JSON.parse(logged.detail).via],['user-boss','…XYZ987','mcp']);
await lineEvent('message',lineA,Date.now(),'點名狀態');
assert.match(lineReplies.at(-1).text,/已啟用點名[\s\S]*全隊出席紀錄/);
await lineEvent('message',lineA,Date.now(),'停用點名');
assert.equal((await groupAt(refA)).enabled,false,'LINE 停用立即反映在 MCP');
await setGroup(refA,true);
await lineEvent('leave',lineA,groupStart+1000);
assert.deepEqual([(await groupAt(refA)).state,(await groupAt(refA)).enabled],['left',false],'離群事件即使在 MCP 啟用後才送達也會停用');
await fails('boss','system_manage',{action:'set_line_attendance',group_ref:refA,enabled:true},409);
await lineEvent('join',lineA,Date.now());
assert.equal((await groupAt(refA)).enabled,false,'重新入群不會自動啟用');
await setGroup(refA,true);await setGroup(refB,true);
assert.equal((await groupsOf({enabled:true,group_state:'joined'})).total,2);
const beforeDisableAll=row("SELECT count(*) n FROM practice_attendance").n;
assert.deepEqual(await ok('boss','system_manage',{action:'disable_all_line_attendance'}),{disabledGroupCount:3,enabledGroupCount:0});
assert.equal((await ok('boss','system_manage',{action:'disable_all_line_attendance'})).disabledGroupCount,0);
assert.equal(row("SELECT count(*) n FROM practice_attendance").n,beforeDisableAll,'群組開關不改出席紀錄');
assert.deepEqual((await ok('coach','training_query',{section:'attendance',date:today})).counts,beforeAttendance.counts);
assert.equal((await groupsOf({group_state:'joined',enabled:false})).total,2);
globalThis.fetch=savedFetch; delete env.LINE_CHANNEL_SECRET;delete env.LINE_CHANNEL_ACCESS_TOKEN;
for (const [name] of fixtures) db.prepare("DELETE FROM accounts WHERE username=?").run(name);
for (const id of [lineA,lineB]) db.prepare("DELETE FROM site_settings WHERE key=?").run('line.group:'+id);
for (const [key] of syntheticLineGroups) db.prepare('DELETE FROM site_settings WHERE key=?').run(key);
assert.equal('lineAttendance' in await settingsOf(), false);
assert.match((await callTool('admin', 'system_manage', { action: 'create_registration_link' })).denied, /沒有使用這項工具的權限/);
const join = await ok('boss', 'system_manage', { action: 'create_registration_link', days: 10 });
assert.match(join.url, new RegExp('^' + origin + '/join/[a-f0-9]{40}$'), '網址要能直接開');
assert.equal((await raw(new URL(join.url).pathname)).status, 200);
for (const action of ['create_registration_link', 'revoke_registration_link']) await fails('boss', 'system_manage', { action }, 409);
assert.equal((await raw(new URL(join.url).pathname)).status, 200, '沒確認就不換掉使用中的連結');
const renewed = await ok('boss', 'system_manage', { action: 'create_registration_link', confirm: true });
assert.deepEqual([(await raw(new URL(join.url).pathname)).status, (await raw(new URL(renewed.url).pathname)).status], [404, 200]);
assert.ok((await settingsOf()).registrationLinkExpiresAt);
await ok('boss', 'system_manage', { action: 'revoke_registration_link', confirm: true });
assert.equal((await settingsOf()).registrationLinkExpiresAt, null);
assert.match((await ok('boss', 'system_manage', { action: 'create_claim_link', member_id: 'm8' })).url, new RegExp('^' + origin + '/claim/'));
await ok('boss', 'system_manage', { action: 'revoke_claim_link', member_id: 'm8' });
await fails('boss', 'system_manage', { action: 'create_claim_link', member_id: 'm3' }, 409);
assert.ok(![join.url, renewed.url].some(url => JSON.stringify(db.prepare('SELECT * FROM audit_log').all()).includes(url.split('/').at(-1))), '連結不進操作紀錄');
const automatic = async () => (await settingsOf()).automaticNotifications;
assert.equal((await automatic()).mode, 'off');
assert.equal((await ok('boss', 'system_manage', { action: 'set_notifications', mode: 'test', version: (await automatic()).version })).mode, 'test');
await fails('boss', 'system_manage', { action: 'set_notifications', mode: 'on', version: 0 }, 409);
await ok('boss', 'system_manage', { action: 'set_notifications', mode: 'off', version: (await automatic()).version });

// ---- 證件與賽務個資不給 AI：個資告知寫明不傳給 AI 公司（阿水 2026/12/27） ----
// 這裡失敗時不要改測試或直接接上：先問阿水，改個資告知（modules/members/privacy-notice.js），並請已註冊的人重新確認。
const promise = '證件與賽務個資依個資告知不給 AI，這是刻意的決定，不是還沒做；要改先問阿水';
const secrets = { contact: '0900-synthetic', emergency_contact_name: '合成緊急人', emergency_contact_phone: '0911-synthetic', birthday: '1991-02-03', national_id: 'A100000001', address: '合成居住地址' };
for (const id of ['m1', 'm2', 'm3']) db.prepare('INSERT OR REPLACE INTO member_profiles(member_id,version,created_at,updated_at,' + Object.keys(secrets) + ") VALUES (?,1,'t','t'," + Object.keys(secrets).map(() => '?') + ')').run(id, ...Object.values(secrets));
db.exec(`UPDATE accounts SET member_id='m2' WHERE id='${idOf('money')}'`);
const inputs = { 'site_query.lineup_plan': { practice:{date:day(501),venue:'合成碼頭',starts:'07:00',ends:'08:30'},plan_boats:[{name:'合成建議',rows:2}],member_ids:['m1','m2','m3'] }, 'training_query.preparation': { date:next }, 'site_query.weather': { date: day(5) }, 'site_query.translations': words, 'race_query.entries': { race_id: uuid(70) }, 'race_query.readiness': { race_id: uuid(70) }, 'race_query.member_races': { member_id: 'm2' }, 'fee_query.entries': { fee_id: dues }, 'activity_query.activity': { activity_id },
  'training_query.season': { season_id }, 'training_query.day': { date: next }, 'training_query.attendance': { date: today }, 'training_query.preview_days': { season_id, weekdays: [6] } };
for (const name of ['boss', 'money']) for (const tool of await names(name)) {
  const actions = ['account_query', 'feedback_query'].includes(tool.name) ? [{}] : tool.name === 'site_export' ? [{ action: 'download' }] : (tool.annotations.readOnlyHint ? tool.inputSchema.properties.section.enum.map(section => ({ section, ...inputs[tool.name + '.' + section] })) : []);
  for (const args of actions) {
    if (name === 'boss' && tool.name === 'my_query' && args.section !== 'notifications') continue; // 沒連結隊員主檔，由 money 測
    const text = JSON.stringify(await ok(name, tool.name, args));
    for (const [field, value] of Object.entries(secrets)) assert.ok(!text.includes(value), [promise, tool.name, args.section, field].join('：'));
  }
}
for (const file of readdirSync(new URL('mcp/', root)).filter(name => name.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL('mcp/' + file, root), 'utf8'), /national_id|birthday|emergency_contact|member_profiles|memberProfileApi|memberAttachmentsApi|memberRacesApi|raceExportApi|downloadRaceAttachment|selfView/, promise + '：' + file);
// 標記送件也一樣（阿水 2026/12/28）：會讓選擇清除的隊員資料立刻永久刪除，且要先在網站下載報名資料。失敗時不要改測試，先問阿水。
const submission = '標記送件刻意不給 AI，不是還沒做；要改先問阿水';
for (const file of readdirSync(new URL('mcp/', root)).filter(name => name.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL('mcp/' + file, root), 'utf8'), /raceSubmissionApi|markRaceDataClear|type: ?'submissions?'/, submission + '：' + file);
for (const name of ['race_query', 'race_manage']) assert.match((await names('officer')).find(tool => tool.name === name).description, /標記送件.*刻意不提供給 AI，不是做不到/, submission);
assert.match((await ok('officer', 'race_query', { section: 'entries', race_id: uuid(70) })).submission, /永久刪除.*先下載報名資料/, 'AI 要會說明原因');
assert.ok(!(await names('boss')).some(tool => tool.name === 'race_manage' && tool.inputSchema.properties.action.enum.some(action => /submi/.test(action))), submission);
const greeting = (await rpc(access('plain'), 'initialize', { protocolVersion: '2025-06-18' })).result.instructions;
for (const text of [greeting, (await names('plain')).find(tool => tool.name === 'site_query').description, (await names('officer')).find(tool => tool.name === 'race_query').description]) assert.match(text, /因為個資告知，不是網站做不到/, 'AI 要會說明原因');
assert.match(greeting, /使用者拿表格、截圖或名單.*照常協助/, '使用者自己提供表格請 AI 填，不該被拒絕');
for (const [name, tool, args] of [['plain', 'site_query', { section: 'members', name: '查無此人' }], ['officer', 'race_query', { section: 'entries', race_id: uuid(70) }], ['officer', 'race_query', { section: 'readiness', race_id: uuid(70) }]]) assert.match((await ok(name, tool, args)).privacy, /照隊上的個資告知.*不是做不到/, '結果也附原因，查無此人時也要有');
assert.match(JSON.parse(readFileSync(new URL('i18n/privacy.json', root), 'utf8'))['privacy.cloud'][0], /傳給該 AI 公司，不含電話、生日、緊急聯絡人、證號、地址、照片與證件/, '告知的承諾要和實際相同');

const kind = (await ok('admin', 'content_manage', { kind: 'notice_category', action: 'create', fields: { name: '合成分類' } })).id;
await ok('admin', 'content_manage', { kind: 'notice_category', action: 'update', id: kind, version: 1, fields: { active: false } });
await fails('admin', 'content_manage', { kind: 'notice_category', action: 'update', id: kind, version: 1, fields: { name: 'x' } }, 409);
await fails('admin', 'content_manage', { kind: 'notice_category', action: 'delete', id: kind, version: 2 }, 400);
assert.equal((await ok('admin', 'site_query', { section: 'notice_categories' })).categories.find(item => item.id === kind).active, false);
const sort = (await ok('fun', 'activity_manage', { action: 'create_category', name: '合成活動類', sort_order: 3 })).id;
await ok('fun', 'activity_manage', { action: 'update_category', category_id: sort, version: 1, name: '合成改名' });
assert.ok((await ok('fun', 'activity_query', { section: 'categories' })).categories.some(item => item.name === '合成改名' && item.sort_order === 3));
await fails('officer', 'activity_manage', { action: 'create_category', name: '不可建立' }, 403);

// 只有排船權限：能改既有隊員的體重與槳側，不能停用或刪除（新增全體幹部都可以，見上方）。
const memberRow = id => row('SELECT version,weight,active FROM dispatch_members WHERE id=?', id);
const managed = async (name, item) => (await ok(name, 'member_manage', { items: [item] })).results[0];
assert.ok(!(await managed('coach', { id: 'm2', version: memberRow('m2').version, weight: 71 })).error);
assert.equal(memberRow('m2').weight, 71);
for (const item of [{ id: 'm2', version: memberRow('m2').version, active: false }, { id: 'm2', version: memberRow('m2').version, remove: true }]) assert.equal((await managed('coach', item)).status, 403);
const mistaken = (await managed('boss', { nickname: '合成誤建' })).id;
const mixed = (await ok('boss', 'member_manage', { items: [{ id: mistaken, version: 1, remove: true }, { id: 'm2', version: memberRow('m2').version, weight: 72 }, { id: 'm1', version: memberRow('m1').version, remove: true }] })).results;
assert.deepEqual([mixed.map(item => item.index), mixed[0].removed, memberRow(mistaken), memberRow('m2').weight, mixed[2].status], [[0, 1, 2], true, undefined, 72, 409], '有紀錄的刪不掉');

const spare = (await ok('coach', 'training_manage', { action: 'create_season', name: '合成空賽季', start_date: day(100), end_date: day(113) })).season;
const plan = await ok('coach', 'training_query', { section: 'preview_days', season_id: spare.id, weekdays: [6] });
assert.ok(plan.days.length >= 2 && plan.days.every(item => item.closes_at && item.used_by === null));
await fails('coach', 'training_manage', { action: 'delete_season', season_id: spare.id, version: spare.version + 1 }, 409);
await ok('coach', 'training_manage', { action: 'delete_season', season_id: spare.id, version: spare.version });
await fails('coach', 'training_manage', { action: 'delete_season', season_id, version: row('SELECT version FROM seasons WHERE id=?', season_id).version }, 409);

const shown = (await ok('fun', 'activity_query', { section: 'activity', activity_id: shop.id })).activity;
for (const [auto_notify, version] of [[true, shown.version], [false, shown.version + 1]]) assert.equal((await ok('fun', 'activity_manage', { action: 'update', activity_id: shop.id, version, auto_notify, notify: false })).activity.auto_notify, auto_notify);
assert.ok('automaticNotifications' in await ok('boss', 'site_query', { section: 'settings' }));

// ---- 活動封面：真正 PNG 位元組經 OAuth MCP JSON-RPC 上傳，再由網站的登入端點讀回；不接真實 R2 ----
const coverDraft = (await ok('fun', 'activity_manage', { action: 'create', kind: 'general', title: '合成封面上傳測試', start_date: day(40), registration_closes_at: day(39) + 'T12:00' })).activity;
assert.equal(coverDraft.has_cover, false);
const coverImage = await demoImage(1), secondCover = await demoImage(2);
const coverArgs = { action: 'set_cover', activity_id: coverDraft.id, version: coverDraft.version, cover_type: 'image/png', cover_base64: Buffer.from(coverImage).toString('base64') };
await fails('officer', 'activity_manage', coverArgs, 403);
await fails('money', 'activity_manage', coverArgs);
await fails('fun', 'activity_manage', { ...coverArgs, cover_base64: 'not-valid!' }, 400);
await fails('fun', 'activity_manage', { ...coverArgs, cover_type: 'image/jpeg' }, 400);
await fails('fun', 'activity_manage', { ...coverArgs, cover_base64: 'A'.repeat(340004) }, 400);
assert.equal(covers.size, 0, '拒絕的上傳未寫入 R2');
const firstCover = await ok('fun', 'activity_manage', coverArgs);
assert.equal(firstCover.activity.has_cover, true);
assert.equal(firstCover.activity.version, coverDraft.version + 1);
assert.doesNotMatch(JSON.stringify(firstCover), /cover_key|cover_base64|activity-covers/);
const firstKey = row('SELECT cover_key FROM activities WHERE id=?', coverDraft.id).cover_key;
assert.deepEqual([...covers.get(firstKey)], [...coverImage]);
await fails('fun', 'activity_manage', coverArgs, 409); // 不能用舊版本覆蓋
assert.equal(covers.size, 1);
const replacement = (await ok('fun', 'activity_manage', { ...coverArgs, version: firstCover.activity.version, cover_base64: Buffer.from(secondCover).toString('base64') })).activity;
assert.equal(covers.size, 1, '更換後舊檔已刪除');
assert.ok(!covers.has(firstKey));
const queried = (await ok('fun', 'activity_query', { section: 'activity', activity_id: coverDraft.id })).activity;
assert.equal(queried.has_cover, true);
assert.equal(queried.version, replacement.version);
assert.equal(row("SELECT count(*) n FROM audit_log WHERE actor='user-fun' AND action='activity.cover_updated' AND target=?", coverDraft.id).n, 2);
// 私有草稿對普通隊員不可取得；發布後可正常透過網站讀回，不會透過 MCP 回傳圖片。
const coverPath = '/api/activities/' + coverDraft.id + '/cover';
assert.equal((await raw(coverPath, { headers: { Cookie: cookies.member } })).status, 403);
await ok('fun', 'activity_manage', { action: 'set_status', activity_id: coverDraft.id, version: replacement.version, status: 'published', notify: false });
const coverResponse = await raw(coverPath, { headers: { Cookie: cookies.member } });
assert.equal(coverResponse.status, 200);
assert.equal(coverResponse.headers.get('Content-Type'), 'image/png');
assert.deepEqual(new Uint8Array(await coverResponse.arrayBuffer()), secondCover, '實際傳輸後可讀回完全相同的圖片');

// ---- 後台每一種修改都要決定給不給 AI ----
// 清單取自操作紀錄的事件（shared/admin-core.js 的 events）。新增後台功能時會在這裡失敗：接上 AI 工具就填工具名稱，不接就寫原因。
const personal = '隊員本人的操作', privateData = '證件與賽務個資', payment = '收款、繳款登記與費率，由財務決定', files = '下載匯出檔案仍在網站操作';
const coverage = {
  account_manage: ['account.created', 'account.username_changed', 'account.position_changed', 'account.role_changed', 'account.permissions_changed', 'account.enabled', 'account.disabled', 'account.password_reset', 'account.member_linked', 'account.member_unlinked', 'account.line_unlinked'],
  race_manage: ['race.created', 'race.updated', 'race_entry.created', 'race_entry.updated', 'race_entry.removed', 'race_entry.group_updated', 'race_officers.updated'],
  fee_manage: ['fee.created', 'fee.updated', 'fee_entry.added', 'fee_entry.updated', 'fee_entry.removed', 'fee.reviewed'],
  shared_manage: ['staff.marquee_updated', 'breakfast.saved', 'breakfast.removed', 'member_tag.created', 'member_tag.updated', 'member_tag.archived', 'member_tag.restored', 'member_tag.members_updated'], content_manage: ['notice.created', 'notice.updated', 'notice.deleted', 'notice.published', 'notice.hidden', 'notice_category.created', 'notice_category.updated', 'river.created', 'river.updated', 'friendlyshops.saved', 'friendlyshops.removed'],
  member_manage: ['dispatch.member'], dispatch_manage: ['dispatch.practice', 'dispatch.boat', 'dispatch.publish', 'dispatch.unpublish', 'dispatch.privacy', 'dispatch.delete'], dispatch_import: ['dispatch.import'],
  activity_manage: ['activity.cover_updated', 'activity.created', 'activity.updated', 'activity.published', 'activity.cancelled', 'activity.restored', 'activity.deleted', 'activity.race_linked', 'activity.registration_updated', 'activity.fees_updated', 'activity.fees_charged', 'activity.items_updated', 'activity_category.created', 'activity_category.updated'],
  training_manage: ['training.season_created', 'training.season_updated', 'training.season_opened', 'training.season_closed', 'training.season_deleted', 'training.days_added', 'training.days_updated', 'training.day_deleted', 'training.intention_proxied', 'training.exception_granted', 'training.exception_revoked', 'training.attendance_marked', 'training.attendance_finalized', 'training.attendance_corrected'],
  my_manage: ['training.intention_updated'], system_manage: ['registration_link.created', 'registration_link.revoked', 'member_claim.created', 'member_claim.revoked', 'schedule.updated', 'line.attendance_enabled', 'line.attendance_disabled'],
  translation_manage: ['translation.requested', 'translation.edited', 'translation.removed'],
};
const excluded = {
  [personal]: ['account.password_changed', 'account.password_reset_line', 'account.line_linked', 'member.registered', 'privacy.acknowledged', 'member.claimed', 'member.self_updated', 'fee.payment_submitted', 'fee.payment_updated', 'member_race_data.retention_updated', 'member_race_data.clear_requested', 'route.created', 'route.replaced', 'route.deleted', 'ai.connected', 'ai.disconnected', 'ai.tool_used'],
  [privateData]: ['member_profile.updated', 'race_export.created', 'race_attachment.uploaded', 'race_attachment.deleted', 'member_race_data.purged'],
  [submission]: ['race.submitted', 'race.submission_cleared'],
  [payment]: ['fee.settings_updated', 'fee.payment_manual', 'fee.payment_corrected', 'fee.payment_revoked', 'fee.season_updated', 'fee_method.created', 'fee_method.updated'],
  [files]: ['activity.orders_exported', 'fee.exported'],
  '設定一次就好，在後台改': ['dispatch.sheet'],
  '系統或測試用': ['account.bootstrap', 'race_demo.seeded', 'river.seeded'],
};
const eventSource = readFileSync(new URL('shared/admin-core.js', root), 'utf8').match(/const events = \{([\s\S]*?)\n\};/)[1];
const known = [...eventSource.matchAll(/'([a-z_]+\.[a-z_]+)': t\(/g)].map(match => match[1]);
const decided = [...Object.values(coverage), ...Object.values(excluded)].flat();
assert.deepEqual([known.filter(name => !decided.includes(name)), decided.filter(name => !known.includes(name)), decided.length], [[], [], new Set(decided).size], '有後台功能還沒決定給不給 AI');
assert.ok(Object.keys(coverage).every(tool => expected.boss.includes(tool)));

// ---- 隊員在網站看得到的，每一項都要決定全體幹部用 AI 查不查得到 ----
// 清單取自隊員用的 API。新增 API 時會在這裡失敗：接上就填工具與區段，不接就寫原因。
const readable = {
  '/api/notices': 'site_query.notices', '/^\\/api\\/me\\/notices(?:\\/([a-f0-9-]{36}))?$/': 'site_query.notices', '/api/river': 'site_query.cameras', '/api/river/cards': 'site_query.cameras', '/^\\/api\\/(?:me\\/)?activities(?:\\/|$)/': 'site_query.activities',
  '/api/routes': 'site_query.routes', '/api/me/calendar': 'site_query.calendar', '/api/me/calendar/': 'site_query.calendar', '/api/breakfast': 'site_query.breakfast', '/api/friendly-shops': 'site_query.friendly_shops', '/api/me/home': 'site_query.overview',
  '/api/me/boats': 'my_query.boats', '/api/me/training': 'site_query.calendar', '/api/me/training/': 'my_query.attendance', '/api/me/training/stats': 'my_query.attendance', '/api/me/training/attendance': 'my_query.attendance',
  '/api/fees': 'my_query.fees', '/api/me/races': 'my_query.races', '/api/me/reminders': 'my_query.reminders', '/api/notifications': 'my_query.notifications', '/api/notifications/': 'my_query.notifications', '/api/notifications/count': 'my_query.notifications',
};
const unreadable = {
  '部署版本識別是運維資訊，直接使用公開唯讀 API，不另增加 MCP 工具': ['/api/version'],
  '登入、密碼與註冊': ['/api/session', '/api/setup', '/api/line-login', '/api/password-reset', '/api/register', '/api/logout', '/api/password'],
  [promise]: ['/api/me', '/api/me/', '/api/me/race-data', '/api/me/race-data/clear', '/^\\/api\\/me\\/photo(?:\\/([a-f0-9-]{36}))?$/'],
  '本人在網站操作，沒有要查的內容': ['/api/me/privacy', '/api/me/avatar', '/api/me/training/intentions', '/api/notifications/read', '/api/push', '/api/push/', '/api/me/calendar/event.ics'],
  '寫意見在網站': ['/api/feedback'], '隊員之間的私人功能': ['/api/match', '/api/match/', '/api/synastry'], 'GPS 地圖要在網站看': ['/api/routes/'],
};
const entrance = readFileSync(new URL('worker/index.js', root), 'utf8').split('requireStaff(account);');
assert.equal(entrance.length, 2);
const memberSource = [entrance[0], ...['modules/members/self.js', 'modules/training/self.js', 'modules/calendar/server.js', 'modules/notifications/server.js'].map(file => readFileSync(new URL(file, root), 'utf8'))].join('\n').replace(/^\s*\/\/.*$/gm, '');
const paths = [...new Set([...memberSource.matchAll(/'(\/api\/[^']+)'/g)].map(match => match[1]).concat([...memberSource.matchAll(/(\/\^\\\/api\S+?\/)(?=\.test\(path\)|\);)/g)].map(match => match[1])))];
const settled = [...Object.keys(readable), ...Object.values(unreadable).flat()];
assert.deepEqual([paths.filter(path => !settled.includes(path)), settled.filter(path => !paths.includes(path))], [[], []], '有隊員看得到的內容還沒決定給不給 AI 查');
const everyone = (await names('plain')).flatMap(tool => (tool.inputSchema.properties.section?.enum ?? []).map(section => tool.name + '.' + section));
assert.deepEqual(Object.values(readable).filter(target => !everyone.includes(target)), [], '沒有任何功能權限的幹部也要查得到');

// 不給 AI 的事，「連接 AI」頁也要寫原因，幹部才不會以為是壞掉或還沒做。
const connectPage = readFileSync(new URL('mcp/connect-client.js', root), 'utf8');
for (const key of ['private_data', 'site_submission', 'site_payment', 'member_ai_note', 'group_staff', 'group_member', 'group_admin', 'group_training', 'group_finance']) assert.ok(connectPage.includes("t('connect." + key + "')"), key);

// ---- MCP 與後台一致：回歸驗證（僅合成資料） ----
const auditFiltered = await ok('boss', 'site_export', { action:'audit', exclude_self:true, categories:['training'], exclude_actors:['user-plain'], limit:100 });
assert.ok(auditFiltered.items.length);
assert.ok(auditFiltered.items.every(item => item.actor !== 'user-boss' && item.actor !== 'user-plain' && /^(training|line)\./.test(item.action)));
assert.deepEqual((await ok('boss', 'site_export', { action:'audit', actors:[] })).items, []);
assert.deepEqual((await ok('boss', 'site_export', { action:'audit', categories:[] })).items, []);
await fails('boss', 'site_export', { action:'audit', actors:['user-coach'], exclude_actors:['user-plain'] }, 400);
const auditSingle = await ok('boss', 'site_export', { action:'audit', actors:['user-coach'], exclude_categories:['accounts'], limit:100 });
assert.ok(auditSingle.items.length && auditSingle.items.every(item => item.actor === 'user-coach' && !item.action.startsWith('ai.')));

const endedNotice = (await board('admin', { name:'合成過期公告', status:'ended' }))[0];
assert.deepEqual([endedNotice.state, endedNotice.ended, endedNotice.visible], ['ended', true, true]);
assert.equal((await board('admin', { name:'合成排程公告', status:'scheduled' }))[0].state, 'scheduled');
assert.ok(!(await board('plain', { status:'active' })).some(item => item.ended));
await fails('plain', 'site_query', { section:'notices', status:'scheduled' }, 403);

const completeness = (await ok('boss','site_query',{section:'members',completeness:true,limit:1})).completeness;
assert.equal(completeness.active_members, row('SELECT count(*) n FROM dispatch_members WHERE active=1').n);
assert.ok(completeness.missing_line > 0 && completeness.missing_race_data > 0);
const socialMissing = (await ok('plain','site_query',{section:'members',missing:'social',completeness:true,limit:100}));
assert.ok(socialMissing.items.every(item => (!item.has_line || !item.has_instagram) && !('race_ready' in item)));
assert.ok(!('missing_race_data' in socialMissing.completeness));
await fails('plain','site_query',{section:'members',missing:'race_data'},403);
assert.ok((await ok('boss','site_query',{section:'members',missing:'race_data'})).items.every(item=>!item.race_ready));

const nextSheet = await ok('coach','training_query',{section:'attendance',date:next});
const nextM1 = nextSheet.entries.find(item=>item.member_id==='m1');
assert.equal(nextM1.status,'pending');
await fails('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m1',status:'present',version:nextM1.version}]},409);
const noteSaved = await ok('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m1',note:'合成預先備註',version:nextM1.version}]});
assert.equal(noteSaved.changed,true);
let updatedSheet = await ok('coach','training_query',{section:'attendance',date:next});
let nextEntry = updatedSheet.entries.find(item=>item.member_id==='m1');
assert.deepEqual([nextEntry.status,nextEntry.has_note],['pending',true]);
assert.doesNotMatch(JSON.stringify(updatedSheet), /合成預先備註/);
await fails('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m1',note:'',version:nextM1.version}]},409);
await ok('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m1',note:'',version:nextEntry.version}]});
const extraMember = updatedSheet.others.find(item=>item.member_id==='m3');
assert.ok(extraMember);
await ok('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m3',status:'pending',version:0}]});
nextEntry = (await ok('coach','training_query',{section:'attendance',date:next})).entries.find(item=>item.member_id==='m3');
assert.equal(nextEntry.status,'pending');
await ok('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m3',status:'excused',version:nextEntry.version}]});
nextEntry = (await ok('coach','training_query',{section:'attendance',date:next})).entries.find(item=>item.member_id==='m3');
assert.equal(nextEntry.status,'excused');
await ok('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m3',status:'pending',version:nextEntry.version}]});
await ok('coach','training_manage',{action:'mark_attendance',date:next,items:[{member_id:'m3',status:'remove'}]});
const daysPreview = await ok('coach','training_manage',{action:'update_days',dates:[many[0]],change:{notes:'合成預覽'},notify:false,preview:true});
await ok('coach','training_manage',{action:'update_days',dates:[many[0]],change:{notes:'合成變更'},notify:false});
await fails('coach','training_manage',{action:'update_days',dates:[many[0]],day_versions:daysPreview.day_versions,change:{notes:'合成預覽'},notify:false},409);
await fails('coach','training_manage',{action:'set_intention',date:next,member_id:'m1',response:'yes',version:0},409);

const trialDate = day(500);
const trialBoat = (name, memberId='m1', starts='07:00', ends='08:30') => ({name, rows:1, practice:{date:trialDate,venue:'合成碼頭',starts,ends},seats:[{side:'L',row:1,name:memberId==='m1'?'合成甲':'合成乙',memberId}]});
const conflictPair = [trialBoat('合成衝突甲'),trialBoat('合成衝突乙')];
const collision = await ok('coach','dispatch_import',{source:'structured',items:conflictPair});
assert.ok(collision.preview.every(item=>item.status===409 && item.warnings.length));
assert.deepEqual(collision.summary,{total:2,succeeded:0,failed:2,unprocessed:0,saved_not_published:0,complete:false});
const collisionSave = await ok('coach','dispatch_import',{source:'structured',mode:'save',items:conflictPair});
assert.ok(collisionSave.writes.every(item=>item.status===409 && !item.id));
const uniqueBoat = await ok('coach','dispatch_import',{source:'structured',mode:'save',items:[conflictPair[0]]});
assert.ok(uniqueBoat.writes[0].id);
assert.equal((await ok('coach','dispatch_import',{source:'structured',items:[conflictPair[1]]})).preview[0].status,409);
assert.ok(!(await ok('coach','dispatch_import',{source:'structured',items:[trialBoat('合成不重疊','m1','08:30','09:30')]})).preview[0].error);
assert.ok((await ok('coach','dispatch_import',{source:'structured',items:[trialBoat('合成同名','m1','10:00','11:00'),trialBoat('合成同名','m2','10:00','11:00')]})).preview.every(item=>item.status===409));

// ---- AI 唯讀智慧排船與練習準備 ----
assert.ok((await sections('coach','site_query')).includes('lineup_plan'));
assert.ok(!(await sections('plain','site_query')).includes('lineup_plan'));
const planArgs = { section:'lineup_plan', practice:{date:trialDate,venue:'合成碼頭',starts:'07:00',ends:'08:30'},plan_boats:[{name:'合成規劃船',rows:2}],member_ids:['m1','m2','m3'] };
const boatCount = row('SELECT count(*) n FROM dispatch_boats').n;
const suggestion = await ok('coach','site_query',planArgs);
assert.equal(row('SELECT count(*) n FROM dispatch_boats').n,boatCount,'試算不寫船次');
assert.deepEqual(suggestion.already_assigned.map(item=>item.member_id),['m1']);
assert.equal(suggestion.counts.newly_seated,2);
assert.ok(suggestion.boats[0].chart.includes('合成規劃船'));
assert.equal(suggestion.import_items[0].seats.length,2);
const planPreview = await ok('coach','dispatch_import',{source:'structured',items:suggestion.import_items});
assert.ok(!planPreview.preview[0].error, JSON.stringify(planPreview));
assert.equal(planPreview.preview[0].chart,suggestion.boats[0].chart);
await fails('plain','site_query',planArgs);
assert.equal((await ok('coach','site_query',{...planArgs,member_ids:undefined})).counts.newly_seated,0,'沒有明確參加者不自動排');
const nonoverlapping=await ok('coach','site_query',{...planArgs,practice:{...planArgs.practice,starts:'08:30',ends:'09:30'}});
assert.equal(nonoverlapping.counts.newly_seated,3,'不重疊可以二刷');
const fixed = await ok('coach','site_query',{...planArgs,practice:{...planArgs.practice,starts:'09:30',ends:'10:30'},plan_boats:[{name:'合成固定',rows:1,helmId:'m3',seats:[{row:1,side:'L',name:'合成甲',memberId:'m1'}]}]});
assert.equal(fixed.import_items[0].helmId,'m3');
assert.equal(fixed.import_items[0].seats.find(item=>item.side==='L').memberId,'m1');
assert.equal(fixed.import_items[0].seats.find(item=>item.side==='R').memberId,'m2');
assert.equal(fixed.counts.newly_seated,1);
const overflow = await ok('coach','site_query',{...planArgs,practice:{...planArgs.practice,starts:'10:30',ends:'11:30'},plan_boats:[{name:'合成滿船',rows:1}]});
assert.equal(overflow.counts.unseated,1);
assert.equal(new Set(overflow.import_items[0].seats.map(item=>item.memberId)).size,2);
const existingPlan = await ok('coach','site_query',{section:'lineup_plan',practiceId:uniqueBoat.writes[0].practiceId,plan_boats:[{id:uniqueBoat.writes[0].id,version:uniqueBoat.writes[0].version}],member_ids:['m1','m2','m3']});
assert.equal(existingPlan.import_items[0].id,uniqueBoat.writes[0].id);
assert.equal(existingPlan.import_items[0].seats.find(item=>item.side==='L').memberId,'m1');
assert.equal(existingPlan.counts.unseated,1);
assert.equal(row('SELECT count(*) n FROM dispatch_boats').n,boatCount);
const prep=await ok('coach','training_query',{section:'preparation',date:next});
assert.equal(prep.counts.yes,(await ok('coach','training_query',{section:'day',date:next})).counts.yes);
assert.ok(prep.nonresponses.every(item=>!('note' in item)));
assert.ok(Array.isArray(prep.going_without_publication));
await fails('plain','training_query',{section:'preparation',date:next});
// 兩艘滿船、同標籤、左右槳、已知及未知體重。標籤不會改為排船硬限制。
const largeIds=[];
for (let n=0;n<40;n++) {
  const id='plan-test-'+n; largeIds.push(id);
  db.prepare("INSERT INTO dispatch_members(id,name,nickname,weight,preference,active,serial_no) VALUES (?,?,?,?,?,1,?)").run(id,'合成建議姓名'+n,'合成規劃'+n,60+Math.floor(n/2)%10*2,n%2?'R':'L',2000+n);
}
const defaultRosterPage=await ok('boss','activity_query',{section:'activity',activity_id:outing.id,registration:'all'});
assert.equal(defaultRosterPage.members.length,20);
assert.ok(defaultRosterPage.total>20);
assert.equal(defaultRosterPage.nextOffset,20);
const followingRosterPage=await ok('boss','activity_query',{section:'activity',activity_id:outing.id,registration:'all',offset:20});
assert.equal(followingRosterPage.total,defaultRosterPage.total);
assert.ok(followingRosterPage.members.every(member=>!defaultRosterPage.members.some(prior=>prior.member_id===member.member_id)));
for (const [name,ids] of [['合成甲組',largeIds.slice(0,20)],['合成乙組',largeIds.slice(20)]]) {
  const tag=(await ok('coach','shared_manage',{action:'add_tag',fields:{name}})).items.find(item=>item.name===name);
  await ok('coach','shared_manage',{action:'tag_members',id:tag.id,add:ids});
}
const largeArgs={section:'lineup_plan',practice:{date:day(502),venue:'合成碼頭',starts:'07:00',ends:'08:30'},plan_boats:[{name:'合成甲船',rows:10},{name:'合成乙船',rows:10}],member_ids:largeIds,keep_tags:true};
queries=0;
const large=await ok('coach','site_query',largeArgs);
assert.ok(queries<15,'排船試算不能逐人查詢資料庫：'+queries);
assert.equal(large.counts.newly_seated,40);
assert.equal(new Set(large.import_items.flatMap(item=>item.seats.map(seat=>seat.memberId))).size,40);
assert.ok(large.boats.every(item=>item.occupied===20&&Math.abs(item.weights.difference)<=10&&item.warnings.length===0),JSON.stringify(large.boats));
assert.ok(large.import_items.every(item=>new Set(item.seats.map(seat=>Number(seat.memberId.slice(10))<20)).size===1),'相同標籤聚在一船');
assert.ok((await ok('coach','dispatch_import',{source:'structured',items:large.import_items})).preview.every(item=>!item.error));
db.prepare('UPDATE dispatch_members SET weight=NULL WHERE id=?').run(largeIds[0]);
const missingWeight=await ok('coach','site_query',largeArgs);
assert.equal(missingWeight.boats.reduce((sum,boat)=>sum+boat.weights.missing,0),1,'未知體重不自行猜造');
assert.equal(row('SELECT count(*) n FROM dispatch_boats').n,boatCount,'全程不寫入');
const savedPlan=await ok('coach','dispatch_import',{source:'structured',mode:'save',items:missingWeight.import_items});
assert.equal(savedPlan.writes.length,2);
assert.ok(savedPlan.writes.every(item=>item.id),JSON.stringify(savedPlan));
assert.equal(row('SELECT count(*) n FROM dispatch_boats').n,boatCount+2,'確認後才由原匯入工具儲存');
// 第三批：第一筆缺 version 不可讓後面的船靜默消失；隱藏快照不能誤算為已公布。
const [firstPlan,secondPlan]=savedPlan.writes;
const publishPlan=boat=>({action:'publish',id:boat.id,version:boat.version,practiceVersion:boat.practiceVersion,visible:true,notify:false});
const mixedPublish=await ok('coach','dispatch_manage',{items:[{...publishPlan(firstPlan),version:undefined},{...publishPlan(secondPlan),visible:false}]});
assert.deepEqual(mixedPublish.results.map(item=>item.index),[0,1]);
assert.equal(mixedPublish.results[0].status,400);
assert.ok(mixedPublish.results[1].snapshotId);
assert.deepEqual(mixedPublish.summary,{total:2,succeeded:1,failed:1,unprocessed:0,saved_not_published:0,complete:false});
const planQuery=async (section,status)=>(await ok('coach','site_query',{section,status,from:day(502),to:day(502)})).items;
assert.deepEqual((await planQuery('boats','draft')).map(item=>item.id),[firstPlan.id]);
assert.deepEqual((await planQuery('lineups','hidden')).map(item=>[item.id,item.publication_state]),[[secondPlan.id,'hidden']]);
assert.equal((await planQuery('boats','published')).length,0);
assert.equal((await planQuery('boats','unpublished')).length,2);
const duplicatePublish=await ok('coach','dispatch_manage',{items:[publishPlan(firstPlan),publishPlan(firstPlan),publishPlan(secondPlan)]});
assert.deepEqual(duplicatePublish.results.map(item=>[item.index,item.status]),[[0,400],[1,400],[2,400]]);
assert.equal(duplicatePublish.summary.failed,3);
assert.equal((await planQuery('boats','unpublished')).length,2);
assert.ok((await boatItems([publishPlan(firstPlan)]))[0].snapshotId);
assert.deepEqual((await planQuery('lineups','published')).map(item=>[item.id,item.publication_state]),[[firstPlan.id,'published']]);
const badFields=await boatItems([{action:'saveBoat',id:firstPlan.id,version:firstPlan.version,fields:{seats:[]},seatChanges:[{row:1,side:'L',remove:true}]}]);
assert.equal(badFields[0].status,400);
assert.match(badFields[0].error,/其中一項/);
const badPractice=await boatItems([{action:'saveBoat',id:firstPlan.id,version:firstPlan.version,fields:{practiceId:firstPlan.practiceId,practice:largeArgs.practice}}]);
assert.equal(badPractice[0].status,400);
assert.match(badPractice[0].error,/擇一/);
const importBoth=await ok('coach','dispatch_import',{source:'structured',items:[{...missingWeight.import_items[0],practiceId:firstPlan.practiceId}]});
assert.equal(importBoth.preview[0].status,400);
const cancelledImport=await ok('coach','dispatch_import',{source:'structured',mode:'publish',visible:true,notify:false,items:[{name:'合成取消日草稿',rows:1,practice:{date:later,venue:'合成碼頭',starts:'15:00',ends:'16:00'},seats:[]}]});
assert.ok(cancelledImport.writes[0].id,'公布失敗草稿仍保存');
assert.equal(cancelledImport.writes[0].published.status,409);
assert.equal(cancelledImport.summary.saved_not_published,1);
assert.equal(cancelledImport.summary.complete,false);
assert.ok(cancelledImport.writes[0].version);
// 免費 D1 查詢額度不足時明確區分已成功與未執行，續送未執行項目，不能重建已成功者。
const batchBoats=Array.from({length:30},(_,i)=>({action:'saveBoat',fields:{name:'合成批次驗收'+i,rows:1,practice:{date:day(503),venue:'合成碼頭',starts:'07:00',ends:'08:30'},seats:[]}}));
const chunked=await ok('coach','dispatch_manage',{items:batchBoats});
assert.equal(chunked.results.length,batchBoats.length);
assert.ok(chunked.summary.succeeded>0 && chunked.summary.unprocessed>0,JSON.stringify(chunked.summary));
assert.equal(chunked.summary.failed,0);
const pending=chunked.results.filter(item=>item.unprocessed);
assert.equal(pending.length,chunked.summary.unprocessed);
const testCount=()=>row("SELECT count(*) n FROM dispatch_boats WHERE name_key LIKE '合成批次驗收%'").n;
assert.equal(testCount(),chunked.summary.succeeded);
const rest=await ok('coach','dispatch_manage',{items:pending.map(item=>batchBoats[item.index])});
assert.equal(rest.summary.failed,0);
assert.equal(testCount(),chunked.summary.succeeded+rest.summary.succeeded);

const publishedCover = (await ok('fun','activity_query',{section:'activity',activity_id:coverDraft.id})).activity;
const removeCover = {action:'remove_cover',activity_id:coverDraft.id,version:publishedCover.version};
await fails('officer','activity_manage',removeCover,403);
await fails('fun','activity_manage',{...removeCover,version:replacement.version},409);
assert.equal((await ok('fun','activity_manage',removeCover)).activity.has_cover,false);
assert.equal(covers.size,0);
assert.equal((await raw(coverPath,{headers:{Cookie:cookies.member}})).status,404);

// ---- MCP 1.5.0：實際公布快照、單筆活動與批次缺版本 ----
const ownOrderWeb=(await site('money','/api/activities/'+shop.id)).activity;
const ownOrderMcp=(await outings('money',{id:shop.id})).items[0];
assert.deepEqual(ownOrderMcp.my_order,ownOrderWeb.my_order);
assert.ok(ownOrderMcp.my_order.length);
for (const key of ['my_version','can_join','can_decline']) assert.equal(ownOrderMcp[key],ownOrderWeb[key],key);
assert.equal(ownOrderMcp.has_cover,Boolean(ownOrderWeb.cover_url));
assert.ok(!('my_order' in (await outings('plain',{id:shop.id})).items[0]));
// 活動列表的最近 200 筆上限不影響指定舊活動。
db.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<201) INSERT INTO activities(id,kind,title,status,start_date,registration_closes_at,created_at,updated_at) SELECT 'synthetic-overflow-'||i,'general','合成大量活動','published','2099-01-01','2098-12-31T12:00:00Z','t','t' FROM n");
assert.ok(!(await outings('money')).items.some(item=>item.id===shop.id));
assert.deepEqual((await outings('money',{id:shop.id})).items[0].my_order,ownOrderWeb.my_order);
db.exec("DELETE FROM activities WHERE id LIKE 'synthetic-overflow-%'");
const regWeb=(await site('fun','/api/admin/activities/'+shop.id)).members.find(item=>item.member_id==='m2');
const regMcp=(await ok('fun','activity_query',{section:'activity',activity_id:shop.id,registration:'all',q:'m2'})).members.find(item=>item.member_id==='m2');
for (const key of ['active','registered','by_staff','updated_at']) assert.equal(regMcp[key],regWeb[key],key);
const raceWeb=(await site('boss','/api/admin/races')).races.find(item=>item.id===uuid(70));
const raceMcp=(await ok('boss','race_query',{section:'races',race_id:uuid(70)})).items[0];
assert.equal(raceMcp.activity_status,raceWeb.activity_status);
assert.ok('activity_status' in raceMcp);
const oldPractice=(await ok('coach','site_query',{section:'lineups',id:firstPlan.id,status:'published'})).items[0];
const changedName='合成公布後改名';
assert.equal((await boatItems([{action:'saveBoat',id:firstPlan.id,version:oldPractice.version,fields:{name:changedName}}]))[0].status,undefined);
const publishedAgain=(await ok('coach','site_query',{section:'lineups',id:firstPlan.id,status:'published'})).items[0];
const draftAgain=(await ok('coach','site_query',{section:'lineups',id:firstPlan.id,view:'draft',status:'published'})).items[0];
assert.deepEqual([publishedAgain.name,publishedAgain.content_view,publishedAgain.publication_state,draftAgain.name,draftAgain.content_view],[oldPractice.name,'published','changed',changedName,'draft']);
assert.ok(publishedAgain.version>oldPractice.version);
assert.equal(publishedAgain.version,draftAgain.version);
assert.equal(publishedAgain.chart,oldPractice.chart);
assert.equal((await ok('coach','site_query',{section:'boats',name:changedName,view:'published'})).items.length,0);
assert.equal((await ok('coach','site_query',{section:'boats',practiceId:oldPractice.practiceId,view:'published'})).items[0].id,oldPractice.id);
const history=(await ok('coach','site_query',{section:'snapshots',id:publishedAgain.snapshotId})).items[0];
assert.equal(history.current_visible,true);
assert.equal(history.data.boat.name,publishedAgain.name);
assert.equal((await boatItems([{action:'savePractice',id:draftAgain.practiceId,version:draftAgain.practiceVersion,fields:{date:day(504)}}]))[0].status,undefined);
const shiftedDraft=(await ok('coach','site_query',{section:'lineups',id:firstPlan.id,view:'draft'})).items[0];
assert.equal(shiftedDraft.date,day(504));
assert.equal((await ok('coach','site_query',{section:'lineups',id:firstPlan.id,view:'published',from:day(502),to:day(502)})).items[0].date,day(502));
assert.equal((await ok('coach','site_query',{section:'lineups',id:firstPlan.id,view:'published',from:day(504)})).items.length,0);
assert.equal((await boatItems([{...publishPlan(shiftedDraft),visible:false}]))[0].status,undefined);
assert.equal((await ok('coach','site_query',{section:'lineups',id:firstPlan.id,view:'published'})).items.length,0);
const former=(await ok('coach','site_query',{section:'snapshots',id:history.id})).items[0];
assert.equal(former.current_visible,false);
assert.equal(former.visible,true,'歷史快照不等於目前公布');
await fails('coach','site_query',{section:'lineups',view:'published',status:'draft'},400);
const guardMember=memberRow('m1');
const guarded=await ok('boss','member_manage',{items:[{nickname:'合成重新稽核新增'},{id:'m1',nickname:'合成不該直接改'}]});
assert.deepEqual(guarded.summary,{total:2,succeeded:1,failed:1,unprocessed:0,saved_not_published:0,complete:false});
assert.equal(guarded.results[1].status,400);
assert.deepEqual(memberRow('m1'),guardMember);
const tagResult=(await ok('plain','site_query',{section:'members',tag_id:teamTag.id,limit:100})).items;
const includedTag=(await ok('plain','site_query',{section:'tags',id:teamTag.id})).items[0];
assert.deepEqual(tagResult.map(m=>m.id).sort(),includedTag.members.map(m=>m.member_id).sort());
const textOnly=await ok('coach','site_query',{...planArgs,practice:{...planArgs.practice,starts:'13:00',ends:'14:00'},plan_boats:[{name:'合成外援船',rows:2,coach:'合成外援教練',helm:'合成外援舵手',seats:[{row:1,side:'L',name:'合成外援槳手',other:true}]}]});
assert.deepEqual(textOnly.boats[0].unlinked.map(item=>item.slot).sort(),['L1','coach','helm']);
assert.equal(textOnly.counts.unlinked,3);
env.AI=fakeTranslationAI;
const translationRace=await ok('boss','race_manage',{action:'create_race',name:'合成翻譯賽事'});
const linkedActivity=(await ok('boss','activity_manage',{action:'create',kind:'race',title:'合成連結賽事',race_id:translationRace.id,start_date:day(40),registration_closes_at:day(39)+'T12:00'})).activity;
const raceForUpdate=(await ok('boss','race_query',{section:'races',race_id:translationRace.id})).items[0];
await ok('boss','race_manage',{action:'update_race',race_id:raceForUpdate.id,version:raceForUpdate.version,name:'合成賽事同步改名'});
const transRead=await ok('boss','site_query',{section:'translations',kind:'activity',id:linkedActivity.id});
assert.equal(transRead.source.title,'合成賽事同步改名');
assert.deepEqual(transRead.translations.map(t=>t.status),Array(4).fill('pending'));
const translatedActivityRow=(await ok('boss','activity_query',{section:'activity',activity_id:linkedActivity.id})).activity;
await ok('boss','activity_manage',{action:'set_status',activity_id:linkedActivity.id,version:translatedActivityRow.version,status:'published',notify:false});
const ownRaceWeb=(await site('money','/api/activities/'+linkedActivity.id)).activity;
const ownRaceMcp=(await outings('money',{id:linkedActivity.id})).items[0];
assert.deepEqual(ownRaceMcp.race,ownRaceWeb.race);
assert.ok(ownRaceMcp.race && !('race' in (await outings('plain',{id:linkedActivity.id})).items[0]));
assert.equal((await ok('boss','race_query',{section:'races',race_id:translationRace.id})).items[0].activity_status,'published');
delete env.AI;
for (const perm of ['training','dispatch']) {
  db.prepare('INSERT INTO account_roles(account_id,role_code) VALUES (?,?)').run(idOf('plain'),perm);
  const result=await ok('plain','training_query',{section:'preparation',date:next});
  assert.equal(Boolean(result.boats),perm==='dispatch');
  assert.equal(Boolean(result.lineups_unavailable),perm==='training');
  db.prepare('DELETE FROM account_roles WHERE account_id=? AND role_code=?').run(idOf('plain'),perm);
}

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
console.log('通過：授權流程、PKCE 與一次性代碼、權杖換發與作廢、依帳號權限列出與使用工具、練習出席與活動的查詢和修改、繳費狀態與費率試算、排船與公告的通知、譯文、錯誤訊息、本人紀錄與中斷連線。');
