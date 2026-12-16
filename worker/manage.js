const noticeFields = 'id, title, body, category, publish_date, link_url, link_label, pinned, visible, created_at, created_by, updated_at, updated_by';
const actorGuard = 'EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ? AND actor.active = 1 AND actor.must_change = 0 AND actor.auth_version = ?)';

function validatedNotice(body) {
  const title = requiredText(body.title, 120, '標題');
  const content = requiredText(body.body, 3000, '內文');
  requireValue(categories.includes(body.category), 400, '請選擇有效公告類型。');
  const date = body.publish_date;
  requireValue(typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date, 400, '請選擇有效發布日期。');
  requireValue(typeof body.pinned === 'boolean' && typeof body.visible === 'boolean', 400, '請指定置頂與顯示狀態。');
  let link = null;
  let label = null;
  if (body.link_url) {
    const source = requiredText(body.link_url, 1500, '外部網址');
    let url;
    try { url = new URL(source); } catch { throw new RequestError(400, '請輸入完整網頁網址。'); }
    requireValue(['https:', 'http:'].includes(url.protocol) && !url.username && !url.password, 400, '外部網址須使用 HTTP 或 HTTPS。');
    link = url.href;
    label = body.link_label ? requiredText(body.link_label, 60, '按鈕文字') : '開啟連結';
  }
  return [title, content, body.category, date, link, label, Number(body.pinned), Number(body.visible)];
}

function auditAfterWrite(db, account, actions, target) {
  const placeholders = actions.map(() => '(?)').join(',');
  return sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,column1,? FROM (VALUES ' + placeholders + ') WHERE changes() = 1', account.username, timestamp(), target, ...actions);
}

async function commitChange(db, write, account, actions, target, message = '資料已變更，請重新整理後重試。') {
  const results = await db.batch([write, auditAfterWrite(db, account, actions, target)]);
  requireValue(results[0].meta.changes === 1, 409, message);
}

