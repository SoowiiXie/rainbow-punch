// 練習意願頁的外框；內容由 client.js 登入後向 API 取得，HTML 不含個人資料。
function trainingPage() {
  return `<main id="main" class="section wrap member-page training-page"><p><a href="/home">回隊員首頁</a></p><h1>練習意願</h1><p><a href="/calendar">用月曆查看</a></p>
<div data-training-flash role="status" aria-live="polite"></div>
<div id="training-app">${siteLoading('正在載入…')}</div>
<div id="training-attendance"></div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}
