// 共用個人行事曆：即時合併各模組的來源，不另存資料。所有事件只屬於本人，隊員一律取自 session。
//
// 新增來源：在負責的模組寫 (db, memberId, from, to) => 事件清單，加進 calendarProviders。from、to 為台灣日期（含首尾），跨日事件只要重疊就回傳。
// 事件格式：{ key: '<來源>:<id>', source: 'practice' | 'boat' | 'activity' | 'race', date, endDate, startsAt: 'HH:mm' | null, endsAt, allDay,
//   timePending（時段尚未公布）, title, location, status: 'scheduled' | 'published' | 'cancelled', canEdit, detailUrl }，其他欄位依來源自行增加。
// 只放本人可看的內容；不得含其他隊員、體重、證號與欠費。
const calendarProviders = [trainingCalendar, memberActivityEvents, memberBoatEvents];
const calendarRangeLimit = 100;

// 練習日：意願與可否修改沿用 memberTrainingDays()，修改走 7-1 的 /api/me/training/intentions。
async function trainingCalendar(db, memberId, from, to) {
  // 沒有連結隊員主檔的帳號（memberId 為 null）只看得到公開的練習日，不能填寫。
  const [days, attended] = await Promise.all([memberTrainingDays(db, memberId, from, to), memberId ? memberAttendance(db, memberId, from, to) : []]);
  // 過去的練習日顯示幹部確認過的出席結果；尚未確認或沒有紀錄時為 null，不用意願推算。
  const attendance = new Map(attended.filter(day => day.confirmed && day.status).map(day => [day.id, day.status]));
  return days.map(day => ({ key: 'practice:' + day.id, source: 'practice', date: day.practice_date, endDate: day.practice_date, startsAt: null, endsAt: null, allDay: true, timePending: true,
    title: msg('calendar.practice'), location: day.venue, status: day.status, canEdit: Boolean(memberId) && day.state === 'open', detailUrl: '/training', attendance: attendance.get(day.id) ?? null,
    intention: { day_id: day.id, response: day.response, note: day.note, version: day.version, by_staff: day.by_staff, state: day.state, opens_at: day.opens_at, closes_at: day.closes_at, extended: day.extended, notes: day.notes, season: day.season_name } }));
}

async function calendarEntries(db, memberId, from, to, t = translator(defaultLanguage.code)) {
  // 單一來源讀取失敗不影響其他來源，但要告知畫面並不完整。
  const results = await Promise.allSettled((memberId ? calendarProviders : [trainingCalendar]).map(provider => provider(db, memberId, from, to)));
  for (const { reason } of results) if (reason) console.error('Calendar source failed', reason.name, reason.message);
  const entries = results.flatMap(result => result.value ?? []);
  // 有已公布的船次時，當天練習的時段以船次為準，練習本身只留意願，不再標示待公布，也不重複匯出。
  const boats = new Set(entries.filter(entry => entry.source === 'boat' && entry.status !== 'cancelled').map(entry => entry.date));
  const today = taipeiToday(timestamp());
  return { incomplete: results.some(result => result.status === 'rejected'), entries: entries.map(entry => entry.source === 'practice' && boats.has(entry.date) ? { ...entry, timePending: false, export: null } : { ...entry, export: calendarExport(entry, today, t) })
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startsAt ?? '').localeCompare(b.startsAt ?? '') || a.key.localeCompare(b.key)) };
}

// /api/me/calendar：本人事件；/api/me/calendar/event.ics?key=&date=：單一事件的行事曆檔。
async function calendarApi(request, env, url, method, account) {
  const db = env.DB;
  requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  const memberId = account.member_id ?? null;
  const t = translator(requestLanguage(request));
  if (url.pathname === '/api/me/calendar/event.ics') {
    const date = requiredDate(url.searchParams.get('date'), msg('common.date'));
    const { entries } = await calendarEntries(db, memberId, date, date, t);
    const entry = entries.find(item => item.key === url.searchParams.get('key') && item.export);
    requireValue(entry, 404, msg('calendar.theres_nothing_add_calendar_may_have'));
    // 不加 attachment：iPhone 會直接顯示「加入行事曆」，其他裝置仍會下載。檔名同樣保持中性。
    return new Response(calendarFile(entry, timestamp(), t), { headers: { ...privateHeaders, 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'inline; filename="event-' + entry.date.replaceAll('-', '') + '.ics"' } });
  }
  requireValue(url.pathname === '/api/me/calendar', 404, msg('common.feature_wasnt_found'));
  const from = requiredDate(url.searchParams.get('from'), msg('common.start_date'));
  const to = requiredDate(url.searchParams.get('to'), msg('common.end_date'));
  requireValue(from <= to && to <= dateAdd(from, calendarRangeLimit), 400, msg('common.date_range_too_long_shorten'));
  const member = memberId ? { active: Boolean((await currentMember(db, account)).active), linked: true } : { active: false, linked: false };
  return json({ today: taipeiToday(timestamp()), member, ...await calendarEntries(db, memberId, from, to, t) });
}
