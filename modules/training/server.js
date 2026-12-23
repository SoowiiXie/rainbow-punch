// 賽季、練習日與意願管理（幹部）。寫入需 training；dispatch 只能讀取排船需要的意願。
async function trainingSeason(db, id) {
  const season = await sql(db, 'SELECT * FROM seasons WHERE id=?', id).first();
  requireValue(season, 404, msg('common.season_not_found'));
  return { ...season, deadline_rule: JSON.parse(season.deadline_rule_json) };
}
const trainingSeasonView = ({ deadline_rule_json, ...season }) => ({ ...season, deadline_rule: JSON.parse(deadline_rule_json) });

function trainingSeasonData(body) {
  const start = requiredDate(body.start_date, msg('common.start_date'));
  const end = requiredDate(body.end_date, msg('common.end_date'));
  requireValue(start <= end, 400, msg('common.end_date_cant_before_start_date'));
  requireValue(end <= dateAdd(start, trainingRangeLimit), 400, msg('training.season_can_at_most_training_range_limit_days', { training_range_limit: trainingRangeLimit }));
  return { name: requiredText(body.name, 60, msg('training.season_name')), start_date: start, end_date: end,
    default_open_at: body.default_open_at ? taipeiMoment(body.default_open_at, msg('training.opening_time')) : null,
    deadline_rule_json: JSON.stringify(trainingRule(body.deadline_rule)), notes: shortText(body.notes, msg('common.notes'), 1000) };
}

async function trainingSeasons(db) {
  const { results } = await sql(db, "SELECT s.*,(SELECT count(*) FROM practice_days d WHERE d.season_id=s.id) AS day_count FROM seasons s ORDER BY CASE s.status WHEN 'closed' THEN 1 ELSE 0 END,s.start_date DESC,s.name").all();
  return results.map(trainingSeasonView);
}

// 每日四種狀態的人數；未填寫以啟用中的隊員計算，停用隊員的舊回覆不列入。
async function trainingSeasonDetail(db, id) {
  const season = await trainingSeason(db, id);
  const now = timestamp();
  const [days, counts, total] = await db.batch([
    sql(db, 'SELECT d.*,(SELECT count(*) FROM practice_intention_exceptions x WHERE x.practice_day_id=d.id AND x.expires_at>?) AS exception_count FROM practice_days d WHERE d.season_id=? ORDER BY d.practice_date', now, id),
    sql(db, 'SELECT i.practice_day_id AS id,i.response,count(*) AS n FROM practice_intentions i JOIN practice_days d ON d.id=i.practice_day_id JOIN dispatch_members m ON m.id=i.member_id WHERE d.season_id=? AND m.active=1 GROUP BY i.practice_day_id,i.response', id),
    sql(db, 'SELECT count(*) AS n FROM dispatch_members WHERE active=1'),
  ]);
  const byDay = new Map(days.results.map(day => [day.id, { yes: 0, no: 0, maybe: 0, none: total.results[0].n }]));
  for (const { id: day, response, n } of counts.results) { byDay.get(day)[response] = n; byDay.get(day).none -= n; }
  return { season: trainingSeasonView(season), unchecked_years: trainingUncheckedYears(season), today: taipeiToday(now),
    days: days.results.map(({ attendance_finalized_by, ...day }) => ({ ...day, attendance_state: attendanceState({ ...day, season_status: season.status }, taipeiToday(now)), state: trainingDayState({ ...day, season_status: season.status }, now), counts: byDay.get(day.id) })) };
}

// 排船候選資料（dispatch 的排船板使用）：全部啟用隊員與其當日意願，response 為 null 即未填寫；停用但已有回覆者保留並標示。
// 只提供資料，不代表應到或出席。呼叫端須先驗權（training 或 dispatch），且不得回傳給一般隊員或群組。
async function practiceCandidates(db, dayId) {
  const { results } = await sql(db, 'SELECT m.id AS member_id,m.serial_no,m.name,m.nickname,m.weight,m.preference,m.active,EXISTS (SELECT 1 FROM accounts a WHERE a.member_id=m.id) AS registered,' +
    'i.response,i.note,i.version,i.responded_at,i.updated_at,' + trainingByStaff + ',x.expires_at AS exception_expires_at FROM dispatch_members m ' +
    'LEFT JOIN practice_intentions i ON i.member_id=m.id AND i.practice_day_id=? LEFT JOIN practice_intention_exceptions x ON x.member_id=m.id AND x.practice_day_id=? ' +
    'WHERE m.active=1 OR i.member_id IS NOT NULL ORDER BY m.active DESC,m.serial_no', dayId, dayId).all();
  return results.map(row => ({ ...row, note: row.note ?? '', version: row.version ?? 0, active: Boolean(row.active), registered: Boolean(row.registered), by_staff: Boolean(row.by_staff) }));
}

