// 個人行事曆頁的外框；內容由可重用的月曆元件 component.js 登入後向 API 取得。
function calendarPage(t) {
  return `<main id="main" class="section wrap member-page calendar-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p><h1>${t('common.calendar')}</h1>
<div data-calendar>${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></main>`;
}
