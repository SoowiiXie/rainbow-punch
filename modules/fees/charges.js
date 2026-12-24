// 自動應收：活動收費方案與賽季練習費。每場收費活動、每個計費賽季對應一個收費項目，應收仍寫在 fee_entries。
//
// 其他模組只做兩件事：在自己的交易最後附上 activityFeeSync() 或 seasonFeeSync()，不要直接寫 fee_* 資料表。
// 應收由「寫入後的報名狀態或意願」重新推導，因此重複執行、重送或同時操作都不會重複計費。
// 已登記繳款者只更新應繳金額並標記待財務處理，繳款金額、方式、末五碼、證明與登記時間都不動，也不自動退款。

// 活動查詢附帶的收費設定；沒有設定時為 NULL。只含啟用中的方案。
const activityFeeColumn = "(SELECT json_object('mode',f.mode,'version',f.version,'fee_id',f.fee_id,'options',(SELECT json_group_array(json_object('id',o.id,'name',o.name,'amount',o.amount)) " +
  "FROM (SELECT * FROM fee_activity_options WHERE activity_id=f.activity_id AND active=1 ORDER BY sort_order) o),'items'," + orderItemsColumn + ') FROM fee_activities f WHERE f.activity_id=a.id) AS fee_json';
function activityFeeOf({ fee_json }) {
  const fee = fee_json ? JSON.parse(fee_json) : null;
  return fee && { ...fee, options: typeof fee.options === 'string' ? JSON.parse(fee.options) : fee.options, items: fee.items.map(item => ({ ...item, sold_out: Boolean(item.sold_out), sizes: item.sizes.map(size => ({ ...size, sold_out: Boolean(size.sold_out) })) })) };
}
// 給隊員與活動幹部看的內容；不含收費項目編號。採買另附商品與尺寸。
const activityFeeView = activity => { const fee = activityFeeOf(activity); return fee && { mode: fee.mode, version: fee.version, options: fee.options, ...(activity.collect ? { items: fee.items } : {}) }; };

// 報名適用的方案；沒有計費時為 null。只有一個方案時可省略。
function activityFeeChoice(activity, optionId) {
  const fee = activityFeeOf(activity);
  if (fee?.mode !== 'priced') { requireValue(!optionId, 409, msg('fees.fee_settings_have_been_updated_refresh')); return null; }
  const option = optionId ? fee.options.find(item => item.id === optionId) : fee.options.length === 1 ? fee.options[0] : null;
  requireValue(option, optionId ? 409 : 400, optionId ? msg('fees.fee_option_no_longer_available_refresh') : msg('fees.activity_has_several_fee_options_choose'));
  return option;
}

// 展示資料（scripts/synthetic 的保留編號區段）的賽季、活動與收費項目只對合成隊員產生應收；真人可以操作，但金額一律為 0。
const syntheticId = "GLOB 'ffff2026-0006-4000-80*'";
const chargeable = (source, member) => `(${source} NOT ${syntheticId} OR ${member} ${syntheticId})`;

// 每位報名者目前應有的應收。整場取消、取消報名、免費與待定都是 0。
const activityCharges = 'SELECT f.fee_id,g.member_id,CASE WHEN g.status=\'joined\' AND a.status<>\'cancelled\' AND ' + chargeable('g.activity_id', 'g.member_id') + ' THEN COALESCE(g.fee_amount,0) ELSE 0 END AS amount,g.fee_option_name AS detail ' +
  'FROM fee_activities f JOIN activities a ON a.id=f.activity_id JOIN activity_registrations g ON g.activity_id=f.activity_id WHERE f.activity_id=? AND f.fee_id IS NOT NULL';