async function trainingDay(db, id) {
  const day = await sql(db, 'SELECT d.*,s.status AS season_status,s.name AS season_name FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE d.id=?', id).first();
  requireValue(day, 404, msg('training.practice_day_not_found'));
  return day;
}

async function trainingDayDetail(db, id, account) {
  const { attendance_finalized_by, ...day } = await trainingDay(db, id);
  const members = (await practiceCandidates(db, id)).map(({ weight, exception_expires_at, ...member }) => ({ ...dispatchMemberView(member, account),
    ...(can(account, 'dispatch') ? { weight } : {}), ...(can(account, 'training') ? { exception_expires_at } : {}) }));
  return { day: { ...day, state: trainingDayState(day, timestamp()) }, members };
}

async function saveTrainingSeason(db, body, account, prior) {
  const data = trainingSeasonData(body);
  const now = timestamp();
  const id = prior?.id ?? crypto.randomUUID();
  const columns = Object.keys(data);
  if (!prior) {
    await commitChange(db, sql(db, 'INSERT INTO seasons (id,' + columns.join(',') + ',created_at,updated_at) SELECT ?,' + '?,'.repeat(columns.length) + '?,? WHERE ' + actorGuard,
      id, ...Object.values(data), now, now, ...actorBindings(account)), account, ['training.season_created'], id);
    return id;
  }
  const outside = 'SELECT 1 FROM practice_days WHERE season_id=? AND (practice_date<? OR practice_date>?)';
  requireValue(!await sql(db, outside, id, data.start_date, data.end_date).first(), 400, msg('training.some_practice_days_fall_outside_new'));
  await commitChange(db, sql(db, 'UPDATE seasons SET ' + columns.map(key => key + '=?,').join('') + 'updated_at=?,version=version+1 WHERE id=? AND version=? AND NOT EXISTS (' + outside + ') AND ' + actorGuard,
    ...Object.values(data), now, id, body.version ?? 0, id, data.start_date, data.end_date, ...actorBindings(account)), account, ['training.season_updated'], id, undefined, [feeNameSync(db, 'season', id)]);
  return id;
}

// ---- 通知：業務寫入成功後，一次操作對同一群人只通知一次；不逐日推播。key 帶操作前的版本，每次成功的操作各通知一次 ----
const trainingDatesText = days => days.slice(0, 4).map(day => dateLabel(day.practice_date)).join('、') + (days.length > 4 ? '等 ' + days.length + ' 日' : '');
async function notifyTrainingOpened(env, season, days, now, title) {
  const states = days.map(day => ({ day, state: trainingDayState({ ...day, season_status: season.status }, now) }));
  const open = states.filter(item => item.state === 'open').map(item => item.day);
  const later = states.filter(item => item.state === 'not_open').map(item => item.day);
  if (!open.length && !later.length) return;
  const first = [...open, ...later].map(day => day.closes_at).sort()[0];
  await notify(env, { accounts: await activeMemberAccounts(env.DB), type: 'practice.signup_opened', title: open.length ? title : '練習意願即將開放填寫',
    body: '「' + season.name + '」' + trainingDatesText(open.length ? open : later) + '。' + (open.length ? '最早於 ' + momentLabel(first) + ' 截止。' : momentLabel(later.map(day => day.opens_at).sort()[0]) + ' 開始填寫。'),
    url: '/training', key: 'practice.signup_opened:' + season.id + ':' + season.version });
}

