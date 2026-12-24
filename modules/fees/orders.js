// 採買登記的商品與明細。合計存在 activity_registrations.fee_amount，應收仍由 charges.js 的 activityFeeSync() 產生。
// 金額一律由伺服器以目前的商品設定重算；登記的寫入只在 modules/activities/registrations.js 的 saveRegistrations()。
const orderLimits = { items: 30, sizes: 20, quantity: 99 };
const orderKey = line => line.item_id + ':' + (line.size_id ?? '');

// 活動查詢附帶的商品（含停售，不含已移除），接在 activityFeeColumn 的 JSON 內。
const orderItemsColumn = "json((SELECT json_group_array(json_object('id',i.id,'name',i.name,'amount',i.amount,'max',i.max_per_member,'sold_out',i.status='sold_out','sizes'," +
  "json((SELECT json_group_array(json_object('id',z.id,'name',z.name,'sold_out',z.status='sold_out')) FROM (SELECT * FROM fee_activity_item_sizes WHERE item_id=i.id AND status<>'removed' ORDER BY sort_order) z)))) " +
  "FROM (SELECT * FROM fee_activity_items WHERE activity_id=f.activity_id AND status<>'removed' ORDER BY sort_order) i))";

// 隊員目前的登記明細：Map(member_id → 明細)。取消的人沒有明細。
async function orderLines(db, activityId, memberIds = null) {
  const { results } = await sql(db, 'SELECT l.member_id,l.item_id,l.size_id,l.item_name,l.size_name,l.unit_price,l.quantity FROM activity_order_lines l JOIN activity_registrations g ON g.activity_id=l.activity_id AND g.member_id=l.member_id AND g.version=l.registration_version ' +
    "WHERE l.activity_id=? AND g.status='joined' AND (? IS NULL OR l.member_id IN (SELECT value FROM json_each(?))) ORDER BY l.member_id,l.line_no", activityId, memberIds && 1, JSON.stringify(memberIds ?? [])).all();
  const lines = new Map();
  for (const { member_id, ...line } of results) lines.set(member_id, [...(lines.get(member_id) ?? []), line]);
  return lines;
}
const sameQuantities = (a, b) => a.length === b.length && a.every(line => b.some(other => orderKey(other) === orderKey(line) && other.quantity === line.quantity));
const sameOrder = (a, b) => sameQuantities(a, b) && a.every(line => b.some(other => orderKey(other) === orderKey(line) && other.unit_price === line.unit_price));

// 依目前的商品設定核對並計價。current 為本人原本的明細：停售的只能保留或減少。
function orderChoice(activity, wanted, current = []) {
  requireValue(Array.isArray(wanted) && wanted.length <= orderLimits.items * orderLimits.sizes, 400, msg('activities.order_choose_items'));
  requireValue(wanted.length, 400, msg('activities.order_choose_at_least_one'));
  const items = activityFeeOf(activity)?.items ?? [];
  const quantities = new Map();
  for (const line of wanted) {
    requireValue(line && typeof line.item_id === 'string' && (line.size_id === null || typeof line.size_id === 'string') && Number.isInteger(line.quantity) && line.quantity >= 1 && line.quantity <= orderLimits.quantity, 400, msg('activities.order_choose_items'));
    requireValue(!quantities.has(orderKey(line)), 400, msg('activities.order_choose_items'));
    quantities.set(orderKey(line), line.quantity);
  }
  const lines = items.flatMap(item => (item.sizes.length ? item.sizes : [null]).flatMap(size => {
    const key = orderKey({ item_id: item.id, size_id: size?.id });
    const quantity = quantities.get(key);
    if (!quantity) return [];
    quantities.delete(key);
    if (item.sold_out || size?.sold_out) requireValue(quantity <= (current.find(line => orderKey(line) === key)?.quantity ?? 0), 409, msg('activities.order_name_sold_out', { name: item.name + (size ? ' ' + size.name : '') }));
    return [{ item_id: item.id, size_id: size?.id ?? null, item_name: item.name, size_name: size?.name ?? null, unit_price: item.amount, quantity }];
  }));
  requireValue(!quantities.size, 409, msg('activities.order_items_changed_refresh'));
  for (const item of items) if (item.max) requireValue(lines.filter(line => line.item_id === item.id).reduce((sum, line) => sum + line.quantity, 0) <= item.max, 400, msg('activities.order_name_max_count', { name: item.name, count: item.max }));
  const summary = lines.map(line => line.item_name + (line.size_name ? ' ' + line.size_name : '') + '×' + line.quantity).join('、');
  return { lines, total: lines.reduce((sum, line) => sum + line.unit_price * line.quantity, 0), summary: summary.length > 200 ? summary.slice(0, 199) + '…' : summary };
}

