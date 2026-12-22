// 個人行事曆頁的外框；內容由可重用的月曆元件 component.js 登入後向 API 取得。
function calendarPage() {
  return `<main id="main" class="section wrap member-page calendar-page"><p><a href="/home">回隊員首頁</a></p><h1>行事曆</h1>
<div data-calendar>${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}
