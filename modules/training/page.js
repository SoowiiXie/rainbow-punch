// 練習意願頁的外框；內容由 client.js 登入後向 API 取得，HTML 不含個人資料。
function trainingPage(t) {
  return `<main id="main" class="section wrap member-page training-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p>${pageHead('practice', t('common.practice_availability'))}<p class="page-links"><a href="/calendar">${t('training.view_as_calendar')}</a><a href="/attendance">${t('common.my_attendance')}</a></p>
<div data-training-flash role="status" aria-live="polite"></div>
<div id="training-app">${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></main>`;
}

// 本人出席統計的外框；內容由可重用元件 stats-client.js 登入後取得。
function attendancePage(t) {
  return `<main id="main" class="section wrap member-page attendance-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p>${pageHead('attendance', t('common.my_attendance'))}<p class="page-links"><a href="/training">${t('common.practice_availability')}</a></p>
<div data-my-attendance>${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></main>`;
}
