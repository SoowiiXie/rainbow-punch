// 使用者本人的資料（my_query）：與隊員在網站「我的」各頁看到的相同，全體幹部都能查，一律以連線帳號連結的隊員為準，不能查別人。
// 賽事只說缺哪一項，不帶內容；收款帳號不提供，請到網站的繳費頁看。
const mcpSelfFields = { boats: ['from', 'to'], attendance: ['season_id', 'from', 'to'], fees: [], races: [], reminders: [], notifications: ['before'] };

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
  if (section === 'boats') {
    const { today, boats } = await read((request, url) => memberBoatApi(env, url, 'GET', actor), '/api/me/boats', { from, to });
    return { today, items: boats.map(({ id, roles, seats, weights, helm_weight, helm_preference, ...boat }) => ({ ...boat, my_position: roles, ...(seats ? { seats: seats.map(({ side, row, mine, ...seat }) => ({ seat: side + row, ...seat, ...(mine ? { mine } : {}) })) } : {}) })) };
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
