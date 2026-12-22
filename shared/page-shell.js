const instagram = 'https://www.instagram.com/rainbowpunch.tw/';
const stickers = 'https://store.line.me/stickershop/product/30598133/zh-Hant';
// 共用導覽與首頁功能卡片。bar 為登入後留在頁首的主要入口，其餘收進個人選單；訪客看得到 guest 的入口。
// viewer 為最低身分：guest 所有人、member 登入後、staff 幹部。
// 只決定顯示哪些入口，不是權限控制；頁面與 API 一律自行驗權。沒有 title 的只出現在導覽。
const routes = [
  { url: '/home', viewer: 'guest', bar: true, nav: '隊員專區', guestNav: '登入／註冊', title: '伯洋槳：隊員首頁', line: '比起水滴，更喜歡你💧',
    description: '登入後查看提醒、公告與自己的資料', image: 'campaign-boyang-paddle.webp?v=2' },
  { url: '/members', viewer: 'member', nav: '個人資料與帳號設定' },
  { url: '/calendar', viewer: 'member', nav: '行事曆' },
  { url: '/training', viewer: 'member', nav: '練習意願' },
  { url: '/attendance', viewer: 'member', nav: '我的出席' },
  { url: '/activities', viewer: 'member', nav: '活動' },
  { url: '/fees', viewer: 'member', nav: '我的繳費', title: '中長槳：隊員繳費', line: '比起坐正，更喜歡你👓',
    description: '隊費、活動及賽事費用登記', image: 'campaign-manager-middle-paddle.webp' },
  { url: '/race-entry', viewer: 'member', nav: '我的賽事' },
  { url: '/dispatch', viewer: 'member', nav: '我的船次', campaignNav: '智慧交通局', title: '力量槳：排船系統', line: '比起肌肉，更喜歡你💪',
    description: '查看自己已公布的船次與座位', image: 'campaign-organizer-power-paddle.webp' },
  { url: '/river', viewer: 'guest', nav: '河道監控', campaignNav: '智慧河道監控中心', title: '起步槳：河道即時影像', line: '比起默契，更喜歡你😍',
    description: '在出發前查看河道狀況', image: 'campaign-spokesperson-start-paddle.webp?v=2' },
  { url: '/central', viewer: 'staff', bar: true, nav: '幹部後台', campaignNav: '中央黨部', title: '槳晚安：隊務管理', line: '比起牛奶，更喜歡你🍼',
    description: '幹部登入後管理公告與隊務', image: 'jiang-wan-an.webp?v=2' },
];
const viewerLevels = ['guest', 'member', 'staff'];
const viewerOf = account => !account || account.must_change ? 'guest' : isStaff(account) ? 'staff' : 'member';
// 入口的顯示屬性：minimum 為最低身分；only 為 'guest' 時只給訪客看。登入狀態在頁面內改變時由 navigation.js 依同樣規則切換。
const viewerAttribute = (viewer, minimum, only = false) => ` data-viewer="${only ? 'only-' : ''}${minimum}"${(only ? viewer === minimum : viewerLevels.indexOf(viewer) >= viewerLevels.indexOf(minimum)) ? '' : ' hidden'}`;

// 加入主畫面後的名稱與圖示。刻意使用中性名稱，避免在手機上顯示隊伍身分；不要加入隊名、彩虹或吉祥物。
const webManifest = {
  id: '/home', name: '隊務', short_name: '隊務', lang: 'zh-Hant', start_url: '/home', scope: '/', display: 'standalone',
  background_color: '#ffffff', theme_color: '#475569',
  icons: [
    { src: '/app/icon-192.png', sizes: '192x192', type: 'image/png' },
    { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png' },
    { src: '/app/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

function themedUrl(path, theme, query = '') {
  const params = new URLSearchParams(query);
  if (theme === 'campaign') params.set('theme', 'campaign');
  const encoded = params.toString();
  return path + (encoded ? '?' + encoded : '');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

