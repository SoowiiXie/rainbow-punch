// 訓練、出席與活動的 MCP 工具。全部呼叫後台既有的介面，權限、版本檢查、通知與紀錄都相同；這裡只整理參數與精簡回傳。
// 回傳的隊員只有編號與顯示名稱；意願與請假的備註可能是私事，不回傳，只告知有沒有寫。
const mcpLocalTime = iso => iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16) : null;
const mcpPerson = row => ({ member_id: row.member_id, serial_no: row.serial_no, name: row.nickname || row.name });
const mcpPick = (source, keys) => Object.fromEntries(keys.filter(key => source[key] !== undefined).map(key => [key, source[key]]));

function mcpFields(args, allowed) {
  const extra = Object.keys(args).filter(key => key !== 'action' && key !== 'section' && !allowed.includes(key));
  requireValue(!extra.length, 400, '此操作不適用這些參數：' + extra.join('、') + '。可用：' + (allowed.join('、') || '不需要其他參數') + '。');
}
const mcpNeed = (args, ...keys) => { for (const key of keys) requireValue(args[key] !== undefined, 400, '須提供 ' + key + (key === 'notify' ? '：true 會立刻通知隊員，false 不通知，請先問使用者。' : '。')); };

// 呼叫後台介面；path 與網站相同。
const mcpAdmin = (api, base) => (env, actor, path, method = 'GET', body) => {
  const url = 'https://internal.invalid' + base + path;
  return api(new Request(url, method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) }), env, new URL(url).pathname, method, actor).then(mcpResponse);
};
const mcpTraining = mcpAdmin((...args) => trainingAdminApi(...args), '/api/admin/training');
const mcpActivity = mcpAdmin((...args) => activityAdminApi(...args), '/api/admin/activities');

// ---- 訓練與出席 ----
async function mcpPracticeDay(db, date) {
  return (await mcpPracticeDays(db, [date]))[0];
}
// 一次查完：逐日查詢會超過每次請求的資料庫查詢上限。
async function mcpPracticeDays(db, dates) {
  const wanted = [...new Set(dates)];
  requireValue(wanted.every(dateOk), 400, '練習日期格式錯誤，請用 YYYY-MM-DD。');
  const { results } = await sql(db, 'SELECT * FROM practice_days WHERE practice_date IN (SELECT value FROM json_each(?)) ORDER BY practice_date', JSON.stringify(wanted)).all();
  const missing = wanted.filter(date => !results.some(day => day.practice_date === date));
  requireValue(!missing.length, 404, missing.slice(0, 5).join('、') + (missing.length > 5 ? ' 等 ' + missing.length + ' 天' : '') + ' 沒有練習日，請先查練習日的日期。');
  return results;
}
const mcpSeasonView = season => ({ ...mcpPick(season, ['id', 'name', 'status', 'start_date', 'end_date', 'deadline_rule', 'notes', 'day_count', 'version']), default_open_at: mcpLocalTime(season.default_open_at) });
const mcpDayView = day => ({ date: day.practice_date, ...mcpPick(day, ['venue', 'notes', 'status', 'state', 'attendance_state', 'counts', 'version']), opens_at: mcpLocalTime(day.opens_at), closes_at: mcpLocalTime(day.closes_at), auto_notify: Boolean(day.auto_notify_from) });
const mcpSeasonResult = ({ season, days }, wanted) => ({ season: mcpSeasonView(season), days: days.filter(wanted ?? (() => true)).map(mcpDayView) });