// 設定商品。改價、停售不影響已送出的人；還有人登記的商品或尺寸不能移除，請改用停售。
async function saveOrderItems(db, activity, body, account) {
  requireValue(activity.status !== 'cancelled', 409, msg('fees.activity_cancelled_so_its_fee_settings'));
  requireValue(Number.isInteger(body.version) && Array.isArray(body.items) && body.items.length >= 1 && body.items.length <= orderLimits.items, 400, msg('activities.order_add_items_first'));
  const prior = activityFeeOf(activity);
  const known = new Map((prior?.items ?? []).map(item => [item.id, new Set(item.sizes.map(size => size.id))]));
  const status = value => { requireValue(value === undefined || typeof value === 'boolean', 400, msg('activities.order_check_items')); return value ? 'sold_out' : 'active'; };
  const unique = list => requireValue(new Set(list.map(entry => entry.name)).size === list.length && new Set(list.map(entry => entry.id)).size === list.length, 400, msg('activities.order_names_cant_repeat'));
  const items = body.items.map((item, sort) => {
    requireValue(!item?.id || known.has(item.id), 409, msg('fees.fee_options_have_been_updated_refresh'));
    const sizes = item?.sizes ?? [];
    requireValue(Array.isArray(sizes) && sizes.length <= orderLimits.sizes, 400, msg('activities.order_check_items'));
    const max = item?.max ?? null;
    requireValue(max === null || Number.isInteger(max) && max >= 1 && max <= orderLimits.quantity, 400, msg('activities.order_max_must_whole_number'));
    const entry = { id: item?.id || crypto.randomUUID(), name: requiredText(item?.name, 60, msg('activities.order_item_name')), amount: feeAmount(item?.amount), max, status: status(item?.sold_out), sort,
      sizes: sizes.map((size, order) => {
        requireValue(!size?.id || known.get(item.id)?.has(size.id), 409, msg('fees.fee_options_have_been_updated_refresh'));
        return { id: size?.id || crypto.randomUUID(), name: requiredText(size?.name, 30, msg('activities.order_size')), status: status(size?.sold_out), sort: order };
      }) };
    unique(entry.sizes);
    return entry;
  });
  unique(items);
  // 目前登記中的組合都要還選得到：整個商品、個別尺寸，或原本不分尺寸後來加了尺寸。
  const kept = new Set(items.flatMap(item => (item.sizes.length ? item.sizes : [null]).map(size => orderKey({ item_id: item.id, size_id: size?.id }))));
  const used = [...(await orderLines(db, activity.id)).values()].flat().find(line => !kept.has(orderKey(line)));
  requireValue(!used, 409, used && msg('activities.order_name_in_use_mark_sold_out', { name: used.item_name + (used.size_name ? ' ' + used.size_name : '') }));
  const now = timestamp();
  const feeId = prior?.fee_id ?? crypto.randomUUID();
  const current = 'COALESCE((SELECT version FROM fee_activities WHERE activity_id=?),0)=?';
  const guard = [activity.id, body.version, ...actorBindings(account)];
  const saved = 'EXISTS (SELECT 1 FROM fee_activities WHERE activity_id=? AND version=? AND updated_at=?)';
  const savedBindings = [activity.id, body.version + 1, now];
  const sizes = items.flatMap(item => item.sizes.map(size => ({ ...size, item_id: item.id })));
  const field = name => "json_extract(value,'$." + name + "')";
  const results = await db.batch([
    sql(db, 'INSERT INTO fee_items (id,name,default_amount,active,created_at,updated_at) SELECT ?,?,0,1,?,? WHERE ? AND ' + current + ' AND ' + actorGuard, feeId, activity.title, now, now, Number(!prior?.fee_id), ...guard),
    sql(db, "INSERT INTO fee_activities (activity_id,mode,fee_id,created_at,updated_at) SELECT ?,'priced',?,?,? WHERE " + current + ' AND ' + actorGuard +
      ' ON CONFLICT(activity_id) DO UPDATE SET mode=excluded.mode,fee_id=excluded.fee_id,updated_at=excluded.updated_at,version=fee_activities.version+1', activity.id, feeId, now, now, ...guard),
    auditDetail(db, account, 'activity.items_updated', activity.id, { items: items.map(({ name, amount, max, status: state, sizes: list }) => ({ name, amount, max, status: state, sizes: list.map(size => size.name + (size.status === 'sold_out' ? '（停售）' : '')) })) }),
    sql(db, "UPDATE fee_activity_item_sizes SET status='removed' WHERE item_id IN (SELECT id FROM fee_activity_items WHERE activity_id=?) AND " + saved, activity.id, ...savedBindings),
    sql(db, "UPDATE fee_activity_items SET status='removed' WHERE activity_id=? AND " + saved, activity.id, ...savedBindings),
    sql(db, 'INSERT INTO fee_activity_items (id,activity_id,name,amount,max_per_member,status,sort_order,created_at,updated_at) SELECT ' + field('id') + ',?,' + ['name', 'amount', 'max', 'status', 'sort'].map(field).join(',') + ',?,? FROM json_each(?) WHERE ' + saved +
      ' ON CONFLICT(id) DO UPDATE SET name=excluded.name,amount=excluded.amount,max_per_member=excluded.max_per_member,status=excluded.status,sort_order=excluded.sort_order,updated_at=excluded.updated_at', activity.id, now, now, JSON.stringify(items), ...savedBindings),
    sql(db, 'INSERT INTO fee_activity_item_sizes (id,item_id,name,status,sort_order,created_at,updated_at) SELECT ' + ['id', 'item_id', 'name', 'status', 'sort'].map(field).join(',') + ',?,? FROM json_each(?) WHERE ' + saved +
      ' ON CONFLICT(id) DO UPDATE SET name=excluded.name,status=excluded.status,sort_order=excluded.sort_order,updated_at=excluded.updated_at', now, now, JSON.stringify(sizes), ...savedBindings),
  ]);
  requireValue(results[1].meta.changes === 1, 409, msg('fees.fee_settings_have_been_changed_refresh'));
}

