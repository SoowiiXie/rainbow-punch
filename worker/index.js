const encoder = new TextEncoder();
const cookieName = '__Host-rp_session';
const sessionLifetime = 12 * 60 * 60 * 1000;
const hashRounds = 100000;
const categories = ['練習通知', '隊務公告', '聚餐活動', '新生招募', '其他'];
const privateHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requireValue(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { ...privateHeaders, ...headers } });
}

const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
const random = bytes => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const timestamp = () => new Date().toISOString();

function sql(db, statement, ...values) {
  const prepared = db.prepare(statement);
  return values.length ? prepared.bind(...values) : prepared;
}

function fixedEqual(a, b) {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

async function passwordHash(password, salt = random(16), rounds = hashRounds) {
  const rawSalt = Uint8Array.from(salt.match(/../g), pair => parseInt(pair, 16));
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: rawSalt, iterations: rounds, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2-sha256$' + rounds + '$' + salt + '$' + hex(bits);
}

function usernameOf(value) {
  const username = typeof value === 'string' ? value.trim().toLowerCase() : '';
  requireValue(/^[a-z][a-z0-9_-]{2,31}$/.test(username), 400, '帳號須以英文字母開頭，長度 3–32 字元，可用小寫英數、底線或連字號。');
  return username;
}

function validatePassword(value) {
  requireValue(typeof value === 'string' && value.length >= 4 && value.length <= 128, 400, '密碼長度須為 4–128 字元。');
  return value;
}

function requiredText(value, max, label) {
  requireValue(typeof value === 'string' && value.trim() && value.length <= max, 400, label + '須填寫，最多 ' + max + ' 字。');
  return value.trim();
}

function sessionCookie(token, maxAge) {
  return cookieName + '=' + token + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Strict';
}

async function issueSession(db, account) {
  const token = random(32);
  const now = Date.now();
  await db.batch([
    sql(db, 'DELETE FROM sessions WHERE expires_at <= ?', now),
    sql(db, 'INSERT INTO sessions VALUES (?, ?, ?, ?)', await digest(token), account.id, account.auth_version, now + sessionLifetime),
  ]);
  return json({ account: accountView(account) }, 200, { 'Set-Cookie': sessionCookie(token, sessionLifetime / 1000) });
}

function accountView(account) {
  return { id: account.id, username: account.username, position: account.position, role: account.role, active: Boolean(account.active), mustChange: Boolean(account.must_change), version: account.version, createdAt: account.created_at, updatedAt: account.updated_at };
}

async function getSession(db, request) {
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) return null;
  return sql(db, 'SELECT a.*, s.token_hash FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ? AND a.active = 1 AND a.auth_version = s.auth_version', await digest(token), Date.now()).first();
}

function audit(db, actor, action, target) {
  return sql(db, 'INSERT INTO audit_log(actor, occurred_at, action, target) VALUES (?, ?, ?, ?)', actor, timestamp(), action, target);
}

// Same-origin guard for state-changing requests. Mobile browsers vary:
// some omit Origin on same-origin form posts, some send an http Origin
// behind the https site, and Sec-Fetch-Site may be same-site rather than
// same-origin. Accept same host (any scheme) or same-origin/same-site;
// cross-site is always rejected. The 403 carries origin/sec-fetch-site
// values for diagnosis (no sensitive data).
function requireSameOrigin(request) {
  const origin = request.headers.get('Origin');
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  let originHost = null;
  try { originHost = origin ? new URL(origin).host : null; } catch { originHost = null; }
  const allowed = secFetchSite !== 'cross-site' && (originHost
    ? originHost === new URL(request.url).host
    : (!secFetchSite || secFetchSite === 'same-origin' || secFetchSite === 'same-site'));
  const clean = value => String(value ?? '無').replace(/[^\x20-\x7e]/g, '').slice(0, 120);
  requireValue(allowed, 403, '請從本站操作。（origin: ' + clean(origin) +
    '；sec-fetch-site: ' + clean(secFetchSite) + '）');
}