async function siteMcpTrainingQuery(env, args, actor) {
  const { section, season_id, date, response, member_id, from, to } = args;
  mcpDateFilter(args);
  const allowed = { seasons: [], season: ['season_id', 'from', 'to'], day: ['date', 'response'], preparation: ['date'], attendance: ['date'], stats: ['season_id', 'from', 'to', 'member_id'], preview_days: ['season_id', 'weekdays', 'skip', 'add'] }[section];
  mcpFields(args, allowed);
  if (section === 'seasons') return { today: taipeiToday(timestamp()), seasons: (await mcpTraining(env, actor, '/seasons')).seasons.map(mcpSeasonView) };
  if (section === 'season') {
    mcpNeed(args, 'season_id');
    return mcpSeasonResult(await mcpTraining(env, actor, '/seasons/' + encodeURIComponent(season_id)), day => (!from || day.practice_date >= from) && (!to || day.practice_date <= to));
  }
  if (section === 'preview_days') {
    mcpNeed(args, 'season_id');
    const { version, unchecked_years, days } = await mcpTraining(env, actor, '/seasons/' + encodeURIComponent(season_id) + '/preview', 'POST', mcpPick(args, ['weekdays', 'skip', 'add']));
    return { version, unchecked_makeup_years: unchecked_years, days: days.map(day => ({ ...day, opens_at: mcpLocalTime(day.opens_at), closes_at: mcpLocalTime(day.closes_at) })) };
  }
  if (section === 'stats') {
    const query = new URLSearchParams(Object.entries({ season: season_id, from, to }).filter(([, value]) => value));
    const result = await mcpTraining(env, actor, '/stats' + (member_id ? '/members/' + encodeURIComponent(member_id) : '') + (query.size ? '?' + query : ''));
    const { seasons, member, members, provisional, linked, ...rest } = result;
    return { ...rest, ...(member ? { member: mcpPerson(member) } : { members: members.map(({ name, nickname, serial_no, active, ...stats }) => ({ ...stats, ...mcpPerson({ ...stats, name, nickname, serial_no }) })) }) };
  }
  mcpNeed(args, 'date');
  if (section === 'preparation') return siteMcpTrainingPreparation(env.DB,date,actor);
  const { id } = await mcpPracticeDay(env.DB, date);
  if (section === 'attendance') {
    const { day, roster_key, boats, counts, entries, others } = await mcpTraining(env, actor, '/days/' + id + '/attendance');
    return { day: { date: day.practice_date, venue: day.venue, state: day.state, finalized_at: mcpLocalTime(day.finalized_at), version: day.version, roster_key }, counts, boats: boats.map(({ name, starts, ends }) => ({ name, starts, ends })),
      entries: entries.map(entry => ({ ...mcpPerson(entry), status: entry.status, expected: entry.expected, version: entry.version, boats: entry.places.map(place => place.boat), has_note: Boolean(entry.note) })), others: others.map(mcpPerson) };
  }
  const detail = await mcpTraining(env, actor, '/days/' + id);
  const answer = member => member.response ?? 'none';
  // 排船要的資料一次給齊：體重、槳側，以及當天已經在哪艘船（含草稿），避免重複排入。
  const seating = can(actor, 'dispatch');
  const placed = new Map();
  if (seating) for (const row of (await sql(env.DB, 'SELECT b.* FROM dispatch_boats b JOIN dispatch_practices p ON p.id=b.practice_id WHERE p.date=? ORDER BY p.starts,b.name_key', date).all()).results) {
    const boat = parseBoat(row);
    for (const member of new Set([boat.coachId, boat.helmId, ...boat.seats.map(seat => seat.memberId)])) if (member) placed.set(member, [...(placed.get(member) ?? []), boat.name]);
  }
  const tagged = await memberTagMap(env.DB);
  const tagName = new Map(tagged.tags.map(tag => [tag.id, tag.name]));
  const counts = { yes: 0, maybe: 0, no: 0, none: 0 };
  for (const member of detail.members) if (member.active) counts[answer(member)]++;
  return { day: mcpDayView(detail.day), counts, members: detail.members.filter(member => response ? answer(member) === response : member.response)
    .map(member => ({ ...mcpPerson(member), response: answer(member), version: member.version ?? 0, by_staff: member.by_staff, has_note: Boolean(member.note), ...(member.exception_expires_at ? { extended_until: mcpLocalTime(member.exception_expires_at) } : {}), ...(member.registered || member.response ? {} : { registered: false }), ...(seating ? { weight: member.weight, preference: member.preference, boats: placed.get(member.member_id) ?? [] } : {}), ...(tagged.members.has(member.member_id) ? { tags: tagged.members.get(member.member_id).map(id => tagName.get(id)) } : {}), ...(member.active ? {} : { active: false }) })) };
}

