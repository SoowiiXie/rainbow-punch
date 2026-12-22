// 練習意願頁的外框；內容由 client.js 登入後向 API 取得，HTML 不含個人資料。
function trainingPage() {
  return `<main id="main" class="section wrap member-page training-page"><p><a href="/home">回隊員首頁</a></p><h1>練習意願</h1><p><a href="/calendar">用月曆查看</a>　<a href="/attendance">我的出席</a></p>
<div data-training-flash role="status" aria-live="polite"></div>
<div id="training-app">${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}

// 本人出席統計的外框；內容由可重用元件 stats-client.js 登入後取得。
function attendancePage() {
  return `<main id="main" class="section wrap member-page attendance-page"><p><a href="/home">回隊員首頁</a>　<a href="/training">練習意願</a></p><h1>我的出席</h1>
<div data-my-attendance>${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}
