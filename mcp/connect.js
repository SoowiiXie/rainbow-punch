// 通用 MCP 入口：幹部用網站帳號授權自己的 AI 助理，權限與登入網站相同。
// 流程（OAuth 2.1＋PKCE）：AI 打 /mcp 得到 401 → 讀 /.well-known → /oauth/register → 開 /connect 請本人同意 → /oauth/token 換權杖。
const aiVersions = ['2026-07-28', '2025-11-25', '2025-06-18', '2025-03-26'];
const aiAccessLifetime = 60 * 60 * 1000;
const aiCodeLifetime = 5 * 60 * 1000;
const aiRefreshGrace = 5 * 60 * 1000; // 換發的回應可能遺失，舊的更新權杖短時間內還能再用一次

// client_id 直接帶著名稱與返回網址，不需要為匿名的註冊存資料。內容由對方自填，同意畫面因此一律顯示返回網址的網域。
const aiEncodeBytes = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const aiEncode = text => aiEncodeBytes(encoder.encode(text));
const aiDecode = text => new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0)));
const aiLoopback = url => url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

function aiRedirect(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  return typeof value === 'string' && value.length <= 500 && (url.protocol === 'https:' || aiLoopback(url)) && !url.hash && !url.username && !url.password ? url : null;
}

// Muse 的表單會要求自己填用戶端編號，因此說明頁直接給一個（不是秘密）。網址為實測所得，Meta 未正式公布。
const aiMuseCallbacks = ['https://agent.meta.ai/api/hatch/oauth/callback', 'https://muse.ai/api/hatch/oauth/callback'];

function aiClient(id) {
  try {
    const [name, uris] = JSON.parse(aiDecode(id));
    return typeof name === 'string' && Array.isArray(uris) && uris.length && uris.every(aiRedirect) ? { name, uris } : null;
  } catch { return null; }
}

// 本機程式每次開的連接埠不同，因此本機網址不比對連接埠。
function aiRedirectAllowed(client, value) {
  const wanted = aiRedirect(value);
  if (!wanted) return false;
  const plain = url => { const copy = new URL(url); if (aiLoopback(copy)) copy.port = ''; return copy.href; };
  return client.uris.some(uri => uri === value || aiLoopback(wanted) && plain(uri) === plain(value));
}

const aiHeaders = { ...privateHeaders, 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name', 'Access-Control-Expose-Headers': 'WWW-Authenticate' };
const aiJson = (data, status = 200, headers = {}) => Response.json(data, { status, headers: { ...aiHeaders, ...headers } });
const aiFailure = (error, description, status = 400) => aiJson({ error, error_description: description }, status);

async function aiText(request, limit) {
  const length = Number(request.headers.get('Content-Length') ?? 0);
  if (length > limit * 4) return null;
  const text = await request.text();
  return text.length > limit ? null : text;
}

// /.well-known/oauth-* 與 /oauth/*。回傳 null 代表不是這裡的網址。
async function aiOauth(request, env, url) {
  const path = url.pathname;
  const known = path.match(/^\/\.well-known\/oauth-(protected-resource|authorization-server)(?:\/mcp)?$/)?.[1];
  if (!known && !['/oauth/register', '/oauth/token', '/oauth/revoke'].includes(path)) return null;
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: aiHeaders });
  if (known === 'protected-resource') return aiJson({ resource: url.origin + '/mcp', authorization_servers: [url.origin], bearer_methods_supported: ['header'], resource_name: '彩虹重擊 Rainbow Punch' });
  if (known) return aiJson({ issuer: url.origin, authorization_endpoint: url.origin + '/connect', token_endpoint: url.origin + '/oauth/token', registration_endpoint: url.origin + '/oauth/register', revocation_endpoint: url.origin + '/oauth/revoke',
    response_types_supported: ['code'], grant_types_supported: ['authorization_code', 'refresh_token'], code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], authorization_response_iss_parameter_supported: true });
  if (request.method !== 'POST') return aiFailure('invalid_request', 'POST only', 405);
  const raw = await aiText(request, 8000);
  if (raw === null) return aiFailure('invalid_request', 'Request too large', 413);
  if (path === '/oauth/register') return aiRegister(raw);
  const form = new URLSearchParams(raw);
  return path === '/oauth/revoke' ? aiRevoke(env.DB, form) : aiToken(env.DB, form);
}