const mcpTrainingActions = {
  create_season: ['name', 'start_date', 'end_date', 'deadline_rule', 'default_open_at', 'notes'],
  update_season: ['season_id', 'version', 'name', 'start_date', 'end_date', 'deadline_rule', 'default_open_at', 'notes'],
  set_season_status: ['season_id', 'version', 'status', 'notify'], delete_season: ['season_id', 'version'], add_days: ['season_id', 'version', 'dates', 'venue', 'notify'],
  update_days: ['dates', 'day_versions', 'change', 'notify', 'preview', 'confirm_finalized'], delete_day: ['date', 'version'],
  set_intention: ['date', 'member_id', 'response', 'note', 'version'], grant_extension: ['date', 'member_id', 'expires_at', 'notify'], revoke_extension: ['date', 'member_id'],
  mark_attendance: ['date', 'items'], finalize_attendance: ['date', 'version', 'roster_key'],
};

async function siteMcpTrainingManage(env, args, actor) {
  const db = env.DB;
  const { action, season_id, version, date, dates, member_id, notify: notifying } = args;
  mcpFields(args, mcpTrainingActions[action]);
  const seasonFields = ['name', 'start_date', 'end_date', 'deadline_rule', 'default_open_at', 'notes'];
  if (action === 'create_season') {
    mcpNeed(args, 'name', 'start_date', 'end_date');
    return mcpSeasonResult(await mcpTraining(env, actor, '/seasons', 'POST', { deadline_rule: { mode: 'weekly', weekday: 4, time: '12:00' }, ...mcpPick(args, seasonFields) }));
  }
  if (['update_season', 'set_season_status', 'delete_season', 'add_days'].includes(action)) {
    mcpNeed(args, 'season_id', 'version');
    const path = '/seasons/' + encodeURIComponent(season_id);
    if (action === 'delete_season') return mcpTraining(env, actor, path, 'DELETE', { version });
    if (action === 'update_season') {
      const prior = mcpSeasonView(await trainingSeason(db, season_id));
      return mcpSeasonResult(await mcpTraining(env, actor, path, 'PATCH', { ...mcpPick(prior, seasonFields), ...mcpPick(args, seasonFields), version }), () => false);
    }
    mcpNeed(args, 'notify');
    if (action === 'set_season_status') {
      requireValue(['active', 'closed'].includes(args.status), 400, '賽季 status 為 active 或 closed。');
      return mcpSeasonResult(await mcpTraining(env, actor, path + '/status', 'POST', { status: args.status, version, notify: notifying }), () => false);
    }
    mcpNeed(args, 'dates');
    return mcpSeasonResult(await mcpTraining(env, actor, path + '/days', 'POST', { dates, venue: args.venue ?? '', version, notify: notifying }), day => dates.includes(day.practice_date));
  }
  if (action === 'update_days') {
    mcpNeed(args, 'dates', 'change', 'notify');
    const days = await mcpPracticeDays(db, dates);
    requireValue(new Set(days.map(day => day.season_id)).size === 1, 400, '一次只能調整同一個賽季的練習日。');
    if (args.day_versions) {
      const supplied = new Map(args.day_versions.map(day => [day.date, day.version]));
      requireValue(supplied.size === days.length && supplied.size === args.day_versions.length && days.every(day => supplied.has(day.practice_date)), 400, 'day_versions 須與 dates 一一對應。');
      requireValue(days.every(day => supplied.get(day.practice_date) === day.version), 409, '練習日已變更，請重新預覽。');
    }
    const { changed, changes, skipped } = await mcpTraining(env, actor, '/seasons/' + days[0].season_id + '/days', 'PATCH',
      { items: days.map(day => ({ id: day.id, version: day.version })), change: args.change, notify: notifying, preview: args.preview === true, confirm_finalized: args.confirm_finalized === true });
    return { changed, changes: changes.map(item => ({ ...item, before: mcpLocalTime(item.before), after: mcpLocalTime(item.after) })), skipped, ...(args.preview ? { day_versions: days.map(day => ({ date: day.practice_date, version: day.version })) } : {}) };
  }
  mcpNeed(args, 'date');
  const day = await mcpPracticeDay(db, date);
  const path = '/days/' + day.id;
  if (action === 'delete_day') { mcpNeed(args, 'version'); return mcpTraining(env, actor, path, 'DELETE', { version }); }
  if (action === 'mark_attendance') { mcpNeed(args, 'items'); return mcpMarkAttendance(db, actor, day.id, args.items); }
  if (action === 'finalize_attendance') {
    mcpNeed(args, 'version', 'roster_key');
    const { counts } = await mcpTraining(env, actor, path + '/attendance/finalize', 'POST', { version, roster_key: args.roster_key });
    return { date, finalized: true, counts };
  }
  mcpNeed(args, 'member_id');
  if (action === 'set_intention') {
    mcpNeed(args, 'response');
    const prior = await sql(db, 'SELECT note,version FROM practice_intentions WHERE practice_day_id=? AND member_id=?', day.id, member_id).first();
    const wanted = args.response === 'none' ? null : args.response;
    await mcpTraining(env, actor, path + '/intentions', 'PUT', { member_id, response: wanted, note: args.note ?? (wanted ? prior?.note : null) ?? '', version: args.version ?? prior?.version ?? 0 });
    return { date, member_id, response: args.response };
  }
  if (action === 'grant_extension') { mcpNeed(args, 'expires_at', 'notify'); await mcpTraining(env, actor, path + '/exceptions', 'PUT', { member_id, expires_at: args.expires_at, notify: notifying }); }
  else await mcpTraining(env, actor, path + '/exceptions', 'DELETE', { member_id });
  return { ok: true, date, member_id };
}

