// 出席率統計：每次由 attendanceRecords() 即時計算，不另存結果，所以更正、補登、取消與恢復會立即反映。
// 暫定口徑（2026/12/23，正式政策未定）：只供訓練參考，不用於參賽資格。新隊員起算日與請假扣除尚未定案，這裡不做任何推定。
//   賽季出席率 = 本人實際出席日數 ÷ 期間內已完成確認且未取消的練習日數；臨時出席計入分子。
//   即時出席率 live（阿水，2026/12/24）：隊員看到的數字，見 memberLiveAttendance()。上下兩項只看已完成的日子，供後台統計。
//   應到出席率 = 應到且實際出席日數 ÷ 應到日數；臨時出席都不計，請假留在分母並另外列出。
const attendanceStatsLimits = { seasons: 12, days: 800 };

// 分母為零時 percent 為 null，畫面顯示「—」，不是 0%。
const attendanceRate = (count, days) => ({ count, days, percent: days ? Math.round(count / days * 1000) / 10 : null });

// records 為同一位隊員、且日期可計（countable）的紀錄；held 為可計的練習日數。每人每日最多一筆，同日多船不會重複。
function attendanceStats(records, held) {
  const count = test => records.filter(test).length;
  const present = count(row => row.status === 'present');
  const expected = count(row => row.expected);
  const extra = count(row => row.status === 'present' && !row.expected);
  return { present, extra, expected, no_show: count(row => row.status === 'no_show'), excused: count(row => row.status === 'excused'),
    season_rate: attendanceRate(present, held), expected_rate: attendanceRate(present - extra, expected) };
}

// 期間內各隊員的統計。days：held 可計日數、pending 已到但尚未確認、cancelled 已取消；未來的日期都不算。
async function attendanceStatistics(db, period) {
  const today = taipeiToday(timestamp());
  const { days, records } = await attendanceRecords(db, period);
  const countable = new Set(days.filter(day => day.countable).map(day => day.practice_day_id));
  const byMember = new Map();
  for (const record of records) if (countable.has(record.practice_day_id)) byMember.set(record.member_id, [...(byMember.get(record.member_id) ?? []), record]);
  const held = countable.size;
  return { days: { held, pending: days.filter(day => !day.finalized && !day.cancelled && day.practice_date <= today).length, cancelled: days.filter(day => day.cancelled && day.practice_date <= today).length },
    of: memberId => attendanceStats(byMember.get(memberId) ?? [], held), members: new Set(byMember.keys()) };
}

// 即時出席率：按「參加」就先算會到，練習前後同一套規則，不必等結案；教練標未到、請假才扣。只讀取，不把意願寫成出席紀錄。
//   已完成的日子：照正式紀錄。沒有紀錄或「不需出席」只算分母，與賽季出席率相同。
//   未完成的日子：先看教練的登記（未到、請假算分母；不需出席不計）；沒有登記時，填參加或在已公布船次上算有到，填不參加只算分母，其他不計。
// present 為已完成日子的出席日數，planned 為未完成而先算有到的日數；count＝兩者相加。
async function memberLiveAttendance(db, memberId, { seasonIds = null, from = null, to = null }) {
  const seasons = seasonIds && JSON.stringify(seasonIds);
  const range = [from, from, to, to];
  const [days, boats] = await db.batch([
    sql(db, "SELECT d.practice_date,d.attendance_finalized_at IS NOT NULL AS finalized,t.status,i.response FROM practice_days d JOIN seasons s ON s.id=d.season_id LEFT JOIN practice_attendance t ON t.practice_day_id=d.id AND t.member_id=? LEFT JOIN practice_intentions i ON i.practice_day_id=d.id AND i.member_id=? " +
      "WHERE d.status='scheduled' AND s.status<>'draft' AND (? IS NULL OR d.practice_date>=?) AND (? IS NULL OR d.practice_date<=?) AND (? IS NULL OR d.season_id IN (SELECT value FROM json_each(?)))", memberId, memberId, ...range, seasons, seasons),
    sql(db, `SELECT DISTINCT ${publicationDate} AS date FROM ${effectivePublication} WHERE EXISTS (SELECT 1 FROM practice_days d WHERE d.practice_date=${publicationDate} AND d.attendance_finalized_at IS NULL AND d.status='scheduled') AND ${publicationHasMember}`, memberId, memberId, memberId),
  ]);
  const assigned = new Set(boats.results.map(row => row.date));
  let present = 0, planned = 0, total = 0;
  for (const { practice_date: date, finalized, status, response } of days.results) {
    if (finalized) { total++; if (status === 'present') present++; continue; }
    if (status === 'not_expected') continue;
    const absent = ['no_show', 'excused'].includes(status);
    const coming = !absent && (status || response === 'yes' || assigned.has(date));
    if (coming) planned++;
    if (coming || absent || response === 'no') total++;
  }
  return { ...attendanceRate(present + planned, total), present, planned };
}

