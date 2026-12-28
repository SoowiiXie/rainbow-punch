// 使用者本人的資料（my_query）：與隊員在網站「我的」各頁看到的相同，全體幹部都能查，一律以連線帳號連結的隊員為準，不能查別人。
// 賽事只說缺哪一項，不帶內容；收款帳號不提供，請到網站的繳費頁看。
const mcpSelfFields = { boats: ['from', 'to'], attendance: ['season_id', 'from', 'to'], fees: [], races: [], reminders: [], notifications: ['before'], mileage: ['from', 'to'] };

async function siteMcpSelfQuery(env, args, actor) {
  const db = env.DB;
  const { section, season_id, from, to, before } = args;
  mcpFields(args, mcpSelfFields[section]);
  mcpDateFilter(args);
  const read = async (api, path, query) => {
    const url = new URL('https://internal.invalid' + path + '?' + new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined)));
    return mcpResponse(await api(new Request(url), url));
  };
  if (section === 'notifications') {
    const { items, next, unread } = await read((request, url) => notificationApi(request, env, url, 'GET', actor), '/api/notifications', { before });
    return { unread, items: items.map(item => ({ title: item.title, body: item.body, created_at: mcpLocalTime(item.created_at), read: Boolean(item.read_at), url: item.target_url })), next };
  }
  const memberId = requireMemberId(actor);
  if (section === 'mileage') {
    const season = currentAttendanceSeason(await attendanceSeasons(db), taipeiToday(timestamp()));
    const { results } = await sql(db, rowRouteOwnSql(), memberId, memberId, memberId, memberId).all();
    const own = rowRouteOwn(results, season);
    const period = rowRouteOwn(results, { start_date: from ?? '0000-01-01', end_date: to ?? '9999-12-31' });
    return { ...own, season: season?.name ?? null, period: { from: from ?? null, to: to ?? null, distance_m: period.season_m },
      note: '公尺；依本人已公布船次與出席計算，未完成出席先計入，同時段只算較長的一趟。未上傳或未連結船次的路線不計。' };
  }
  if (section === 'boats') {
    const { today, boats } = await read((request, url) => memberBoatApi(env, url, 'GET', actor), '/api/me/boats', { from, to });
    return { today, items: boats.map(({ id, roles, seats, weights, helm_weight, helm_preference, ...boat }) => ({ ...boat, my_position: roles, ...(seats ? { chart: mcpLineupChart({ ...boat, seats, weights, helmMine: roles.includes('helm') }, boat), seats: seats.map(({ side, row, mine, ...seat }) => ({ seat: side + row, ...seat, ...(mine ? { mine } : {}) })) } : {}) })) };
  }
  if (section === 'attendance') {
    const { today, period, provisional, days, stats, live, history } = await memberAttendanceStats(db, memberId, new URLSearchParams(Object.entries({ season: season_id, from, to }).filter(([, value]) => value)));
    return { today, period, provisional, days, stats, live, history: history.map(day => ({ date: day.practice_date, ...mcpPick(day, ['venue', 'season_name', 'cancelled', 'confirmed', 'status']) })) };
  }
  if (section === 'fees') {
    const items = await memberFees(db, memberId);
    return { owed: feeTotals(items), items: items.map(({ review, adjusted, ...item }) => item), note: 'paid 是已登記，不代表財務已核對入帳。繳款方式與收款帳號請到網站的繳費頁看。' };
  }
  if (section === 'races') return { items: await ownRaces(db, memberId), note: 'missing 是還缺哪些項目；內容請本人到網站的「我的賽事」填寫。' };
  const { reminders, incomplete } = await selfReminders(db, actor);
  return { incomplete, items: reminders.map(({ title, items, action }) => ({ title, details: items, url: action.url })) };
}

// 本人的練習意願與活動報名（my_manage）：呼叫隊員自己在網站用的介面，截止時間、費用與賽務資料的檢查都相同。
async function siteMcpSelfManage(env, args, actor) {
  const db = env.DB;
  const { action, dates, response, note, activity_id, registration } = args;
  mcpFields(args, { set_practice: ['dates', 'response', 'note'], set_activity: ['activity_id', 'registration', 'fee_option_id', 'fee_amount', 'lines'] }[action]);
  const memberId = requireMemberId(actor);
  if (action === 'set_practice') {
    mcpNeed(args, 'dates', 'response');
    const days = await mcpPracticeDays(db, dates);
    const wanted = response === 'none' ? null : response;
    const prior = new Map((await sql(db, 'SELECT practice_day_id,note,version FROM practice_intentions WHERE member_id=? AND practice_day_id IN (SELECT value FROM json_each(?))', memberId, JSON.stringify(days.map(day => day.id))).all()).results.map(row => [row.practice_day_id, row]));
    const url = new URL('https://internal.invalid/api/me/training/intentions');
    const { owed } = await mcpResponse(await trainingSelfApi(mcpRequest('PUT', { items: days.map(day => ({ day_id: day.id, response: wanted, note: wanted ? note ?? prior.get(day.id)?.note ?? '' : '', version: prior.get(day.id)?.version ?? 0 })) }), env, url, 'PUT', actor));
    return { dates: days.map(day => day.practice_date), response, owed };
  }
  mcpNeed(args, 'activity_id', 'registration');
  const prior = await sql(db, 'SELECT version FROM activity_registrations WHERE activity_id=? AND member_id=?', activity_id, memberId).first();
  const { activity, owed } = await mcpResponse(await activityApi(mcpRequest('PUT', { status: registration, version: prior?.version ?? 0, ...mcpPick(args, ['fee_option_id', 'fee_amount', 'lines']) }),
    env, '/api/me/activities/' + activity_id + '/registration', 'PUT', actor));
  return { title: activity.title, my_registration: activity.my_status, my_fee: activity.my_fee, ...(activity.my_order ? { my_order: activity.my_order } : {}), owed };
}
