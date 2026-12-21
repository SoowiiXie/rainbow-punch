const instagram = 'https://www.instagram.com/rainbowpunch.tw/';
const stickers = 'https://store.line.me/stickershop/product/30598133/zh-Hant';
const routes = [
  { url: '/river', nav: '河道監控', campaignNav: '智慧河道監控中心', title: '起步槳：河道即時影像', line: '比起默契，更喜歡你😍',
    description: '在出發前查看河道狀況', image: 'campaign-spokesperson-start-paddle.webp?v=2' },
  { url: '/dispatch', nav: '排船系統', campaignNav: '智慧交通局', title: '力量槳：排船系統', line: '比起肌肉，更喜歡你💪',
    description: '查看練習場次與排船', image: 'campaign-organizer-power-paddle.webp' },
  { url: '/fees', nav: '隊員繳費', campaignNav: '隊員繳費', title: '中長槳：隊員繳費', line: '比起坐正，更喜歡你👓',
    description: '隊費、活動及賽事費用登記', image: 'campaign-manager-middle-paddle.webp' },
  { url: '/members', nav: '隊員清單', campaignNav: '隊員清單', title: '伯洋槳：隊員清單', line: '比起水滴，更喜歡你💧',
    description: '查詢及更新隊員資料', image: 'campaign-boyang-paddle.webp?v=2' },
  { url: '/central', nav: '隊務管理', campaignNav: '中央黨部', title: '槳晚安：隊務管理', line: '比起牛奶，更喜歡你🍼',
    description: '幹部登入後管理公告與隊務', image: 'jiang-wan-an.webp?v=2' },
];

function themedUrl(path, theme, query = '') {
  const params = new URLSearchParams(query);
  if (theme === 'campaign') params.set('theme', 'campaign');
  const encoded = params.toString();
  return path + (encoded ? '?' + encoded : '');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

async function publicNotices(db, theme = 'official') {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());
  const rows = await sql(db, "SELECT id,title,body,category,publish_date,link_url,link_label,pinned FROM notices WHERE visible=1 AND publish_date<=? AND audience IN ('shared',?) ORDER BY pinned DESC,publish_date DESC,created_at DESC", date, theme).all();
  return rows.results;
}


const navIcon = (paths) => `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
const navIcons = {
  home: navIcon(
    '<path d="M3.3 21.2c-1.1-1.7.1-6.1 2.2-10 1.9-3.5 4.4-6.8 7.2-8.4l5.7 1.5 3.5 6.7-4.1 2.9-2-.5-1.2 1.4-3.1-.3c-1.3 1.9-2.2 4.2-2.7 6.6l-4.2.8z"/>' +
    '<path d="M6.1 19.4c.6-3.7 2.1-6.9 4.4-9.4l1.9 2.2 2.1.2 2.7-2.7-2.4-4.6m-3.6 1.8 1.2-.9 1.5 2.1"/>',
  ),
  '/river': navIcon(
    '<path d="M3.8 11a4.3 4.3 0 0 1 5.9-5.9M7 1.7v1.1M2.4 4l.8.8M1.2 8.3h1.1m8.9-5.1-.7.8"/>' +
    '<path d="M7.5 15.9a3.1 3.1 0 1 1 .4-6.2 4.7 4.7 0 0 1 8.8.3 3 3 0 1 1 .6 5.9H7.5Zm2 3-1 2.2m5-2.2-1 2.2m5-2.2-1 2.2"/>',
  ),
  '/dispatch': navIcon(
    '<path d="m2 13 2.5 2c5 1.4 10.2 1.1 14.2-1.5l-1.9 3.6c-3.4 2.7-8.7 3.2-12.4 1.1L2 13Zm14.3 1.7 1.2-3.8c-.3-1.2.1-2.3 1.2-3l.3-2 1.4 1.4 2.1.6-.3 2.6-2.1.4-1.4 2.6"/>' +
    '<path d="m6 13.5 1.3-1.2m2.7 1.3 1.3-1.2m8.8-3.6h.1"/>',
  ),
  '/members': navIcon(
    '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.2.2 3.7 1.6 4.2 4"/>',
  ),
  '/fees': navIcon('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2m4 0h2m-8 4h2m4 0h2"/>'),
  '/central': navIcon(
    '<g transform="rotate(40 12 12)"><path d="M9.7 3.3h4.6M12 3.3v9"/>' +
    '<path d="M12 12.3c1.3 0 2.1 1 2.25 2.45l.45 4.25c.12 1.2-.85 1.7-2.7 1.7s-2.82-.5-2.7-1.7l.45-4.25c.15-1.45.95-2.45 2.25-2.45Z"/></g>',
  ),
  instagram: navIcon('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>'),
};

const teamMark = '<img class="brand-mark" src="/campaign/rainbow-punch-logo.png" width="171" height="168" alt="">';
const loadingBoatSrc = '/campaign/loading-dragon-boat.svg?v=2';

function siteLoading(message, navigation = false) {
  return `<div class="site-loading${navigation ? ' site-loading-navigation' : ''}" role="status"${navigation ? ' id="site-navigation-loading" hidden' : ''}>
