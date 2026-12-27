// 隊員首頁的個人提醒：直接讀取各模組現有資料即時產生，不另存通知。
// 新增提醒：在負責模組寫一個 (db, memberId) => 提醒或 null 的函式，加進這個清單。
// 個資告知的更新依帳號判斷，另外接在最後（members/privacy-notice.js）。
// 格式 { key, title, items: [文字], action: { label, url } }；只放本人資料，items 不得含證號、電話等內容。
const reminderProviders = [trainingReminder, feeReminder, raceReminder];

async function selfReminders(db, account) {
  if (!account.member_id) return { member: null, reminders: [], incomplete: false };
  const { serial_no, nickname, name, active } = await currentMember(db, account);
  // 單一模組讀取失敗不影響其他提醒，但要告知使用者並不完整。
  const results = await Promise.allSettled([...reminderProviders.map(provider => provider(db, account.member_id)), privacyReminder(db, account.id)]);
  for (const { reason } of results) if (reason) console.error('Reminder failed', reason.name, reason.message);
  return { member: { serial_no, nickname: nickname || name, active: Boolean(active) },
    reminders: results.map(result => result.value).filter(Boolean), incomplete: results.some(result => result.status === 'rejected') };
}
