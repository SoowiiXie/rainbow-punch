// 通知保留期限：到期的通知每天自動刪除一次，刪除後無法復原。全部通知保留 365 天（阿水 2026/12/26），測試通知 7 天。
// 要替某類通知訂期限，在這裡加一筆即可：days 為送出後保留的天數，where 為 notifications 的條件（固定文字，不可放使用者輸入）。
// 天數由該業務負責人決定；days 不可少於 1，避免刪掉仍在去重期間的通知而重複發送。
const notificationRetention = [
  { days: 7, where: "type='push.test'" },                    // 使用者按「傳送測試通知」
  { days: 7, where: "event_key GLOB 'schedule.test:*'" },    // 後台「自動通知」測試模式（type 與正式通知相同，以 key 區分）
  { days: 365, where: '1' },                                  // 其餘全部通知
];

// 意見信箱同樣保留 365 天（阿水 2026/12/26），以 feedback_date 判斷。
const feedbackRetentionDays = 365;

// 由既有的 Cron（每 15 分鐘）呼叫，只在台灣時間 04:00 那一次執行，避免整天重複掃描資料表。漏掉一天會在隔天補刪。
const retentionDue = now => now.slice(11, 13) === '20' && Number(now.slice(14, 16)) < scheduleEveryMinutes;

async function clearExpiredNotifications(env, now = timestamp()) {
  if (!retentionDue(now)) return;
  const results = await env.DB.batch([...notificationRetention.map(({ days, where }) =>
    sql(env.DB, 'DELETE FROM notifications WHERE (' + where + ') AND created_at<=?', hoursFrom(now, -days * 24))),
    sql(env.DB, 'DELETE FROM feedback WHERE feedback_date<=date(?,?)', now.slice(0, 10), '-' + feedbackRetentionDays + ' days')]);
  const count = results.reduce((total, { meta }) => total + meta.changes, 0);
  if (count) console.log('Expired notifications deleted', count);
}