async function bodyOf(request, maxLength = 16000) {
  requireSameOrigin(request);
  requireValue(request.headers.get('Content-Type')?.split(';')[0] === 'application/json', 415, '需要 JSON 請求。');
  const raw = await request.text();
  requireValue(raw.length <= maxLength, 413, '內容過長。');
  let body;
  try { body = JSON.parse(raw); } catch { throw new RequestError(400, 'JSON 格式有誤。'); }
  requireValue(body && typeof body === 'object' && !Array.isArray(body), 400, '資料格式有誤。');
  return body;
}

async function rateLimit(db, scopes) {
  const now = Date.now();
  const resetAt = now + 10 * 60 * 1000;
  const entries = await db.batch([
    sql(db, 'DELETE FROM login_limits WHERE until <= ?', now),
    ...scopes.map(([scope, max]) => sql(db, 'INSERT INTO login_limits VALUES (?, 1, ?) ON CONFLICT(scope) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ? RETURNING attempts', scope, resetAt, max)),
  ]);
  requireValue(entries.slice(1).every(entry => entry.results.length), 429, '嘗試次數過多，請 10 分鐘後再試。');
}

async function login(db, request, body) {
  const username = usernameOf(body.username);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const scope = 'account:' + username;
  await rateLimit(db, [[scope, 8], ['ip:' + ip, 40]]);
  requireValue(typeof body.password === 'string' && body.password.length <= 128, 401, '帳號或密碼有誤。');
  const account = await sql(db, 'SELECT * FROM accounts WHERE username = ?', username).first();
  const [, rounds, salt] = (account?.password_hash ?? 'pbkdf2-sha256$100000$00000000000000000000000000000000').split('$');
  const candidate = await passwordHash(body.password, salt, Number(rounds));
  requireValue(account?.active && fixedEqual(candidate, account.password_hash), 401, '帳號或密碼有誤。');
  await sql(db, 'DELETE FROM login_limits WHERE scope = ?', scope).run();
  return issueSession(db, account);
}