<img src="${loadingBoatSrc}" width="144" height="72" alt=""><span>${message}</span></div>`;
}

function navItem(href, label, icon, current) {
  const graphic = current
    ? `<span class="nav-current-mark">${icon}<img class="nav-active-icon" src="${loadingBoatSrc}" alt=""></span>`
    : icon;
  return `<a href="${href}"${current ? ' aria-current="page"' : ''}>${graphic}${label}</a>`;
}

function shell(title, body, path, theme, script = '') {
  const campaign = theme === 'campaign';
  const homeHref = campaign ? '/campaign' : '/official';
  const campaignShare = campaign && path !== '/';
  const shareTitle = path === '/' ? '彩虹重擊 Rainbow Punch' : title;
  const description = campaignShare ? '槳晚安競選總部，彩虹重擊的個人趣味創作。' :
    '彩虹重擊 Rainbow Punch 龍舟隊。一起划槳，一起前進。查看最新公告、活動與隊務服務。';
  const ogImage = campaignShare ? '/campaign/rainbow-encore-logo.png' : '/team-logo.png';
  const shareTheme = campaignShare && path !== '/campaign' ? 'campaign' : 'official';
  const shareUrl = publicSiteOrigin + themedUrl(path, shareTheme);
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${description}">
<meta property="og:type" content="website"><meta property="og:title" content="${shareTitle}">
<meta property="og:description" content="${description}"><meta property="og:url" content="${shareUrl}">
<meta property="og:image" content="${publicSiteOrigin}${ogImage}">
<meta name="theme-color" content="${path === '/central' ? '#171743' : campaign ? '#0879C9' : '#102C49'}"><link rel="icon" type="image/png" href="/campaign/rainbow-punch-logo.png"><title>${shareTitle}</title><link rel="stylesheet" href="/site.css">
<script src="/navigation.js" defer></script>${script}</head><body data-theme="${theme}"${path === '/central' ? ' class="central-page"' : ''}><a class="skip" href="#main">跳至主要內容</a>
<header class="top"><div class="wrap top-inner">
<a class="brand" href="${homeHref}" aria-label="彩虹重擊首頁">${teamMark}<span>彩虹重擊 <small>RAINBOW PUNCH</small></span></a>
<nav aria-label="網站導覽">${navItem(homeHref, campaign ? '競選總部' : '首頁', navIcons.home, path === '/' || path === homeHref)}
${routes.map(({ url, nav, campaignNav }) => navItem(themedUrl(url,theme), campaign ? campaignNav : nav, navIcons[url], path === url)).join('')}
<a href="${instagram}" target="_blank" rel="noopener noreferrer">${navIcons.instagram}Instagram</a></nav></div></header>
${body}${siteLoading('正在切換頁面…', true)}<footer><div class="wrap footer-inner">
<div class="footer-identity">
<div class="brand">${teamMark}<span>© 2026 彩虹重擊 Rainbow Punch</span></div>
<div class="footer-links">
<a href="${instagram}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>Instagram</a>
<a href="https://line.me/R/ti/p/@838rusyp" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>歐噴槳</a>
<a href="https://github.com/SoowiiXie/rainbow-punch" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1.01 1.74 2.64 1.24 3.27.94.1-.73.39-1.23.71-1.51-2.5-.29-5.12-1.25-5.12-5.56 0-1.23.44-2.23 1.16-3.02-.12-.29-.5-1.43.11-2.98 0 0 .95-.3 3.09 1.15a10.7 10.7 0 0 1 5.62 0c2.14-1.45 3.08-1.15 3.08-1.15.62 1.55.23 2.69.12 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.03.76 2.08v3.11c0 .3.2.65.78.54A11.25 11.25 0 0 0 12 .75Z"/></svg>GitHub</a>
</div>
<div class="footer-links footer-credits" aria-label="開發協作">
<span class="footer-made-with"><svg viewBox="2.4 2.6 20.4 17.6" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="答答狗哥哥"><title>答答狗哥哥</title><path d="M7.5 4.5h8.6c1.6 0 2.7 1.2 2.7 3v3.4"/><path d="M6.2 15.2c.8 1.4 2 2.5 3.6 3.2 2.8 1.4 7 1.6 10 .5l1.8-.7c.5-.2.7-.7.5-1.2l-.4-1c1-.4 1.6-1.3 1.5-2.4-.1-1.6-1.2-2.9-2.9-3.3"/><path d="M16.2 11.1c1.4 0 2.8.3 4.1.7"/><path d="M16.4 16.2h5.4"/><path d="M7.8 4.8C5.2 6.2 3.4 9.2 3.2 12.2c-.2 2.7 1.2 4.6 3.4 4.8 1.8.2 3-1.1 3.4-3.1.5-3-.4-6.8-2.2-9.1Z"/><path d="M3.2 12c2.2.6 4.6.6 6.8-.2-.2 2.6-1.4 4.8-3.4 5.2-2 .4-3.6-1.5-3.6-4Z" fill="currentColor" stroke="none"/><circle cx="12.6" cy="8.8" r="1" fill="currentColor" stroke="none"/><ellipse cx="20.6" cy="11.7" rx="1.45" ry="1.2" transform="rotate(20 20.6 11.7)" fill="currentColor" stroke="none"/><path d="M14.8 4.2c.8-.8 2-1.1 3-.8-.7.3-1.1.8-1.3 1.4"/></svg>
<span>Made with</span></span>
<a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>ChatGPT</a>
<a href="https://www.cloudflare.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727"/></svg>Cloudflare</a>
<a href="https://muse.ai/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 100 100" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M24.6257 16.1214C28.2365 16.1214 30.8187 18.9408 30.8187 23.3643C30.8185 27.7868 30.1055 31.7765 28.9225 40.2466C28.0743 46.1813 26.62 55.2418 26.0132 59.0088C27.1782 56.7815 29.9074 51.5757 30.3914 50.5982C36.1081 39.061 42.0657 28.7544 43.7826 26.0254C46.0594 22.382 48.062 20.9229 51.1597 20.9229C52.7685 20.923 54.6826 21.7357 55.6315 22.819C56.9178 24.2895 57.1859 26.6602 57.1411 29.244C57.0738 33.2073 56.5599 39.5264 55.8553 46.5698C55.5416 49.7057 54.9365 56.1066 54.5288 60.4004C58.1883 53.8532 64.9609 41.8109 67.6921 37.6058C70.0727 33.9402 72.466 31.5797 75.6836 31.5796C78.4595 31.5796 81.8809 33.5416 81.6772 38.7573C81.3774 46.4556 80.2673 63.2232 79.7607 70.7479C83.1662 65.7913 87.6377 58.4543 89.3148 55.6966C91.0104 52.908 92.75 50.6542 95.3898 50.5778C98.0987 50.4995 99.913 52.341 99.9959 55.1839C100.078 58.0277 98.3835 61.2256 96.1344 64.856C93.6937 68.7957 90.9621 73.0123 87.6383 76.9491C84.3148 80.8856 81.2604 83.8782 76.5991 83.8786C72.4243 83.8786 69.4869 81.1043 69.283 76.0254C69.1768 73.364 69.6804 67.6405 70.0602 63.1673C70.5 57.9875 71.0315 52.9861 71.403 49.6786C67.7337 56.3979 60.0101 70.4676 56.5348 75.9603C53.1343 81.3339 51.4774 83.2269 47.8882 83.2275C44.2977 83.2275 42.7226 80.6416 42.6717 76.7497C42.6142 72.5285 45.7852 47.1821 46.8587 38.737C45.1183 42.4616 40.839 51.6056 38.1551 57.0435C35.5587 62.3055 31.204 71.3978 28.0436 76.6357C25.7668 80.4094 23.2092 83.2273 19.4173 83.2275C15.6252 83.2275 13.4847 80.6784 13.4847 76.5788C13.4847 72.4794 14.6716 65.6492 15.9465 57.1777C16.5839 53.0781 17.3108 48.6133 18.1315 43.8761C18.7324 40.448 19.7764 34.4169 20.4183 30.7129C17.502 35.2539 12.2536 43.4278 10.6567 45.8903C8.88113 48.6291 7.28747 50.626 4.64681 50.6266C1.7329 50.6266 0.000532901 48.3522 0 45.7113C0 43.0703 1.34323 41.0344 3.52376 37.4512C6.32403 32.8465 11.3578 26.57 14.1154 23.2747C17.3656 19.3912 20.6139 16.1219 24.6257 16.1214Z"/></svg>Muse</a>
<a href="https://claude.ai/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>Claude</a>
<a href="https://github.com/features/copilot" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 4.5h8a4.5 4.5 0 0 1 4.5 4.5v4.3a7 7 0 0 1-7 7h-3a7 7 0 0 1-7-7V9A4.5 4.5 0 0 1 8 4.5Z"/><path d="M8.2 4.7c.1-1.2 1-2 2-2 .8 0 1.4.4 1.8 1.1.4-.7 1-1.1 1.8-1.1 1 0 1.9.8 2 2M4.5 9.5H3a1 1 0 0 0-1 1v2a1 1 0 0 0 1 1h1.5m15-4H21a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1h-1.5"/><circle cx="9" cy="11.5" r="1.2"/><circle cx="15" cy="11.5" r="1.2"/><path d="M9.5 16h5"/></svg>Copilot</a>
<a href="https://www.google.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M20.5 12.2c0-.8-.1-1.6-.2-2.2H12v4.1h4.8a4.1 4.1 0 0 1-1.8 2.7v2.3h2.9c1.7-1.6 2.6-3.9 2.6-6.9Z"/><path d="M12 21c2.4 0 4.5-.8 6-2.2l-2.9-2.3c-.8.5-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H3.9v2.3A9 9 0 0 0 12 21Z"/><path d="M6.9 13.6a5.4 5.4 0 0 1 0-3.2V8.1H3.9a9 9 0 0 0 0 7.8l3-2.3Z"/><path d="M12 6.6c1.3 0 2.5.5 3.4 1.4l2.6-2.6A9 9 0 0 0 3.9 8.1l3 2.3C7.6 8.2 9.6 6.6 12 6.6Z"/></svg>Google</a>
<a href="https://antigravity.google/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z"/></svg>Antigravity</a>
<a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 1C12 7.075 16.925 12 23 12C16.925 12 12 16.925 12 23C12 16.925 7.075 12 1 12C7.075 12 12 7.075 12 1Z"/></svg>Gemini</a>
<a href="https://developers.line.biz/en/services/messaging-api/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>LINE</a>
</div></div>
${campaign ? '<p>本頁為個人創作的非官方趣味頁面，與彩虹重擊龍舟隊的正式立場及真實政治選舉無關。</p>' : ''}
</div></footer></body></html>`;
}

