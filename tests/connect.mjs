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
const people = { boss: ['super'], admin: ['admin', 'administration'], coach: ['admin', 'training', 'dispatch'], money: ['admin', 'finance'], officer: ['admin'], plain: ['admin'], member: ['member'] };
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
const expected = { admin: ['site_query', 'content_manage'], coach: ['site_query', 'dispatch_manage', 'dispatch_import'], money: ['site_query', 'fee_query', 'fee_manage'], officer: ['site_query', 'race_query', 'race_manage'], plain: ['site_query'],
  boss: ['site_query', 'content_manage', 'member_manage', 'dispatch_manage', 'dispatch_import', 'account_query', 'account_manage', 'race_query', 'race_manage', 'fee_query', 'fee_manage', 'site_export'] };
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
assert.ok((await callTool('officer', 'race_query', { section: 'entries', race_id: uuid(71) })).failed);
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
console.log('通過：授權流程、PKCE 與一次性代碼、權杖換發與作廢、依帳號權限列出與使用工具、本人紀錄與中斷連線。');
