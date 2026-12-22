// LINE Login（OAuth 2.1／OpenID Connect）：只替「已綁定的既有帳號」發 session，不建立帳號、不改角色。
// 憑證由 Cloudflare Secrets 提供：LINE_LOGIN_CHANNEL_ID、LINE_LOGIN_CHANNEL_SECRET；未設定時不顯示按鈕。
const lineLoginPath = '/line/login';
const lineLoginCallbackPath = '/line/login/callback';
const lineAuthorizeUrl = 'https://access.line.me/oauth2/v2.1/authorize';
const lineTokenApi = 'https://api.line.me/oauth2/v2.1/token';
const lineVerifyApi = 'https://api.line.me/oauth2/v2.1/verify';
const lineFlowName = '__Host-rp_line';

const lineLoginEnabled = env => Boolean(env.LINE_LOGIN_CHANNEL_ID && env.LINE_LOGIN_CHANNEL_SECRET);
// LINE 導回本站屬跨站導覽，暫存 Cookie 須為 Lax；登入 session 仍維持原本的 Strict。
const lineFlowCookie = (value, maxAge) => lineFlowName + '=' + value + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Lax';

function lineRedirect(location, ...cookies) {
  const headers = new Headers({ ...privateHeaders, Location: location, 'Referrer-Policy': 'no-referrer' });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 302, headers });
}

// 回到管理頁並帶結果代碼；訊息文字在 auth/admin.js。
const lineResult = (code, settings, ...cookies) =>
  lineRedirect('/central?' + (settings ? 'admin=password&' : '') + 'line=' + code, ...cookies);

async function lineLoginStart(request, env, url) {
  const link = url.searchParams.get('mode') === 'link';
  if (!lineLoginEnabled(env)) return lineResult('unavailable', link);
  let session = '';
  if (link) {
    const account = await getSession(env.DB, request);
    if (!account || account.must_change) return lineResult('session');
    session = account.token_hash;
  }
  const state = random(16);
  const nonce = random(16);
  const verifier = random(32);
  const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const target = new URL(lineAuthorizeUrl);
  target.search = new URLSearchParams({
    response_type: 'code', client_id: env.LINE_LOGIN_CHANNEL_ID, redirect_uri: url.origin + lineLoginCallbackPath,
    state, nonce, scope: 'profile openid', bot_prompt: 'normal', code_challenge: challenge, code_challenge_method: 'S256',
    // 自動登入失敗（常見於 iOS 換了瀏覽器）後的重試改用一般登入，避免一直失敗。
    ...(url.searchParams.has('retry') ? { disable_auto_login: 'true' } : {}),
  });
  return lineRedirect(target.href, lineFlowCookie([state, nonce, verifier, session].join('.'), 600));
}

// 向 LINE 換取並驗證 ID Token；任何一步失敗回傳 null。
async function lineIdentity(env, url, code, nonce, verifier) {
  const post = async (endpoint, fields) => {
    const response = await fetch(endpoint, { method: 'POST', body: new URLSearchParams(fields), signal: AbortSignal.timeout(8000) });
    if (!response.ok) { console.error('LINE Login request failed', response.status); return null; }
    return response.json();
  };
  try {
    const token = await post(lineTokenApi, { grant_type: 'authorization_code', code, redirect_uri: url.origin + lineLoginCallbackPath,
      client_id: env.LINE_LOGIN_CHANNEL_ID, client_secret: env.LINE_LOGIN_CHANNEL_SECRET, code_verifier: verifier });
    if (!token?.id_token) return null;
    const claims = await post(lineVerifyApi, { id_token: token.id_token, client_id: env.LINE_LOGIN_CHANNEL_ID, nonce });
    if (!claims?.sub || claims.aud !== env.LINE_LOGIN_CHANNEL_ID || claims.nonce !== nonce) return null;
    // 頭像網址沿用 LINE Bot 的 lineAvatarUrl()，只收 LINE 官方圖床。
    return { sub: claims.sub, name: typeof claims.name === 'string' ? claims.name.trim().slice(0, 100) : '', picture: lineAvatarUrl(claims.picture) };
  } catch (error) {
    console.error('LINE Login failed', error?.name);
    return null;
  }
}

async function lineLoginCallback(request, env, url) {
  const flow = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_line=([a-f0-9]{32})\.([a-f0-9]{32})\.([a-f0-9]{64})\.([a-f0-9]{64})?(?:;|$)/);
  const [, state, nonce, verifier, session] = flow ?? [];
  const clear = lineFlowCookie('', 0);
  if (!state || url.searchParams.get('state') !== state) return lineResult('retry', false, clear);
  const link = Boolean(session);
  const done = (code, ...cookies) => lineResult(code, link, clear, ...cookies);
  if (!lineLoginEnabled(env)) return done('unavailable');
  const code = url.searchParams.get('code');
  if (!code) return done(url.searchParams.get('error') === 'access_denied' ? 'cancelled' : 'failed');
  const identity = await lineIdentity(env, url, code, nonce, verifier);
  if (!identity) return done('failed');
  const db = env.DB;
  if (link) {
    // 只寫入仍有效的原登入帳號；一個 LINE 與一個帳號互相唯一。
    const account = await sql(db, 'SELECT a.id,a.username FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>? AND a.active=1 AND a.must_change=0 AND a.auth_version=s.auth_version', session, Date.now()).first();
    if (!account) return done('session');
    const results = await db.batch([
      sql(db, 'INSERT OR IGNORE INTO account_line_logins(account_id,line_sub,line_name,line_picture,linked_at) VALUES (?,?,?,?,?)', account.id, identity.sub, identity.name || null, identity.picture, timestamp()),
      auditAfterWrite(db, account, ['account.line_linked'], account.username),
    ]);
    return done(results[0].meta.changes === 1 ? 'linked' : 'taken');
  }
  const account = await sql(db, 'SELECT a.* FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE l.line_sub=?', identity.sub).first();
  if (!account) return done('unlinked');
  if (!account.active) return done('inactive');
  // 每次 LINE 登入順便更新名稱與頭像（含補齊早期沒有頭像的綁定）。
  await sql(db, 'UPDATE account_line_logins SET line_name=?,line_picture=? WHERE account_id=?', identity.name || null, identity.picture, account.id).run();
  const issued = await issueSession(db, account);
  return lineRedirect('/central', clear, issued.headers.get('Set-Cookie'));
}

async function lineLoginRoute(request, env, url) {
  if (request.method !== 'GET') return json({ error: '此操作不適用。' }, 405);
  return url.pathname === lineLoginCallbackPath ? lineLoginCallback(request, env, url) : lineLoginStart(request, env, url);
}

// 登入頁用來決定是否顯示按鈕；已登入者另外取得自己的綁定狀態（不回傳 LINE user ID）。
async function lineLoginStatus(request, env) {
  const account = await getSession(env.DB, request);
  const row = account && await sql(env.DB, 'SELECT line_name,line_picture,linked_at FROM account_line_logins WHERE account_id=?', account.id).first();
  return json({ enabled: lineLoginEnabled(env), linked: row ? { name: row.line_name, picture: row.line_picture, linkedAt: row.linked_at } : null });
}

async function lineLoginUnlink(db, account) {
  await db.batch([
    sql(db, 'DELETE FROM account_line_logins WHERE account_id=?', account.id),
    auditAfterWrite(db, account, ['account.line_unlinked'], account.username),
  ]);
  return json({ ok: true });
}