async function notifyTrainingDayChanges(env, season, pairs, now) {
  if (season.status !== 'active') return;
  const db = env.DB;
  const today = taipeiToday(now);
  const state = day => trainingDayState({ ...day, season_status: season.status }, now);
  const future = pairs.filter(({ next }) => next.practice_date >= today);
  const pick = test => future.filter(test).map(({ next }) => next);
  const send = async (days, type, title, everyone, tail = '', others = []) => {
    if (!days.length) return;
    const recipients = everyone ? { accounts: await activeMemberAccounts(db) } : { members: (await sql(db,
      "SELECT DISTINCT member_id FROM practice_intentions WHERE response<>'no' AND practice_day_id IN (SELECT value FROM json_each(?))", JSON.stringify(days.map(day => day.id))).all()).results.map(row => row.member_id).concat(others) };
    await notify(env, { ...recipients, type, title, body: '「' + season.name + '」' + trainingDatesText(days) + '。' + tail, url: '/training', key: type + ':' + days[0].id + ':' + days[0].version });
  };
  const cancelled = ({ prior, next }) => prior.status === 'scheduled' && next.status === 'cancelled';
  const restored = ({ prior, next }) => prior.status === 'cancelled' && next.status === 'scheduled';
  const reopened = ({ prior, next }) => next.status === 'scheduled' && !restored({ prior, next }) && state(prior) !== 'open' && state(next) === 'open';
  // 取消與地點異動只通知填了參加或尚未確定的人；取消時另加當日已公布船次的成員。開放與期限異動與所有人有關。
  const stopped = pick(cancelled);
  await send(stopped, 'practice.cancelled', '練習取消', false, '', stopped.length ? await publishedBoatMembers(db, stopped.map(day => day.practice_date)) : []);
  await send(pick(restored), 'practice.restored', '練習恢復舉行', true, '請確認自己的練習意願。');
  await send(pick(reopened), 'practice.signup_reopened', '練習意願重新開放填寫', true);
  await send(pick(pair => pair.next.status === 'scheduled' && !restored(pair) && !reopened(pair) && state(pair.next) === 'open' && pair.prior.closes_at !== pair.next.closes_at),
    'practice.deadline_changed', '練習意願填寫期限異動', true, '請到練習頁查看新的截止時間。');
  await send(pick(({ prior, next }) => prior.status === next.status && next.status === 'scheduled' && prior.venue !== next.venue), 'practice.changed', '練習地點異動', false);
}

async function changeTrainingSeasonStatus(env, season, body, account) {
  const db = env.DB;
  const wanted = notifyWanted(body);
  requireValue({ draft: ['active'], active: ['closed'], closed: ['active'] }[season.status].includes(body.status), 409, msg('training.season_status_has_changed_refresh'));
  const now = timestamp();
  await commitChange(db, sql(db, 'UPDATE seasons SET status=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND ' + actorGuard, body.status, now, season.id, body.version ?? 0, ...actorBindings(account)),
    account, [body.status === 'active' ? 'training.season_opened' : 'training.season_closed'], season.id, undefined,
    // 啟用時的「通知隊員」同時決定這個賽季之後的自動通知。
    body.status === 'active' ? [sql(db, "UPDATE practice_days SET auto_notify_from=? WHERE season_id=? AND EXISTS (SELECT 1 FROM seasons WHERE id=? AND status='active' AND version=?)", wanted ? now : null, season.id, season.id, season.version + 1)] : []);
  if (body.status === 'active' && wanted) {
    const days = (await sql(db, 'SELECT * FROM practice_days WHERE season_id=? ORDER BY practice_date', season.id).all()).results;
    await notifyTrainingOpened(env, { ...season, status: 'active' }, days, now, '練習意願開放填寫');
  }
}

// 預覽與建立使用相同計算；已被任何賽季使用的日期會標示，不會重複建立。
async function trainingDayPlan(db, season, dates) {
  const now = timestamp();
  const { results } = await sql(db, 'SELECT d.practice_date,s.name FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE d.practice_date IN (SELECT value FROM json_each(?))', JSON.stringify(dates)).all();
  const used = new Map(results.map(row => [row.practice_date, row.name]));
  return dates.map(date => {
    const closes_at = trainingDeadline(season.deadline_rule, date);
    return { date, opens_at: season.default_open_at, closes_at, used_by: used.get(date) ?? null, expired: closes_at <= now, invalid: Boolean(season.default_open_at && season.default_open_at >= closes_at) };
  });
}