function aiRegister(raw) {
  let body;
  try { body = JSON.parse(raw); } catch { body = null; }
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every(aiRedirect)) return aiFailure('invalid_redirect_uri', 'redirect_uris must be https or loopback URLs');
  const name = String(typeof body.client_name === 'string' && body.client_name.trim() || new URL(uris[0]).hostname).replace(/[\u0000-\u001f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').slice(0, 60);
  return aiJson({ client_id: aiEncode(JSON.stringify([name, uris])), client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: 'none' }, 201);
}

const aiActive = 'EXISTS (SELECT 1 FROM accounts a WHERE a.id=ai_connections.account_id AND a.active=1 AND a.must_change=0 AND a.auth_version=ai_connections.auth_version)';

async function aiToken(db, form) {
  const now = Date.now();
  const [access, refresh] = ['rpa_' + random(32), 'rpr_' + random(32)];
  const issued = [await digest(access), now + aiAccessLifetime, await digest(refresh)];
  const reply = () => aiJson({ access_token: access, token_type: 'Bearer', expires_in: aiAccessLifetime / 1000, refresh_token: refresh });
  const client = await digest(form.get('client_id') ?? '');
  if (form.get('grant_type') === 'authorization_code') {
    const code = await digest(form.get('code') ?? '');
    const challenge = aiEncodeBytes(await crypto.subtle.digest('SHA-256', encoder.encode(form.get('code_verifier') ?? '')));
    // 一次性：條件全部符合才換發，並在同一句清掉代碼。
    const { meta } = await sql(db, 'UPDATE ai_connections SET code_hash=NULL,code_challenge=NULL,code_expires_at=NULL,access_hash=?,access_expires_at=?,refresh_hash=? WHERE code_hash=? AND code_expires_at>? AND code_challenge=? AND client_hash=? AND redirect_uri=? AND ' + aiActive,
      ...issued, code, now, challenge, client, form.get('redirect_uri') ?? '').run();
    return meta.changes ? reply() : aiFailure('invalid_grant', 'Code is invalid or expired');
  }
  if (form.get('grant_type') === 'refresh_token') {
    const old = await digest(form.get('refresh_token') ?? '');
    const { meta } = await sql(db, 'UPDATE ai_connections SET access_hash=?,access_expires_at=?,refresh_hash=?,previous_refresh_hash=?,previous_expires_at=? WHERE client_hash=? AND (refresh_hash=? OR previous_refresh_hash=? AND previous_expires_at>?) AND ' + aiActive,
      ...issued, old, now + aiRefreshGrace, client, old, old, now).run();
    if (meta.changes) return reply();
    // 過了寬限期還拿舊的來用，可能已外流：整個連線作廢，請本人重新連接。
    await sql(db, 'DELETE FROM ai_connections WHERE previous_refresh_hash=?', old).run();
    return aiFailure('invalid_grant', 'Refresh token is invalid; connect again');
  }
  return aiFailure('unsupported_grant_type', 'Use authorization_code or refresh_token');
}

async function aiRevoke(db, form) {
  const token = await digest(form.get('token') ?? '');
  await sql(db, 'DELETE FROM ai_connections WHERE access_hash=? OR refresh_hash=?', token, token).run();
  return aiJson({});
}

// 「連接 AI」頁的範例句，只列本人權限做得到的；句子在 i18n/connect.json。
const aiTries = { staff: ['staff'], mine: ['staff'], coach: ['training'], dispatch: ['dispatch'], notice: ['administration'], activity: ['activity'], race: ['race', 'officer'], finance: ['finance'], feedback: ['feedback'], member: ['member_management'], super: ['super'] };

// ---- 同意畫面與連線管理：/api/ai-connections（限幹部，用網站登入） ----
// GET 自己的連線；POST 為同意（preview 時只回對方是誰）；DELETE 中斷。
async function aiConnectionApi(request, env, url, method, account) {
  const db = env.DB;
  requireStaff(account);
  const id = url.pathname.match(/^\/api\/ai-connections\/([a-f0-9-]{36})$/)?.[1];
  if (id) {
    requireValue(method === 'DELETE', 405, msg('common.action_isnt_available_here'));
    requireSameOrigin(request);
    await commitChange(db, sql(db, 'DELETE FROM ai_connections WHERE id=? AND account_id=?', id, account.id), account, ['ai.disconnected'], id);
    return json({ ok: true });
  }
  if (method === 'GET') {
    const { results } = await sql(db, 'SELECT id,client_name,redirect_uri,created_at,last_used_at FROM ai_connections WHERE account_id=? AND refresh_hash IS NOT NULL AND auth_version=? ORDER BY created_at DESC', account.id, account.auth_version).all();
    return json({ endpoint: url.origin + '/mcp', mcp_version: mcpServerVersion, muse_client_id: aiEncode(JSON.stringify(['Muse', aiMuseCallbacks])), tries: Object.keys(aiTries).filter(key => aiAllowed(account, aiTries[key])), connections: results.map(({ redirect_uri, ...row }) => ({ ...row, host: new URL(redirect_uri).host })) });
  }
  requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request);
  const client = aiClient(body.client_id);
  requireValue(client && aiRedirectAllowed(client, body.redirect_uri) && body.response_type === 'code' && body.code_challenge_method === 'S256' && /^[\w-]{43}$/.test(body.code_challenge ?? '') &&
    (!body.resource || String(body.resource).startsWith(url.origin + '/')) && String(body.state ?? '').length <= 4000, 400, msg('connect.invalid_request'));
  const target = new URL(body.redirect_uri);
  if (body.preview) return json({ client_name: client.name, host: target.host });
  const finish = values => { for (const [key, value] of Object.entries({ ...values, state: body.state, iss: url.origin })) if (value) target.searchParams.set(key, value); return json({ location: target.href }); };
  if (body.deny) return finish({ error: 'access_denied' });
  const code = random(32);
  const now = Date.now();
  await db.batch([
    // 沒完成的授權與很久沒用的連線順手清掉。
    sql(db, 'DELETE FROM ai_connections WHERE (refresh_hash IS NULL AND code_expires_at<=?) OR COALESCE(last_used_at,created_at)<?', now, new Date(now - sessionLifetime).toISOString()),
    sql(db, 'INSERT INTO ai_connections (id,account_id,auth_version,client_name,client_hash,redirect_uri,code_hash,code_challenge,code_expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)',
      crypto.randomUUID(), account.id, account.auth_version, client.name, await digest(body.client_id), body.redirect_uri, await digest(code), body.code_challenge, now + aiCodeLifetime, timestamp()),
    audit(db, account.username, 'ai.connected', client.name + '（' + target.host + '）'),
  ]);
  return finish({ code });
}

