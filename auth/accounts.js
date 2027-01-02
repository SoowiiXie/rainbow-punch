// 職稱為選填的顯示文字，不影響權限。
function positionOf(value) {
  requireValue(value === undefined || value === null || typeof value === 'string' && value.trim().length <= 60, 400, msg('auth.titles_can_up_60_characters'));
  return (value ?? '').trim();
}

function permissionList(value, role) {
  const list = value ?? [];
  requireValue(Array.isArray(list) && list.every(code => permissionCodes.includes(code)), 400, msg('auth.invalid_permissions'));
  requireValue(role === 'admin' || !list.length, 400, msg('auth.only_regular_staff_need_permissions_assigned'));
  return permissionCodes.filter(code => list.includes(code));
}

// 以完整清單覆寫帳號的功能權限；condition 的第一個參數固定為帳號 ID。
function permissionWrites(db, account, target, permissions, before, condition, id, bindings) {
  if (!permissions.length && !before.length) return [];
  const guard = [id, ...bindings];
  return [
    sql(db, 'DELETE FROM account_roles WHERE account_id=? AND ' + condition, id, ...guard),
    sql(db, 'INSERT INTO account_roles (account_id,role_code) SELECT ?,value FROM json_each(?) WHERE ' + condition, id, JSON.stringify(permissions), ...guard),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,'account.permissions_changed',?,? WHERE " + condition,
      account.username, timestamp(), target, JSON.stringify({ before, after: permissions }), ...guard),
  ];
}

