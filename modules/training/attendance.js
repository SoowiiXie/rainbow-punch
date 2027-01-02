// 當日出席：工作名單、例外登記、結案、更正，以及給統計、財務與 LINE Bot 的共用介面。
// 結案前：名單 = 填「參加」的人＋已公布船次的隊員（即時計算，預設有到）＋已儲存的例外與手動加入者。鼓手、旗手沒有船位，所以不以船次為準（阿水，2026/12/24）。結案後：只看儲存的紀錄，改船不影響。
// 結案由幹部按「完成當日出席紀錄」，或在練習隔天中午由排程自動完成（autoFinalizeAttendance）。
const attendanceStatuses = ['pending', 'present', 'no_show', 'excused', 'not_expected'];
const attendanceNoteLimit = 200;

async function attendanceDay(db, id) {
  const day = await sql(db, "SELECT d.*,s.status AS season_status,s.name AS season_name,(SELECT CASE WHEN a.position<>'' THEN a.position ELSE a.username END FROM accounts a WHERE a.id=d.attendance_finalized_by) AS finalized_by_name," +
    "d.attendance_finalized_at IS NOT NULL AND d.attendance_finalized_by IS NULL AND EXISTS (SELECT 1 FROM audit_log l WHERE l.actor='system' AND l.action='training.attendance_finalized' AND l.target=d.practice_date) AS auto_finalized FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE d.id=?", id).first();
  requireValue(day, 404, msg('training.practice_day_not_found'));
  return day;
}

// 目前能做什麼：finalized 已完成、open 可登記並結案、upcoming 尚未到（只能預先登記請假等）、cancelled。
function attendanceState(day, today) {
  if (day.status === 'cancelled') return 'cancelled';
  if (day.attendance_finalized_at) return 'finalized';
  return day.practice_date > today ? 'upcoming' : 'open';
}
const attendanceBlocked = { cancelled: msg('training.practice_cancelled_so_attendance_cant_recorded') };

// 名單的識別：有效快照的 id，加上填「參加」的人數與最後修改時間。結案時在同一交易內比對，避免以沒看過的名單結案。
const attendanceRosterKey = `(SELECT COALESCE(group_concat(id),'') FROM (SELECT p.id FROM ${effectivePublication} WHERE ${publicationDate}=? ORDER BY p.id))||'|'||(SELECT count(*)||':'||COALESCE(max(updated_at),'') FROM practice_intentions WHERE practice_day_id=? AND response='yes')`;
const attendanceRosterBindings = day => [day.practice_date, day.id];

// 工作名單：Map(隊員 id → { expected, status, note, source, version, on_roster, places })。version 0 代表還沒有儲存的紀錄。
async function attendanceList(db, day) {
  const [stored, roster, going, key] = await Promise.all([
    sql(db, 'SELECT member_id,expected,status,note,source,version,updated_at,updated_by_account_id FROM practice_attendance WHERE practice_day_id=?', day.id).all(),
    practiceBoatRoster(db, day.practice_date),
    sql(db, "SELECT i.member_id FROM practice_intentions i JOIN dispatch_members m ON m.id=i.member_id AND m.active=1 WHERE i.practice_day_id=? AND i.response='yes'", day.id).all(),
    sql(db, 'SELECT ' + attendanceRosterKey + ' AS value', ...attendanceRosterBindings(day)).first(),
  ]);
  const places = new Map();
  for (const boat of roster.boats) for (const { role, member_id } of boat.members) places.set(member_id, [...(places.get(member_id) ?? []), { role, boat: boat.name, starts: boat.starts }]);
  for (const { member_id } of going.results) if (!places.has(member_id)) places.set(member_id, []); // 填參加、沒有船位
  const list = new Map(stored.results.map(({ member_id, ...row }) => [member_id, { ...row, expected: Boolean(row.expected), on_roster: places.has(member_id), places: places.get(member_id) ?? [] }]));
  if (!day.attendance_finalized_at) for (const [id, at] of places) if (!list.has(id)) list.set(id, { expected: true, status: 'pending', note: '', source: 'roster', version: 0, updated_at: null, updated_by_account_id: null, on_roster: true, places: at });
  return { list, boats: roster.boats, rosterKey: key.value };
}

function attendanceCounts(entries) {
  const counts = { expected: 0, pending: 0, present: 0, no_show: 0, excused: 0, not_expected: 0, extra: 0 };
  for (const { expected, status } of entries) {
    if (expected) counts.expected++;
    if (status === 'present' && !expected) counts.extra++; else counts[status]++;
  }
  return counts;
}

