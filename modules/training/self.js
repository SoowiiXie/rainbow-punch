// 本人練習意願：讀取、填寫與待辦提醒。隊員識別一律取自 session；其他人的意願、備註與未填名單不經過這裡。
const trainingClosedReasons = { cancelled: '練習已取消', season_closed: '賽季未開放', closed: '幹部已關閉填寫', not_open: '尚未開放填寫', expired: '已截止' };

// 由幹部代填：最後修改者不是本人。
const trainingByStaff = '(i.updated_by_account_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM accounts u WHERE u.id=i.updated_by_account_id AND u.member_id=i.member_id)) AS by_staff';

// 某位隊員在日期範圍內的練習日與本人意願；草稿賽季不列。共用行事曆（modules/calendar）使用。
async function memberTrainingDays(db, memberId, from, to, now = timestamp()) {
  const { results } = await sql(db, 'SELECT d.id,d.practice_date,d.venue,d.notes,d.status,d.registration_mode,d.opens_at,d.closes_at,s.name AS season_name,s.status AS season_status,' +
    'i.response,i.note,i.version,i.updated_at,' + trainingByStaff + ',x.expires_at FROM practice_days d JOIN seasons s ON s.id=d.season_id ' +
    'LEFT JOIN practice_intentions i ON i.practice_day_id=d.id AND i.member_id=? LEFT JOIN practice_intention_exceptions x ON x.practice_day_id=d.id AND x.member_id=? ' +
    "WHERE s.status<>'draft' AND d.practice_date BETWEEN ? AND ? ORDER BY d.practice_date", memberId, memberId, from, to).all();
  return results.map(({ expires_at, registration_mode, season_status, ...day }) => {
    const state = trainingDayState({ ...day, registration_mode, season_status }, now, expires_at);
    const extended = state === 'open' && expires_at > now && (registration_mode === 'closed' || day.closes_at < expires_at);
    return { ...day, response: day.response ?? null, note: day.note ?? '', version: day.version ?? 0, by_staff: Boolean(day.by_staff),
      state, closes_at: extended ? expires_at : day.closes_at, extended };
  });
}

function trainingIntentionItems(items) {
  requireValue(Array.isArray(items) && items.length >= 1 && items.length <= 100, 400, '每次可送出 1–100 日。');
  const cleaned = items.map(item => {
    const { day_id: id, response = null, version } = item && typeof item === 'object' ? item : {};
    requireValue(typeof id === 'string' && id.length <= 60 && Number.isInteger(version) && version >= 0, 400, '資料格式有誤，請重新整理。');
    requireValue([null, 'yes', 'no', 'maybe'].includes(response), 400, '請選擇參加、不參加或尚未確定。');
    return { id, response, version, note: response ? shortText(item.note, '備註', 200) : '' };
  });
  requireValue(new Set(cleaned.map(item => item.id)).size === cleaned.length, 400, '同一天不可重複。');
  return cleaned;
}