// 幹部看的統計與每個人的明細。應收取自財務的 fee_entries，與首頁、繳費頁同一份；paid 只有是否已登記繳費。
async function orderReport(db, activity) {
  const fee = activityFeeOf(activity);
  const lines = await orderLines(db, activity.id);
  const entries = new Map((await sql(db, 'SELECT member_id,amount_override AS amount,paid_at IS NOT NULL AS paid FROM fee_entries WHERE fee_id=?', fee?.fee_id ?? '').all()).results.map(row => [row.member_id, row]));
  const totals = new Map();
  for (const line of [...lines.values()].flat()) totals.set(orderKey(line), { name: line.item_name, size: line.size_name, quantity: (totals.get(orderKey(line))?.quantity ?? 0) + line.quantity });
  // 名稱與順序以目前的設定為準。
  const items = (fee?.items ?? []).flatMap(item => (item.sizes.length ? item.sizes : [null]).flatMap(size => {
    const total = totals.get(orderKey({ item_id: item.id, size_id: size?.id }));
    return total ? [{ name: item.name, size: size?.name ?? null, quantity: total.quantity }] : [];
  }));
  return { lines, entries, summary: { people: lines.size, count: items.reduce((sum, item) => sum + item.quantity, 0), total: [...entries.values()].reduce((sum, entry) => sum + entry.amount, 0), items } };
}

async function orderCsv(db, activity, members, account) {
  const rows = [['流水號', '綽號', '品項', '尺寸', '單價', '數量', '小計', '本人合計', '繳費', '更新時間']];
  for (const member of members) for (const [index, line] of (member.lines ?? []).entries()) rows.push([member.serial_no, member.nickname || member.name, line.item_name, line.size_name, line.unit_price, line.quantity, line.unit_price * line.quantity,
    index ? null : member.fee_amount, member.paid ? '已登記繳費' : member.fee_amount ? '未繳' : '免繳', member.updated_at]);
  await audit(db, account.username, 'activity.orders_exported', activity.id).run();
  return new Response('\uFEFF' + rows.map(row => row.map(feeCsvCell).join(',')).join('\r\n') + '\r\n', { headers: { ...privateHeaders, 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="orders-' + activity.id + '.csv"' } });
}
