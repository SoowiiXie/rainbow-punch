const instagram = 'https://www.instagram.com/rainbowpunch.tw/';
const stickers = 'https://store.line.me/stickershop/product/30598133/zh-Hant';
const routes = [
  { url: '/river', nav: '河道監控', campaignNav: '智慧河道監控中心', title: '起步槳：河道即時影像', line: '比起默契，更喜歡你😍',
    description: '在出發前查看河道狀況', image: 'campaign-spokesperson-start-paddle.webp?v=2' },
  { url: '/dispatch', nav: '排船系統', campaignNav: '智慧交通局', title: '力量槳：排船系統', line: '比起肌肉，更喜歡你💪',
    description: '查看練習場次與排船', image: 'campaign-organizer-power-paddle.webp' },
  { url: '/fees', nav: '隊員繳費', campaignNav: '隊員繳費', title: '中長槳：隊員繳費', line: '比起坐正，更喜歡你👓',
    description: '隊費、活動及賽事費用登記', image: 'campaign-manager-middle-paddle.webp' },
  { url: '/home', nav: '隊員首頁', campaignNav: '隊員首頁', title: '伯洋槳：隊員首頁', line: '比起水滴，更喜歡你💧',
    description: '登入後查看提醒、公告與自己的資料', image: 'campaign-boyang-paddle.webp?v=2' },
  { url: '/central', nav: '隊務管理', campaignNav: '中央黨部', title: '槳晚安：隊務管理', line: '比起牛奶，更喜歡你🍼',
    description: '幹部登入後管理公告與隊務', image: 'jiang-wan-an.webp?v=2' },
];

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