async function addTrainingDays(env, season, body, account) {
  const db = env.DB;
  const wanted = notifyWanted(body);
  requireValue(Array.isArray(body.dates) && body.dates.length >= 1 && body.dates.length <= trainingRangeLimit + 1 && new Set(body.dates).size === body.dates.length, 400, msg('training.choose_dates_create'));
  for (const date of body.dates) requireValue(requiredDate(date, msg('common.practice_date')) >= season.start_date && date <= season.end_date, 400, msg('training.practice_dates_must_within_season'));
  requireValue(season.status !== 'closed', 409, msg('training.season_has_ended_reopen_first'));
  requireValue(body.version === season.version, 409, msg('training.season_settings_have_changed_preview_again'));
  const venue = shortText(body.venue, msg('common.location'));
  const plan = await trainingDayPlan(db, season, [...body.dates].sort());
  const used = plan.filter(day => day.used_by);
  requireValue(!used.length, 409, msg('training.days_each_date_can_have_only', { days: used.slice(0, 5).map(day => msg('training.date_already_in_used_by', { date: msgDate(day.date), used_by: day.used_by })) }));
  const invalid = plan.filter(day => day.invalid);
  requireValue(!invalid.length, 400, msg('training.answers_for_date_would_open_after', { date: msgDate(invalid[0]?.date) }));
  const now = timestamp();
  const rows = plan.map(day => ({ id: crypto.randomUUID(), ...day, auto_notify_from: wanted ? now : null }));
  let results;
  try {
    results = await db.batch([
      sql(db, "INSERT INTO practice_days (id,season_id,practice_date,venue,opens_at,closes_at,auto_notify_from,created_at,updated_at) SELECT json_extract(e.value,'$.id'),?,json_extract(e.value,'$.date'),?,json_extract(e.value,'$.opens_at'),json_extract(e.value,'$.closes_at'),json_extract(e.value,'$.auto_notify_from'),?,? " +
        "FROM json_each(?) e WHERE EXISTS (SELECT 1 FROM seasons WHERE id=? AND version=? AND status<>'closed') AND " + actorGuard, season.id, venue, now, now, JSON.stringify(rows), season.id, season.version, ...actorBindings(account)),
      // 日期變動也推進賽季版本，重複送出或同時縮短期間會得到 409。
      sql(db, 'UPDATE seasons SET version=version+1,updated_at=? WHERE id=? AND version=? AND changes()=?', now, season.id, season.version, rows.length),
      auditDetail(db, account, 'training.days_added', season.id, { dates: rows.map(row => row.date) }),
    ]);
  } catch (error) {
    if (/UNIQUE/i.test(error?.message)) throw new RequestError(409, msg('training.someone_just_created_one_these_dates'));
    throw error;
  }
  requireValue(results[0].meta.changes === rows.length, 409, msg('training.season_settings_have_changed_preview_again'));
  if (season.status === 'active' && wanted) await notifyTrainingOpened(env, season,
    rows.map(row => ({ ...row, practice_date: row.date, status: 'scheduled', registration_mode: 'auto' })), now, '新增練習日，請填寫意願');
  return rows.length;
}

