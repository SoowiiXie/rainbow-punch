async function manageAccounts(db, method, id, reset, account, body) {
  requireValue(account.role === 'super', 403, '僅超級管理員可以管理職位帳號。');
  if (!id && method === 'GET') {
    // 僅此超管列表附 LINE 綁定的名稱與頭像供核對；不輸出 LINE user ID。
    const rows = await sql(db, 'SELECT ' + accountFields.split(',').map(key => 'accounts.' + key).join(',') + ',l.account_id AS line_bound,l.line_name,l.line_picture,m.serial_no,m.nickname,m.name AS member_name FROM accounts LEFT JOIN account_line_logins l ON l.account_id=accounts.id LEFT JOIN dispatch_members m ON m.id=accounts.member_id ORDER BY accounts.active DESC, CASE accounts.role WHEN \'super\' THEN 0 WHEN \'admin\' THEN 1 ELSE 2 END, accounts.username').all();
    return json({ accounts: rows.results.map(row => ({ ...accountView(row),
      line: row.line_bound ? { name: row.line_name, picture: row.line_picture } : null,
      member: row.member_id ? { serial_no: row.serial_no, nickname: row.nickname || row.member_name } : null })) });
  }
  const actor = actorBindings(account);
  if (!id && method === 'POST') {
    const username = usernameOf(body.username);
    const position = requiredText(body.position, 60, '職位');
    requireValue(['admin', 'super'].includes(body.role), 400, '請選擇有效權限。');
    requireValue(body.active === undefined || typeof body.active === 'boolean', 400, '啟用狀態格式不符。');
    const hash = await passwordHash(validatePassword(body.password));
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db, sql(db,
      'INSERT OR IGNORE INTO accounts (id,username,position,role,active,password_hash,must_change,created_at,updated_at) SELECT ?,?,?,?,?,?,1,?,? WHERE ' + actorGuard,
      newId, username, position, body.role, Number(body.active ?? true), hash, now, now, ...actor), account, ['account.created'], username, '帳號已存在或登入狀態已變更。');
    return json({ id: newId, version: 1 }, 201);
  }
  const prior = id && await sql(db, 'SELECT * FROM accounts WHERE id = ?', id).first();
  requireValue(prior, 404, '找不到職位帳號。');
  if (body.version !== undefined) requireValue(body.version === prior.version, 409, '職位帳號已修改，請重新查詢。');
  if (reset && method === 'POST') {
    requireValue(prior.id !== account.id, 400, '請使用修改自己的密碼。');
    const password = validatePassword(body.password);
    const [, rounds, salt] = prior.password_hash.split('$');
    requireValue(!fixedEqual(await passwordHash(password, salt, Number(rounds)), prior.password_hash), 400, '重設密碼須與原密碼不同。');
    // 重設密碼多用於交接或收回帳號，同一批次解除 LINE 綁定，避免原使用者仍可用 LINE 登入。
    const results = await db.batch([
      sql(db, 'UPDATE accounts SET password_hash=?, must_change=1, auth_version=auth_version+1, version=version+1, updated_at=? WHERE id=? AND version=? AND ' + actorGuard,
        await passwordHash(password), timestamp(), id, prior.version, ...actor),
      auditAfterWrite(db, account, ['account.password_reset'], prior.username),
      sql(db, 'DELETE FROM account_line_logins WHERE account_id=? AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND version=? AND must_change=1)', id, id, prior.version + 1),
    ]);
    requireValue(results[0].meta.changes === 1, 409, '資料已變更，請重新整理後重試。');
    return json({ ok: true, version: prior.version + 1 });
  }
  if (!reset && method === 'PATCH') {
    const username = body.username === undefined ? prior.username : usernameOf(body.username);
    const position = body.position === undefined ? prior.position : requiredText(body.position, 60, '職位');
    const role = body.role === undefined ? prior.role : body.role;
    const activeFlag = body.active === undefined ? Boolean(prior.active) : body.active;
    // member 帳號可維持原角色或由超管升為幹部；本階段不提供把幹部改成 member。
    requireValue((staffRoles.includes(role) || role === 'member' && prior.role === 'member') && typeof activeFlag === 'boolean', 400, '請指定有效權限與啟用狀態。');
    const active = Number(activeFlag);
    const renamed = username !== prior.username;
    if (renamed) {
      requireValue(!await sql(db, 'SELECT 1 FROM accounts WHERE username=? AND id<>?', username, id).first(), 409, '新登入帳號已被使用。');
    }
    const events = [];
    if (renamed) events.push('account.username_changed');
    if (position !== prior.position) events.push('account.position_changed');
    if (role !== prior.role) events.push('account.role_changed');
    if (active !== prior.active) events.push(active ? 'account.enabled' : 'account.disabled');
    if (!events.length) return json({ ok: true, version: prior.version });
    await commitChange(db, sql(db,
      "UPDATE OR IGNORE accounts SET username=?,position=?,role=?,active=?,auth_version=auth_version+?,version=version+1,updated_at=? WHERE id=? AND version=? AND " + actorGuard +
      " AND (role <> 'super' OR active = 0 OR (? = 'super' AND ? = 1) OR EXISTS (SELECT 1 FROM accounts other WHERE other.id <> ? AND other.role = 'super' AND other.active = 1))",
      username, position, role, active, Number(renamed || role !== prior.role || active !== prior.active), timestamp(), id, prior.version, ...actor, role, active, id),
    account, events, renamed ? prior.username + ' → ' + username : username, '請保留至少一個啟用的超級管理員，並確認新帳號未被占用及版本仍有效。');
    return json({ ok: true, version: prior.version + 1 });
  }
  throw new RequestError(405, '此操作不適用。');
}


