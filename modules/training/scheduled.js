// 練習意願的排程通知：到達預設開放時間、截止前提醒。由 modules/notifications/schedule.js 呼叫。
// auto_notify_from 為 NULL 代表幹部選擇不通知；有值時，只有在那之後才到期的事件才算，因此操作當下已立即通知過的不會再發一次。
async function trainingScheduledNotices(db, window) {
  const { now, after } = window;
  // 截止提醒以「同一賽季、同一截止日」合併，因此多取一天，把同日較晚截止的一起列入。
  const { results } = await sql(db, "SELECT d.*,s.status AS season_status,s.name AS season_name FROM practice_days d JOIN seasons s ON s.id=d.season_id WHERE s.status='active' AND d.status='scheduled' AND d.auto_notify_from IS NOT NULL AND d.closes_at>? " +
    'AND ((d.opens_at>? AND d.opens_at<=?) OR d.closes_at<=?) ORDER BY d.practice_date', now, after, now, hoursFrom(now, reminderLeadHours + 24)).all();
  const open = results.filter(day => trainingDayState(day, now) === 'open');
  const events = [];
  const opened = open.filter(day => day.opens_at && day.opens_at > day.auto_notify_from && scheduleDue(day.opens_at, window));
  for (const [key, days] of Map.groupBy(opened, day => day.season_id + ':' + day.opens_at)) {
    const closes = days.map(day => day.closes_at).sort()[0];
    events.push({ due: days[0].opens_at, summary: { name: days[0].season_name, practice_dates: days.map(day => day.practice_date) }, accounts: await activeMemberAccounts(db), type: 'practice.opening', title: '練習意願開放填寫',
      body: '「' + days[0].season_name + '」' + trainingDatesText(days) + '。最早於 ' + momentLabel(closes) + ' 截止。', url: '/training', key: 'practice.opening:' + key });
  }
  const reminded = open.filter(day => reminderApplies(day.closes_at, day.opens_at, day.auto_notify_from));
  for (const [key, days] of Map.groupBy(reminded, day => day.season_id + ':' + taipeiToday(day.closes_at))) {
    const due = days.map(day => reminderDue(day.closes_at)).filter(time => scheduleDue(time, window)).sort()[0];
    if (!due) continue;
    // 這些日期中還有任何一日未填寫或尚未確定的人。
    const accounts = await accountIds(sql(db, "SELECT a.id FROM accounts a JOIN dispatch_members m ON m.id=a.member_id WHERE a.active=1 AND m.active=1 AND EXISTS (SELECT 1 FROM json_each(?) e LEFT JOIN practice_intentions i ON i.practice_day_id=e.value AND i.member_id=m.id WHERE i.response IS NULL OR i.response='maybe')", JSON.stringify(days.map(day => day.id))));
    events.push({ due, summary: { name: days[0].season_name, practice_dates: days.map(day => day.practice_date) }, accounts, type: 'practice.closing', title: '練習意願即將截止', body: '「' + days[0].season_name + '」' + trainingDatesText(days) + '，' + momentLabel(days.map(day => day.closes_at).sort()[0]) + ' 截止。你還有日期未填寫或尚未確定。',
      url: '/training', key: 'practice.closing:' + key });
  }
  return events;
}