// 單日或多日調整。change：deadline（'rule' 或台灣時間）、opens（'now' 或台灣時間）、mode、status、venue、notes、auto_notify（單獨開關自動通知）。
// 改變開放、截止或恢復練習時，「通知隊員」同時決定之後的自動通知；只改地點或備註不影響。
// 套用賽季規則時略過已截止的日期；開放與截止不能改過去或已取消的日期。略過原因會回傳。
async function changeTrainingDays(env, season, body, account) {
  const db = env.DB;
  const wanted = notifyWanted(body);
  const { items } = body;
  const change = body.change && typeof body.change === 'object' ? body.change : {};
  const has = key => Object.hasOwn(change, key);
  requireValue(Array.isArray(items) && items.length >= 1 && items.length <= trainingRangeLimit + 1 && items.every(item => typeof item?.id === 'string' && Number.isInteger(item.version)) &&
    new Set(items.map(item => item.id)).size === items.length, 400, msg('training.choose_practice_days'));
  requireValue(Object.keys(change).length && Object.keys(change).every(key => ['deadline', 'opens', 'mode', 'status', 'venue', 'notes', 'auto_notify'].includes(key)), 400, msg('training.choose_what_change'));
  requireValue(!has('mode') || ['auto', 'closed'].includes(change.mode), 400, msg('training.invalid_answer_status'));
  requireValue(!has('status') || ['scheduled', 'cancelled'].includes(change.status), 400, msg('training.invalid_practice_status'));
  requireValue(!has('auto_notify') || typeof change.auto_notify === 'boolean', 400, msg('common.specify_whether_notify_automatically'));
  const venue = has('venue') ? shortText(change.venue, msg('common.location')) : null;
  const notes = has('notes') ? shortText(change.notes, msg('common.notes'), 500) : null;
  const deadline = has('deadline') && change.deadline !== 'rule' ? taipeiMoment(change.deadline, msg('training.closing_time')) : null;
  const opens = has('opens') && change.opens !== 'now' ? taipeiMoment(change.opens, msg('training.opening_time')) : null;
  const timing = has('deadline') || has('opens') || has('mode');
  const now = timestamp();
  const today = taipeiToday(now);
  const rows = new Map((await sql(db, 'SELECT * FROM practice_days WHERE season_id=?', season.id).all()).results.map(day => [day.id, day]));
  const pairs = [];
  const skipped = [];
  for (const item of items) {
    const prior = rows.get(item.id);
    requireValue(prior, 404, msg('training.practice_day_not_found_refresh'));
    requireValue(prior.version === item.version, 409, msg('training.date_has_been_changed_refresh', { date: msgDate(prior.practice_date) }));
    const next = { ...prior, ...(has('status') ? { status: change.status } : {}), ...(has('venue') ? { venue } : {}), ...(has('notes') ? { notes } : {}) };
    const skip = reason => skipped.push({ date: prior.practice_date, reason });
    if (timing) {
      if (prior.practice_date < today) { skip('past'); continue; }
      if (next.status === 'cancelled') { skip('cancelled'); continue; }
      if (change.deadline === 'rule' && prior.closes_at <= now) { skip('expired'); continue; }
      if (has('mode')) next.registration_mode = change.mode;
      if (has('opens')) next.opens_at = opens;
      if (has('deadline')) next.closes_at = deadline ?? trainingDeadline(season.deadline_rule, prior.practice_date);
      requireValue(next.closes_at <= trainingDayEnd(prior.practice_date), 400, msg('training.answers_for_date_cant_close_later', { date: msgDate(prior.practice_date) }));
      requireValue(!next.opens_at || next.opens_at < next.closes_at, 400, msg('training.answers_for_date_must_open_before', { date: msgDate(prior.practice_date) }));
    }
    const switched = has('auto_notify') && change.auto_notify !== Boolean(prior.auto_notify_from);
    if (!switched && ['status', 'venue', 'notes', 'registration_mode', 'opens_at', 'closes_at'].every(key => next[key] === prior[key])) { skip('unchanged'); continue; }
    if (switched || timing || change.status === 'scheduled') next.auto_notify_from = (has('auto_notify') ? change.auto_notify : wanted) ? now : null;
    pairs.push({ prior, next });
  }
  const preview = { changes: pairs.map(({ prior, next }) => ({ date: prior.practice_date, before: prior.closes_at, after: next.closes_at, finalized: Boolean(prior.attendance_finalized_at), state: trainingDayState({ ...next, season_status: season.status }, now) })), skipped };
  if (body.preview === true || !pairs.length) return { changed: 0, ...preview };
  // 已完成出席的日期改為取消，會讓當日紀錄退出統計，須明確確認；紀錄本身保留，恢復練習後即恢復。
  const finalized = pairs.filter(({ prior, next }) => prior.attendance_finalized_at && prior.status !== next.status);
  requireValue(!finalized.length || body.confirm_finalized === true, 409, msg('training.attendance_for_dates_already_final_cancelling', { dates: finalized.map(({ prior }) => msgDate(prior.practice_date)) }));
  const payload = JSON.stringify(pairs.map(({ next }) => next));
  const field = key => key + "=json_extract(e.value,'$." + key + "')";
  const results = await db.batch([
    sql(db, 'UPDATE practice_days SET ' + ['status', 'venue', 'notes', 'registration_mode', 'opens_at', 'closes_at', 'auto_notify_from'].map(field).join(',') + ",updated_at=?,version=practice_days.version+1 FROM json_each(?) e WHERE practice_days.id=json_extract(e.value,'$.id') " +
      "AND NOT EXISTS (SELECT 1 FROM json_each(?) r LEFT JOIN practice_days c ON c.id=json_extract(r.value,'$.id') AND c.version=json_extract(r.value,'$.version') WHERE c.id IS NULL) AND " + actorGuard,
      now, payload, payload, ...actorBindings(account)),
    auditDetail(db, account, 'training.days_updated', season.id, { change, dates: pairs.map(({ prior }) => prior.practice_date) }, pairs.length),
    // 取消或恢復練習會改變計費日數，全隊一起重算。
    ...(has('status') ? seasonFeeSync(db, season.id, { reason: 'practice_day', account, now }) : []),
  ]);
  requireValue(results[0].meta.changes === pairs.length, 409, msg('training.practice_day_has_been_changed_refresh'));
  if (wanted) await notifyTrainingDayChanges(env, season, pairs, now);
  return { changed: pairs.length, ...preview };
}