// 規則與 LINE 點名相同：預設有到，只需登記例外；substitute 為沒填參加的人臨時補位，remove 為移出誤加的補位（status null）。已完成的日期視為更正。整批一起成功或失敗。
async function mcpMarkAttendance(db, actor, dayId, items) {
  requirePermission(actor, 'training');
  const day = await attendanceDay(db, dayId);
  const state = attendanceState(day, taipeiToday(timestamp()));
  requireValue(!attendanceBlocked[state], 409, attendanceBlocked[state]);
  const { list } = await attendanceList(db, day);
  requireValue(new Set(items.map(item => item.member_id)).size === items.length, 400, '同一人不能重複登記。');
  const undoIds = items.filter(item => item.status === 'undo_substitute' && !list.has(item.member_id)).map(item => item.member_id);
  if (undoIds.length) {
    const { results } = await sql(db, 'SELECT id FROM dispatch_members WHERE id IN (SELECT value FROM json_each(?))', JSON.stringify(undoIds)).all();
    requireValue(results.length === undoIds.length, 404, '找不到隊員。');
  }
  const unchanged = [];
  const writes = items.flatMap(item => {
    const current = list.get(item.member_id);
    const version = current?.version ?? 0;
    requireValue(item.version === undefined || item.version === version, 409, '出席紀錄已變更，請重新查詢。');
    requireValue(item.status !== undefined || item.note !== undefined, 400, '請提供狀態或備註。');
    requireValue(item.status !== undefined || current, 409, '不在當日名單，請先加入應到名單。');
    if (item.status === 'undo_substitute') {
      requireValue(item.expected === undefined && item.note === undefined, 400, '撤銷遞補不接受 expected 或 note。');
      const reversal = attendanceUndoSubstitute(current, state === 'finalized');
      if (reversal.unchanged) { unchanged.push(item.member_id); return []; }
      return [{ member_id: item.member_id, status: reversal.status, version }];
    }
    const substitute = item.status === 'substitute';
    if (substitute) {
      requireValue(item.expected !== true, 400, '臨時補位不是應到人員；新增應到者請用 present 或 pending 並指定 expected=true。');
      if (current) {
        requireValue(['pending', 'present'].includes(current.status), 409, '已在當日名單，不能用遞補覆蓋現有出席狀態；請確認後使用相應的狀態更正。');
        if (item.note === undefined) { unchanged.push(item.member_id); return []; }
        return [{ member_id:item.member_id, status:current.status, expected:current.expected, note:item.note, version }];
      }
    }
    requireValue(item.status !== 'present' || current?.status !== 'not_expected' || item.expected !== undefined, 409, '此人原為不需出席，改為已到時請明確指定 expected（應到 true／臨時出席 false）。');
    requireValue(current || substitute || !['present', 'not_expected', 'remove'].includes(item.status) || item.status === 'present' && item.expected === true, 409, item.member_id + ' 不在當日名單；臨時補位請用 substitute。');
    // 舊呼叫對預設有到的人不必逐一點名；若附備註則真正存入，不吞掉資料。
    if (current?.status === 'pending' && item.status === 'present' && item.expected === undefined) {
      if (item.note === undefined) { unchanged.push(item.member_id); return []; }
      return [{ member_id:item.member_id, status:'pending', expected:true, note:item.note, version }];
    }
    return [{ member_id:item.member_id, status: substitute ? 'present' : item.status === 'remove' ? null : item.status ?? current.status,
      expected: item.status === undefined ? current.expected : item.expected,
      note: item.status === 'pending' ? item.note ?? '' : item.note, version }];
  });
  const changed = writes.length ? await saveAttendance(db, actor, dayId, writes, { correction: Boolean(day.attendance_finalized_at), via: 'mcp' }) : false;
  return { date: day.practice_date, changed, corrected: changed && Boolean(day.attendance_finalized_at), already_counted: unchanged };
}