function campaignHome(notices) {
  const achievements = [
    ['輝達', 'nvidia-policy.webp', '積極爭取輝達進駐彩虹重擊，全面提升龍舟運算效能。至於進駐哪一艘船，將由智慧交通局進一步安排。'],
    ['牛奶', 'milk-policy.webp', '推動「槳槳喝鮮奶」，讓每一位隊員划得更遠、肌肉更強。全脂或低脂，由隊員自主決定。'],
    ['大巨蛋', 'dome-policy.webp', '大巨蛋能辦演唱會，龍舟也要有大場面。雨天練習備案已正式列入議程，場地仍在評估，熱身已經開始。'],
  ];
  const team = [
    {
      name: '起步槳', job: '競選發言人', image: 'campaign-spokesperson-start-paddle.webp?v=2', width: 800, height: 1200,
      copy: '負責對外發言、精神喊話及全隊起步氣勢。無論記者提出什麼問題，都會積極向大家說明彩虹重擊的三大政績。',
    },
    {
      name: '中長槳', job: '競選總幹事', image: 'campaign-manager-middle-paddle.webp', width: 800, height: 1200,
      copy: '負責統籌競選行程、隊務規劃及全船節奏。起步可以很快，但一場選戰，還是要靠穩定的中長槳。',
    },
    {
      name: '力量槳', job: '競選組織部主任', image: 'campaign-organizer-power-paddle.webp', width: 523, height: 817,
      copy: '負責組織動員、體能訓練及隊伍戰力。堅持每一分支持都要化為實際的推進力。',
    },
  ];
  return `<main id="main">
<section class="hero" aria-labelledby="campaign-title"><div class="wrap hero-grid">
<div class="hero-copy">
<p class="candidate-label"><span>5</span>號練習生</p>
<h1 id="campaign-title"><span class="hero-intro">我的隊長，</span><span class="hero-name">槳晚安。</span></h1>
<p class="candidate-aside">（唯一姓槳的候選人）</p>
<picture class="campaign-logo">
<source srcset="/campaign/rainbow-encore-logo.svg" type="image/svg+xml">
<img src="/campaign/rainbow-encore-logo.png" width="1840" height="780" alt="彩虹安可 Rainbow Encore">
</picture>
</div>
<div class="hero-portrait"><img src="/campaign/jiang-wan-an.webp?v=2" width="800" height="1200" alt="槳晚安，胸前佩戴彩虹拳隊徽" fetchpriority="high"></div>
<div class="actions hero-actions"><a class="button primary" href="#notices">看最新公告</a><a class="button outline" href="#team-links">隊務入口</a></div>
</div></section>
${noticeSection(notices)}
${serviceSection('campaign')}
<section class="achievements section"><div class="wrap">
<div class="about"><div><p class="kicker">候選人介紹</p><h2>全隊上船，<br>一起喊安可。</h2></div>
<p>槳晚安是一支銀白色頭髮的擬人化龍舟槳，也是彩虹重擊的 5 號練習生。舞台在河道上，出道條件是大家划在同一拍。</p></div>
<h2>三大政績</h2><p>關於彩虹重擊的未來，我們始終有三個答案。</p>
<div class="three-grid">${achievements.map(([name, image, copy]) => `<article class="achievement">
<img src="/campaign/${image}" width="640" height="640" alt="" loading="lazy">
<div class="achievement-copy"><h3>${name}</h3><p>${copy}</p></div></article>`).join('')}</div>
<p class="campaign-note">競選政績為虛構迷因，與實際合作、福利或場地使用承諾無關。</p></div></section>

<section class="future-policy section" aria-labelledby="airport-title"><div class="wrap">
<p class="kicker">重大未來政見</p><h2 id="airport-title">松山機場遷建，改蓋龍舟基地。</h2>
<p class="policy-slogan">讓飛機起飛，讓龍舟起航！</p>
<img class="campaign-wide-image" src="/campaign/airport-dragon-boat-base.webp" width="1440" height="810" alt="松山機場改建龍舟基地的競選海報" loading="lazy">
<p class="policy-copy">全面釋放松山機場的龍舟運動潛力，規劃將跑道轉型為國際級競速水道、航廈轉型為龍舟船庫，打造集訓練、賽事與隊員交流於一體的國際龍舟基地。</p>
<p><strong>讓世界看見台北，讓台北看見彩虹重擊。</strong></p>
<p class="campaign-note">此為虛構政見，與實際都市建設計畫無關。</p>
</div></section>

<section class="wrap section" aria-labelledby="crew-title"><h2 id="crew-title">競選團隊</h2>
<div class="crew-grid">${team.map(({ name, job, image, width, height, copy }) => `<article class="crew">
<div class="crew-art"><img src="/campaign/${image}" width="${width}" height="${height}" alt="" loading="lazy"></div>
<div class="crew-copy"><p class="crew-job">${job}</p><h3>${name}</h3><p>${copy}</p></div></article>`).join('')}</div>
${teamPhoto('槳晚安、起步槳、中長槳與力量槳的競選團隊合照')}</section>

<section class="recruit section"><div class="wrap">
<p class="kicker">彩虹重擊龍舟隊</p><h2>練習生招募暨入黨申請</h2>
<p>不論你是第一次拿槳，還是已經在河道上征戰多年，都歡迎加入彩虹重擊。</p>
<p>一起訓練、一起比賽、一起喊安可。</p>
</div></section>
</main>`;
}