async function manageNotices(request, db, method, id, account) {
  if (!id && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + noticeFields + ' FROM notices ORDER BY pinned DESC, publish_date DESC, created_at DESC').all();
    return json({ notices: rows.results });
  }
  const actor = [account.id, account.auth_version];
  if (!id && method === 'POST') {
    const values = validatedNotice(await bodyOf(request));
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db,
      sql(db, 'INSERT INTO notices (' + noticeFields + ') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ' + actorGuard,
        newId, ...values, now, account.username, now, account.username, ...actor),
      account, values[7] ? ['notice.created', 'notice.published'] : ['notice.created'], newId);
    return json({ id: newId }, 201);
  }
  if (id && ['PATCH', 'DELETE'].includes(method)) {
    const body = await bodyOf(request);
    const prior = await sql(db, 'SELECT visible, updated_at FROM notices WHERE id = ?', id).first();
    requireValue(prior, 404, '找不到公告。');
    const key = [id, prior.updated_at, ...actor];
    if (method === 'DELETE') {
      await commitChange(db, sql(db, 'DELETE FROM notices WHERE id = ? AND updated_at = ? AND ' + actorGuard, ...key), account, ['notice.deleted'], id);
    } else {
      const values = validatedNotice(body);
      const events = ['notice.updated'];
      if (values[7] !== prior.visible) events.push(values[7] ? 'notice.published' : 'notice.hidden');
      const modified = new Date(Math.max(Date.now(), Date.parse(prior.updated_at) + 1)).toISOString();
      await commitChange(db,
        sql(db, 'UPDATE notices SET title=?,body=?,category=?,publish_date=?,link_url=?,link_label=?,pinned=?,visible=?,updated_at=?,updated_by=? WHERE id = ? AND updated_at = ? AND ' + actorGuard,
          ...values, modified, account.username, ...key),
        account, events, id);
    }
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

async function manageAccounts(request, db, method, id, reset, account) {
  if (!id && method === 'GET') {
    const rows = await sql(db, 'SELECT id,username,position,role,active,must_change FROM accounts ORDER BY active DESC, role DESC, username').all();
    return json({ accounts: rows.results.map(accountView) });
  }
  const body = await bodyOf(request);
  const actor = [account.id, account.auth_version];
  if (!id && method === 'POST') {
    const username = usernameOf(body.username);
    const position = requiredText(body.position, 60, '職位');
    requireValue(['admin', 'super'].includes(body.role), 400, '請選擇有效權限。');
    const hash = await passwordHash(validatePassword(body.password));
    const newId = crypto.randomUUID();
    await commitChange(db, sql(db,
      'INSERT OR IGNORE INTO accounts (id,username,position,role,active,password_hash,must_change) SELECT ?,?,?,?,1,?,1 WHERE ' + actorGuard,
      newId, username, position, body.role, hash, ...actor), account, ['account.created'], username, '帳號已存在或登入狀態已變更。');
    return json({ id: newId }, 201);
  }
  const prior = id && await sql(db, 'SELECT * FROM accounts WHERE id = ?', id).first();
  requireValue(prior, 404, '找不到職位帳號。');
  if (reset && method === 'POST') {
    requireValue(prior.id !== account.id, 400, '請使用修改自己的密碼。');
    const password = validatePassword(body.password);
    const [, rounds, salt] = prior.password_hash.split('$');
    requireValue(!fixedEqual(await passwordHash(password, salt, Number(rounds)), prior.password_hash), 400, '重設密碼須與原密碼不同。');
    await commitChange(db, sql(db,
      'UPDATE accounts SET password_hash=?, must_change=1, auth_version=auth_version+1 WHERE id=? AND auth_version=? AND ' + actorGuard,
      await passwordHash(password), id, prior.auth_version, ...actor), account, ['account.password_reset'], prior.username);
    return json({ ok: true });
  }
  if (!reset && method === 'PATCH') {
    const position = requiredText(body.position, 60, '職位');
    requireValue(['admin', 'super'].includes(body.role) && typeof body.active === 'boolean', 400, '請指定有效權限與啟用狀態。');
    const active = Number(body.active);
    const events = [];
    if (position !== prior.position) events.push('account.position_changed');
    if (body.role !== prior.role) events.push('account.role_changed');
    if (active !== prior.active) events.push(active ? 'account.enabled' : 'account.disabled');
    if (!events.length) return json({ ok: true });
    await commitChange(db, sql(db,
      "UPDATE accounts SET position=?,role=?,active=?,auth_version=auth_version+? WHERE id=? AND auth_version=? AND position=? AND " + actorGuard +
      " AND (role <> 'super' OR active = 0 OR (? = 'super' AND ? = 1) OR EXISTS (SELECT 1 FROM accounts other WHERE other.id <> ? AND other.role = 'super' AND other.active = 1))",
      position, body.role, active, Number(body.role !== prior.role || active !== prior.active), id, prior.auth_version, prior.position, ...actor, body.role, active, id),
    account, events, prior.username, '須至少保留一個啟用的超級管理員，或重新整理後再試。');
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

async function manage(request, db, path, method, account) {
  const notices = path.match(/^\/api\/admin\/notices(?:\/([a-f0-9-]{36}))?$/);
  if (notices) return manageNotices(request, db, method, notices[1], account);
  const accounts = path.match(/^\/api\/admin\/accounts(?:\/([a-f0-9-]{36})(\/reset)?)?$/);
  if (accounts || path === '/api/admin/audit') {
    requireValue(account.role === 'super', 403, '僅超級管理員可以使用。');
    if (accounts) return manageAccounts(request, db, method, accounts[1], accounts[2], account);
    if (method === 'GET') {
      const before = Number(new URL(request.url).searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
      requireValue(Number.isSafeInteger(before) && before > 0, 400, '操作紀錄分頁有誤。');
      const rows = (await sql(db, 'SELECT id, actor, occurred_at, action, target FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT 51', before).all()).results;
      return json({ entries: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null });
    }
  }
  throw new RequestError(404, '找不到此功能。');
}
