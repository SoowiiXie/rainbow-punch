// 活動列表與詳情（?id=）的外框；內容由 client.js 登入後向 API 取得。
function activitiesPage(t) {
  return `<main id="main" class="section wrap member-page activities-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p><h1>${t('common.activity')}</h1>
<div data-activity-flash role="status" aria-live="polite"></div>
<div id="activities-app">${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></main>`;
}