async function manageAccounts(db, method, id, reset, account, body) {
  requireValue(account.role === 'super', 403, msg('auth.only_super_admins_can_manage_accounts'));
  if (!id && method === 'GET') {
    // 僅此超管列表附 LINE 綁定的名稱與頭像供核對；不輸出 LINE user ID。
    const rows = await sql(db, 'SELECT ' + accountFields.split(',').map(key => 'accounts.' + key).join(',') + ',' + accountRoleCodes('accounts.id') + ',l.account_id AS line_bound,l.line_name,l.line_picture,m.serial_no,m.nickname,m.name AS member_name FROM accounts LEFT JOIN account_line_logins l ON l.account_id=accounts.id LEFT JOIN dispatch_members m ON m.id=accounts.member_id ORDER BY accounts.active DESC, CASE accounts.role WHEN \'super\' THEN 0 WHEN \'admin\' THEN 1 ELSE 2 END, accounts.username').all();
    return json({ accounts: rows.results.map(row => ({ ...accountView(row),
      line: row.line_bound ? { name: row.line_name, picture: row.line_picture } : null,
      member: row.member_id ? { serial_no: row.serial_no, nickname: row.nickname || row.member_name, name: row.member_name } : null })) });
  }
  const actor = actorBindings(account);
  if (!id && method === 'POST') {
    const username = usernameOf(body.username);
    const position = positionOf(body.position);
    requireValue(staffRoles.includes(body.role), 400, msg('auth.choose_valid_account_level'));
    requireValue(body.active === undefined || typeof body.active === 'boolean', 400, msg('auth.invalid_active_status'));
    const permissions = permissionList(body.permissions, body.role);
    const hash = await passwordHash(validatePassword(body.password));
    const newId = crypto.randomUUID();
    const now = timestamp();
    const results = await db.batch([
      sql(db, 'INSERT OR IGNORE INTO accounts (id,username,position,role,active,password_hash,must_change,created_at,updated_at) SELECT ?,?,?,?,?,?,1,?,? WHERE ' + actorGuard,
        newId, username, position, body.role, Number(body.active ?? true), hash, now, now, ...actor),
      auditAfterWrite(db, account, ['account.created'], username),
      ...permissionWrites(db, account, username, permissions, [], 'EXISTS (SELECT 1 FROM accounts WHERE id=?)', newId, []),
    ]);
    requireValue(results[0].meta.changes === 1, 409, msg('auth.account_already_exists_login_status_changed'));
    return json({ id: newId, version: 1 }, 201);
  }
  const prior = id && await sql(db, 'SELECT ' + accountAccessFields + ' FROM accounts a WHERE a.id=?', id).first();
  requireValue(prior, 404, msg('auth.account_not_found'));
  if (body.version !== undefined) requireValue(body.version === prior.version, 409, msg('auth.account_has_been_changed_search_again'));
  if (reset && method === 'POST') {
    requireValue(prior.id !== account.id, 400, msg('auth.use_change_password_for_own_account'));
    const password = validatePassword(body.password);
    const [, rounds, salt] = prior.password_hash.split('$');
    requireValue(!fixedEqual(await passwordHash(password, salt, Number(rounds)), prior.password_hash), 400, msg('auth.reset_password_must_different_from_old'));
    // 重設密碼多用於交接或收回帳號，同一批次解除 LINE 綁定，避免原使用者仍可用 LINE 登入。
    const results = await db.batch([
      sql(db, 'UPDATE accounts SET password_hash=?, must_change=1, auth_version=auth_version+1, version=version+1, updated_at=? WHERE id=? AND version=? AND ' + actorGuard,
        await passwordHash(password), timestamp(), id, prior.version, ...actor),
      auditAfterWrite(db, account, ['account.password_reset'], prior.username),
      sql(db, 'DELETE FROM account_line_logins WHERE account_id=? AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND version=? AND must_change=1)', id, id, prior.version + 1),
    ]);
    requireValue(results[0].meta.changes === 1, 409, msg('common.data_has_changed_refresh_try_again'));
    return json({ ok: true, version: prior.version + 1 });
  }
  if (!reset && method === 'PATCH') {
    const username = body.username === undefined ? prior.username : usernameOf(body.username);
    const position = body.position === undefined ? prior.position : positionOf(body.position);
    const role = body.role === undefined ? prior.role : body.role;
    const activeFlag = body.active === undefined ? Boolean(prior.active) : body.active;
    requireValue([...staffRoles, 'member'].includes(role) && typeof activeFlag === 'boolean', 400, msg('auth.set_valid_account_level_active_status'));
    requireValue(role !== 'member' || prior.member_id, 400, msg('auth.link_member_record_before_changing_member'));
    const before = permissionsOf({ ...prior, role: 'admin' });
    // 等級改變時不沿用舊授權：須明確重新勾選，避免卸任後再升任時恢復過去的權限。
    const permissions = body.permissions === undefined && role === prior.role && role === 'admin' ? before : permissionList(body.permissions, role);
    const removed = before.filter(code => !permissions.includes(code));
    const permissionsChanged = removed.length > 0 || permissions.length !== before.length;
    const active = Number(activeFlag);
    const renamed = username !== prior.username;
    if (renamed) {
      requireValue(!await sql(db, 'SELECT 1 FROM accounts WHERE username=? AND id<>?', username, id).first(), 409, msg('auth.new_username_already_taken'));
    }
    const events = [];
    if (renamed) events.push('account.username_changed');
    if (position !== prior.position) events.push('account.position_changed');
    if (role !== prior.role) events.push('account.role_changed');
    if (active !== prior.active) events.push(active ? 'account.enabled' : 'account.disabled');
    if (!events.length && !permissionsChanged) return json({ ok: true, version: prior.version });
    const now = timestamp();
    const target = renamed ? prior.username + ' → ' + username : username;
    const updated = 'EXISTS (SELECT 1 FROM accounts WHERE id=? AND version=? AND updated_at=?)';
    const bindings = [prior.version + 1, now];
    // 移除權限也提升 auth_version：既有 session 登出，進行中的寫入一併失效；只新增權限則不登出。
    const results = await db.batch([
      sql(db, "UPDATE OR IGNORE accounts SET username=?,position=?,role=?,active=?,auth_version=auth_version+?,version=version+1,updated_at=? WHERE id=? AND version=? AND " + actorGuard +
        " AND (role <> 'super' OR active = 0 OR (? = 'super' AND ? = 1) OR EXISTS (SELECT 1 FROM accounts other WHERE other.id <> ? AND other.role = 'super' AND other.active = 1))",
        username, position, role, active, Number(renamed || role !== prior.role || active !== prior.active || removed.length > 0), now, id, prior.version, ...actor, role, active, id),
      ...(events.length ? [auditAfterWrite(db, account, events, target)] : []),
      ...(permissionsChanged ? permissionWrites(db, account, target, permissions, before, updated, id, bindings) : []),
      // 單一賽事指派同屬幹部授權，等級改變時一併收回。
      ...(role !== prior.role ? [sql(db, 'DELETE FROM race_officers WHERE account_id=? AND ' + updated, id, id, ...bindings)] : []),
    ]);
    requireValue(results[0].meta.changes === 1, 409, msg('auth.keep_at_least_one_active_super'));
    return json({ ok: true, version: prior.version + 1 });
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}


// 超級管理員：既有帳號連結／取消連結隊員主檔，以及解除 LINE 登入綁定。不改帳號 ID、角色或密碼。
async function manageAccountLinks(request, db, method, id, kind, account) {
  requireValue(account.role === 'super', 403, msg('auth.only_super_admins_can_manage_accounts'));
  const prior = await sql(db, 'SELECT * FROM accounts WHERE id=?', id).first();
  requireValue(prior, 404, msg('auth.account_not_found'));
  const body = await bodyOf(request);
  const actor = actorBindings(account);
  if (kind === 'line') {
    requireValue(method === 'DELETE', 405, msg('common.action_isnt_available_here'));
    // 同一交易內先以仍有 LINE 綁定為條件撤銷其他人的登入，再解除綁定、寫稽核。
    // 若本來沒有綁定或操作者已失權，所有寫入皆不成立；解除自己不影響目前登入。
    const linked = 'EXISTS (SELECT 1 FROM account_line_logins WHERE account_id=?)';
    const results = await db.batch([
      sql(db, 'DELETE FROM sessions WHERE account_id=? AND account_id<>? AND ' + linked + ' AND ' + actorGuard, id, account.id, id, ...actor),
      sql(db, 'DELETE FROM push_subscriptions WHERE account_id=? AND account_id<>? AND ' + linked + ' AND ' + actorGuard, id, account.id, id, ...actor),
      sql(db, 'DELETE FROM account_line_logins WHERE account_id=? AND ' + actorGuard, id, ...actor),
      auditAfterWrite(db, account, ['account.line_unlinked'], prior.username),
    ]);
    requireValue(results[2].meta.changes === 1, 409, msg('auth.account_has_no_linked_line'));
    return json({ ok: true });
  }
  requireValue(body.version === prior.version, 409, msg('auth.account_has_been_changed_refresh'));
  if (method === 'DELETE') {
    // 供連結錯誤時更正；一般隊員帳號必須有主檔，不可取消。
    requireValue(prior.role !== 'member', 400, msg('auth.member_accounts_cant_unlinked_from_their'));
    await commitChange(db, sql(db, 'UPDATE accounts SET member_id=NULL,version=version+1,updated_at=? WHERE id=? AND version=? AND member_id IS NOT NULL AND ' + actorGuard,
      timestamp(), id, prior.version, ...actor), account, ['account.member_unlinked'], prior.username, msg('auth.account_isnt_linked_member_record'));
    return json({ ok: true, version: prior.version + 1 });
  }
  requireValue(method === 'PUT', 405, msg('common.action_isnt_available_here'));
  requireValue(typeof body.member_id === 'string' && await sql(db, 'SELECT 1 FROM dispatch_members WHERE id=?', body.member_id).first(), 400, msg('common.select_member'));
  requireValue(!prior.member_id, 409, msg('auth.account_already_linked_member_record'));
  const now = timestamp();
  const results = await db.batch([
    sql(db, 'UPDATE OR IGNORE accounts SET member_id=?,version=version+1,updated_at=? WHERE id=? AND version=? AND member_id IS NULL AND ' + actorGuard, body.member_id, now, id, prior.version, ...actor),
    auditAfterWrite(db, account, ['account.member_linked'], prior.username),
    sql(db, 'UPDATE member_claim_links SET revoked_at=? WHERE member_id=? AND revoked_at IS NULL AND used_at IS NULL AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND member_id=?)', now, body.member_id, id, body.member_id),
  ]);
  requireValue(results[0].meta.changes === 1, 409, msg('auth.member_linked_another_account_data_has'));
  return json({ ok: true, version: prior.version + 1 });
}