// 有效參加意願日數：填「參加」且練習未取消。
const seasonFeeDays = (season, member) => `(SELECT count(*) FROM practice_days d JOIN practice_intentions i ON i.practice_day_id=d.id AND i.member_id=${member} AND i.response='yes' WHERE d.season_id=${season} AND d.status='scheduled')`;
// 暫定公式：min(有效參加意願日數 × 每日費率, 賽季上限)。全隊普通練習每天只有一筆 practice_days，二刷不會重複計算。rule 供預覽時代入尚未儲存的設定。
const seasonCharges = (rule = 'fee_seasons') => "SELECT f.fee_id,m.id AS member_id,CASE WHEN f.active=1 AND s.status<>'draft' AND " + chargeable('s.id', 'm.id') + " THEN MIN(m.days*f.daily_rate,f.season_cap) ELSE 0 END AS amount,m.days||' 日' AS detail,m.days " +
  `FROM ${rule} f JOIN seasons s ON s.id=f.season_id JOIN (SELECT p.id,${seasonFeeDays('?', 'p.id')} AS days FROM` +
  " dispatch_members p WHERE ? IS NULL OR p.id=?) m WHERE f.season_id=?";
const seasonChargeBindings = (seasonId, memberId = null) => [seasonId, memberId, memberId, seasonId];

// 依序：留下異動、更新既有應收、移除未繳且已不需繳的應收、建立新的應收。金額沒變就什麼都不寫。
function feeSyncWrites(db, charges, bindings, { reason, account, now = timestamp() }) {
  const from = ' FROM (' + charges + ') w ';
  return [
    sql(db, 'INSERT INTO fee_entry_changes (fee_id,member_id,previous_amount,next_amount,reason,detail,paid,changed_at,actor_account_id) SELECT w.fee_id,w.member_id,COALESCE(e.amount_override,0),w.amount,?,w.detail,e.paid_at IS NOT NULL,?,?' + from +
      'LEFT JOIN fee_entries e ON e.fee_id=w.fee_id AND e.member_id=w.member_id WHERE COALESCE(e.amount_override,0)<>w.amount', reason, now, account.id, ...bindings),
    sql(db, "UPDATE fee_entries SET amount_override=w.amount,review_reason=CASE WHEN paid_at IS NULL OR paid_amount=w.amount THEN NULL WHEN w.amount=0 THEN 'cancelled' ELSE 'amount_changed' END," +
      'updated_at=CASE WHEN paid_at IS NULL THEN ? ELSE updated_at END,version=version+1' + from +
      'WHERE fee_entries.fee_id=w.fee_id AND fee_entries.member_id=w.member_id AND amount_override IS NOT w.amount AND (paid_at IS NOT NULL OR w.amount>0)', now, ...bindings),
    sql(db, 'DELETE FROM fee_entries WHERE paid_at IS NULL AND EXISTS (SELECT 1' + from + 'WHERE w.fee_id=fee_entries.fee_id AND w.member_id=fee_entries.member_id AND w.amount=0)', ...bindings),
    sql(db, 'INSERT INTO fee_entries (fee_id,member_id,amount_override,created_at,updated_at) SELECT w.fee_id,w.member_id,w.amount,?,?' + from + 'WHERE w.amount>0 ON CONFLICT(fee_id,member_id) DO NOTHING', now, now, ...bindings),
  ];
}
// 沒有設定收費的活動或賽季不會有任何作用，呼叫端不需要先判斷。
const activityFeeSync = (db, activityId, options) => feeSyncWrites(db, activityCharges, [activityId], options);
const seasonFeeSync = (db, seasonId, options, memberId) => feeSyncWrites(db, seasonCharges(), seasonChargeBindings(seasonId, memberId), options);

// 名稱跟著活動與賽季；依目前資料推導，可附在任何修改之後。
const feeNameSync = (db, kind, id) => kind === 'activity'
  ? sql(db, 'UPDATE fee_items SET name=(SELECT title FROM activities WHERE id=?) WHERE id=(SELECT fee_id FROM fee_activities WHERE activity_id=?)', id, id)
  : sql(db, "UPDATE fee_items SET name=(SELECT name||' 練習費' FROM seasons WHERE id=?) WHERE id=(SELECT fee_id FROM fee_seasons WHERE season_id=?)", id, id);