async function setup(db, env, request, body) {
  requireValue(env.BOOTSTRAP_CODE && !(await sql(db, 'SELECT 1 FROM accounts LIMIT 1').first()), 409, '首次設定已關閉。');
  await rateLimit(db, [['setup:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 8]]);
  requireValue(typeof body.code === 'string' && fixedEqual(body.code, env.BOOTSTRAP_CODE), 403, '設定碼有誤。');
  const username = usernameOf(body.username);
  const id = crypto.randomUUID();
  const hash = await passwordHash(validatePassword(body.password));
  const results = await db.batch([
    sql(db, "INSERT INTO accounts (id,username,position,role,active,password_hash,must_change,created_at,updated_at) SELECT ?,?,'超級管理員','super',1,?,1,?,? WHERE NOT EXISTS (SELECT 1 FROM accounts)", id, username, hash, timestamp(), timestamp()),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'account.bootstrap',? WHERE changes() = 1", username, timestamp(), username),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '首次設定已關閉。');
  return json({ ok: true }, 201);
}

async function changePassword(db, account, body) {
  const [, rounds, salt] = account.password_hash.split('$');
  requireValue(typeof body.current === 'string' && body.current.length <= 128 &&
    fixedEqual(await passwordHash(body.current, salt, Number(rounds)), account.password_hash), 403, '目前密碼有誤。');
  const next = validatePassword(body.password);
  requireValue(next !== body.current, 400, '新密碼須與目前密碼不同。');
  const results = await db.batch([
    sql(db, 'UPDATE accounts SET password_hash = ?, must_change = 0, auth_version = auth_version + 1, version = version + 1, updated_at = ? WHERE id = ? AND auth_version = ?', await passwordHash(next), timestamp(), account.id, account.auth_version),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'account.password_changed',? WHERE changes() = 1", account.username, timestamp(), account.username),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '帳號狀態已變更，請重新登入。');
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

async function api(request, env, url) {
  const db = env.DB;
  const path = url.pathname;
  const method = request.method;
  if (path === '/api/fees') return publicFeeApi(request,env,url,method);
  if (path === '/api/notices' && method === 'GET') {
    const requested = url.searchParams.get('theme');
    const theme = requested === 'campaign' && (await readThemes(db)).campaign_enabled ? 'campaign' : 'official';
    return json({ notices: await publicNotices(db, theme) });
  }
  if (path === '/api/river' && method === 'GET') return json({ cameras: await cameraList(env, true) });
  if (path === '/api/river/cards' && method === 'GET') return json({
    html: riverCameraContent(await cameraList(env, true), url.origin),
  });
  if (path === '/api/dispatch' && method === 'GET') return json(await publicDispatch(db, url));
  if (method === 'POST' && path === '/api/session') return login(db, request, await bodyOf(request));
  if (method === 'POST' && path === '/api/setup') return setup(db, env, request, await bodyOf(request));
  const account = await getSession(db, request);
  requireValue(account, 401, '請先登入。');
  if (path === '/api/session' && method === 'GET') return json({ account: accountView(account) });
  if (path === '/api/logout' && method === 'POST') {
    await bodyOf(request);
    await sql(db, 'DELETE FROM sessions WHERE token_hash = ?', account.token_hash).run();
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
  }
  if (path === '/api/password' && method === 'POST') return changePassword(db, account, await bodyOf(request));
  requireValue(!account.must_change, 403, '請先修改初始密碼。');
  if (path === '/api/admin/theme') {
    requireValue(account.role === 'super', 403, '僅超級管理員可管理首頁主題。');
    if (method === 'GET') return json(themeView(await readThemes(db)));
    if (method === 'PATCH') return json(await writeThemes(db, await bodyOf(request), account));
    throw new RequestError(405, '此操作不適用。');
  }
  const profilePurge = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/purge$/);
  if (profilePurge) {
    requireValue(account.role === 'super', 403, '僅超級管理員可管理隊員資料。');
    throw new RequestError(405, '清除賽務資料已停用，請使用停用隊員功能。');
  }
  const profileLine = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/line-binding$/);
  if (profileLine) return memberLineUnbindApi(db, method, decodeURIComponent(profileLine[1]), account);
  const profileAttachments = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/attachments(?:\/([a-f0-9-]{36}))?$/);
  if (profileAttachments) return memberAttachmentsApi(request, env, method,
    decodeURIComponent(profileAttachments[1]), account, profileAttachments[2]);
  const profileRaces = path.match(/^\/api\/admin\/member-profiles\/([^/]+)\/races$/);
  if (profileRaces) return memberRacesApi(request, db, method,
    decodeURIComponent(profileRaces[1]), account);
  const profiles = path.match(/^\/api\/admin\/member-profiles(?:\/([^/]+))?$/);
  if (profiles) return memberProfileApi(request, db, method,
    profiles[1] ? decodeURIComponent(profiles[1]) : null, account);
  const feeFinance = path.match(/^\/api\/admin\/fees\/([a-f0-9-]{36})\/entries\/([^/]+)\/payment$/);
  if(feeFinance) return feeFinanceApi(request,env,account,method,feeFinance[1],decodeURIComponent(feeFinance[2]));
  const feeProof = path.match(/^\/api\/admin\/fees\/([a-f0-9-]{36})\/entries\/([^/]+)\/proof$/);
  if(feeProof) return feeProofApi(request,env,account,method,feeProof[1],decodeURIComponent(feeProof[2]));
  const feeExport = path.match(/^\/api\/admin\/fees\/([a-f0-9-]{36})\/export$/);
  if(feeExport) return feeCsvExport(env,account,method,feeExport[1]);
  const fees = path.match(/^\/api\/admin\/fees(?:\/(settings|methods|[a-f0-9-]{36})(?:\/([^/]+)(?:\/([^/]+))?)?)?$/);
  if (fees) return feeManageApi(request,env,method,account,fees[1],fees[2],fees[3] ? decodeURIComponent(fees[3]) : null);
  if (path === '/api/admin/races/seed-demo') return raceSeedDemoApi(request, db, method, account);
  const races = path.match(/^\/api\/admin\/races(?:\/([a-f0-9-]{36})(?:\/(fields|entries|links|officers|export|submission|attachments|purge-supplements)(?:\/([a-f0-9-]{36})(?:\/(values|attachments))?)?)?)?$/);
  if (races) return raceApi(request, env, method, races[1], account,
    races[2] ? { type: races[2], id: races[3] ?? null, sub: races[4] ?? null } : undefined);
  if (path === '/api/admin/river') return manageRiver(request, env, account);
  if (path === '/api/admin/export' && method === 'GET') return exportBusiness(env, account);
  if (path.startsWith("/api/admin/dispatch/")) return dispatchApi(request, env, url, account);
  return manage(request, db, path, method, account);
}


const decodeRelayBase64 = value => Uint8Array.from(atob(value), char => char.charCodeAt(0));

async function relayMcp(request, env) {
  const fail = (status, message) => json({ error: message }, status);
  if (env.RP_CLOUDFLARE_HOSTED !== '1' || !env.RP_MCP_RELAY_ORIGIN || !env.RP_MCP_RELAY_PUBLIC_KEY) {
    return fail(404, '未啟用 Sites 轉接。');
  }
  const relayAudience = new URL('/_sites/mcp', env.RP_MCP_RELAY_ORIGIN).href;
  const proof = request.headers.get('X-RP-Relay-Proof') ?? '';
  const parts = /^(\d{13})\.([a-f0-9]{32})\.([A-Za-z0-9+/]{86}==)$/.exec(proof);
  if (request.method !== 'POST' || request.url !== relayAudience || !parts ||
      Math.abs(Date.now() - Number(parts[1])) > 60_000) return fail(401, '需要有效的 Sites 轉接授權。');
  const raw = await request.text();
  if (raw.length > 350000) return fail(413, 'MCP 請求過大。');
  const key = await crypto.subtle.importKey('spki', decodeRelayBase64(env.RP_MCP_RELAY_PUBLIC_KEY),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const message = [relayAudience, parts[1], parts[2], raw].join('\n');
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key,
      decodeRelayBase64(parts[3]), encoder.encode(message))) return fail(401, 'Sites 轉接簽章無效。');
  let input;
  try { input = JSON.parse(raw); } catch { return fail(400, 'MCP 請求格式無效。'); }
  if (input?.jsonrpc !== '2.0' || input.method !== 'tools/call') return fail(400, '只接受 Sites MCP 工具呼叫。');
  const tool = siteMcpTools.find(item => item.name === input.params?.name);
  if (!tool) return fail(400, '沒有指定的 MCP 工具。');
  const args = input.params.arguments ?? {};
  validateMcpValue(tool.inputSchema, args);
  const settings = env.DB;
  const now = Date.now();
  const [seen] = await settings.batch([
    sql(settings, 'INSERT OR IGNORE INTO site_settings(key,value) VALUES (?,?)',
      '__relay_proof.' + parts[2], String(now + 120_000)),
    sql(settings, "DELETE FROM site_settings WHERE key GLOB '__relay_proof.*' AND CAST(value AS INTEGER) < ?", now),
  ]);
  if (!seen.meta.changes) return fail(409, '這次轉接請求已使用。');
  const result = await callSiteTool(tool.name, args, env);
  return mcpResult(input.id ?? null, { content: result?.mcpContent ?? [{ type: 'text', text: JSON.stringify(result) }] });
}

export default {
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      if (url.pathname === '/_sites/mcp') return await relayMcp(request, env);
      if (url.pathname === '/mcp' && env.RP_CLOUDFLARE_HOSTED !== '1') return await siteMcp(request, env);
      if (url.pathname === lineWebhookPath) return await lineWebhook(request, env);
      if (url.pathname === '/race-entry' || url.pathname.startsWith('/race-entry/')) {
        return await raceEntryPage(request, env, url);
      }
      if (url.pathname.startsWith('/api/')) return await api(request, env, url);
      return await page(url, env, request);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      console.error(error.name, error.message);
      return json({ error: '暫時無法完成操作，請稍後再試。' }, 500);
    }
  },
};

