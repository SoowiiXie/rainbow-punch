// 登入後隊員頁面的外框；內容由 client.js 向 API 取得。
// 必須由前端取得：LINE 導回屬跨站導覽，該次請求不會帶 SameSite=Strict 的登入 Cookie。
const publicPreferenceLabels = { '': '未設定', L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
const formatSerial = serial => String(serial).padStart(3, '0');
const memberViews = { '/home': ['home', '隊員首頁'], '/members': ['me', '我的資料'], '/race-entry': ['races', '我的賽事'],
  '/register': ['register', '隊員註冊'], '/reset-password': ['reset', '設定新密碼'] };

function memberPage(path) {
  const [view, title] = memberViews[path];
  return `<main id="main" class="section wrap member-page">${['me', 'races'].includes(view) ? '<p><a href="/home">回隊員首頁</a></p>' : '<p class="kicker">彩虹重擊龍舟隊</p>'}<h1>${title}</h1>
<div data-member-flash role="status" aria-live="polite"></div>
<div id="member-app" data-view="${view}">${siteLoading('正在載入…')}</div>
<noscript>請啟用 JavaScript。</noscript></main>`;
}
