// 自訂分類的共用管理：公告與活動各有一張相同結構的表。停用只影響之後的選擇，既有內容照常顯示；不提供刪除。
// spec：{ table, event, rename? }。rename(db, 舊名, 新名) 回傳同一交易要一起執行的語句（分類名稱另存在內容表時使用）。
const categoryList = async (db, table) => (await sql(db, 'SELECT id,name,active,sort_order,version FROM ' + table + ' ORDER BY active DESC,sort_order,name').all()).results
  .map(row => ({ ...row, active: Boolean(row.active) }));

async function categoryApi(db, method, id, body, account, { table, event, rename }) {
  if (!id && method === 'GET') return json({ categories: await categoryList(db, table) });
  requireValue(method === (id ? 'PATCH' : 'POST'), 405, msg('common.action_isnt_available_here'));
  const prior = id && await sql(db, 'SELECT * FROM ' + table + ' WHERE id=?', id).first();
  requireValue(!id || prior, 404, msg('common.category_not_found'));
  const next = { name: '', active: true, sort_order: 0, ...(prior ? { ...prior, active: Boolean(prior.active) } : {}), ...body };
  const name = requiredText(next.name, 40, msg('common.category_name'));
  requireValue(typeof next.active === 'boolean', 400, msg('common.specify_whether_active'));
  requireValue(Number.isInteger(next.sort_order) && next.sort_order >= 0 && next.sort_order <= 9999, 400, msg('common.order_must_whole_number_from_0'));
  requireValue(!await sql(db, 'SELECT 1 FROM ' + table + ' WHERE name=? AND id<>?', name, id ?? '').first(), 409, msg('common.category_with_name_already_exists'));
  const now = timestamp();
  const newId = id ?? crypto.randomUUID();
  const write = prior
    ? sql(db, 'UPDATE ' + table + ' SET name=?,active=?,sort_order=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, name, Number(next.active), next.sort_order, now, id, body.version ?? 0, ...actorBindings(account))
    : sql(db, 'INSERT INTO ' + table + ' (id,name,active,sort_order,created_at,updated_at) SELECT ?,?,?,?,?,? WHERE ' + actorGuard, newId, name, Number(next.active), next.sort_order, now, now, ...actorBindings(account));
  // 改名的連帶更新只在分類本身確實改成新名稱後才執行。
  const renamed = prior && name !== prior.name && rename ? rename(db, prior.name, name, newId, (body.version ?? 0) + 1) : [];
  const results = await db.batch([write, auditAfterWrite(db, account, [event + (prior ? '.updated' : '.created')], name), ...renamed]);
  requireValue(results[0].meta.changes === 1, 409, msg('common.category_has_been_changed_refresh_try'));
  return json({ id: newId, categories: await categoryList(db, table) }, prior ? 200 : 201);
}
