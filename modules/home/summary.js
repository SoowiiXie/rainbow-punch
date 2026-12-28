// 隊員首頁摘要：一次取回個人摘要、提醒、活動與公告，避免首頁發出多個請求。
// 只讀取各模組既有的資料與判斷，不另外計算費用、意願或報名規則；船次、月曆與出席率由各自的元件載入。
const homeActivityLimit = 8;
const homeForecastDays = 15; // Open-Meteo 預報含今天共 16 天

// 下一次練習：已公布的本人船次（有確切時間）與填「參加」的練習日（時間待公布），取較早者。
// 當天的船都結束後，那一天就不再顯示。沒有時回傳還有幾日可以填意願。
async function nextPractice(db, memberId, now) {
  const today = taipeiToday(now);
  const clock = new Date(Date.parse(now) + 8 * 3600000).toISOString().slice(11, 16);
  const to = dateAdd(today, boatRangeLimit);
  const [publications, days, member] = await Promise.all([memberPublications(db, memberId, today, to), memberTrainingDays(db, memberId, today, to, now), sql(db, 'SELECT active FROM dispatch_members WHERE id=?', memberId).first()]);
  const boats = publications.filter(item => !item.cancelled);
  const boat = boats.find(({ practice }) => practice.date > today || practice.ends > clock);
  const assigned = new Set(boats.map(item => item.practice.date));
  const day = days.find(item => item.status === 'scheduled' && item.state !== 'season_closed' && item.response === 'yes' && !assigned.has(item.practice_date));
  if (boat && (!day || boat.practice.date <= day.practice_date)) {
    const { date, starts, ends, venue } = boat.practice;
    return { state: 'published', date, starts, ends, venue, boat: boat.boat.name, gather_at: boat.boat.gatherAt || null };
  }
  if (day) return { state: 'pending', date: day.practice_date, venue: day.venue };
  const unfilled = member?.active ? days.filter(item => item.state === 'open' && !item.response).length : 0;
  return unfilled ? { state: 'unfilled', count: unfilled } : { state: 'none' };
}

// 首頁活動：開放中而本人還沒回覆的在前，其餘在後，各自由近到遠；已取消的只有本人報名過才列。total 供「全部活動」顯示。
function homeActivities(activities) {
  const waiting = item => Number(item.state === 'open' && !item.my_status);
  const items = activities.filter(item => !item.ended && (item.state !== 'cancelled' || item.my_status === 'joined'))
    .sort((a, b) => waiting(b) - waiting(a) || (a.list_date ?? '9999').localeCompare(b.list_date ?? '9999'));
  return { items: items.slice(0, homeActivityLimit).map(({ description, translation, ...item }) => translation ? { ...item, translation: { title: translation.title, origin: translation.origin } } : item), total: items.length };
}

// live_place：「現場」連結要開的河道分頁，不限日期。forecast_place：天氣地點，預報本身由畫面向 Open-Meteo 取得；日期超出預報範圍時為 null。地點對不上時兩者都是 null。
async function nextPracticeWithPlace(env, memberId, now) {
  const next = await nextPractice(env.DB, memberId, now);
  if (!next.date) return next;
  const { place, forecast } = await riverPlaces(env, next.venue).catch(() => ({ place: null, forecast: null }));
  return { ...next, forecast_place: next.date <= dateAdd(taipeiToday(now), homeForecastDays) ? forecast : null, live_place: place };
}

// GET /api/me/home：登入即可使用；沒有連結隊員主檔的帳號沒有個人摘要，但首頁區塊與入口相同，由各元件顯示空狀態；行事曆仍列出公開的練習日。單一來源失敗時該欄為 null，其他照常。
async function homeSummary(env, account, language) {
  const db = env.DB;
  const memberId = account.member_id ?? null;
  const now = timestamp();
  const sources = { notices: homeNotices(db, account, language), activities: memberActivities(db, memberId, now).then(rows => withTranslations(db, 'activity', rows, language)), ...(memberId ? { fees: feeSummary(db, memberId), dues: memberDues(db, memberId), next_practice: nextPracticeWithPlace(env, memberId, now) } : {}) };
  const [personal, ...results] = await Promise.allSettled([selfReminders(db, account), ...Object.values(sources)]);
  if (personal.reason) throw personal.reason;
  const values = Object.fromEntries(Object.keys(sources).map((key, index) => [key, results[index].value ?? null]));
  for (const { reason } of results) if (reason) console.error('Home section failed', reason.name, reason.message);
  const { activities } = values;
  return { today: taipeiToday(now), account: { username: account.username, staff: isStaff(account) }, ...personal.value, fees: null, dues: null, next_practice: null, ...values,
    // 待確認賽事：開放報名中、本人還沒回覆。與「已報名但缺資料」不同，後者在提醒中。
    pending_races: memberId && activities ? activities.filter(item => item.kind === 'race' && item.state === 'open' && !item.my_status).length : null,
    activities: activities && homeActivities(activities) };
}

// 幹部首頁跑馬燈：內容自訂，一行一則，空白就不顯示。全體幹部都看得到、都能改，像共用備忘錄（阿水 2026/12/27 決定）。存在 site_settings，不需要資料表。
const staffMarqueeLimit = 500;
async function staffMarquee(request, db, method, account) {
  requireStaff(account);
  if (method === 'PUT') {
    const { text } = await bodyOf(request);
    const value = shortText(text, msg('home.marquee'), staffMarqueeLimit).split('\n').map(line => line.trim()).filter(Boolean).join('\n');
    await commitChange(db, sql(db, "INSERT INTO site_settings(key,value) SELECT 'staff.marquee',? WHERE " + actorGuard + ' ON CONFLICT(key) DO UPDATE SET value=excluded.value', value, ...actorBindings(account)), account, ['staff.marquee_updated'], 'staff.marquee');
  } else requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  const row = await sql(db, "SELECT value FROM site_settings WHERE key='staff.marquee'").first();
  return json({ items: row?.value ? row.value.split('\n') : [] });
}

// GET /api/admin/today：幹部首頁的「今天要處理」。只回傳件數與最早日期，各項只給有該功能權限的人，沒有權限的項目不出現；不含隊員姓名與金額。
async function staffToday(db, account) {
  const today = taipeiToday(timestamp());
  const checks = [
    // 與 attendanceState() 的 open 相同：練習已到、賽季不是草稿、還沒完成出席紀錄。
    ['attendance', 'training', "SELECT count(*) AS count,min(d.practice_date) AS date FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE d.status='scheduled' AND d.attendance_finalized_at IS NULL AND d.practice_date<=?", today],
    // 今天起、練習沒取消，而隊員還看不到的船。
    ['boats', 'dispatch', "SELECT count(*) AS count,min(q.date) AS date FROM dispatch_practices q JOIN dispatch_boats b ON b.practice_id=q.id LEFT JOIN dispatch_publications p ON p.id=b.snapshot_id AND p.visible=1 WHERE p.id IS NULL AND q.date>=? AND NOT EXISTS (SELECT 1 FROM practice_days d WHERE d.practice_date=q.date AND d.status='cancelled')", today],
    ['fees', 'finance', 'SELECT count(*) AS count,NULL AS date FROM fee_entries WHERE review_reason IS NOT NULL'],
  ].filter(([, code]) => can(account, code));
  const rows = checks.length ? await db.batch(checks.map(([, , query, ...bindings]) => sql(db, query, ...bindings))) : [];
  return { items: checks.map(([key], index) => ({ key, ...rows[index].results[0] })) };
}
