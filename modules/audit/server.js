// 紀錄只存編號；查看時才換成目前的名稱，已刪除的查不到就由畫面說明。明細只取隊員編號，不多查其他資料。
async function auditNames(db, rows) {
  const ids = new Set();
  for (const { actor, target, detail } of rows) {
    for (const id of [actor, target, target.split(':')[1]]) if (id) ids.add(id);
    let changes, previous; try { ({ changes, previous } = JSON.parse(detail) ?? {}); } catch { changes = null; }
    if (typeof previous === 'string') ids.add(previous); // 被取代的上傳者
    if (Array.isArray(changes)) for (const { member_id: id } of changes) if (typeof id === 'string') ids.add(id);
  }
  const member = "'#'||printf('%03d',m.serial_no)||' '||COALESCE(NULLIF(m.nickname,''),m.name)";
  const sources = [`SELECT ${member} FROM dispatch_members m WHERE m.id=i.value`,
    ...[['activities', 'title'], ['notices', 'title'], ['seasons', 'name'], ['fee_items', 'name'], ['fee_methods', 'name'], ['race_events', 'name'], ['river_cameras', 'name'], ['member_tags', 'name']].map(([table, column]) => `SELECT ${column} FROM ${table} WHERE id=i.value`),
    "SELECT json_extract(b.details,'$.name') FROM dispatch_boats b WHERE b.id=i.value", 'SELECT p.date||\' \'||p.starts||\' \'||p.venue FROM dispatch_practices p WHERE p.id=i.value',
    `SELECT COALESCE(CASE WHEN a.role<>'member' THEN NULLIF(a.position,'') END,${member},NULLIF(a.position,'')) FROM accounts a LEFT JOIN dispatch_members m ON m.id=a.member_id WHERE a.username=i.value`];
  const { results } = await sql(db, 'SELECT i.value AS id,COALESCE(' + sources.map(source => '(' + source + ')').join(',') + ') AS name FROM json_each(?) i', JSON.stringify([...ids])).all();
  return Object.fromEntries(results.filter(row => row.name).map(row => [row.id, row.name]));
}

async function auditPageApi(request, db, method) {
    if (method === 'GET') {
      const before = Number(new URL(request.url).searchParams.get('before') ?? Number.MAX_SAFE_INTEGER);
      requireValue(Number.isSafeInteger(before) && before > 0, 400, msg('audit.invalid_activity_log_page'));
      const rows = (await sql(db, 'SELECT id, actor, occurred_at, action, target, detail FROM audit_log WHERE id < ? ORDER BY id DESC LIMIT 51', before).all()).results;
      const entries = rows.slice(0, 50);
      return json({ entries, names: await auditNames(db, entries), next: rows.length > 50 ? rows[49].id : null });
    }
  throw new RequestError(404, msg('common.feature_wasnt_found'));
}
