// 公告分類存在 notices.category（名稱本身）；改名時同一交易更新使用中的公告。
const noticeCategoryApi = (db, method, id, body, account) => {
  requirePermission(account, 'administration');
  return categoryApi(db, method, id, body, account, { table: 'notice_categories', event: 'notice_category', rename: (database, before, after, categoryId, version) => [
    sql(database, 'UPDATE notices SET category=? WHERE category=? AND EXISTS (SELECT 1 FROM notice_categories WHERE id=? AND name=? AND version=?)', after, before, categoryId, after, version)] });
};
// 寫入當下分類仍在清單內，避免與同時改名交錯而留下不存在的分類。
const noticeCategoryGuard = 'EXISTS (SELECT 1 FROM notice_categories WHERE name=?)';

// 勾選「通知」時，儲存後通知看得到這則公告的人；沒勾就不通知（與活動、練習日的預設相反，避免小修改也打擾全隊）。
// 還沒顯示、發布日未到或已到期的公告不通知，回傳 0；發布日到了可再編輯勾選。同一次儲存只會通知一次。
async function notifyNotice(env, id) {
  const db = env.DB;
  const today = taipeiToday(timestamp());
  const notice = await sql(db, "SELECT title,viewer_scope,updated_at FROM notices WHERE id=? AND visible=1 AND publish_date<=? AND (end_date IS NULL OR end_date>=?)", id, today, today).first();
  if (!notice) return 0;
  const staff = await staffAccounts(db);
  const accounts = notice.viewer_scope === 'staff' ? staff : [...new Set([...await activeMemberAccounts(db), ...staff])];
  return notify(env, { accounts, type: 'notice.published', title: '新公告', body: '「' + notice.title + '」', url: '/home?notice=' + id, key: 'notice.published:' + id + ':' + notice.updated_at });
}

// 有帶 env 且明確指定 notify 才通知。
async function manageNotices(db, method, id, account, body, env = null) {
  requirePermission(account, 'administration');
  if (!id && method === 'GET') {
    const rows = await sql(db, 'SELECT ' + noticeFields + ' FROM notices ORDER BY pinned DESC, publish_date DESC, created_at DESC').all();
    return json({ notices: rows.results, categories: await categoryList(db, 'notice_categories') });
  }
  const actor = actorBindings(account);
  const wanted = Boolean(env) && body.notify !== undefined && notifyWanted(body);
  if (!id && method === 'POST') {
    const values = await validatedNotice(db, body);
    const newId = crypto.randomUUID();
    const now = timestamp();
    await commitChange(db,
      sql(db, 'INSERT INTO notices (' + noticeFields + ') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ' + noticeCategoryGuard + ' AND ' + actorGuard,
        newId, ...values.slice(0, 8), now, account.username, now, account.username, values[8], values[9], values[2], ...actor),
      account, values[7] ? ['notice.created', 'notice.published'] : ['notice.created'], newId);
    const translation_status = await autoTranslateContent(env, account, 'notice', newId, { title: values[0], body: values[1] }, body.translate);
    return json({ id: newId, translation_status, ...(wanted ? { notified: await notifyNotice(env, newId) } : {}) }, 201);
  }
  if (id && ['PATCH', 'DELETE'].includes(method)) {
    const prior = await sql(db, 'SELECT ' + noticeFields + ' FROM notices WHERE id = ?', id).first();
    requireValue(prior, 404, msg('notices.notice_not_found'));
    if (body.expectedUpdatedAt !== undefined) requireValue(body.expectedUpdatedAt === prior.updated_at, 409, msg('notices.notice_has_been_changed_search_again'));
    const key = [id, prior.updated_at, ...actor];
    if (method === 'DELETE') {
      await commitChange(db, sql(db, 'DELETE FROM notices WHERE id = ? AND updated_at = ? AND ' + actorGuard, ...key), account, ['notice.deleted'], id);
    } else {
      const values = await validatedNotice(db, { ...prior, visible: Boolean(prior.visible), pinned: Boolean(prior.pinned), ...body }, prior);
      const events = ['notice.updated'];
      if (values[7] !== prior.visible) events.push(values[7] ? 'notice.published' : 'notice.hidden');
      const modified = new Date(Math.max(Date.now(), Date.parse(prior.updated_at) + 1)).toISOString();
      await commitChange(db,
        sql(db, 'UPDATE notices SET title=?,body=?,category=?,publish_date=?,link_url=?,link_label=?,pinned=?,visible=?,viewer_scope=?,end_date=?,updated_at=?,updated_by=? WHERE id = ? AND updated_at = ? AND ' + noticeCategoryGuard + ' AND ' + actorGuard,
          ...values, modified, account.username, id, prior.updated_at, values[2], ...actor),
        account, events, id);
      const translation_status = await autoTranslateContent(env, account, 'notice', id, { title: values[0], body: values[1] }, body.translate, values[0] !== prior.title || values[1] !== prior.body);
      return json({ ok: true, translation_status, ...(wanted ? { notified: await notifyNotice(env, id) } : {}) });
    }
    return json({ ok: true });
  }
  throw new RequestError(405, msg('common.action_isnt_available_here'));
}

