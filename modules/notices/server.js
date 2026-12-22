async function manageNotices(db, method, id, account, body) {
  requirePermission(account, 'administration');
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
      sql(db, 'INSERT INTO notices (' + noticeFields + ') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ' + actorGuard,
        newId, ...values.slice(0, 8), now, account.username, now, account.username, values[8], values[9], ...actor),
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
        sql(db, 'UPDATE notices SET title=?,body=?,category=?,publish_date=?,link_url=?,link_label=?,pinned=?,visible=?,audience=?,viewer_scope=?,updated_at=?,updated_by=? WHERE id = ? AND updated_at = ? AND ' + actorGuard,
          ...values, modified, account.username, ...key),
        account, events, id);
    }
    return json({ ok: true });
  }
  throw new RequestError(405, '此操作不適用。');
}