// 超級管理員：既有帳號連結／取消連結隊員主檔，以及解除 LINE 登入綁定。不改帳號 ID、角色或密碼。
async function manageAccountLinks(request, db, method, id, kind, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可以管理帳號。');
  const prior = await sql(db, 'SELECT * FROM accounts WHERE id=?', id).first();
  requireValue(prior, 404, '找不到帳號。');
  const body = await bodyOf(request);
  const actor = actorBindings(account);
  if (kind === 'line') {
    requireValue(method === 'DELETE', 405, '此操作不適用。');
    const results = await db.batch([
      sql(db, 'DELETE FROM account_line_logins WHERE account_id=? AND ' + actorGuard, id, ...actor),
      auditAfterWrite(db, account, ['account.line_unlinked'], prior.username),
      // 換手機或遺失 LINE 時，原裝置的登入一併失效；解除自己的綁定不影響目前登入。
      sql(db, 'DELETE FROM sessions WHERE account_id=? AND account_id<>? AND ' + actorGuard, id, account.id, ...actor),
    ]);
    requireValue(results[0].meta.changes === 1, 409, '此帳號目前沒有 LINE 綁定。');
    return json({ ok: true });
  }
  requireValue(body.version === prior.version, 409, '帳號已修改，請重新整理。');
  if (method === 'DELETE') {
    // 供連結錯誤時更正；一般隊員帳號必須有主檔，不可取消。
    requireValue(prior.role !== 'member', 400, '一般隊員帳號不能取消主檔連結。');
    await commitChange(db, sql(db, 'UPDATE accounts SET member_id=NULL,version=version+1,updated_at=? WHERE id=? AND version=? AND member_id IS NOT NULL AND ' + actorGuard,
      timestamp(), id, prior.version, ...actor), account, ['account.member_unlinked'], prior.username, '此帳號尚未連結隊員主檔。');
    return json({ ok: true, version: prior.version + 1 });
  }
  requireValue(method === 'PUT', 405, '此操作不適用。');
  requireValue(typeof body.member_id === 'string' && await sql(db, 'SELECT 1 FROM dispatch_members WHERE id=?', body.member_id).first(), 400, '請選擇隊員。');
  requireValue(!prior.member_id, 409, '此帳號已連結隊員主檔。');
  const now = timestamp();
  const results = await db.batch([
    sql(db, 'UPDATE OR IGNORE accounts SET member_id=?,version=version+1,updated_at=? WHERE id=? AND version=? AND member_id IS NULL AND ' + actorGuard, body.member_id, now, id, prior.version, ...actor),
    auditAfterWrite(db, account, ['account.member_linked'], prior.username),
    sql(db, 'UPDATE member_claim_links SET revoked_at=? WHERE member_id=? AND revoked_at IS NULL AND used_at IS NULL AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND member_id=?)', now, body.member_id, id, body.member_id),
  ]);
  requireValue(results[0].meta.changes === 1, 409, '這位隊員已連結其他帳號，或資料已變更。');
  return json({ ok: true, version: prior.version + 1 });
}