// 刪除活動草稿或空的賽季前，先移除收費設定；condition 為與刪除相同的條件。有應收或異動紀錄的收費項目會留下。
const feeRuleRemoval = (db, kind, id, feeId, condition, bindings) => [
  ...(kind === 'activity' ? [sql(db, 'DELETE FROM fee_activity_options WHERE activity_id=? AND ' + condition, id, ...bindings), sql(db, 'DELETE FROM fee_activity_item_sizes WHERE item_id IN (SELECT id FROM fee_activity_items WHERE activity_id=?) AND ' + condition, id, ...bindings),
    sql(db, 'DELETE FROM fee_activity_items WHERE activity_id=? AND ' + condition, id, ...bindings)] : []),
  sql(db, 'DELETE FROM ' + (kind === 'activity' ? 'fee_activities WHERE activity_id' : 'fee_seasons WHERE season_id') + '=? AND ' + condition, id, ...bindings),
  sql(db, 'DELETE FROM fee_items WHERE id=? AND NOT EXISTS (SELECT 1 FROM fee_activities WHERE fee_id=fee_items.id) AND NOT EXISTS (SELECT 1 FROM fee_seasons WHERE fee_id=fee_items.id) ' +
    'AND NOT EXISTS (SELECT 1 FROM fee_entries WHERE fee_id=fee_items.id) AND NOT EXISTS (SELECT 1 FROM fee_entry_changes WHERE fee_id=fee_items.id)', feeId),
];

// ---- 活動收費方案：由管理該活動的人設定（呼叫端已驗權），不提供任何繳款資料 ----
async function saveActivityFees(db, activity, body, account) {
  if (activity.collect) return saveOrderItems(db, activity, body, account);
  requireValue(activity.status !== 'cancelled', 409, msg('fees.activity_cancelled_so_its_fee_settings'));
  requireValue(['free', 'priced', 'pending'].includes(body.mode) && Number.isInteger(body.version), 400, msg('common.choose_how_charge'));
  const prior = activityFeeOf(activity);
  const priced = body.mode === 'priced';
  requireValue(!priced || Array.isArray(body.options) && body.options.length >= 1 && body.options.length <= 20, 400, msg('fees.add_at_least_one_fee_option'));
  const known = new Set(prior?.options.map(option => option.id));
  const options = (priced ? body.options : []).map((option, index) => {
    requireValue(!option?.id || known.has(option.id), 409, msg('fees.fee_options_have_been_updated_refresh'));
    return { id: option?.id || crypto.randomUUID(), name: requiredText(option?.name, 60, msg('common.option_name')), amount: feeAmount(option?.amount), sort: index };
  });
  requireValue(new Set(options.map(option => option.name)).size === options.length && new Set(options.map(option => option.id)).size === options.length, 400, msg('fees.option_names_cant_repeated'));
  const now = timestamp();
  const feeId = prior?.fee_id ?? (priced ? crypto.randomUUID() : null);
  const current = 'COALESCE((SELECT version FROM fee_activities WHERE activity_id=?),0)=?';
  const guard = [activity.id, body.version, ...actorBindings(account)];
  const saved = 'EXISTS (SELECT 1 FROM fee_activities WHERE activity_id=? AND version=? AND updated_at=?)';
  const savedBindings = [activity.id, body.version + 1, now];
  const results = await db.batch([
    sql(db, 'INSERT INTO fee_items (id,name,default_amount,active,created_at,updated_at) SELECT ?,?,0,1,?,? WHERE ? AND ' + current + ' AND ' + actorGuard, feeId ?? '', activity.title, now, now, Number(priced && !prior?.fee_id), ...guard),
    sql(db, 'INSERT INTO fee_activities (activity_id,mode,fee_id,created_at,updated_at) SELECT ?,?,?,?,? WHERE ' + current + ' AND ' + actorGuard +
      ' ON CONFLICT(activity_id) DO UPDATE SET mode=excluded.mode,fee_id=excluded.fee_id,updated_at=excluded.updated_at,version=fee_activities.version+1', activity.id, body.mode, feeId, now, now, ...guard),
    auditDetail(db, account, 'activity.fees_updated', activity.id, { mode: body.mode, options: options.map(({ name, amount }) => ({ name, amount })) }),
    sql(db, 'UPDATE fee_activity_options SET active=0 WHERE activity_id=? AND ' + saved, activity.id, ...savedBindings),
    sql(db, "INSERT INTO fee_activity_options (id,activity_id,name,amount,sort_order,created_at,updated_at) SELECT json_extract(value,'$.id'),?,json_extract(value,'$.name'),json_extract(value,'$.amount'),json_extract(value,'$.sort'),?,? FROM json_each(?) WHERE " + saved +
      ' ON CONFLICT(id) DO UPDATE SET name=excluded.name,amount=excluded.amount,sort_order=excluded.sort_order,active=1,updated_at=excluded.updated_at', activity.id, now, now, JSON.stringify(options), ...savedBindings),
  ]);
  requireValue(results[1].meta.changes === 1, 409, msg('fees.fee_settings_have_been_changed_refresh'));
}