// 意願寫入的唯一入口，本人與幹部代填共用。response 為 null 代表清除、回到未填寫。
// 整批一起成功或一起失敗：開放狀態、版本與操作者都在同一交易內再次確認。
async function saveTrainingIntentions(db, account, memberId, rawItems, staff = false) {
  const items = trainingIntentionItems(rawItems);
  const now = timestamp();
  const payload = JSON.stringify(items);
  const [member, current] = await Promise.all([
    sql(db, 'SELECT active FROM dispatch_members WHERE id=?', memberId).first(),
    sql(db, 'SELECT d.*,s.status AS season_status,i.response,COALESCE(i.version,0) AS intention_version,x.expires_at FROM practice_days d JOIN seasons s ON s.id=d.season_id ' +
      'LEFT JOIN practice_intentions i ON i.practice_day_id=d.id AND i.member_id=? LEFT JOIN practice_intention_exceptions x ON x.practice_day_id=d.id AND x.member_id=? ' +
      "WHERE d.id IN (SELECT json_extract(value,'$.id') FROM json_each(?))", memberId, memberId, payload).all(),
  ]);
  requireValue(member, 404, '找不到隊員資料。');
  requireValue(member.active, 403, staff ? '這位隊員目前停用，不能新增或修改練習意願。' : '你的隊員狀態目前是停用，不能填寫練習意願。如需參加練習請聯絡幹部。');
  const days = new Map(current.results.map(day => [day.id, day]));
  for (const item of items) {
    const day = days.get(item.id);
    requireValue(day && (staff || day.season_status !== 'draft'), 404, '找不到練習日，請重新整理。');
    const state = trainingDayState(day, now, day.expires_at);
    const blocked = staff ? (day.status === 'cancelled' ? '練習已取消' : day.season_status === 'draft' ? '賽季尚未啟用' : null) : state === 'open' ? null : trainingClosedReasons[state];
    requireValue(!blocked, 409, dateLabel(day.practice_date) + blocked + '，沒有儲存任何變更。請重新整理。');
    requireValue(day.intention_version === item.version, 409, dateLabel(day.practice_date) + '的意願已在其他地方更新，請重新整理後再修改。');
    requireValue(item.response || day.response, 400, dateLabel(day.practice_date) + '本來就未填寫。');
  }
  const allowed = staff ? "(d.status='scheduled' AND s.status<>'draft')" : trainingOpenSql;
  const guard = `NOT EXISTS (SELECT 1 FROM json_each(?) r LEFT JOIN practice_days d ON d.id=json_extract(r.value,'$.id') LEFT JOIN seasons s ON s.id=d.season_id
    LEFT JOIN practice_intentions p ON p.practice_day_id=d.id AND p.member_id=? WHERE d.id IS NULL OR COALESCE(p.version,0)<>json_extract(r.value,'$.version') OR NOT ${allowed})
    AND EXISTS (SELECT 1 FROM dispatch_members WHERE id=? AND active=1) ${staff ? '' : 'AND EXISTS (SELECT 1 FROM accounts WHERE id=? AND member_id=?) '}AND ${actorGuard}`;
  const bindings = [payload, memberId, ...(staff ? [] : trainingOpenBindings(memberId, now)), memberId, ...(staff ? [] : [account.id, memberId]), ...actorBindings(account)];
  const filled = items.filter(item => item.response).length;
  const cleared = items.length - filled;
  const writes = [];
  if (filled) writes.push(sql(db, 'INSERT INTO practice_intentions (practice_day_id,member_id,response,note,responded_at,updated_at,updated_by_account_id) ' +
    "SELECT json_extract(e.value,'$.id'),?,json_extract(e.value,'$.response'),json_extract(e.value,'$.note'),?,?,? FROM json_each(?) e WHERE json_extract(e.value,'$.response') IS NOT NULL AND " + guard +
    ' ON CONFLICT(practice_day_id,member_id) DO UPDATE SET response=excluded.response,note=excluded.note,updated_at=excluded.updated_at,updated_by_account_id=excluded.updated_by_account_id,version=practice_intentions.version+1',
    memberId, now, now, account.id, payload, ...bindings));
  // 前一句成功才清除；同批沒有填寫時由這一句自己檢查條件。
  if (cleared) writes.push(sql(db, "DELETE FROM practice_intentions WHERE member_id=? AND practice_day_id IN (SELECT json_extract(value,'$.id') FROM json_each(?) WHERE json_extract(value,'$.response') IS NULL) AND " +
    (filled ? 'changes()=?' : guard), memberId, payload, ...(filled ? [filled] : bindings)));
  // 稽核保留每一日的前後狀態；備註不寫入稽核。
  const detail = JSON.stringify({ staff, days: items.map(item => ({ date: days.get(item.id).practice_date, before: days.get(item.id).response ?? null, after: item.response })) });
  writes.push(sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target,detail) SELECT ?,?,?,?,? WHERE changes()=?",
    account.username, now, staff ? 'training.intention_proxied' : 'training.intention_updated', memberId, detail, cleared || filled));
  // 練習費依寫入後的意願重新計算；沒有設定計費的賽季不會有作用。
  for (const seasonId of new Set(current.results.map(day => day.season_id))) writes.push(...seasonFeeSync(db, seasonId, { reason: 'intention', account, now }, memberId));
  const results = await db.batch(writes);
  requireValue(results[0].meta.changes === (filled || cleared), 409, '資料或開放狀態已變更，沒有儲存任何變更。請重新整理。');
}