// ---- /mcp ----
// 每項工具需要的功能權限；'staff' 為全體幹部，'super' 為超級管理員。底層寫入仍會再驗一次。
// account_manage 依站主決定僅開放超級管理員；既有 manageAccounts 再驗權、版本並保留稽核。
const aiToolAccess = { site_query: ['staff'], my_query: ['staff'], my_manage: ['staff'], feedback_query: ['feedback'], feedback_manage: ['feedback'], content_manage: ['administration'], shared_manage: ['staff'], member_manage: ['staff'], dispatch_manage: ['dispatch'], dispatch_import: ['dispatch'],
  account_query: ['super'], account_manage: ['super'], system_manage: ['super'], race_query: ['race', 'officer'], race_manage: ['race', 'officer'], fee_query: ['staff'], fee_manage: ['finance'],
  training_query: ['training', 'dispatch'], training_manage: ['training'], activity_query: ['activity', 'race', 'officer'], activity_manage: ['activity', 'race', 'officer'], translation_manage: ['administration', 'activity', 'race', 'officer'], site_export: ['super'] };
// 同一個工具裡各區段的權限不同時列在這裡，只給本人看得到的 section。
const aiQueryAccess = {
  site_query: { overview: ['staff'], calendar: ['staff'], members: ['staff'], notices: ['staff'], cameras: ['staff'], settings: ['super'], line_groups: ['super'], practices: ['dispatch'], boats: ['dispatch'], lineups: ['dispatch'], lineup_plan: ['dispatch'], snapshots: ['dispatch'], translations: aiToolAccess.translation_manage, notice_categories: ['administration'], marquee: ['staff'], breakfast: ['staff'], friendly_shops: ['staff'], tags: ['staff'], activities: ['staff'], weather: ['staff'], routes: ['staff'] },
  race_query: { races: ['race', 'officer'], entries: ['race', 'officer'], readiness: ['race', 'officer'], member_races: ['race'] },
  fee_query: { status: ['staff'], items: ['finance'], entries: ['finance'], methods: ['finance'], seasons: ['finance'] },
  training_query: { seasons: ['training', 'dispatch'], season: ['training', 'dispatch'], day: ['training', 'dispatch'], preparation: ['training', 'dispatch'], attendance: ['training'], stats: ['training'], preview_days: ['training'] },
};
const aiAllowed = (account, codes = []) => account.role === 'super' || codes.includes('staff') || codes.includes('officer') && Boolean(account.race_officer) || can(account, ...codes);

