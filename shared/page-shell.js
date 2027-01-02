const instagram = 'https://www.instagram.com/rainbowpunch.tw/';
// 共用導覽。bar 為登入後留在頁首的主要入口，其餘收進個人選單；訪客看得到 guest 的入口。
// viewer 為最低身分：guest 所有人、member 登入後、staff 幹部。
// 只決定顯示哪些入口，不是權限控制；頁面與 API 一律自行驗權。
const routes = [
  { url: '/home', viewer: 'guest', bar: true, nav: msg('common.members'), guestNav: msg('common.log_in_sign_up') },
  { url: '/members', viewer: 'member', nav: msg('common.my_profile') },
  { url: '/calendar', viewer: 'member', nav: msg('common.calendar') },
  { url: '/training', viewer: 'member', nav: msg('common.practice_availability') },
  { url: '/attendance', viewer: 'member', nav: msg('common.my_attendance') },
  { url: '/activities', viewer: 'member', nav: msg('common.activity') },
  { url: '/fees', viewer: 'member', nav: msg('common.my_payments') },
  { url: '/race-entry', viewer: 'member', nav: msg('common.my_races') },
  { url: '/dispatch', viewer: 'member', nav: msg('common.my_boats') },
  { url: '/river', viewer: 'guest', nav: msg('common.river_cams') },
  { url: '/central', viewer: 'staff', bar: true, nav: msg('common.staff_console') },
];
const viewerLevels = ['guest', 'member', 'staff'];
const viewerOf = account => !account || account.must_change ? 'guest' : isStaff(account) ? 'staff' : 'member';
// 入口的顯示屬性：minimum 為最低身分；only 為 'guest' 時只給訪客看。登入狀態在頁面內改變時由 navigation.js 依同樣規則切換。
const viewerAttribute = (viewer, minimum, only = false) => ` data-viewer="${only ? 'only-' : ''}${minimum}"${(only ? viewer === minimum : viewerLevels.indexOf(viewer) >= viewerLevels.indexOf(minimum)) ? '' : ' hidden'}`;

// 加入主畫面後的名稱與圖示。刻意使用中性名稱，避免在手機上顯示隊伍身分；不要加入隊名或彩虹。圖示是隊徽的拳頭輪廓、單色（web/app/icon.svg），換圖時把 v 加一，已安裝的手機才會更新。
const appName = 'Punch';
const webManifest = {
  id: '/home', name: appName, short_name: appName, lang: 'zh-Hant', start_url: '/home', scope: '/', display: 'standalone',
  background_color: '#ffffff', theme_color: '#14304d',
  icons: [
    { src: '/app/icon-192.png?v=2', sizes: '192x192', type: 'image/png' },
    { src: '/app/icon-512.png?v=2', sizes: '512x512', type: 'image/png' },
    { src: '/app/icon-512.png?v=2', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}


// 標題旁的插圖（web/brand/page-*.svg），只是裝飾，所以 alt 留空。
const pageHead = (art, title, attrs = '') => `<div class="page-head"><img src="/brand/page-${art}.svg" alt="" width="72" height="72"><h1${attrs}>${title}</h1></div>`;
