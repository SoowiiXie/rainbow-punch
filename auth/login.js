async function rateLimit(db, scopes) {
  const now = Date.now();
  const resetAt = now + 10 * 60 * 1000;
  const entries = await db.batch([
    sql(db, 'DELETE FROM login_limits WHERE until <= ?', now),
    ...scopes.map(([scope, max]) => sql(db, 'INSERT INTO login_limits VALUES (?, 1, ?) ON CONFLICT(scope) DO UPDATE SET attempts = attempts + 1 WHERE attempts < ? RETURNING attempts', scope, resetAt, max)),
  ]);
  requireValue(entries.slice(1).every(entry => entry.results.length), 429, msg('auth.too_many_attempts_try_again_in'));
}

async function login(db, request, body) {
  const username = usernameOf(body.username);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const scope = 'account:' + username;
  await rateLimit(db, [[scope, 8], ['ip:' + ip, 300]]);
  requireValue(typeof body.password === 'string' && body.password.length <= 128, 401, msg('auth.wrong_username_password'));
  const account = await sql(db, 'SELECT * FROM accounts WHERE username = ?', username).first();
  const [, rounds, salt] = (account?.password_hash ?? 'pbkdf2-sha256$100000$00000000000000000000000000000000').split('$');
  const candidate = await passwordHash(body.password, salt, Number(rounds));
  requireValue(account?.active && fixedEqual(candidate, account.password_hash), 401, msg('auth.wrong_username_password'));
  await sql(db, 'DELETE FROM login_limits WHERE scope = ?', scope).run();
  return issueSession(db, account);
}

async function setup(db, env, request, body) {
  requireValue(env.BOOTSTRAP_CODE && !(await sql(db, 'SELECT 1 FROM accounts LIMIT 1').first()), 409, msg('auth.first_time_setup_closed'));
  await rateLimit(db, [['setup:' + (request.headers.get('CF-Connecting-IP') ?? 'unknown'), 8]]);
  requireValue(typeof body.code === 'string' && fixedEqual(body.code, env.BOOTSTRAP_CODE), 403, msg('auth.wrong_setup_code'));
  const username = usernameOf(body.username);
  const id = crypto.randomUUID();
  const hash = await passwordHash(validatePassword(body.password));
  const results = await db.batch([
    sql(db, "INSERT INTO accounts (id,username,position,role,active,password_hash,must_change,created_at,updated_at) SELECT ?,?,'超級管理員','super',1,?,1,?,? WHERE NOT EXISTS (SELECT 1 FROM accounts)", id, username, hash, timestamp(), timestamp()),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'account.bootstrap',? WHERE changes() = 1", username, timestamp(), username),
  ]);
  requireValue(results[0].meta.changes === 1, 409, msg('auth.first_time_setup_closed'));
  return json({ ok: true }, 201);
}

async function changePassword(env, account, body) {
  const db = env.DB;
  // 登入狀態被他人取得時，避免用這裡反覆猜測目前的密碼。
  await rateLimit(db, [['password:' + account.id, 10]]);
  const [, rounds, salt] = account.password_hash.split('$');
  requireValue(typeof body.current === 'string' && body.current.length <= 128 &&
    fixedEqual(await passwordHash(body.current, salt, Number(rounds)), account.password_hash), 403, msg('auth.current_password_wrong'));
  const next = validatePassword(body.password);
  requireValue(next !== body.current, 400, msg('auth.new_password_must_different_from_current'));
  const results = await db.batch([
    sql(db, 'UPDATE accounts SET password_hash = ?, must_change = 0, auth_version = auth_version + 1, version = version + 1, updated_at = ? WHERE id = ? AND auth_version = ?', await passwordHash(next), timestamp(), account.id, account.auth_version),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,'account.password_changed',? WHERE changes() = 1", account.username, timestamp(), account.username),
  ]);
  requireValue(results[0].meta.changes === 1, 409, msg('common.account_status_has_changed_log_in'));
  await background(env, realtimeRecheck(env, account.id));
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

