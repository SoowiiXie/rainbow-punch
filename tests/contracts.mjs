// 以實際 Worker 回應建立小型契約基準，而不是從說明文件推測。
// 只儲存欄位、型別與 MCP Schema，不儲存任何資料值、時間、帳號或權杖。
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createPreview } from '../scripts/preview/local.mjs';
import { fixtureMcpHeaders } from './mcp-fixture.mjs';

const baseline = new URL('./contracts/interfaces.json', import.meta.url);
const update = process.argv.includes('--update');
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, stable(value[key])])) : value;
// 只忽略 Schema 的文案；型別、必填、enum、巢狀欄位及限制都保留。
function schema(value) {
  if (Array.isArray(value)) return value.map(schema);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== 'description' && key !== 'title').map(([key, val]) =>
    [key, key === 'properties' ? Object.fromEntries(Object.entries(val).map(([name, spec]) => [name, schema(spec)])) : ['required','enum','type'].includes(key) && Array.isArray(val) ? [...val].sort() : schema(val)]));
}
const type = value => Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
// 欄位及型別（巢狀一層、陣列自身）；陣列項目與業務行為由既有模組測試保障。
const shape = (value, depth = 1) => type(value) === 'object' && depth >= 0
  ? Object.fromEntries(Object.entries(value).map(([key, val]) => [key, shape(val, depth - 1)])) : type(value);

// 固定業務日期，避免 CI 在不同月份跑出不同樣本型別；實際值永不寫入基準。
const RealDate = Date;
const fixedNow = RealDate.parse('2027-01-04T04:00:00Z');
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [fixedNow])); }
  static now() { return fixedNow; }
};
const fetchLocal = globalThis.fetch;
let auth;
const preview = await createPreview({ setupFixture: db => { auth = fixtureMcpHeaders(db, 'preview-cap'); } });
const data = { mcp_schema: {}, api: {}, mcp_results: {} };
try {
  const request = async (path, opts = {}) => {
    const res = await fetchLocal(preview.origin + path, opts);
    assert.equal(res.status, 200, path + ': HTTP ' + res.status);
    return { body: await res.json(), headers: res.headers };
  };
  async function login(user) {
    const { body, headers } = await request('/api/session', { method: 'POST', headers: { Origin: preview.origin, 'Content-Type': 'application/json' }, body: JSON.stringify(preview.login(user)) });
    data.api['POST /api/session (' + user + ')'] = shape(body);
    return headers.getSetCookie()[0].split(';')[0];
  }
  const member = await login('syn-member-001'), admin = await login('preview-cap');
  for (const [path, cookie] of [
    ['/api/version', null], ['/api/notices', null], ['/api/session', member],
    ['/api/me/home', member], ['/api/me/boats', member], ['/api/me/calendar?from=' + preview.dates.friday + '&to=' + preview.dates.nextPractice, member],
    ['/api/me/training', member], ['/api/me/training/stats', member], ['/api/fees', member],
    ['/api/activities', member], ['/api/notifications/count', member],
    ['/api/admin/accounts', admin], ['/api/admin/training/seasons', admin],
    ['/api/admin/activities', admin], ['/api/admin/dispatch/state', admin],
  ]) {
    const { body, headers } = await request(path, cookie ? { headers: { Cookie: cookie } } : {});
    if (path === '/api/version') {
      assert.match(body.commit, /^(?:[a-f0-9]{40}|unknown)$/);
      let head;
      try { head = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore','pipe','ignore'] }).trim(); } catch {}
      if (head) assert.equal(body.commit, head, '部署識別應來自實際 build 的 commit');
      assert.match(headers.get('Cache-Control'), /no-store/);
    }
    const key = 'GET ' + path.replace(/\d{4}-\d{2}-\d{2}/g, 'DATE');
    data.api[key] = shape(body, path === '/api/me/home' ? 0 : 1);
    // 樣本有內容的核心清單也檢查第一筆的欄位，不把清單筆數與資料值鎖死。
    const listFields = { '/api/notices':'notices', '/api/me/boats':'boats', '/api/activities':'activities',
      '/api/admin/accounts':'accounts', '/api/admin/training/seasons':'seasons', '/api/admin/activities':'activities',
      '/api/admin/dispatch/state':'members' };
    const list = listFields[path];
    if (list && body[list]?.length) data.api[key + ' [' + list + ' item]'] = shape(body[list][0], 0);
  }
  async function rpc(method, params) {
    const { body } = await request('/mcp', { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    assert.ok(body.result && !body.error && !body.result.isError, method + ' ' + JSON.stringify(params) + '：' + JSON.stringify(body.error ?? body.result?.content));
    return body.result;
  }
  for (const tool of (await rpc('tools/list')).tools) data.mcp_schema[tool.name] = { inputSchema: schema(tool.inputSchema), ...(tool.outputSchema ? { outputSchema: schema(tool.outputSchema) } : {}), readOnly: !!tool.annotations?.readOnlyHint };
  for (const [name, args] of [
    ['site_query', { section: 'overview' }], ['site_query', { section: 'settings' }], ['site_query', { section: 'line_groups' }],
    ['site_query', { section: 'members', limit: 1 }], ['site_query', { section: 'boats', limit: 1 }],
    ['site_query', { section: 'notices', limit: 1 }], ['account_query', { role: 'staff', limit: 1 }],
    ['account_query', { line_attendance_eligible: true }], ['fee_query', { section: 'items', limit: 1 }],
    ['training_query', { section: 'seasons' }], ['activity_query', { section: 'activities', limit: 1 }],
    ['race_query', { section: 'races' }], ['feedback_query', {}],
  ]) {
    const result = await rpc('tools/call', { name, arguments: args });
    const payload = JSON.parse(result.content[0].text);
    if (args.limit === 1 && Array.isArray(payload.items)) assert.ok(payload.items.length <= 1, name + ' limit 未生效');
    const key = name + ' ' + (args.section ?? (args.line_attendance_eligible ? 'line_attendance_eligible' : args.role ?? ''));
    data.mcp_results[key] = shape(payload);
    if (Array.isArray(payload.items) && payload.items.length) data.mcp_results[key + ' [item]'] = shape(payload.items[0], 0);
  }
} finally { await preview.close(); globalThis.Date = RealDate; }
const actual = stable(data);
// 每條工具／路由各一行，方便 git diff，不為純文案與 key 順序改動製造噪音。
const output = '{\n' + Object.entries(actual).map(([group, entries]) =>
  '  ' + JSON.stringify(group) + ': {\n' + Object.entries(entries).map(([key, value]) => '    ' + JSON.stringify(key) + ': ' + JSON.stringify(value)).join(',\n') + '\n  }').join(',\n') + '\n}\n';
if (update) { writeFileSync(baseline, output); console.log('已更新契約基準，請核對 git diff。'); }
else {
  const expected = JSON.parse(readFileSync(baseline, 'utf8'));
  const changes = [];
  for (const group of Object.keys(actual)) for (const key of new Set([...Object.keys(actual[group]), ...Object.keys(expected[group] ?? {})])) {
    if (JSON.stringify(actual[group][key]) !== JSON.stringify(expected[group]?.[key])) changes.push(group + '：' + key);
  }
  assert.deepEqual(changes, [], 'API／MCP 契約變更：\n' + changes.join('\n') + '\n若為已協調的變更，執行 npm run contract:update，檢查差異再提交。');
  console.log('API／MCP 契約符合基準。');
}