// ---- 活動 ----
const mcpActivityFields = ['title', 'description', 'venue', 'start_date', 'start_time', 'end_date', 'end_time', 'registration_opens_at', 'registration_closes_at', 'modification_closes_at'];
const mcpActivityView = activity => ({ id: activity.id, kind: activity.collect ? 'order' : activity.kind, ...mcpPick(activity, ['title', 'status', 'category', 'venue', 'start_date', 'start_time', 'end_date', 'end_time', 'race_id', 'joined_count', 'version']),
  registration_opens_at: mcpLocalTime(activity.registration_opens_at), registration_closes_at: mcpLocalTime(activity.registration_closes_at), modification_closes_at: mcpLocalTime(activity.modification_closes_at), auto_notify: Boolean(activity.auto_notify_from), has_cover: Boolean(activity.cover_url), fee: activity.fee });
const mcpActivityResult = ({ activity, orders, members, translation_status }) => ({ ...(translation_status ? { translation_status } : {}), activity: { ...mcpActivityView(activity), description: activity.description }, counts: { joined: members.filter(member => member.status === 'joined').length, declined: members.filter(member => member.status === 'declined').length, none:members.filter(member=>!member.status).length, total:members.length }, ...(orders ? { orders } : {}) });

// 全體幹部：與本人在 /activities 看到的相同，不含草稿、報名人數與別人的報名。
async function siteMcpMemberActivities(db, args, actor) {
  const { id, name, from, to } = args;
  const linked = Boolean(actor.member_id);
  let activities;
  if (id) {
    try { activities = [await memberActivityDetail(db, id, actor.member_id ?? null, translator('zh-TW'))]; }
    catch (error) {
      if (!(error instanceof RequestError) || error.status !== 404) throw error;
      activities = [];
    }
  } else activities = await memberActivities(db, actor.member_id ?? null);
  const found = activities.filter(activity => (!id || activity.id === id) && mcpHasName(activity.title, name) &&
    (!from || (activity.end_date ?? activity.list_date ?? from) >= from) && (!to || (activity.list_date ?? to) <= to));
  return { today: taipeiToday(timestamp()), ...(linked ? {} : { note: '這個帳號沒有連結隊員主檔，只能看活動，沒有本人的報名狀態。' }),
    ...mcpPage(found.map(activity => ({ ...mcpPick(activity, ['id', 'title', 'state', 'category', 'venue', 'start_date', 'start_time', 'end_date', 'end_time', 'list_date', 'ended', 'fee']), kind: activity.collect ? 'order' : activity.kind,
      registration_opens_at: mcpLocalTime(activity.registration_opens_at), registration_closes_at: mcpLocalTime(activity.registration_closes_at), modification_closes_at: mcpLocalTime(activity.modification_closes_at),
      has_cover: Boolean(activity.cover_url),
      ...(linked ? { my_registration: activity.my_status ?? 'none', my_fee: activity.my_fee, my_version:activity.my_version, can_join:activity.can_join, can_decline:activity.can_decline,
        ...(activity.my_order ? { my_order:activity.my_order } : {}), ...(activity.race ? { race:activity.race } : {}) } : {}), ...(id ? { description: activity.description } : {}) })), args) };
}

