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

// 功能類別對應操作代碼的前綴；其他（含將來的新代碼）仍可查到。
const auditCategoryPrefixes = {
  accounts: ['account','privacy','registration_link','member_claim','ai'],
  members: ['member','member_profile','member_tag','member_race_data','line_binding'],
  notices: ['notice','notice_category','translation'],
  activities: ['activity','activity_category'],
  fees: ['fee','fee_method','fee_entry'],
  training: ['training','line'],
  dispatch: ['dispatch'],
  races: ['race','race_field','race_entry','race_field_value','race_link','race_demo','race_officers','race_export','race_attachment','race_supplements'],
  river: ['river'], staff: ['staff'], schedule: ['schedule'],
  other: [],
};

// 多選區分「沒有條件」及「沒有勾選任何項目」。排除清單讓全選後取消少數人時仍送出很短的查詢。
function auditFilterSelection(params, name, legacy, allowed) {
  const included = params.get(name), excluded = params.get('exclude_' + name);
  const validMode = !(included !== null && excluded !== null) && (!legacy || (included === null && excluded === null));
  requireValue(validMode, 400, msg('audit.invalid_filter'));
  if (included === null && excluded === null) return { values: legacy ? [legacy] : null, exclude: false };
  let values;
  try { values = JSON.parse(included ?? excluded); } catch { values = null; }
  requireValue(Array.isArray(values) && values.every(value=>typeof value==='string' && value && (!allowed || allowed.includes(value))), 400, msg('audit.invalid_filter'));
  return { values: [...new Set(values)], exclude: excluded !== null };
}

// 網站及 MCP 共用同一組操作者與類別篩選，包括空選及其他類別。
function auditSelectionFilters(params, actor, category) {
  const filters = [];
  const actors = auditFilterSelection(params,'actors',actor);
  if (actors.values !== null) filters.push([true, 'actor ' + (actors.exclude ? 'NOT IN' : 'IN') + ' (SELECT value FROM json_each(?))', JSON.stringify(actors.values)]);
  const keys = Object.keys(auditCategoryPrefixes);
  requireValue(!category || keys.includes(category), 400, msg('audit.invalid_filter'));
  const selection = auditFilterSelection(params,'categories',category,keys);
  if (selection.values !== null) {
    const selected = selection.exclude ? keys.filter(key=>!selection.values.includes(key)) : selection.values;
    const prefixes = selected.flatMap(key=>auditCategoryPrefixes[key]);
    const categoryOf = "(CASE WHEN action='dispatch.member' THEN 'member' ELSE substr(action,1,instr(action||'.','.')-1) END)";
    const parts = [], values = [];
    if (prefixes.length) { parts.push(categoryOf + ' IN (SELECT value FROM json_each(?))'); values.push(JSON.stringify(prefixes)); }
    if (selected.includes('other')) { parts.push(categoryOf + ' NOT IN (SELECT value FROM json_each(?))'); values.push(JSON.stringify(Object.values(auditCategoryPrefixes).flat())); }
    filters.push([true, parts.length ? '(' + parts.join(' OR ') + ')' : '0=1', ...values]);
  }
  return filters;
}

async function auditPageApi(request, db, method) {
  if (method === 'GET') {
    const params = new URL(request.url).searchParams;
    const before = Number(params.get('before') ?? Number.MAX_SAFE_INTEGER);
    requireValue(Number.isSafeInteger(before) && before > 0, 400, msg('audit.invalid_activity_log_page'));
    const { from = '', to = '', actor = '', category = '' } = Object.fromEntries(params);
    const validDate = value => !value || (/^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value);
    requireValue(validDate(from) && validDate(to) && (!from || !to || from <= to) && (!category || Object.hasOwn(auditCategoryPrefixes, category)), 400, msg('audit.invalid_filter'));
    // 日期依台灣日曆，SQL 篩選在分頁之前執行；不把原始明細或人名以外資料送進選項。
    const conditions = ['id < ?'], bindings = [before];
    if (from) { conditions.push("date(occurred_at,'+8 hours') >= ?"); bindings.push(from); }
    if (to) { conditions.push("date(occurred_at,'+8 hours') <= ?"); bindings.push(to); }
    for (const [, clause, ...values] of auditSelectionFilters(params, actor, category)) {
      conditions.push(clause); bindings.push(...values);
    }
    // 舊呼叫預設 50 筆不變；後台採每頁 10 筆。
    const limit = params.get('limit') === '10' ? 10 : 50;
    const rows = (await sql(db, 'SELECT id, actor, occurred_at, action, target, detail FROM audit_log WHERE ' + conditions.join(' AND ') + ' ORDER BY id DESC LIMIT ?', ...bindings, limit + 1).all()).results;
    const entries = rows.slice(0, limit);
    const result = { entries, names: await auditNames(db, entries), next: rows.length > limit ? rows[limit - 1].id : null };
    if (limit === 10) {
      const { results: actors } = await sql(db, 'SELECT DISTINCT actor FROM audit_log ORDER BY actor').all();
      const actorNames = await auditNames(db, actors.map(({ actor }) => ({ actor, target: '', detail: null })));
      result.actors = actors.map(({ actor }) => ({ actor, name: actorNames[actor] ?? null }));
    }
    return json(result);
  }
  throw new RequestError(404, msg('common.feature_wasnt_found'));
}
