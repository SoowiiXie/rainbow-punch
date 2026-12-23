// 忘記密碼：重新以 LINE 驗證本人（prompt=login），取得一次性授權後設定新密碼。
// 目標帳號只由 LINE 身分決定，前端不能指定；不改 LINE 綁定、帳號 ID 或隊員主檔。
const resetCookie = '__Host-rp_reset';
const resetLifetime = 10 * 60 * 1000;
const resetCookieHeader = (value, maxAge) => resetCookie + '=' + value + '; Max-Age=' + maxAge + '; Path=/; Secure; HttpOnly; SameSite=Lax';

// session 為流程開始時的登入（若有）；LINE 對應的帳號不同時停止，避免改到別人的密碼。
async function beginPasswordReset(db, identity, session, ...cookies) {
  const stop = code => lineRedirect('/reset-password?line=' + code, ...cookies);
  // 只接受剛剛重新登入 LINE 的驗證；prompt 參數可在瀏覽器端被拿掉，所以以 ID Token 的 auth_time 為準。
  if (!(Date.now() / 1000 - identity.authTime <= resetLifetime / 1000)) return stop('failed');
  const account = await sql(db, 'SELECT a.id,a.active,a.auth_version FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE l.line_sub=?', identity.sub).first();
  if (!account) return stop('reset_unlinked');
  if (!account.active) return stop('inactive');
  if (session) {
    const current = await sql(db, 'SELECT account_id FROM sessions WHERE token_hash=? AND expires_at>?', session, Date.now()).first();
    if (current && current.account_id !== account.id) return stop('reset_mismatch');
  }
  const token = random(32);
  const now = Date.now();
  await db.batch([
    sql(db, 'DELETE FROM account_password_resets WHERE expires_at<=? OR account_id=?', now, account.id),
    sql(db, 'INSERT INTO account_password_resets (token_hash,account_id,line_sub,auth_version,expires_at) VALUES (?,?,?,?,?)',
      await digest(token), account.id, identity.sub, account.auth_version, now + resetLifetime),
  ]);
  return lineRedirect('/reset-password', ...cookies, resetCookieHeader(token, resetLifetime / 1000));
}

async function passwordResetApi(request, env, method) {
  const db = env.DB;
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_reset=([a-f0-9]{64})(?:;|$)/)?.[1];
  const valid = 'r.token_hash=? AND r.expires_at>? AND a.active=1 AND a.auth_version=r.auth_version';
  const grant = token && await sql(db, 'SELECT r.token_hash,r.auth_version,a.id,a.username,l.line_name,l.line_picture FROM account_password_resets r JOIN accounts a ON a.id=r.account_id ' +
    'JOIN account_line_logins l ON l.account_id=a.id AND l.line_sub=r.line_sub WHERE ' + valid, await digest(token), Date.now()).first();
  if (method === 'GET') return json({ pending: grant ? { username: grant.username, name: grant.line_name, picture: grant.line_picture } : null });
  requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request);
  requireValue(grant, 401, msg('auth.line_verification_expired_was_already_used'));
  requireValue(Object.keys(body).every(key => key === 'password'), 400, msg('auth.can_only_set_new_password_here'));
  const hash = await passwordHash(validatePassword(body.password));
  const done = 'EXISTS (SELECT 1 FROM accounts WHERE id=? AND auth_version=?)';
  const results = await db.batch([
    sql(db, 'UPDATE accounts SET password_hash=?,must_change=0,auth_version=auth_version+1,version=version+1,updated_at=? WHERE id=? AND EXISTS (' +
      'SELECT 1 FROM account_password_resets r JOIN accounts a ON a.id=r.account_id JOIN account_line_logins l ON l.account_id=a.id AND l.line_sub=r.line_sub WHERE a.id=? AND ' + valid + ')',
      hash, timestamp(), grant.id, grant.id, grant.token_hash, Date.now()),
    auditAfterWrite(db, { username: grant.username }, ['account.password_reset_line'], grant.username),
    sql(db, 'DELETE FROM account_password_resets WHERE token_hash=?', grant.token_hash),
    sql(db, 'DELETE FROM sessions WHERE account_id=? AND auth_version<=? AND ' + done, grant.id, grant.auth_version, grant.id, grant.auth_version + 1),
  ]);
  requireValue(results[0].meta.changes === 1, 409, msg('auth.account_status_has_changed_verify_again'));
  await background(env, realtimeRecheck(env, grant.id));
  const response = await issueSession(db, { id: grant.id, auth_version: grant.auth_version + 1 });
  response.headers.append('Set-Cookie', resetCookieHeader('', 0));
  return response;
}
