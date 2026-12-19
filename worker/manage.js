const noticeFields = 'id, title, body, category, publish_date, link_url, link_label, pinned, visible, created_at, created_by, updated_at, updated_by, audience';
const siteMcpActor = Object.freeze({ id: null, auth_version: null, username: 'site-mcp', role: 'super' });
const actorGuard = '(? = 1 OR EXISTS (SELECT 1 FROM accounts actor WHERE actor.id = ? AND actor.active = 1 AND actor.must_change = 0 AND actor.auth_version = ?))';
const actorBindings = account => [Number(account === siteMcpActor), account.id, account.auth_version];
const accountFields = 'id,username,position,role,active,must_change,version,created_at,updated_at';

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
  const audience = body.audience === undefined ? 'shared' : body.audience;
  requireValue(['shared','official','campaign'].includes(audience), 400, '公告適用主題無效。');
  return [title, content, body.category, date, link, label, Number(body.pinned), Number(body.visible), audience];
}

function auditAfterWrite(db, account, actions, target) {
  const placeholders = actions.map(() => '(?)').join(',');
  return sql(db, 'INSERT INTO audit_log(actor,occurred_at,action,target) SELECT ?,?,column1,? FROM (VALUES ' + placeholders + ') WHERE changes() = 1', account.username, timestamp(), target, ...actions);
}

async function commitChange(db, write, account, actions, target, message = '資料已變更，請重新整理後重試。') {
  const results = await db.batch([write, auditAfterWrite(db, account, actions, target)]);
  requireValue(results[0].meta.changes === 1, 409, message);
}

async function manageNotices(db, method, id, account, body) {
  if (!id && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + noticeFields + ' FROM notices ORDER BY pinned DESC, publish_date DESC, created_at DESC').all();
    return json({ notices: rows.results });
  }
  const actor = actorBindings(account);
  if (!id && method === 'POST') {
    const values = validatedNotice(body);
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db,
      sql(db, 'INSERT INTO notices (' + noticeFields + ') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ' + actorGuard,
        newId, ...values.slice(0, 8), now, account.username, now, account.username, values[8], ...actor),
      account, values[7] ? ['notice.created', 'notice.published'] : ['notice.created'], newId);
    return json({ id: newId }, 201);
  }
  if (id && ['PATCH', 'DELETE'].includes(method)) {
    const prior = await sql(db, 'SELECT ' + noticeFields + ' FROM notices WHERE id = ?', id).first();
    requireValue(prior, 404, '找不到公告。');
    if (body.expectedUpdatedAt !== undefined) requireValue(body.expectedUpdatedAt === prior.updated_at, 409, '公告已修改，請重新查詢。');
    const key = [id, prior.updated_at, ...actor];
    if (method === 'DELETE') {
      await commitChange(db, sql(db, 'DELETE FROM notices WHERE id = ? AND updated_at = ? AND ' + actorGuard, ...key), account, ['notice.deleted'], id);
    } else {
      const values = validatedNotice({ ...prior, visible: Boolean(prior.visible), pinned: Boolean(prior.pinned), ...body });
      const events = ['notice.updated'];
      if (values[7] !== prior.visible) events.push(values[7] ? 'notice.published' : 'notice.hidden');
      const modified = new Date(Math.max(Date.now(), Date.parse(prior.updated_at) + 1)).toISOString();
      await commitChange(db,
        sql(db, 'UPDATE notices SET title=?,body=?,category=?,publish_date=?,link_url=?,link_label=?,pinned=?,visible=?,audience=?,updated_at=?,updated_by=? WHERE id = ? AND updated_at = ? AND ' + actorGuard,
          ...values, modified, account.username, ...key),
        account, events, id);
    }
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

async function manageAccounts(db, method, id, reset, account, body) {
  requireValue(account.role === 'super', 403, '僅超級管理員可以管理職位帳號。');
  if (!id && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + accountFields + ' FROM accounts ORDER BY active DESC, role DESC, username').all();
    return json({ accounts: rows.results.map(accountView) });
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
    await commitChange(db, sql(db,
      'UPDATE accounts SET password_hash=?, must_change=1, auth_version=auth_version+1, version=version+1, updated_at=? WHERE id=? AND version=? AND ' + actorGuard,
      await passwordHash(password), timestamp(), id, prior.version, ...actor), account, ['account.password_reset'], prior.username);
    return json({ ok: true, version: prior.version + 1 });
  }
  if (!reset && method === 'PATCH') {
    const username = body.username === undefined ? prior.username : usernameOf(body.username);
    const position = body.position === undefined ? prior.position : requiredText(body.position, 60, '職位');
    const role = body.role === undefined ? prior.role : body.role;
    const activeFlag = body.active === undefined ? Boolean(prior.active) : body.active;
    requireValue(['admin', 'super'].includes(role) && typeof activeFlag === 'boolean', 400, '請指定有效權限與啟用狀態。');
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

async function manage(request, db, path, method, account) {
  const notices = path.match(/^\/api\/admin\/notices(?:\/([a-f0-9-]{36}))?$/);
  if (notices) return manageNotices(db, method, notices[1], account, method === 'GET' ? undefined : await bodyOf(request));
  const accounts = path.match(/^\/api\/admin\/accounts(?:\/([a-f0-9-]{36})(\/reset)?)?$/);
  if (accounts || path === '/api/admin/audit') {
    requireValue(account.role === 'super', 403, '僅超級管理員可以使用。');
    if (accounts) return manageAccounts(db, method, accounts[1], accounts[2], account, method === 'GET' ? undefined : await bodyOf(request));
    if (method === 'GET') {
      const before = Number(new URL(request.url).searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
      requireValue(Number.isSafeInteger(before) && before > 0, 400, '操作紀錄分頁有誤。');
      const rows = (await sql(db, 'SELECT id, actor, occurred_at, action, target, detail FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT 51', before).all()).results;
      return json({ entries: rows.slice(0, 50), next: rows.length > 50 ? rows[49].id : null });
    }
  }
  throw new RequestError(404, '找不到此功能。');
}