function aiTools(account) {
  return siteMcpTools.filter(tool => aiToolAccess[tool.name] && aiAllowed(account, aiToolAccess[tool.name])).map(tool => {
    const { section } = tool.inputSchema.properties;
    const access = aiQueryAccess[tool.name];
    const inputSchema = !access ? tool.inputSchema : { ...tool.inputSchema, properties: { ...tool.inputSchema.properties, section: { ...section, enum: section.enum.filter(name => aiAllowed(account, access[name])) } } };
    return { ...tool, description: tool.description.replaceAll('站主私人', '').replaceAll('站主', '使用者'), inputSchema };
  });
}

async function aiAccount(db, request) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (rpa_[a-f0-9]{64})$/i)?.[1];
  if (!token) return null;
  const row = await sql(db, 'SELECT ' + accountAccessFields + ',c.id AS connection_id,c.client_name,c.last_used_at FROM ai_connections c JOIN accounts a ON a.id=c.account_id WHERE c.access_hash=? AND c.access_expires_at>? AND a.active=1 AND a.must_change=0 AND a.auth_version=c.auth_version', await digest(token), Date.now()).first();
  if (!isStaff(row)) return null;
  // 最後使用時間一小時更新一次就夠。
  if (!row.last_used_at || row.last_used_at < new Date(Date.now() - 3600000).toISOString()) await sql(db, 'UPDATE ai_connections SET last_used_at=? WHERE id=?', timestamp(), row.connection_id).run();
  return { ...row, viaMcp: true };
}

