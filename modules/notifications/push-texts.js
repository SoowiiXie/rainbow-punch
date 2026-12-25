// 手機推播的文字，由 /sw.js 依這台裝置的語言帶入 service-worker.js。只寫是哪一類，不得加入隊名、姓名、金額、活動名稱或船名（會出現在鎖定畫面）。
// 標題長度剛好填滿 Galaxy S23 Ultra 的一行（約 11 個中文字）。Android 會在同一行保留一小段網址（含隊名英文），
// 再長也擠不掉，只會切掉標題（2026/12/24 實測）；要完全不顯示須換成中性網域。
const pushTexts = t => ({
  lang: t.language.html, title: t('notifications.push_title'), any: t('notifications.push_any'),
  kinds: {
    practice: t('notifications.push_practice'), practice_closing: t('notifications.push_practice_closing'), practice_changed: t('notifications.push_practice_changed'),
    dispatch: t('notifications.push_dispatch'), activity: t('notifications.push_activity'), activity_closing: t('notifications.push_activity_closing'),
    race: t('notifications.push_race'), fee: t('notifications.push_fee'), notice: t('notifications.push_notice'), feedback: t('notifications.push_feedback'), test: t('notifications.push_test'),
  },
});