// /api/me/training：本人的練習日與意願。
async function trainingSelfApi(request, env, url, method, account) {
  const db = env.DB;
  const memberId = requireMemberId(account);
  const now = timestamp();
  const today = taipeiToday(now);
  const view = async (from, to) => json({ member: await currentMember(db, account).then(({ serial_no, nickname, name, active }) => ({ serial_no, nickname: nickname || name, active: Boolean(active) })),
    today, days: await memberTrainingDays(db, memberId, from, to), fees: await memberSeasonFees(db, memberId, today, to) });
  const defaults = [today.slice(0, 8) + '01', dateAdd(today, trainingRangeLimit)];
  if (url.pathname === '/api/me/training') {
    requireValue(method === 'GET', 405, '此操作不適用。');
    const from = requiredDate(url.searchParams.get('from') ?? defaults[0], '開始日期');
    const to = requiredDate(url.searchParams.get('to') ?? defaults[1], '結束日期');
    requireValue(from <= to && to <= dateAdd(from, trainingRangeLimit + 31), 400, '日期範圍過大。');
    return view(from, to);
  }
  if (url.pathname === '/api/me/training/stats') {
    requireValue(method === 'GET', 405, '此操作不適用。');
    return json(await memberAttendanceStats(db, memberId, url.searchParams));
  }
  if (url.pathname === '/api/me/training/attendance') {
    requireValue(method === 'GET', 405, '此操作不適用。');
    const to = requiredDate(url.searchParams.get('to') ?? today, '結束日期');
    const from = requiredDate(url.searchParams.get('from') ?? dateAdd(to, -trainingRangeLimit), '開始日期');
    requireValue(from <= to && to <= dateAdd(from, trainingRangeLimit), 400, '日期範圍過大。');
    return json({ today, days: await memberAttendance(db, memberId, from, to) });
  }
  requireValue(url.pathname === '/api/me/training/intentions', 404, '找不到此功能。');
  requireValue(method === 'PUT', 405, '此操作不適用。');
  const body = await bodyOf(request, 100000);
  requireValue(Object.keys(body).every(key => key === 'items'), 400, '包含不可填寫的欄位。');
  await saveTrainingIntentions(db, account, memberId, body.items);
  return view(...defaults);
}

// 待辦提醒：目前可以填、但還沒填的練習日。停用隊員不提醒。
async function trainingReminder(db, memberId) {
  const now = timestamp();
  const { results } = await sql(db, 'SELECT d.practice_date,d.closes_at,d.registration_mode,x.expires_at FROM practice_days d JOIN seasons s ON s.id=d.season_id JOIN dispatch_members m ON m.id=? AND m.active=1 ' +
    'LEFT JOIN practice_intention_exceptions x ON x.practice_day_id=d.id AND x.member_id=m.id WHERE ' + trainingOpenSql +
    ' AND NOT EXISTS (SELECT 1 FROM practice_intentions i WHERE i.practice_day_id=d.id AND i.member_id=m.id) ORDER BY d.practice_date', memberId, ...trainingOpenBindings(memberId, now)).all();
  if (!results.length) return null;
  const deadline = day => day.expires_at > now && (day.registration_mode === 'closed' || day.closes_at < day.expires_at) ? day.expires_at : day.closes_at;
  const items = results.slice(0, 5).map(day => dateLabel(day.practice_date) + '：' + momentLabel(deadline(day)) + ' 截止');
  return { key: 'training', title: '練習意願待填（' + results.length + ' 日）', items: results.length > 5 ? [...items, '另有 ' + (results.length - 5) + ' 日'] : items,
    action: { label: '前往填寫', url: '/training' } };
}
