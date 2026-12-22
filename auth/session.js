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
  const current = await sql(db, 'SELECT ' + accountAccessFields + ' FROM accounts a WHERE a.id=?', account.id).first();
  return json({ account: accountView(current) }, 200, { 'Set-Cookie': sessionCookie(token, sessionLifetime / 1000) });
}

function accountView(account) {
  return { permissions: permissionsOf(account), raceOfficer: account.role === 'admin' && Boolean(account.race_officer), id: account.id, username: account.username, position: account.position, role: account.role, memberId: account.member_id ?? null, active: Boolean(account.active), mustChange: Boolean(account.must_change), version: account.version, createdAt: account.created_at, updatedAt: account.updated_at };
}

async function getSession(db, request) {
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-rp_session=([a-f0-9]{64})(?:;|$)/)?.[1];
  if (!token) return null;
  return sql(db, 'SELECT ' + accountAccessFields + ',s.token_hash FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = ? AND s.expires_at > ? AND a.active = 1 AND a.auth_version = s.auth_version', await digest(token), Date.now()).first();
}

