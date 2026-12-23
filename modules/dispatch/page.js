// 本人船次頁的外框；內容由可重用的元件 member-boats.js 登入後向 /api/me/boats 取得，頁面本身不含任何排船資料。
function dispatchPage(viewer) {
  return `<main id="main" class="dispatch-page">
<div class="dispatch-hero"><div class="wrap"><p class="kicker">彩虹重擊龍舟隊</p><h1>我的船次</h1>
<p>只顯示你所在、已公布的船。</p></div></div>
<div class="wrap dispatch-content"><p><a href="/central?dispatch=1"${viewerAttribute(viewer, 'staff')}>幹部排船管理</a></p>
<div data-my-boats>${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></div></main>`;
}
