// /members（本人資料）與 /register（首次註冊）的頁面外框；內容由 client.js 向 API 取得。
// 必須由前端取得：LINE 導回屬跨站導覽，該次請求不會帶 SameSite=Strict 的登入 Cookie。
const publicPreferenceLabels = { '': '未設定', L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
const formatSerial = serial => String(serial).padStart(3, '0');

function memberPage(view) {
  return `<main id="main" class="section wrap member-page"><p class="kicker">彩虹重擊龍舟隊</p><h1>${view === 'register' ? '隊員註冊' : '我的資料'}</h1>
<div data-member-flash role="status" aria-live="polite"></div>
<div id="member-app" data-view="${view}">${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}