// 練習日天氣，規則與隊員首頁相同：時段取自本人已公布的船（有排船權限時為當天全部場次），還沒有時段就看全天；地點比對不到就不猜。
async function siteMcpPracticeWeather(env, args, actor) {
  mcpNeed(args, 'date');
  const { date } = args;
  requireValue(dateOk(date), 400, '日期格式錯誤，請用 YYYY-MM-DD。');
  const today = taipeiToday(timestamp());
  const unavailable = reason => ({ date, unavailable: reason });
  if (date < today) return unavailable('這天已經過了，只能查今天以後的預報。');
  const last = dateAdd(today, homeForecastDays);
  if (date > last) return unavailable('超出預報範圍，目前最遠查得到 ' + last + '。');
  const db = env.DB;
  const memberId = actor.member_id ?? null;
  const [day] = await memberTrainingDays(db, memberId, date, date);
  if (day?.status === 'cancelled') return unavailable('這天的練習已取消。');
  const boats = memberId ? await memberPublications(db, memberId, date, date) : [];
  const practices = can(actor, 'dispatch') ? (await sql(db, 'SELECT venue,starts,ends FROM dispatch_practices WHERE date=? ORDER BY starts,id', date).all()).results : [];
  const timed = [...practices, ...boats.filter(boat => !boat.cancelled).map(({ practice }) => practice)].map(({ venue, starts, ends }) => ({ venue, starts, ends }));
  const sessions = [...new Map(timed.map(session => [JSON.stringify(session), session])).values()];
  if (!sessions.length && !day) return unavailable('這天沒有練習日。');
  if (!sessions.length) sessions.push({ venue: day.venue, starts: null, ends: null });
  return { date, sessions: await Promise.all(sessions.map(async session => {
    const { venue, starts, ends } = session;
    const base = { ...session, period: starts ? '練習時段' : '全天（練習時段還沒公布給你）' };
    const place = await riverForecastPlace(env, venue);
    if (!place) return { ...base, unavailable: venue ? '練習地點「' + venue + '」對不上有氣象資料的地點。' : '這天還沒有填練習地點，不知道要查哪裡。' };
    try {
      const forecast = await riverDayForecast(place, date, starts, ends);
      if (!forecast) return { ...base, unavailable: '氣象服務目前沒有這天的預報。' };
      return { ...base, weather: String(forecast.description), temperature: forecast.temperature, rain_percent: forecast.rain, gust_kmh: forecast.gust };
    } catch (error) {
      console.error('Practice forecast failed', error?.name, error?.message);
      return { ...base, unavailable: '氣象服務暫時沒有回應，請稍後再試。' };
    }
  })), source: 'Open-Meteo（https://open-meteo.com/）', note: '氣象為附近地區的模型估計，實際下水以現場與隊伍判斷為準。' };
}