async function attendanceDetail(db, id, account) {
  const day = await attendanceDay(db, id);
  const { list, boats, rosterKey } = await attendanceList(db, day);
  const { results } = await sql(db, 'SELECT id AS member_id,serial_no,name,nickname,active FROM dispatch_members WHERE active=1 OR id IN (SELECT value FROM json_each(?)) ORDER BY serial_no', JSON.stringify([...list.keys()])).all();
  const members = results.map(member => ({ ...dispatchMemberView(member, account), active: Boolean(member.active) }));
  return { day: { id: day.id, season_id: day.season_id, season_name: day.season_name, practice_date: day.practice_date, venue: day.venue, state: attendanceState(day, taipeiToday(timestamp())),
    finalized_at: day.attendance_finalized_at, finalized_by: day.finalized_by_name, auto_finalized: Boolean(day.auto_finalized), version: day.attendance_version },
    roster_key: rosterKey, boats: day.attendance_finalized_at ? [] : boats.map(({ name, starts, ends, unlinked }) => ({ name, starts, ends, unlinked })), counts: attendanceCounts(list.values()),
    entries: members.filter(member => list.has(member.member_id)).map(member => { const { updated_by_account_id, ...entry } = list.get(member.member_id); return { ...member, ...entry, corrected: Boolean(day.attendance_finalized_at) && entry.updated_at > day.attendance_finalized_at }; }),
    others: members.filter(member => !list.has(member.member_id)) };
}

// 算出一筆登記的結果。status 為 null 代表移出名單；expected 省略時依目前狀態決定。回傳 null 代表刪除儲存的紀錄。
function attendanceNext(current, item, { finalized, upcoming, member, label }) {
  const { status, expected } = item;
  requireValue(current || member.active, 409, msg('training.label_inactive_cant_added_attendance_list', { label }));
  if (status === null) {
    requireValue(!finalized, 409, msg('training.finalized_records_cant_removed_mark_as'));
    requireValue(current && !current.on_roster, 409, label + (current ? msg('training.person_in_published_boat_mark_as') : msg('training.not_on_list')));
    return null;
  }
  requireValue(!upcoming || !['present', 'no_show'].includes(status), 409, msg('training.practice_day_hasnt_come_yet_can'));
  const source = current?.source ?? 'manual';
  const note = item.note ?? current?.note ?? '';
  if (status === 'pending') {
    requireValue(!finalized, 409, msg('training.finalized_records_cant_go_back_confirm'));
    // 船次名單上的人恢復預設時不需要保留紀錄。
    return current?.on_roster && !note ? null : { expected: true, status, note, source };
  }
  requireValue(current || status === 'present' || expected === true && status !== 'not_expected', 409, msg('training.label_isnt_on_days_list_add', { label }));
  if (status === 'not_expected') return { expected: false, status, note, source };
  if (status !== 'present') return { expected: true, status, note, source };
  return { expected: expected ?? Boolean(current && (current.expected || current.source === 'roster')), status, note, source };
}