// 進行中的賽季：已啟用且今天在期間內；有重疊時取較晚開始的。沒有就回傳 undefined，由畫面請使用者自行選擇期間。
const currentAttendanceSeason = (seasons, today) => seasons.filter(season => season.status === 'active' && season.start_date <= today && today <= season.end_date).sort((a, b) => b.start_date.localeCompare(a.start_date))[0];
const attendanceSeasons = async db => (await sql(db, "SELECT id,name,start_date,end_date,status FROM seasons WHERE status<>'draft' ORDER BY start_date DESC,name").all()).results;

// ?season=（可重複）、?from=&to=；都沒帶時為進行中的賽季。賽季與日期同時指定時取交集。period 為 null 代表沒有可顯示的期間。
async function attendancePeriod(db, params) {
  const today = taipeiToday(timestamp());
  const seasons = await attendanceSeasons(db);
  const ids = [...new Set(params.getAll('season'))];
  const [from, to] = ['from', 'to'].map(key => params.get(key));
  if (!ids.length && !from && !to) {
    const current = currentAttendanceSeason(seasons, today);
    return { today, seasons, period: current ? { seasonIds: [current.id], from: null, to: null } : null, is_default: true };
  }
  requireValue(ids.length <= attendanceStatsLimits.seasons, 400, msg('training.can_combine_up_seasons_season_at', { seasons: attendanceStatsLimits.seasons }));
  requireValue(ids.every(id => seasons.some(season => season.id === id)), 404, msg('training.season_not_found_refresh'));
  if (from || to) {
    requiredDate(from, msg('common.start_date'));
    requiredDate(to, msg('common.end_date'));
    requireValue(from <= to, 400, msg('common.end_date_cant_before_start_date'));
    requireValue(to <= dateAdd(from, attendanceStatsLimits.days), 400, msg('common.date_range_too_long_shorten'));
  }
  return { today, seasons, period: { seasonIds: ids.length ? ids : null, from: from || null, to: to || null }, is_default: false };
}
const attendancePeriodView = ({ today, seasons, period, is_default }) => ({ today, seasons, period: period && { season_ids: period.seasonIds ?? [], from: period.from, to: period.to }, is_default, provisional: true });

// 某位隊員的統計與歷史紀錄；本人頁與幹部查看個人都用這個，不含備註。
async function memberAttendanceStats(db, memberId, params) {
  const selection = await attendancePeriod(db, params);
  const { period } = selection;
  if (!period || !memberId) return { ...attendancePeriodView(selection), linked: Boolean(memberId), days: null, stats: null, live: null, history: [] };
  const [statistics, live, history] = await Promise.all([attendanceStatistics(db, { ...period, memberId }), memberLiveAttendance(db, memberId, period), memberAttendance(db, memberId, period.from, period.to, period.seasonIds)]);
  return { ...attendancePeriodView(selection), linked: true, days: statistics.days, stats: statistics.of(memberId), live, history };
}

// 隊員首頁（7-7）使用：進行中賽季的本人摘要；沒有進行中的賽季時回傳 null。
async function memberSeasonAttendance(db, memberId) {
  const { seasons, period, days, stats, live } = await memberAttendanceStats(db, memberId, new URLSearchParams());
  return period && { season: seasons.find(season => season.id === period.season_ids[0]), days, ...stats, live, provisional: true };
}

// 只要目前賽季的即時出席率：填寫意願的回應使用，畫面可立即更新。沒有進行中的賽季回傳 null。
async function currentLiveAttendance(db, memberId) {
  const { period } = await attendancePeriod(db, new URLSearchParams());
  return period && memberLiveAttendance(db, memberId, period);
}

// GET /api/admin/training/stats：全隊統計；/stats/members/:id 為單一隊員與歷史。只限 training 與超管。
async function attendanceStatsApi(env, url, method, account, memberId) {
  requirePermission(account, 'training');
  requireValue(method === 'GET', 405, msg('common.action_isnt_available_here'));
  const db = env.DB;
  const fields = 'SELECT id AS member_id,serial_no,name,nickname,active FROM dispatch_members';
  const view = member => ({ ...dispatchMemberView(member, account), active: Boolean(member.active) });
  if (memberId) {
    const member = await sql(db, fields + ' WHERE id=?', memberId).first();
    requireValue(member, 404, msg('common.member_record_not_found'));
    return json({ member: view(member), ...await memberAttendanceStats(db, memberId, url.searchParams) });
  }
  const selection = await attendancePeriod(db, url.searchParams);
  if (!selection.period) return json({ ...attendancePeriodView(selection), days: null, members: [] });
  const statistics = await attendanceStatistics(db, selection.period);
  // 啟用中的隊員全部列出；停用隊員只在期間內有紀錄時列出。
  const { results } = await sql(db, fields + ' WHERE active=1 OR id IN (SELECT value FROM json_each(?)) ORDER BY serial_no', JSON.stringify([...statistics.members])).all();
  return json({ ...attendancePeriodView(selection), days: statistics.days, members: results.map(member => ({ ...view(member), ...statistics.of(member.member_id) })) });
}