async function siteMcpActivityQuery(env, args, actor) {
  const { section, activity_id, q = '', status, registration, limit = 20, offset = 0 } = args;
  mcpFields(args, { activities: ['q', 'status', 'limit', 'offset'], activity: ['activity_id', 'registration', 'q', 'limit', 'offset'], categories: [] }[section]);
  if (section === 'categories') return mcpActivity(env, actor, '/categories');
  if (section === 'activities') {
    const { activities, categories, unlinked_races } = await mcpActivity(env, actor, '');
    const found = activities.filter(activity => (!status || activity.status === status) && activity.title.toLowerCase().includes(q.trim().toLowerCase()));
    return { items: found.slice(offset, offset + limit).map(mcpActivityView), total: found.length, nextOffset: found.length > offset + limit ? offset + limit : null, categories: categories.filter(item => item.active).map(item => item.name), unlinked_races };
  }
  mcpNeed(args, 'activity_id');
  const detail = await mcpActivity(env, actor, '/' + encodeURIComponent(activity_id));
  const priced = detail.activity.fee?.mode === 'priced' && !detail.activity.collect;
  const needle=q.trim().toLowerCase();
  const matching=detail.members.filter(member => (registration === 'all' || (registration === 'none' ? !member.status : member.status === (registration ?? 'joined'))) &&
    [member.member_id, member.nickname || member.name, String(member.serial_no), '#'+String(member.serial_no).padStart(3,'0'), '#'+member.serial_no, String(member.serial_no).padStart(3,'0')].some(value=>String(value??'').toLowerCase().includes(needle)));
  // 舊客戶端不帶分頁仍取得完整符合名單；新客戶端可篩選並分頁，總人數不因分頁變動。
  const pageLimit=args.limit ?? (args.offset === undefined ? matching.length : limit);
  return { ...mcpActivityResult(detail), total:matching.length, nextOffset:offset+pageLimit<matching.length?offset+pageLimit:null, members: matching.slice(offset,offset+pageLimit)
    .map(member => ({ ...mcpPerson(member), registration: member.status ?? 'none', version: member.version, ...(member.fee_option_name ? { fee: member.fee_option_name, amount: member.fee_amount } : {}), ...(priced && member.status === 'joined' && member.fee_amount === null ? { charged: false } : {}), active:member.active, registered:member.registered, by_staff:member.by_staff, updated_at:member.updated_at ?? null, ...(member.lines ? { lines: member.lines, paid: member.paid } : {}) })) };
}

const mcpActivityActions = {
  create: ['kind', 'category', 'race_id', 'translate', ...mcpActivityFields], update: ['activity_id', 'version', 'category', 'notify', 'auto_notify', 'translate', ...mcpActivityFields],
  set_cover: ['activity_id', 'version', 'cover_type', 'cover_base64'], remove_cover: ['activity_id', 'version'], set_status: ['activity_id', 'version', 'status', 'notify'], delete_draft: ['activity_id', 'version'],
  set_fees: ['activity_id', 'fee_version', 'mode', 'options', 'products'], charge: ['activity_id', 'fee_version', 'member_ids', 'fee_option_id'],
  set_registration: ['activity_id', 'version', 'member_id', 'registration', 'fee_option_id', 'lines', 'fee_amount'],
  create_category: ['name', 'sort_order'], update_category: ['category_id', 'version', 'name', 'sort_order', 'active'],
};

