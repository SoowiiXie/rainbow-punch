// LINE Login（OAuth 2.1／OpenID Connect）：已綁定的 LINE 直接登入既有帳號；未綁定者轉入註冊（registration.js）。
// LINE_LOGIN_CHANNEL_ID 與 LINE_LOGIN_CHANNEL_SECRET 設定後才啟用；未設定仍顯示登入入口及原因。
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

// 登入流程的狀態（與 state 一起存在暫存 Cookie）：mode 為 login／link／reset，next 為登入後返回的站內路徑。
const encodeReturn = path => path ? btoa(path).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') : '';
function decodeReturn(value) {
  try { return safeReturnPath(atob((value ?? '').replace(/-/g, '+').replace(/_/g, '/'))); } catch { return null; }
}

// 回到出發頁並帶結果代碼；訊息文字在 auth/line-messages.js。未指定 next 時視為從隊務管理出發。
function lineResult(code, { mode, next }, ...cookies) {
  if (mode === 'reset') return lineRedirect('/reset-password?line=' + code, ...cookies);
  if (!next || next.startsWith('/central')) return lineRedirect('/central?' + (mode === 'link' ? 'admin=password&' : '') + 'line=' + code, ...cookies);
  return lineRedirect(mode === 'link' ? '/members?line=' + code : '/home?line=' + code + (next === '/home' ? '' : '&next=' + encodeURIComponent(next)), ...cookies);
}

async function lineLoginStart(request, env, url) {
  const requested = url.searchParams.get('mode');
  const flow = { mode: ['link', 'reset'].includes(requested) ? requested : 'login', next: safeReturnPath(url.searchParams.get('next')) };
  if (!lineLoginEnabled(env)) return lineResult('unavailable', flow);
  let session = '';
  if (flow.mode !== 'login') {
    const account = await getSession(env.DB, request);
    if (flow.mode === 'link' && (!account || account.must_change)) return lineResult('session', { ...flow, mode: 'login' });
    session = account?.token_hash ?? '';
  }
  const state = random(16);
  // 註冊連結的資格一起放進 state：登入時若換了瀏覽器（iOS 常見），暫存 Cookie 不在，仍能從這裡找回。
  const invite = flow.mode === 'login' && inviteToken(request) || '';
  const nonce = random(16);
  const verifier = random(32);
  const challenge = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(verifier)))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const target = new URL(lineAuthorizeUrl);
  target.search = new URLSearchParams({
    response_type: 'code', client_id: env.LINE_LOGIN_CHANNEL_ID, redirect_uri: url.origin + lineLoginCallbackPath,
    state: state + invite, nonce, scope: 'profile openid', bot_prompt: 'normal', code_challenge: challenge, code_challenge_method: 'S256',
    // 自動登入失敗（常見於 iOS 換了瀏覽器）後的重試改用一般登入，避免一直失敗。
    ...(url.searchParams.has('retry') ? { disable_auto_login: 'true' } : {}),
    // 重設密碼必須重新登入 LINE，不能只靠裝置上既有的登入狀態。
    ...(flow.mode === 'reset' ? { prompt: 'login', max_age: '600' } : {}),
  });
  return lineRedirect(target.href, lineFlowCookie([state, nonce, verifier, session, flow.mode, encodeReturn(flow.next)].join('.'), 600));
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
    return { sub: claims.sub, name: typeof claims.name === 'string' ? claims.name.trim().slice(0, 100) : '', picture: lineAvatarUrl(claims.picture), authTime: claims.auth_time };
  } catch (error) {
    console.error('LINE Login failed', error?.name);
    return null;
  }
}

async function lineLoginCallback(request, env, url) {
  const match = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_line=([a-f0-9]{32})\.([a-f0-9]{32})\.([a-f0-9]{64})\.([a-f0-9]{64})?\.(login|link|reset)\.([A-Za-z0-9_-]*)(?:;|$)/);
  const [, state, nonce, verifier, session, mode, encoded] = match ?? [];
  const flow = { mode, next: decodeReturn(encoded) };
  const clear = lineFlowCookie('', 0);
  const [, returned, invite = null] = url.searchParams.get('state')?.match(/^([a-f0-9]{32})([a-f0-9]{40})?$/) ?? [];
  if (!state || returned !== state) {
    // 換了瀏覽器：帶著註冊連結的人回到連結頁再按一次，資格不遺失。
    if (mode !== 'reset' && await openInvite(env.DB, invite)) return lineRedirect('/join/' + invite + '?retry=1', clear);
    return lineResult('retry', { ...flow, mode: mode === 'reset' ? mode : 'login' }, clear);
  }
  const done = (code, ...cookies) => lineResult(code, flow, clear, ...cookies);
  if (!lineLoginEnabled(env)) return done('unavailable');
  const code = url.searchParams.get('code');
  if (!code) return done(url.searchParams.get('error') === 'access_denied' ? 'cancelled' : 'failed');
  const identity = await lineIdentity(env, url, code, nonce, verifier);
  if (!identity) return done('failed');
  const db = env.DB;
  if (mode === 'reset') return beginPasswordReset(db, identity, session, clear);
  if (mode === 'link') {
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
  if (!account) return beginRegistration(env, request, identity, flow.next, inviteToken(request) ?? invite, clear);
  if (!account.active) return done('inactive');
  // 每次 LINE 登入順便更新名稱與頭像（含補齊早期沒有頭像的綁定）。
  await sql(db, 'UPDATE account_line_logins SET line_name=?,line_picture=? WHERE account_id=?', identity.name || null, identity.picture, account.id).run();
  const issued = await issueSession(db, account);
  const cookies = [clear, issued.headers.get('Set-Cookie')];
  // 這個 LINE 已有帳號時不使用認領連結，登入後說明。
  if (claimToken(request)) return lineRedirect('/home?line=claim_unused', ...cookies, claimCookieHeader('', 0));
  // 點註冊連結進來但已經有帳號：連結用不到，直接回首頁。
  if (inviteToken(request) ?? invite) cookies.push(inviteCookieHeader('', 0));
  if (invite && (flow.next ?? '/home') === '/home') return lineRedirect('/home', ...cookies);
  // 沒有指定其他返回頁時，隊員到隊員首頁、幹部到後台。
  const member = account.role === 'member';
  const target = flow.next && flow.next !== '/home' && !(member && flow.next.startsWith('/central')) ? flow.next : null;
  return lineRedirect(target ?? (member ? '/home' : '/central'), ...cookies);
}

async function lineLoginRoute(request, env, url) {
  if (request.method !== 'GET') return errorResponse(msg('common.action_isnt_available_here'), 405, request);
  return url.pathname === lineLoginCallbackPath ? lineLoginCallback(request, env, url) : lineLoginStart(request, env, url);
}

// 回報設定是否可用；已登入者另外取得自己的綁定狀態（不回傳 LINE user ID）。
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