// 對「已報名但沒有計費」的人明確建立應收：費用待定後定案、或先開放報名才設定收費時使用。不會改變已計費的人。
async function chargeRegistrations(db, activity, body, account) {
  requireValue(activity.status !== 'cancelled', 409, msg('fees.activity_cancelled_so_charges_cant_created'));
  requireValue(Array.isArray(body.member_ids) && body.member_ids.length >= 1 && body.member_ids.length <= 500 && body.member_ids.every(id => typeof id === 'string') && Number.isInteger(body.version), 400, msg('fees.choose_members_charge'));
  const fee = activityFeeOf(activity);
  requireValue(fee?.mode === 'priced', 409, msg('fees.set_up_fee_options_first'));
  requireValue(fee.version === body.version, 409, msg('fees.fee_settings_have_been_changed_refresh'));
  const option = activityFeeChoice(activity, body.fee_option_id);
  const members = [...new Set(body.member_ids)];
  const list = JSON.stringify(members);
  const pending = "activity_id=? AND status='joined' AND fee_amount IS NULL AND member_id IN (SELECT value FROM json_each(?))";
  const results = await db.batch([
    sql(db, 'UPDATE activity_registrations SET fee_option_id=?,fee_option_name=?,fee_amount=? WHERE ' + pending + ' AND (SELECT count(*) FROM activity_registrations WHERE ' + pending + ')=? AND (SELECT version FROM fee_activities WHERE activity_id=?)=? AND ' + actorGuard,
      option.id, option.name, option.amount, activity.id, list, activity.id, list, members.length, activity.id, fee.version, ...actorBindings(account)),
    auditDetail(db, account, 'activity.fees_charged', activity.id, { option: option.name, amount: option.amount, count: members.length }, members.length),
    ...activityFeeSync(db, activity.id, { reason: 'confirmed', account }),
  ]);
  requireValue(results[0].meta.changes === members.length, 409, msg('fees.someones_registration_charge_status_changed_so'));
}