async function trainingExceptionApi(env, method, day, body, account) {
  const db = env.DB;
  requireValue(typeof body.member_id === 'string' && body.member_id, 400, msg('common.select_member'));
  const target = day.practice_date + ':' + body.member_id;
  if (method === 'DELETE') {
    await commitChange(db, sql(db, 'DELETE FROM practice_intention_exceptions WHERE practice_day_id=? AND member_id=? AND ' + actorGuard, day.id, body.member_id, ...actorBindings(account)),
      account, ['training.exception_revoked'], target, msg('training.extension_has_been_withdrawn_refresh'));
    return;
  }
  const now = timestamp();
  const wanted = notifyWanted(body);
  const expires = taipeiMoment(body.expires_at, msg('training.extension_deadline'));
  requireValue(expires > now && expires <= trainingDayEnd(day.practice_date), 400, msg('training.extension_must_end_after_now_no'));
  requireValue(day.status === 'scheduled' && day.season_status === 'active', 409, msg('training.practice_cancelled_season_isnt_active_so'));
  const eligible = 'SELECT 1 FROM dispatch_members m JOIN accounts a ON a.member_id=m.id WHERE m.id=? AND m.active=1 AND a.active=1';
  requireValue(await sql(db, eligible, body.member_id).first(), 400, msg('training.only_active_members_with_account_can'));
  await commitChange(db, sql(db, "INSERT INTO practice_intention_exceptions (practice_day_id,member_id,expires_at,granted_by_account_id,created_at) SELECT ?,?,?,?,? WHERE EXISTS (SELECT 1 FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE d.id=? AND d.status='scheduled' AND s.status='active') " +
    'AND EXISTS (' + eligible + ') AND ' + actorGuard + ' ON CONFLICT(practice_day_id,member_id) DO UPDATE SET expires_at=excluded.expires_at,granted_by_account_id=excluded.granted_by_account_id,created_at=excluded.created_at',
    day.id, body.member_id, expires, account.id, now, day.id, body.member_id, ...actorBindings(account)), account, ['training.exception_granted'], target);
  if (wanted) await notify(env, { members: [body.member_id], type: 'practice.signup_reopened', title: '練習意願已為你重新開放', body: dateLabel(day.practice_date) + '，請在 ' + momentLabel(expires) + ' 前填寫。',
    url: '/training', key: 'practice.exception:' + day.id + ':' + now });
}