function noticeSection(notices) {
  return `<section id="notices" class="notices section"><div class="wrap"><h2>最新公告</h2>
${notices.length ? `<div class="notice-list">${notices.map(n => `<article><div class="notice-meta"><span>${escapeHtml(n.category)}</span><time datetime="${escapeHtml(n.publish_date)}">${escapeHtml(n.publish_date)}</time>${n.pinned ? '<span>置頂</span>' : ''}</div><h3>${escapeHtml(n.title)}</h3><p class="notice-body">${escapeHtml(n.body)}</p>${n.link_url ? `<a class="button dark" href="${escapeHtml(n.link_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.link_label)}</a>` : ''}</article>`).join('')}</div>` : `<p class="empty">目前沒有已發布的公告。</p>`}
</div></section>`;
}

function serviceSection(theme) {
  return `<section id="team-links" class="wrap section"><div class="section-head portal-heading">
<h2>隊務服務</h2><a href="${stickers}" target="_blank" rel="noopener noreferrer">LINE 貼圖「龍舟三槳」</a></div>
<div class="portal-list">
${routes.map(({ url, title, line, description, image }) => `<a class="portal-card" href="${themedUrl(url,theme)}">
<span class="portal-art-frame"><img class="portal-art" src="/campaign/${image}" alt="" loading="lazy"></span>
<div><h3>${title}</h3><p class="portal-line">（${line}）</p><p>${description}</p></div></a>`).join('')}
<article class="portal-card"><span class="portal-art-frame"><img class="portal-art" src="/campaign/campaign-open-paddle.webp?v=2" alt="" loading="lazy"></span>
<div><h3>歐噴槳：LINE Bot</h3><p class="portal-line">（比起彩虹，我更喜歡你🌈）</p><p>LINE 隊務小幫手（籌備中）</p></div></article></div></section>`;
}

function teamPhoto(alt) {
  return `<figure class="campaign-team"><a href="${stickers}" target="_blank" rel="noopener noreferrer" aria-label="前往龍舟三槳 LINE 貼圖商店（另開新分頁）"><img class="campaign-wide-image" src="/campaign/campaign-team.webp" width="1440" height="960" alt="${alt}" loading="lazy"></a></figure>`;
}

function officialHome(notices) {
  return `<main id="main" class="official-home">
<section class="official-hero"><div class="wrap official-hero-inner">
<div><p class="kicker">龍舟隊</p><h1>彩虹重擊 <span lang="en">Rainbow Punch</span></h1><p class="official-motto">一起划槳，一起前進。</p>
<div class="actions"><a class="button" href="#team-links">隊務服務</a></div></div>
<img src="/campaign/rainbow-punch-logo.png" width="171" height="168" alt="" fetchpriority="high">
</div></section>
${noticeSection(notices)}
${serviceSection('official')}</main>`;
}

function central(theme) {
  return `<main id="main" class="section wrap admin-page"><p class="kicker">幹部管理後台</p><h1>${theme === 'campaign' ? '中央黨部' : '隊務管理'}</h1>
<div id="flash" role="status" aria-live="polite"></div><div id="app">${siteLoading('正在載入管理介面…')}</div>
<noscript>請啟用 JavaScript 使用管理後台。</noscript></main>`;
}

async function page(url, env, request) {
  const db = env.DB;
  const path = url.pathname;
  const assetName = path === '/team-logo.png' ? 'rainbow-punch-logo.png' :
    path.startsWith('/campaign/') ? path.slice('/campaign/'.length) : '';
  if (Object.hasOwn(campaignAssets, assetName)) {
    const { type, base64 } = campaignAssets[assetName];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < bytes.length; index++) bytes[index] = binary.charCodeAt(index);
    return new Response(bytes, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  const assets = { '/site.css': styles, '/admin.js': adminScript, '/dispatch.js': dispatchScript, '/dispatch-table.js': tableScript,
    '/river.js': riverScript, '/navigation.js': navigationScript, '/race-entry.js': raceEntryScript, '/fees.js': feeScript };
  if (Object.hasOwn(assets, path)) {
    const css = path === '/site.css';
    return new Response(assets[path], { headers: { ...privateHeaders, 'Content-Type': css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } });
  }
  const [settings, cameras] = path === '/river' && url.searchParams.get('view') === 'full'
    ? await Promise.all([readThemes(db), cameraList(env, true)])
    : [await readThemes(db), null];
  if (path === '/campaign' && !settings.campaign_enabled) {
    return new Response(null, { status:302, headers:{ ...privateHeaders, Location:'/official' } });
  }
  const theme = settings.campaign_enabled && (path === '/campaign' ||
    (path === '/' ? settings.default_home_theme === 'campaign' : path !== '/official' && url.searchParams.get('theme') === 'campaign'))
    ? 'campaign' : 'official';
  const campaign = theme === 'campaign';
  let content;
  let title;
  let script;
  let status = 200;
  let csp = "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'";
  if (['/', '/official', '/campaign'].includes(path)) {
    const notices = await publicNotices(db, theme);
    content = campaign ? campaignHome(notices) : officialHome(notices);
    title = campaign ? '槳晚安競選總部｜彩虹重擊 Rainbow Punch' : '彩虹重擊 Rainbow Punch';
  } else if (path === '/central') {
    content = central(theme);
    title = campaign ? '中央黨部' : '隊務管理';
    script = '<script src="/dispatch-table.js" defer></script><script src="/dispatch.js" defer></script><script src="/admin.js" defer></script>';
  } else if (path === '/river') {
    content = riverPage(cameras, url.origin, theme);
    title = campaign ? '智慧河道監控中心' : '河道監控';
    script = '<script src="/river.js" defer></script>';
    csp += "; img-src 'self' https:; connect-src 'self' https://api.open-meteo.com; frame-src https://www.youtube.com https://www.youtube-nocookie.com";
  } else if (path === '/members') {
    const result = await membersPage(request, env, url, theme);
    if (result instanceof Response) return result;
    content = result.content;
    status = result.status;
    title = '隊員清單';
  } else if (path === '/fees') {
    csp += "; img-src 'self' blob:";
    title = '隊員繳費';
    content = `<main id="main" class="section wrap fee-page"><div class="section-head"><h1 id="fee-title">隊員繳費</h1></div>
<section class="admin-card fee-card"><div class="admin-form">
<label>搜尋隊員<input id="fee-query" type="search" placeholder="輸入綽號或流水號（例如 001）" autocomplete="off"></label>
<label>選擇隊員<select id="fee-member" disabled><option value="">載入隊員中…</option></select></label>
<p id="fee-status" role="status" aria-live="polite"></p>
<div id="fee-items" hidden><div class="admin-form">
<label>應繳項目<select id="fee-item"><option value="">請選擇</option></select></label>
<div id="fee-details" hidden><div class="admin-form">
<div class="fee-amount"><span>應繳金額</span><strong id="fee-amount"></strong></div>
<p id="fee-kind-note" hidden>自願報名：完成繳費即完成報名。</p>
<p id="fee-already-paid" role="status" hidden>✓ 已登記繳費。</p>
<button id="fee-replace" class="subtle" type="button" hidden>更新繳費資料</button>
<div id="fee-unpaid"><div class="admin-form">
<label>繳款方式<select id="fee-method"><option value="">請選擇</option></select></label>
<div id="fee-instructions" hidden><h3>收款資訊</h3><p id="fee-instructions-text"></p></div>
<label id="fee-other" hidden>其他方式說明<input id="fee-other-note" name="note" maxlength="200" placeholder="請說明繳款方式"></label>
<form id="fee-payment-form" class="admin-form" enctype="multipart/form-data" hidden>
<label>實際繳款金額（元）<input id="fee-paid-amount" name="paid_amount" type="number" min="0" step="1" required></label>
<p id="fee-amount-difference" role="status" hidden></p>
<label id="fee-bank-last5-field" hidden>轉帳帳號末五碼<input id="fee-bank-last5" name="bank_last5" type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" placeholder="例如 00123" disabled></label>
<label>繳款證明<input type="file" id="fee-file" name="file" accept="image/jpeg,image/png,application/pdf" required></label>
<small>JPG、PNG、PDF，5MB 以內。證明僅供授權幹部查看。</small>
<figure id="fee-file-preview" class="fee-file-preview" hidden><figcaption><strong id="fee-preview-label"></strong><span id="fee-preview-name"></span></figcaption><img id="fee-preview-image" alt="本次選擇的繳款證明" hidden></figure>
<button id="fee-submit" type="submit">登記已繳費</button>
<p id="fee-submit-status" role="status" aria-live="polite"></p>
</form></div></div>
</div></div></div></div>
<p class="fee-preview-note" id="fee-closed">目前僅開放查詢預覽，尚未開放繳費登記及上傳證明。請勿依此頁進行正式繳款。</p>
</div></section></main>`;
    script = '<script src="/fees.js" defer></script>';
  } else if (path === '/dispatch') {
    content = dispatchPage(await publicDispatch(db, url), url.searchParams.get('date'), theme);
    title = campaign ? '智慧交通局｜龍舟排船系統' : '排船系統';
  } else {
    status = 404;
    title = '找不到頁面';
    content = '<main id="main" class="section wrap placeholder-page"><h1>找不到頁面</h1><a class="button dark" href="/official">回首頁</a></main>';
  }
  return new Response(shell(title.includes('彩虹重擊') ? title : title + '｜彩虹重擊 Rainbow Punch', content, path, theme, script), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': csp,
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  } });
}

function dispatchPage({ boats, namesPublic }, date, theme) {
  const practices = new Map();
  for (const boat of boats) {
    const key = [boat.date, boat.venue, boat.starts, boat.ends].join('|');
    if (!practices.has(key)) practices.set(key, []);
    practices.get(key).push(boat);
  }
  const sections = [...practices.values()].map(group => {
    const practice = group[0];
    return `<section class="practice-card"><header><time datetime="${practice.date}">${practice.date}（星期${"日一二三四五六"[new Date(practice.date).getUTCDay()]}）</time>
      <h2>${dispatchText(practice.venue)}</h2><p>${practice.starts}–${practice.ends} · ${group.length} 艘船</p></header>
      ${group.map(boat => `<details class="public-boat"><summary>
      <strong>${dispatchText(boat.name)}</strong><span>${[boat.kind, boat.training, boat.rows + ' 排'].filter(Boolean).map(dispatchText).join(' · ')}</span></summary>
      ${namesPublic ? `<dl class="public-boat-staff">
      <div><dt>教練</dt><dd>${dispatchText(boat.coach || '—')}</dd></div>
      <div><dt>熱身</dt><dd>${dispatchText(boat.warmup || '—')}</dd></div>
      </dl>` : '<p class="boat-private">隊伍尚未開放名單及實際座位。圖示顯示船型排數。</p>'}
      ${dragonMarkup(boat, { publicView: true })}${namesPublic ? weightsMarkup(boat.weights, { publicView: true }) : ''}</details>`).join('')}</section>`;
  }).join('');
  return `<main id="main" class="dispatch-page">
  <div class="dispatch-hero"><div class="wrap"><p class="kicker">${theme === 'campaign' ? '智慧交通局' : '彩虹重擊龍舟隊'}</p><h1>${theme === 'campaign' ? '龍舟排船系統' : '排船系統'}</h1>
  <p>查看即將到來的練習，或依日期回看已公開的排船。</p></div></div>
  <div class="wrap dispatch-content"><div class="section-head"><form class="date-filter" method="get" action="/dispatch">
  ${theme === 'campaign' ? '<input type="hidden" name="theme" value="campaign">' : ''}
  <label>查詢日期 <input type="date" name="date" value="${dispatchText(date)}" required></label>
  <button>查看</button>${date ? `<a href="${themedUrl('/dispatch',theme)}">回近期場次</a>` : ''}</form>
  <a href="${escapeHtml(themedUrl('/central',theme,'dispatch=1'))}">幹部排船管理</a></div>
  ${sections || '<p class="empty">目前沒有符合的公開排船。</p>'}</div></main>`;
}
