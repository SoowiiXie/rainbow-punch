// 活動與賽事的排程通知：到達預設開放時間、報名截止前提醒。賽事與一般活動都只看 activities，連結的賽事表不會再發一次。
// auto_notify_from 的意義與練習日相同，見 modules/training/scheduled.js。
async function activityScheduledNotices(db, window) {
  const { now, after } = window;
  const { results } = await sql(db, 'SELECT ' + activityColumns + activityFrom + "WHERE a.status='published' AND a.auto_notify_from IS NOT NULL AND a.registration_closes_at>? AND ((a.registration_opens_at>? AND a.registration_opens_at<=?) OR a.registration_closes_at<=?)",
    now, after, now, hoursFrom(now, reminderLeadHours)).all();
  const events = [];
  for (const activity of results) {
    const { id, registration_opens_at: opens, registration_closes_at: closes, auto_notify_from: from } = activity;
    if (activityWindow(activity, null, now).state !== 'open') continue;
    const opening = opens && opens > from && scheduleDue(opens, window);
    const closing = reminderApplies(closes, opens, from) && scheduleDue(reminderDue(closes), window);
    if (!opening && !closing) continue;
    // 已報名或明確不參加的人都不通知。
    const accounts = await accountIds(sql(db, 'SELECT a.id FROM accounts a JOIN dispatch_members m ON m.id=a.member_id WHERE a.active=1 AND m.active=1 AND NOT EXISTS (SELECT 1 FROM activity_registrations g WHERE g.activity_id=? AND g.member_id=m.id)', id));
    const kind = activity.collect ? '採買' : activity.kind === 'race' ? '賽事' : '活動';
    const act = activity.collect ? '登記' : '報名';
    const common = { accounts, url: '/activities?id=' + id, summary: { name: activity.title, ...(activity.collect ? { purchase: true } : {}) } };
    if (opening) events.push({ ...common, due: opens, type: 'activity.opening', title: kind + '開放' + act, body: '「' + activity.title + '」' + activityWhen(activity) + '。' + momentLabel(closes) + ' ' + act + '截止。', key: 'activity.opening:' + id + ':' + opens });
    if (closing) events.push({ ...common, due: reminderDue(closes), type: 'activity.closing', title: kind + act + '即將截止', body: '「' + activity.title + '」' + activityWhen(activity) + '。' + momentLabel(closes) + ' ' + act + '截止，你還沒有' + (activity.collect ? '登記' : '回覆') + '。', key: 'activity.closing:' + id + ':' + taipeiToday(closes) });
  }
  return events;
}