// /api/admin/training/*
async function trainingAdminApi(request, env, path, method, account) {
  const db = env.DB;
  const stats = path.match(/^\/api\/admin\/training\/stats(?:\/members\/([^/]+))?$/);
  if (stats) return attendanceStatsApi(env, new URL(request.url), method, account, stats[1] && decodeURIComponent(stats[1]));
  if (method === 'GET') requirePermission(account, 'training', 'dispatch');
  else requirePermission(account, 'training');
  const seasonMatch = path.match(/^\/api\/admin\/training\/seasons(?:\/([a-f0-9-]{36})(?:\/(status|preview|days))?)?$/);
  const dayMatch = path.match(/^\/api\/admin\/training\/days\/([a-f0-9-]{36})(?:\/(intentions|exceptions|attendance)(\/finalize)?)?$/);
  requireValue(seasonMatch || dayMatch, 404, msg('common.feature_wasnt_found'));
  if (dayMatch) {
    const [, id, sub, finalize] = dayMatch;
    if (sub === 'attendance') return attendanceAdminApi(request, env, method, id, Boolean(finalize), account);
    requireValue(!finalize, 404, msg('common.feature_wasnt_found'));
    if (!sub && method === 'GET') return json(await trainingDayDetail(db, id, account));
    if (!sub && method === 'DELETE') {
      const body = await bodyOf(request);
      const day = await trainingDay(db, id);
      await commitChange(db, sql(db, 'DELETE FROM practice_days WHERE id=? AND version=? AND NOT EXISTS (SELECT 1 FROM practice_intentions WHERE practice_day_id=?) AND NOT EXISTS (SELECT 1 FROM practice_attendance WHERE practice_day_id=?) AND NOT EXISTS (SELECT 1 FROM dispatch_practices WHERE date=practice_days.practice_date) AND ' + actorGuard, id, body.version ?? 0, id, id, ...actorBindings(account)),
        account, ['training.day_deleted'], day.practice_date, msg('training.day_already_has_answers_attendance_boats'));
      return json({ ok: true });
    }
    if (sub === 'intentions' && method === 'PUT') {
      const body = await bodyOf(request);
      requireValue(typeof body.member_id === 'string' && body.member_id, 400, msg('common.select_member'));
      await saveTrainingIntentions(db, account, body.member_id, [{ day_id: id, response: body.response, note: body.note, version: body.version }], true);
      return json(await trainingDayDetail(db, id, account));
    }
    if (sub === 'exceptions' && ['PUT', 'DELETE'].includes(method)) {
      const body = await bodyOf(request);
      await trainingExceptionApi(env, method, await trainingDay(db, id), body, account);
      return json(await trainingDayDetail(db, id, account));
    }
    throw new RequestError(405, msg('common.action_isnt_available_here'));
  }
  const [, id, sub] = seasonMatch;
  if (!id) {
    if (method === 'GET') return json({ seasons: await trainingSeasons(db) });
    requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
    return json(await trainingSeasonDetail(db, await saveTrainingSeason(db, await bodyOf(request), account)), 201);
  }
  if (!sub && method === 'GET') return json(await trainingSeasonDetail(db, id));
  requireValue({ undefined: ['PATCH', 'DELETE'], status: ['POST'], preview: ['POST'], days: ['POST', 'PATCH'] }[sub].includes(method), 405, msg('common.action_isnt_available_here'));
  const body = await bodyOf(request, 100000);
  const season = await trainingSeason(db, id);
  if (sub === 'preview') return json({ version: season.version, unchecked_years: trainingUncheckedYears(season), days: await trainingDayPlan(db, season, trainingCandidates(season, body)) });
  if (sub === 'days' && method === 'PATCH') {
    const result = await changeTrainingDays(env, season, body, account);
    return json({ ...result, ...(result.changed ? await trainingSeasonDetail(db, id) : {}) });
  }
  if (sub === 'days') await addTrainingDays(env, season, body, account);
  else if (sub === 'status') await changeTrainingSeasonStatus(env, season, body, account);
  else if (method === 'PATCH') await saveTrainingSeason(db, body, account, season);
  else {
    const removable = 'EXISTS (SELECT 1 FROM seasons WHERE id=? AND version=? AND NOT EXISTS (SELECT 1 FROM practice_days WHERE season_id=seasons.id)) AND ' + actorGuard;
    const bindings = [id, body.version ?? 0, ...actorBindings(account)];
    const feeId = (await sql(db, 'SELECT fee_id FROM fee_seasons WHERE season_id=?', id).first())?.fee_id ?? '';
    const results = await db.batch([...feeRuleRemoval(db, 'season', id, feeId, removable, bindings),
      sql(db, 'DELETE FROM seasons WHERE id=? AND ' + removable, id, ...bindings), auditAfterWrite(db, account, ['training.season_deleted'], season.name)]);
    requireValue(results.at(-2).meta.changes === 1, 409, msg('training.season_still_has_practice_days_data'));
    return json({ ok: true });
  }
  return json(await trainingSeasonDetail(db, id));
}
