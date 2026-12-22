// 活動列表與詳情（?id=）的外框；內容由 client.js 登入後向 API 取得。
function activitiesPage() {
  return `<main id="main" class="section wrap member-page activities-page"><p><a href="/home">回隊員首頁</a></p><h1>活動</h1>
<div data-activity-flash role="status" aria-live="polite"></div>
<div id="activities-app">${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}