// 出席登記的唯一入口，網站與日後的 LINE Bot 共用。items：[{ member_id, status, expected?, note?, version }]，整批成功或整批不變。
// version 為畫面上看到的版本（沒有紀錄為 0）；不同人同時被登記不會互相衝突。已結案時須帶 correction，避免舊畫面不小心改到正式紀錄。
async function saveAttendance(db, account, dayId, items, { correction = false, via = 'web', lineGroupId = null } = {}) {
  requirePermission(account, 'training');
  requireValue(Array.isArray(items) && items.length >= 1 && items.length <= 100 && items.every(item => typeof item?.member_id === 'string' && Number.isInteger(item.version) &&
    (item.status === null || attendanceStatuses.includes(item.status)) && [undefined, true, false].includes(item.expected)) && new Set(items.map(item => item.member_id)).size === items.length, 400, msg('training.invalid_attendance_data_refresh'));
  const cleaned = items.map(item => ({ ...item, note: item.note === undefined ? undefined : shortText(item.note, msg('common.notes'), attendanceNoteLimit) }));
  // 其他幹部同時登記別人時當日版本會改變，重讀後再試；同一人被改過則由下方的版本檢查擋下。
  for (let attempt = 0; attempt < 4; attempt++) {
    const day = await attendanceDay(db, dayId);
    const now = timestamp();
    const today = taipeiToday(now);
    const state = attendanceState(day, today);
    requireValue(!attendanceBlocked[state], 409, attendanceBlocked[state]);
    const finalized = state === 'finalized';
    requireValue(finalized === correction, 409, finalized ? msg('training.days_attendance_already_final_refresh_use') : msg('training.days_attendance_isnt_final_yet_refresh'));
    const { list } = await attendanceList(db, day);
    const members = new Map((await sql(db, 'SELECT id,serial_no,nickname,name,active FROM dispatch_members WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(cleaned.map(item => item.member_id))).all()).results.map(member => [member.id, member]));
    const saves = [];
    const removals = [];
    const changes = [];
    for (const item of cleaned) {
      const member = members.get(item.member_id);
      requireValue(member, 404, msg('training.member_not_found_refresh'));
      const current = list.get(item.member_id);
      const label = '「' + memberLabel(member) + '」';
      requireValue((current?.version ?? 0) === item.version, 409, msg('training.someone_else_updated_attendance_for_label', { label }));
      const next = attendanceNext(current, item, { finalized, upcoming: state === 'upcoming', member, label });
      const before = current ? { expected: current.expected, status: current.status } : null;
      if (next && current && ['expected', 'status', 'note'].every(key => next[key] === current[key]) || !next && !item.version) continue; // 沒有改變
      if (next) saves.push({ member_id: item.member_id, ...next, expected: Number(next.expected) }); else removals.push(item.member_id);
      changes.push({ member_id: item.member_id, before, after: next && { expected: next.expected, status: next.status } });
    }
    if (!changes.length) return false;
    const payload = JSON.stringify(saves);
    const writes = [sql(db, "UPDATE practice_days SET attendance_version=attendance_version+1 WHERE id=? AND attendance_version=? AND status='scheduled' AND (attendance_finalized_at IS NOT NULL)=? AND " + actorGuard +
      (lineGroupId ? ' AND EXISTS (SELECT 1 FROM site_settings WHERE key=?)' : ''),
      dayId, day.attendance_version, Number(finalized), ...actorBindings(account), ...(lineGroupId ? [lineGroupKey + lineGroupId] : []))];
    if (saves.length) writes.push(sql(db, "INSERT INTO practice_attendance (practice_day_id,member_id,expected,status,note,source,created_at,updated_at,updated_by_account_id) SELECT ?,json_extract(e.value,'$.member_id'),json_extract(e.value,'$.expected'),json_extract(e.value,'$.status'),json_extract(e.value,'$.note'),json_extract(e.value,'$.source'),?,?,? " +
      'FROM json_each(?) e WHERE changes()=1 ON CONFLICT(practice_day_id,member_id) DO UPDATE SET expected=excluded.expected,status=excluded.status,note=excluded.note,updated_at=excluded.updated_at,updated_by_account_id=excluded.updated_by_account_id,version=practice_attendance.version+1',
      dayId, now, now, account.id, payload));
    if (removals.length) writes.push(sql(db, 'DELETE FROM practice_attendance WHERE practice_day_id=? AND member_id IN (SELECT value FROM json_each(?)) AND changes()=?', dayId, JSON.stringify(removals), saves.length || 1));
    // 稽核記前後狀態，不含備註（可能是請假理由）。
    writes.push(auditDetail(db, account, finalized ? 'training.attendance_corrected' : 'training.attendance_marked', day.practice_date, { via, changes }, removals.length || saves.length));
    if ((await db.batch(writes))[0].meta.changes === 1) return true;
  }
  throw new RequestError(409, msg('training.someone_else_recording_at_same_time'));
}

// 結案的寫入，幹部按下與隔天自動完成共用：沒有標記例外的應到者轉為已出席，整份名單在同一交易寫入。
// 只能做一次，之後一律走更正。名單、當日版本或船次在讀取後有變就不寫入，回傳 false。guard 為操作者權限的再次確認。
async function closeAttendance(db, day, { list, rosterKey }, now, account, guard, detail = {}) {
  const rows = [...list].map(([member_id, entry]) => ({ member_id, expected: Number(entry.expected), status: entry.status === 'pending' ? 'present' : entry.status, note: entry.note, source: entry.source,
    by: entry.status === 'pending' ? account.id : entry.updated_by_account_id }));
  const results = await db.batch([
    // 練習日版本一併遞增：其他畫面若以舊版本取消這一天，會先看到已完成的提示。
    sql(db, "UPDATE practice_days SET attendance_finalized_at=?,attendance_finalized_by=?,attendance_version=attendance_version+1,version=version+1,updated_at=? WHERE id=? AND attendance_version=? AND attendance_finalized_at IS NULL AND status='scheduled' AND practice_date<=? AND " +
      '(' + attendanceRosterKey + ')=? AND ' + guard.where, now, account.id, now, day.id, day.attendance_version, taipeiToday(now), ...attendanceRosterBindings(day), rosterKey, ...guard.bindings),
    sql(db, "INSERT INTO practice_attendance (practice_day_id,member_id,expected,status,note,source,created_at,updated_at,updated_by_account_id) SELECT ?,json_extract(e.value,'$.member_id'),json_extract(e.value,'$.expected'),json_extract(e.value,'$.status'),json_extract(e.value,'$.note'),json_extract(e.value,'$.source'),?,?,json_extract(e.value,'$.by') " +
      'FROM json_each(?) e WHERE changes()=1 ON CONFLICT(practice_day_id,member_id) DO UPDATE SET expected=excluded.expected,status=excluded.status,updated_at=excluded.updated_at,updated_by_account_id=excluded.updated_by_account_id,version=practice_attendance.version+1', day.id, now, now, JSON.stringify(rows)),
    auditDetail(db, account, 'training.attendance_finalized', day.practice_date, { ...attendanceCounts(rows), ...detail }, rows.length),
  ]);
  return results[0].meta.changes === 1;
}

async function finalizeAttendance(db, account, dayId, body) {
  requirePermission(account, 'training');
  requireValue(Number.isInteger(body.version) && typeof body.roster_key === 'string', 400, msg('training.invalid_attendance_data_refresh'));
  const day = await attendanceDay(db, dayId);
  const now = timestamp();
  const state = attendanceState(day, taipeiToday(now));
  requireValue(state !== 'finalized', 409, msg('training.days_attendance_already_final_change_use'));
  requireValue(state !== 'upcoming', 409, msg('training.practice_day_hasnt_come_yet_so'));
  requireValue(state === 'open', 409, attendanceBlocked[state]);
  const current = await attendanceList(db, day);
  const stale = msg('training.attendance_list_published_boats_have_changed');
  requireValue(day.attendance_version === body.version && current.rosterKey === body.roster_key, 409, stale);
  requireValue(current.list.size, 409, msg('training.list_empty_add_members_who_came'));
  requireValue(await closeAttendance(db, day, current, now, account, { where: actorGuard, bindings: actorBindings(account) }), 409, stale);
}

// 隔天中午（台灣時間）自動完成：填參加或在船次名單上的人預設有到，教練只需要標記例外。由 worker 的 Cron 每 15 分鐘呼叫，與自動通知的開關無關，也不發通知。
// 已取消、草稿賽季與沒有任何名單的日子不處理；臨時停練不用操作，照樣算有到。只補最近 14 天，更早的由幹部決定。
const attendanceAuto = { hours: 36, days: 14 }; // 練習日 00:00 起 36 小時＝隔天 12:00
const attendanceSystem = Object.freeze({ id: null, username: 'system' });
async function autoFinalizeAttendance(env) {
  const db = env.DB;
  const now = timestamp();
  const through = taipeiToday(hoursFrom(now, -attendanceAuto.hours));
  const { results } = await sql(db, `SELECT d.id FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE d.status='scheduled' AND d.attendance_finalized_at IS NULL AND d.practice_date BETWEEN ? AND ? AND (EXISTS (SELECT 1 FROM practice_intentions i WHERE i.practice_day_id=d.id AND i.response='yes') OR EXISTS (SELECT 1 FROM ${effectivePublication} WHERE ${publicationDate}=d.practice_date)) ORDER BY d.practice_date`, dateAdd(through, -attendanceAuto.days), through).all();
  for (const { id } of results) {
    const day = await attendanceDay(db, id);
    const current = await attendanceList(db, day);
    // 同時有人登記或改船時不寫入，下一次排程會以最新名單再做。
    if (current.list.size) await closeAttendance(db, day, current, now, attendanceSystem, { where: '1=1', bindings: [] }, { auto: true });
  }
}

// /api/admin/training/days/:id/attendance[/finalize]：讀寫都只限 training。
async function attendanceAdminApi(request, env, method, id, finalize, account) {
  requirePermission(account, 'training');
  const db = env.DB;
  if (finalize) {
    requireValue(method === 'POST', 405, msg('common.action_isnt_available_here'));
    await finalizeAttendance(db, account, id, await bodyOf(request));
  } else if (method === 'PUT') {
    const body = await bodyOf(request, 100000);
    await saveAttendance(db, account, id, body.items, { correction: body.correction === true });
  } else requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  return json(await attendanceDetail(db, id, account));
}

// ---- 共用讀取介面 ----
// 某範圍的練習日與正式出席紀錄。days 含未結案與已取消的日期；records 只含已結案的日期，未確認的登記不會出現。
// countable：已結案且未取消，才可列入統計或計費。corrected：結案後曾更正。呼叫端自行驗權；統計（7-6）使用。
// seasonIds 可一次給多個賽季；日期全站唯一，合併不會重複。
async function attendanceRecords(db, { seasonId = null, seasonIds = seasonId === null ? null : [seasonId], from = null, to = null, memberId = null } = {}) {
  const filter = '(? IS NULL OR d.season_id IN (SELECT value FROM json_each(?))) AND (? IS NULL OR d.practice_date>=?) AND (? IS NULL OR d.practice_date<=?)';
  const seasons = seasonIds && JSON.stringify(seasonIds);
  const bindings = [seasons, seasons, from, from, to, to];
  const [days, records] = await db.batch([
    sql(db, "SELECT d.id AS practice_day_id,d.season_id,d.practice_date,d.status='cancelled' AS cancelled,d.attendance_finalized_at AS finalized_at,d.attendance_version AS version,d.version AS day_version,d.updated_at FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE " + filter + ' ORDER BY d.practice_date', ...bindings),
    sql(db, 'SELECT t.practice_day_id,t.member_id,t.expected,t.status,t.version,t.updated_at,t.updated_at>d.attendance_finalized_at AS corrected FROM practice_attendance t JOIN practice_days d ON d.id=t.practice_day_id WHERE d.attendance_finalized_at IS NOT NULL AND (? IS NULL OR t.member_id=?) AND ' + filter + ' ORDER BY d.practice_date,t.member_id', memberId, memberId, ...bindings),
  ]);
  return { days: days.results.map(day => ({ ...day, cancelled: Boolean(day.cancelled), finalized: Boolean(day.finalized_at), countable: Boolean(day.finalized_at) && !day.cancelled })),
    records: records.results.map(row => ({ ...row, expected: Boolean(row.expected), corrected: Boolean(row.corrected) })) };
}

// 財務使用：只有已結案的日期，每人每日一列，不含備註與請假理由。鍵為 (practice_day_id, member_id)，重複讀取以 version、day_version 判斷是否已處理。
// changedSince 帶上次讀取的時間，回傳之後結案、更正或取消的紀錄（含該時間點，可能重複）。countable 為 false 代表日期後來被取消。不寫入任何繳費資料。
async function trainingAttendanceForFinance(db, { changedSince = null, ...range } = {}) {
  const { days, records } = await attendanceRecords(db, range);
  const byId = new Map(days.map(day => [day.practice_day_id, day]));
  return records.filter(row => byId.has(row.practice_day_id)).map(row => { const day = byId.get(row.practice_day_id);
    return { ...row, season_id: day.season_id, practice_date: day.practice_date, finalized: true, finalized_at: day.finalized_at, cancelled: day.cancelled, countable: day.countable, day_version: day.day_version,
      updated_at: row.updated_at > day.updated_at ? row.updated_at : day.updated_at }; }).filter(row => !changedSince || row.updated_at >= changedSince);
}

// 撤銷誤加的遞補：結案前移除手動、非應到、未在工作名單上的臨時出席；結案後保留正式更正為不需出席。
function attendanceUndoSubstitute(current, finalized) {
  if (!current || current.status === 'not_expected' && !current.expected && current.source === 'manual') return { unchanged:true };
  requireValue(!current.expected && current.source === 'manual' && current.status === 'present' && (finalized || !current.on_roster),
    409, '僅能撤銷誤加的臨時遞補；原本應到或已有其他出席狀態的人請到網站確認。');
  return { status:finalized ? 'not_expected' : null };
}

// LINE 單人及批次共用。一次讀工作名單、預先驗證逐筆，合法變更一次送進 saveAttendance；
// 個別不合規的項目回錯，若同時有其他人更動造成版本衝突，合法變更整批不寫入。
async function markAttendanceBatch(db, account, { date, items, via = 'line', lineGroupId = null }) {
  requirePermission(account, 'training');
  requireValue(items.length >= 1 && items.length <= 100 && new Set(items.map(item=>item.memberId)).size === items.length,400,msg('training.invalid_attendance_data_refresh'));
  const found = await sql(db, "SELECT d.id FROM practice_days d WHERE d.practice_date=?", date).first();
  requireValue(found, 404, msg('training.theres_no_practice_day_on_date', { date: msgDate(date) }));
  const day = await attendanceDay(db, found.id);
  const state = attendanceState(day, taipeiToday(timestamp()));
  requireValue(!attendanceBlocked[state],409,attendanceBlocked[state]);
  const { list } = await attendanceList(db, day);
  const members = new Map((await sql(db,'SELECT id,serial_no,nickname,name,active FROM dispatch_members WHERE id IN (SELECT value FROM json_each(?))',JSON.stringify(items.map(item=>item.memberId))).all()).results.map(member=>[member.id,member]));
  const base = { practice_day_id:day.id, practice_date:day.practice_date, finalized:state==='finalized' };
  const writes = [], results = [];
  for (const { memberId, status, note, substitute = false, undo = false } of items) {
    const current = list.get(memberId);
    const result = { ...base, changed:false };
    results.push(result);
    try {
      requireValue(['no_show','excused','present'].includes(status) || undo,400,msg('training.can_only_record_no_show_excused'));
      const member = members.get(memberId);
      requireValue(member,404,msg('training.member_not_found_refresh'));
      let nextStatus = status;
      if (undo) {
        const reversal = attendanceUndoSubstitute(current,base.finalized);
        if (reversal.unchanged) { result.undone = true; continue; }
        nextStatus = reversal.status;
      } else if (status === 'present') {
        requireValue(current || substitute,409,msg('training.member_isnt_on_days_attendance_list'));
        if ((substitute && current) || current?.status === 'not_expected') { result.existingStatus = current.status; continue; }
        if (current?.status === 'pending') { result.pending = true; continue; }
      }
      const item = { member_id:memberId, status:nextStatus, note, version:current?.version ?? 0 };
      const next = attendanceNext(current,item,{finalized:base.finalized,upcoming:state==='upcoming',member,label:'「'+memberLabel(member)+'」'});
      if (next && current && ['expected','status','note'].every(key=>next[key]===current[key]) || !next && !item.version) continue;
      writes.push({ item, result, undo });
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      result.error = error;
    }
  }
  if (writes.length) {
    try {
      const changed = await saveAttendance(db,account,day.id,writes.map(write=>write.item),{correction:base.finalized,via,lineGroupId});
      for (const { result, undo } of writes) { result.changed = changed; if (undo) result.undone = true; }
    } catch (error) {
      if (!(error instanceof RequestError)) throw error;
      for (const { result } of writes) result.error = error;
    }
  }
  return results;
}

// 保留單人呼叫介面及原本的回傳／錯誤契約。
async function markAttendance(db, account, { date, memberId, status, note, substitute = false, via = 'line', undo = false }) {
  const [result] = await markAttendanceBatch(db,account,{date,items:[{memberId,status,note,substitute,undo}],via});
  if (result.error) throw result.error;
  return result;
}

// 本人出席紀錄：今天以前的練習日。未完成的日期只回「尚未確認」，不透露暫時的登記；不含備註與其他人的資料。
async function memberAttendance(db, memberId, from, to, seasonIds = null) {
  const seasons = seasonIds && JSON.stringify(seasonIds);
  const today = taipeiToday(timestamp());
  const { results } = await sql(db, "SELECT d.id,d.practice_date,d.venue,d.status='cancelled' AS cancelled,d.attendance_finalized_at AS finalized_at,s.name AS season_name,t.expected,t.status,t.updated_at>d.attendance_finalized_at AS corrected " +
    "FROM practice_days d JOIN seasons s ON s.id=d.season_id LEFT JOIN practice_attendance t ON t.practice_day_id=d.id AND t.member_id=? AND d.attendance_finalized_at IS NOT NULL WHERE (? IS NULL OR d.practice_date>=?) AND (? IS NULL OR d.practice_date<=?) AND (? IS NULL OR d.season_id IN (SELECT value FROM json_each(?))) AND d.practice_date<=? ORDER BY d.practice_date DESC", memberId, from, from, to, to, seasons, seasons, today).all();
  return results.map(({ finalized_at, cancelled, expected, status, corrected, ...day }) => {
    const shown = cancelled ? null : status;
    return { ...day, cancelled: Boolean(cancelled), confirmed: Boolean(finalized_at) && !cancelled, status: shown, expected: shown ? Boolean(expected) : null, corrected: Boolean(shown && corrected) };
  });
}