// ---- 賽季練習費：/api/admin/fees/seasons（限 finance，由 feeManageApi 驗權） ----
async function seasonFeeList(db) {
  const { results } = await sql(db, 'SELECT s.id,s.name,s.start_date,s.end_date,s.status,f.fee_id,f.daily_rate,f.season_cap,f.active,COALESCE(f.version,0) AS version,(SELECT count(*) FROM fee_entries e WHERE e.fee_id=f.fee_id AND e.amount_override>0) AS member_count,' +
    '(SELECT COALESCE(sum(e.amount_override),0) FROM fee_entries e WHERE e.fee_id=f.fee_id) AS total_amount FROM seasons s LEFT JOIN fee_seasons f ON f.season_id=s.id ORDER BY s.start_date DESC,s.name').all();
  return results.map(row => ({ ...row, active: Boolean(row.active) }));
}
async function saveSeasonFee(db, seasonId, body, account) {
  const season = await sql(db, 'SELECT s.id,s.name,f.fee_id,COALESCE(f.version,0) AS version FROM seasons s LEFT JOIN fee_seasons f ON f.season_id=s.id WHERE s.id=?', seasonId).first();
  requireValue(season, 404, msg('common.season_not_found'));
  const rate = feeAmount(body.daily_rate);
  const cap = feeAmount(body.season_cap);
  const active = feeActive(body.active);
  requireValue(body.version === season.version, 409, msg('fees.practice_fee_settings_have_been_changed'));
  const feeId = season.fee_id ?? crypto.randomUUID();
  // 套用前先看影響：與正式計算同一段 SQL，只是代入尚未儲存的設定。
  const { results } = await sql(db, 'SELECT w.member_id,w.amount,COALESCE(e.amount_override,0) AS before,e.paid_at IS NOT NULL AS paid FROM (' + seasonCharges('(SELECT ? AS season_id,? AS fee_id,? AS daily_rate,? AS season_cap,? AS active)') +
    ') w LEFT JOIN fee_entries e ON e.fee_id=w.fee_id AND e.member_id=w.member_id WHERE w.amount>0 OR e.member_id IS NOT NULL', season.id, feeId, rate, cap, active, ...seasonChargeBindings(season.id)).all();
  const changed = results.filter(row => row.amount !== row.before);
  const effect = { members: results.filter(row => row.amount > 0).length, total: results.reduce((sum, row) => sum + row.amount, 0), changed: changed.length, paid_changed: changed.filter(row => row.paid).length };
  if (body.preview === true) return effect;
  const now = timestamp();
  const guard = 'COALESCE((SELECT version FROM fee_seasons WHERE season_id=?),0)=? AND ' + actorGuard;
  const bindings = [season.id, season.version, ...actorBindings(account)];
  const batch = await db.batch([
    sql(db, 'INSERT INTO fee_items (id,name,default_amount,active,created_at,updated_at) SELECT ?,?,0,1,?,? WHERE ? AND ' + guard, feeId, season.name + ' 練習費', now, now, Number(!season.fee_id), ...bindings),
    sql(db, 'INSERT INTO fee_seasons (season_id,fee_id,daily_rate,season_cap,active,created_at,updated_at) SELECT ?,?,?,?,?,?,? WHERE ' + guard +
      ' ON CONFLICT(season_id) DO UPDATE SET daily_rate=excluded.daily_rate,season_cap=excluded.season_cap,active=excluded.active,updated_at=excluded.updated_at,version=fee_seasons.version+1', season.id, feeId, rate, cap, active, now, now, ...bindings),
    auditDetail(db, account, 'fee.season_updated', season.id, { daily_rate: rate, season_cap: cap, active: Boolean(active) }),
    ...seasonFeeSync(db, season.id, { reason: 'season_rule', account, now }),
  ]);
  requireValue(batch[1].meta.changes === 1, 409, msg('fees.practice_fee_settings_have_been_changed'));
  return effect;
}
async function seasonFeeApi(request, db, method, account, seasonId) {
  if (method === 'GET' && !seasonId) return json({ seasons: await seasonFeeList(db) });
  requireValue(method === 'PUT' && seasonId, 405, msg('common.action_isnt_available_here'));
  const effect = await saveSeasonFee(db, seasonId, await bodyOf(request), account);
  return json({ effect, seasons: await seasonFeeList(db) });
}

// 本人各賽季目前的練習費；練習意願頁使用。金額與繳費頁來自同一段計算。
async function memberSeasonFees(db, memberId, from, to) {
  const { results } = await sql(db, "SELECT s.id,s.name FROM seasons s JOIN fee_seasons f ON f.season_id=s.id AND f.active=1 WHERE s.status='active' AND s.end_date>=? AND s.start_date<=? ORDER BY s.start_date", from, to).all();
  return Promise.all(results.map(async season => ({ season: season.name, ...await sql(db, 'SELECT f.daily_rate,f.season_cap,w.days,w.amount FROM fee_seasons f JOIN (' + seasonCharges() + ') w ON w.fee_id=f.fee_id WHERE f.season_id=?', ...seasonChargeBindings(season.id, memberId), season.id).first() })));
}

// 收費項目的來源；手動建立的項目為 null。自動項目的名單與金額不能手動修改。
const feeSourceColumn = "CASE WHEN EXISTS (SELECT 1 FROM fee_activities x WHERE x.fee_id=f.id) THEN 'activity' WHEN EXISTS (SELECT 1 FROM fee_seasons x WHERE x.fee_id=f.id) THEN 'season' END AS source";
const feeEntryChanges = async (db, feeId) => (await sql(db, 'SELECT h.id,h.member_id,m.serial_no,m.nickname,h.previous_amount,h.next_amount,h.reason,h.detail,h.paid,h.changed_at FROM fee_entry_changes h JOIN dispatch_members m ON m.id=h.member_id WHERE h.fee_id=? ORDER BY h.id DESC LIMIT 200', feeId).all()).results;