async function aiMcp(request, env, url) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: aiHeaders });
  // 有人用瀏覽器直接打開這個網址：帶到說明頁。AI 不會要求 text/html。
  if (request.method === 'GET' && request.headers.get('Accept')?.includes('text/html')) return new Response(null, { status: 302, headers: { ...privateHeaders, Location: '/connect' } });
  const db = env.DB;
  const account = await aiAccount(db, request);
  if (!account) return aiJson({ error: 'invalid_token' }, 401, { 'WWW-Authenticate': 'Bearer ' + (request.headers.has('Authorization') ? 'error="invalid_token", ' : '') + 'resource_metadata="' + url.origin + '/.well-known/oauth-protected-resource/mcp"' });
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { ...aiHeaders, Allow: 'POST' } });
  const raw = await aiText(request, 350000);
  let input;
  try { input = JSON.parse(raw); } catch { input = null; }
  const id = input?.id ?? null;
  const reply = result => aiJson({ jsonrpc: '2.0', id, result: { resultType: 'complete', ...result } });
  const fail = (code, message, status = 200, data) => aiJson({ jsonrpc: '2.0', id, error: { code, message, ...(data ? { data } : {}) } }, status);
  if (raw === null) return fail(-32600, '內容過大。', 413);
  if (input?.jsonrpc !== '2.0' || typeof input.method !== 'string') return fail(-32600, '無效的 JSON-RPC 請求。', 400);
  if (!Object.hasOwn(input, 'id')) return new Response(null, { status: 202, headers: aiHeaders });
  const params = input.params ?? {};
  const wanted = params._meta?.['io.modelcontextprotocol/protocolVersion'] ?? request.headers.get('MCP-Protocol-Version');
  if (wanted && !aiVersions.includes(wanted) && input.method !== 'initialize') return fail(-32022, 'Unsupported protocol version', 400, { supported: aiVersions, requested: wanted });
  const serverInfo = { name: '彩虹重擊', version: mcpServerVersion };
  const instructions = (mcpRules + mcpPrivacy).replaceAll('站主', '使用者');
  const cached = { ttlMs: 60000, cacheScope: 'private' };
  if (input.method === 'initialize') return reply({ protocolVersion: aiVersions.slice(1).includes(params.protocolVersion) ? params.protocolVersion : aiVersions[1], capabilities: { tools: {} }, serverInfo, instructions });
  if (input.method === 'server/discover') return reply({ supportedVersions: aiVersions, capabilities: { tools: {} }, instructions, ...cached, _meta: { 'io.modelcontextprotocol/serverInfo': serverInfo } });
  if (input.method === 'ping') return reply({});
  const tools = aiTools(account);
  if (input.method === 'tools/list') return reply({ tools, ...cached });
  if (input.method !== 'tools/call') return fail(-32601, '不支援此 MCP 方法。');
  const tool = tools.find(item => item.name === params.name);
  if (!tool) return fail(-32602, siteMcpTools.some(item => item.name === params.name) ? '你的帳號沒有使用這項工具的權限。' : '找不到指定工具。');
  // AI 容易把 UTC 直接當成台灣時間說出來（差 8 小時），統一換好再給；updated_at 要原樣送回來核對版本，不換。
  const taiwanTime = (key, value) => key !== 'updated_at' && typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(value) ? mcpLocalTime(value) : value;
  const answer = (result, isError = false) => reply({ isError, content: Array.isArray(result?.mcpContent) ? result.mcpContent : [{ type: 'text', text: JSON.stringify(result, taiwanTime) }] });
  try {
    const args = mcpUnwrap(tool.inputSchema, params.arguments ?? {});
    validateMcpValue(tool.inputSchema, args);
    // 每次異動另記是哪個 AI；各模組照常以帳號名稱記錄改了什麼。
    if (!tool.annotations?.readOnlyHint) await audit(db, account.username, 'ai.tool_used', account.client_name + '：' + tool.name).run();
    return answer(await callSiteTool(tool.name, args, { ...env, mcpOrigin: url.origin }, account));
  } catch (error) {
    if (!(error instanceof RequestError)) console.error('MCP operation failed', tool.name, error.name);
    // 後台的訊息是寫給看畫面的人，版本衝突時另外告訴 AI 怎麼做。
    return answer({ error: error instanceof RequestError ? error.message : '操作暫時無法完成。', status: error.status ?? 500, ...(error.status === 409 ? { hint: '沒有寫入。請重新查詢最新內容與版本，和使用者確認後再決定要不要再送一次。' } : {}) }, true);
  }
}