async function siteMcpActivityManage(env, args, actor) {
  const db = env.DB;
  const { action, activity_id, version, kind, category, fee_version = 0, fee_option_id } = args;
  mcpFields(args, mcpActivityActions[action]);
  if (action === 'create_category') { mcpNeed(args, 'name'); return mcpActivity(env, actor, '/categories', 'POST', mcpPick(args, ['name', 'sort_order'])); }
  if (action === 'update_category') { mcpNeed(args, 'category_id', 'version'); return mcpActivity(env, actor, '/categories/' + encodeURIComponent(args.category_id), 'PATCH', mcpPick(args, ['name', 'sort_order', 'active', 'version'])); }
  const categoryId = async () => {
    if (category === '') return null;
    const { results } = await sql(db, 'SELECT id,name FROM activity_categories WHERE active=1 ORDER BY name').all();
    const found = results.find(item => item.name === category);
    requireValue(found, 400, '沒有這個活動分類，可用的有：' + results.map(item => item.name).join('、') + '。');
    return found.id;
  };
  if (action === 'create') {
    mcpNeed(args, 'kind', 'title');
    return mcpActivityResult(await mcpActivity(env, actor, '', 'POST', { ...mcpPick(args, mcpActivityFields), translate: args.translate, kind: kind === 'order' ? 'general' : kind, ...(kind === 'order' ? { collect: 'order' } : {}), ...(args.race_id ? { race_id: args.race_id } : {}), ...(category === undefined ? {} : { category_id: await categoryId() }) }));
  }
  mcpNeed(args, 'activity_id');
  const path = '/' + encodeURIComponent(activity_id);
  if (['update', 'set_cover', 'remove_cover', 'set_status', 'delete_draft', 'set_registration'].includes(action)) mcpNeed(args, 'version');
  if (action === 'set_cover' || action === 'remove_cover') {
    // 沿用後台權限和版本守衛；把實際檔案轉為同一個 multipart 上傳流程。
    requireValue(canManageActivities(actor), 403, msg('activities.need_activity_management_race_management_permiss'));
    const activity = await activityRow(db, activity_id);
    await requireActivityAccess(db, actor, activity);
    requireValue(activity.version === version, 409, msg('common.data_has_changed_refresh_try_again'));
    if (action === 'remove_cover') {
      await changeActivityCover(new Request('https://internal.invalid/api/admin/activities' + path + '/cover', { method: 'DELETE' }), env, 'DELETE', activity, actor);
      return mcpActivityResult(await activityAdminDetail(db, activity_id, actor));
    }
    mcpNeed(args, 'cover_type', 'cover_base64');
    let decoded;
    try { decoded = atob(args.cover_base64); } catch { throw new RequestError(400, '封面 Base64 格式不正確，請提供實際檔案的標準 Base64。'); }
    requireValue(decoded.length > 0 && btoa(decoded) === args.cover_base64, 400, '封面 Base64 格式不正確，請提供實際檔案的標準 Base64。');
    const form = new FormData();
    form.append('file', new Blob([Uint8Array.from(decoded, char => char.charCodeAt(0))], { type: args.cover_type }), args.cover_type === 'image/jpeg' ? 'cover.jpg' : 'cover.png');
    await changeActivityCover(new Request('https://internal.invalid/api/admin/activities' + path + '/cover', { method: 'POST', body: form }), env, 'POST', activity, actor);
    return mcpActivityResult(await activityAdminDetail(db, activity_id, actor));
  }
  if (action === 'update') {
    mcpNeed(args, 'notify');
    const prior = await activityRow(db, activity_id);
    // 後台的編輯是整份送出；沒提到的欄位沿用目前內容，自動提醒也維持原狀。
    const current = { ...mcpPick(prior, mcpActivityFields), registration_opens_at: mcpLocalTime(prior.registration_opens_at), registration_closes_at: mcpLocalTime(prior.registration_closes_at), modification_closes_at: mcpLocalTime(prior.modification_closes_at) };
    return { ...mcpActivityResult(await mcpActivity(env, actor, path, 'PATCH', { ...current, ...mcpPick(args, mcpActivityFields), translate: args.translate, category_id: category === undefined ? prior.category_id : await categoryId(), auto_notify: args.auto_notify ?? Boolean(prior.auto_notify_from), notify: args.notify, version })), ...await mcpOutdatedTranslations(db, 'activity', activity_id) };
  }
  if (action === 'set_status') {
    mcpNeed(args, 'notify');
    requireValue(['published', 'cancelled'].includes(args.status), 400, '活動 status 為 published 或 cancelled。');
    return mcpActivityResult(await mcpActivity(env, actor, path + '/status', 'POST', { status: args.status, version, notify: args.notify }));
  }
  if (action === 'delete_draft') return mcpActivity(env, actor, path, 'DELETE', { version });
  if (action === 'set_fees') return mcpActivityResult(await mcpActivity(env, actor, path + '/fees', 'PUT', { version: fee_version, mode: args.mode, options: args.options, items: args.products }));
  if (action === 'charge') {
    mcpNeed(args, 'member_ids');
    return mcpActivityResult(await mcpActivity(env, actor, path + '/charges', 'POST', { member_ids: args.member_ids, fee_option_id, version: fee_version }));
  }
  mcpNeed(args, 'member_id', 'registration');
  return mcpActivityResult(await mcpActivity(env, actor, path + '/registrations', 'PUT', { member_id: args.member_id, status: args.registration, fee_option_id, lines: args.lines, fee_amount: args.fee_amount, version }));
}
