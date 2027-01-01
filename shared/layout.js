const navIcon = (paths) => `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
const lineBotUrl = 'https://line.me/R/ti/p/@838rusyp';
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
  '/home': navIcon(
    '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><circle cx="17" cy="9" r="2.6"/><path d="M16.5 14.6c2.2.2 3.7 1.6 4.2 4"/>',
  ),
  '/members': navIcon('<circle cx="12" cy="8" r="3.6"/><path d="M4.5 20c.8-3.8 3.8-5.8 7.5-5.8s6.7 2 7.5 5.8"/>'),
  '/calendar': navIcon('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4m8-4v4M8 14h.01M12 14h.01M16 14h.01M8 17.5h.01M12 17.5h.01"/>'),
  '/training': navIcon('<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M4 10h16M8 3v4m8-4v4m-7 8.5 2.2 2.2L15.5 13"/>'),
  '/attendance': navIcon('<circle cx="12" cy="12" r="8.5"/><path d="m8 12.3 2.7 2.7L16 9.5"/>'),
  '/activities': navIcon('<path d="M4 9V6h16v3a3 3 0 0 0 0 6v3H4v-3a3 3 0 0 0 0-6Z"/><path d="M14 6v2m0 3v2m0 3v2"/>'),
  '/race-entry': navIcon('<path d="M6 21V4m0 1c4-2.4 7 2 12 0v9c-5 2-8-2.4-12 0"/>'),
  '/fees': navIcon('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2m4 0h2m-8 4h2m4 0h2"/>'),
  '/central': navIcon(
    '<g transform="rotate(40 12 12)"><path d="M9.7 3.3h4.6M12 3.3v9"/>' +
    '<path d="M12 12.3c1.3 0 2.1 1 2.25 2.45l.45 4.25c.12 1.2-.85 1.7-2.7 1.7s-2.82-.5-2.7-1.7l.45-4.25c.15-1.45.95-2.45 2.25-2.45Z"/></g>',
  ),
  // 迷阿論命：捲髮戴眼鏡的阿姨。
  '/synastry': navIcon('<path d="M5.500 16a2.500 2.500 0 0 1-2-4 2.500 2.500 0 0 1 0-4 2.800 2.800 0 0 1 3-4 3 3 0 0 1 4.500-1.500 3 3 0 0 1 5 1.500 2.800 2.800 0 0 1 3 4 2.500 2.500 0 0 1 .500 3"/><path d="M6 9q5-4 10 0v3M6 9v5c0 4 2.500 6.500 5.500 6.500"/><path d="M8.500 11h.010M13 11h.010"/><ellipse cx="8.500" cy="14.300" rx="2" ry="1.500"/><ellipse cx="13.700" cy="14.300" rx="2" ry="1.500"/><path d="M10.500 14.300h1.200M9.500 17.800q1.200.800 2.500 0"/><path d="M15.700 14.300l1.800.700m0 0v-2.500a1 1 0 0 1 2 0V16l1-.800a1 1 0 0 1 1.500 1.300L19.500 20v3m-4-3.500L17.500 15"/>'),
  '/breakfast': navIcon('<path d="M5 9h11.5v5.5a5 5 0 0 1-5 5H10a5 5 0 0 1-5-5zM16.5 10.5h1a2.5 2.5 0 0 1 0 5h-1M8.5 3.5V6M13 3.5V6"/>'),
  '/friendly-shops': navIcon('<path d="M4 10h16l-2-5H6l-2 5Zm1 2v8h14v-8M9 20v-5h6v5M4 10a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0"/>'),
  '/routes': navIcon('<circle cx="6" cy="18.5" r="2.2"/><circle cx="18" cy="5.5" r="2.2"/><path d="M8.2 18.5H15a3.25 3.25 0 0 0 0-6.5H9a3.25 3.25 0 0 1 0-6.5h6.8"/>'),
  '/official': navIcon('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.5 5.2 3.5 8.5s-1.1 6.1-3.5 8.5c-2.4-2.4-3.5-5.2-3.5-8.5S9.6 5.9 12 3.5Z"/>'),
  '/feedback': navIcon('<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7.5 7.5 5.5 7.5-5.5"/>'),
  logout: navIcon('<path d="M10 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h4M15 8l4 4-4 4M19 12H9.5"/>'),
  instagram: navIcon('<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/>'),
};

const bellIcon = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 15 6 10Zm4 9.5a2.2 2.2 0 0 0 4 0"/></svg>';
const teamMark = '<img class="brand-mark" src="/brand/rainbow-punch-logo.png" width="171" height="168" alt="">';
const loadingBoatSrc = '/brand/loading-dragon-boat.svg?v=2';

function siteLoading(message, navigation = false) {
  return `<div class="site-loading${navigation ? ' site-loading-navigation' : ''}" role="status"${navigation ? ' id="site-navigation-loading" hidden' : ''}>
<img src="${loadingBoatSrc}" width="144" height="72" alt=""><span>${message}</span></div>`;
}

function navItem(href, label, icon, current, attributes = '') {
  const graphic = current
    ? `<span class="nav-current-mark">${icon}<img class="nav-active-icon" src="${loadingBoatSrc}" alt=""></span>`
    : icon;
  return `<a href="${href}"${current ? ' aria-current="page"' : ''}${attributes}>${graphic}${label}</a>`;
}

// 頁首「隊員專區」涵蓋的頁面，含登入與註冊。
const memberSection = ['/home', '/notices', '/feedback', '/register', '/reset-password', ...routes.filter(route => route.viewer === 'member').map(route => route.url)];

// 語言前的國旗，24×16。自己畫而不用 emoji：Windows 不顯示國旗 emoji。
const flag = shapes => `<svg class="flag" viewBox="0 0 24 16" aria-hidden="true" focusable="false">${shapes}</svg>`;
const languageFlags = {
  'zh-TW': flag('<path fill="#fe0000" d="M0 0h24v16H0z"/><path fill="#000095" d="M0 0h12v8H0z"/><polygon fill="#fff" points="6.00,0.90 6.45,2.31 7.55,1.32 7.24,2.76 8.68,2.45 7.69,3.55 9.10,4.00 7.69,4.45 8.68,5.55 7.24,5.24 7.55,6.68 6.45,5.69 6.00,7.10 5.55,5.69 4.45,6.68 4.76,5.24 3.32,5.55 4.31,4.45 2.90,4.00 4.31,3.55 3.32,2.45 4.76,2.76 4.45,1.32 5.55,2.31"/><circle cx="6" cy="4" r="1.65" fill="#fff" stroke="#000095" stroke-width=".35"/>'),
  en: flag('<path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#b22234" stroke-width="1.23" d="M0 .62h24M0 3.08h24M0 5.54h24M0 8h24M0 10.46h24M0 12.92h24M0 15.38h24"/><path fill="#3c3b6e" d="M0 0h10v8.6H0z"/><path stroke="#fff" stroke-width="1.1" stroke-linecap="round" d="M1.7 1.6h.01M3.9 1.6h.01M6.1 1.6h.01M8.3 1.6h.01M1.7 4.3h.01M3.9 4.3h.01M6.1 4.3h.01M8.3 4.3h.01M1.7 7h.01M3.9 7h.01M6.1 7h.01M8.3 7h.01"/>'),
  ja: flag('<path fill="#fff" d="M0 0h24v16H0z"/><circle cx="12" cy="8" r="4.8" fill="#bc002d"/>'),
  th: flag('<path fill="#a51931" d="M0 0h24v16H0z"/><path fill="#f4f5f8" d="M0 2.67h24v10.66H0z"/><path fill="#2d2a4a" d="M0 5.33h24v5.34H0z"/>'),
  ko: flag('<path fill="#fff" d="M0 0h24v16H0z"/><g transform="rotate(33.7 12 8)"><path fill="#cd2e3a" d="M8 8a4 4 0 0 1 8 0z"/><path fill="#0047a0" d="M8 8a4 4 0 0 0 8 0z"/><circle cx="10" cy="8" r="2" fill="#cd2e3a"/><circle cx="14" cy="8" r="2" fill="#0047a0"/></g><path stroke="#000" stroke-width=".75" d="m3.4 5.4 2-3m-1.1 3.6 2-3m-1.1 3.6 2-3m11.4 9.8 2-3m-1.1 3.6 2-3m-1.1 3.6 2-3M3.4 10.6l2 3M4.3 10l2 3m-1.1-3.6 2 3M16.8 3l2 3m-1.1-3.6 2 3m-1.1-3.6 2 3"/>'),
};

// 語言連結：各語言用自己的名稱，交給 /language 記住後回到原頁；navigation.js 會補上目前的查詢參數。最上面的「跟隨系統」清掉選擇，旁邊寫出現在是哪一種語言。
const systemIcon = '<svg class="flag-system" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="2.75" y="1" width="10.5" height="14" rx="2.2"/><path d="M6.25 12.5h3.5"/></svg>';
const languageLinks = (path, t, inlineSystem = false) => `<div class="language-links" role="group" aria-label="${t('common.language')}"><a href="/language?to=auto&amp;next=${encodeURIComponent(path)}" data-language rel="nofollow"${t.followsSystem ? ' aria-current="true"' : ''}>${inlineSystem ? `<span class="landing-system-label">${systemIcon}${t('common.follow_system')}${t.followsSystem ? ` - ${t.language.name}` : ''}</span>` : `${systemIcon}${t('common.follow_system')}${t.followsSystem ? `<small>${t.language.name}</small>` : ''}`}</a>${i18nLanguages.map(({ code, html, name }) => `<a href="/language?to=${code}&amp;next=${encodeURIComponent(path)}" lang="${html}" hreflang="${html}" data-language rel="nofollow"${!t.followsSystem && code === t.language.code ? ' aria-current="true"' : ''}>${languageFlags[code] ?? ''}${name}</a>`).join('')}</div>`;
const languageIcon = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 3.8 5.6 3.8 9s-1.2 6.4-3.8 9c-2.6-2.6-3.8-5.6-3.8-9S9.4 5.6 12 3Z"/></svg>';
// 訪客的語言選單；登入後改放在個人選單內，幹部後台也用同一個個人選單。
const languageMenu = (path, viewer, t) => `<details class="language-menu" data-menu${viewerAttribute(viewer, 'guest', true)}><summary aria-label="${t('common.language')}">${languageIcon}</summary><div class="account-panel">${languageLinks(path, t)}</div></details>`;

const extrasIcon = navIcon('<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/><circle cx="16.75" cy="7.25" r="3.25"/>');
// 選單裡都用線條圖示，所以不放 LINE 的實心標誌，改畫同形狀的對話框。
const lineBotIcon = navIcon('<path d="M12 4c-4.9 0-8.5 3-8.5 6.9 0 3.5 2.9 6.2 7 6.8.6.1.6.5.5 1.1l-.2 1.3c0 .5.3.6.8.3 2.6-1.4 8.7-4.9 8.7-9.5C20.5 7 16.9 4 12 4ZM8.5 11h.01M12 11h.01M15.5 11h.01"/>');
const darkIcon = navIcon('<path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7Z"/>');
// 個人選單：所有隊員功能與登出（公開首頁入口已移除，阿水 2026/12/26）。暱稱由 notifications/client.js 取得登入狀態後填入，HTML 不含個人資料。
function accountMenu(path, viewer, t, theme) {
  // 固定選單已有的頁面，個人選單不重複列（site.css，幹部後台沒有固定選單時仍列出）。
  const inBar = memberBarItems.map(([url]) => url);
  const link = (href, label, current) => `<a href="${href}"${inBar.includes(href) ? ' data-in-bar' : ''}${current ? ' aria-current="page"' : ''}>${navIcons[href] ?? ''}${label}</a>`;
  // 不是隊務的功能收在「小工具」，點了才展開；正在看其中一頁時先展開。Ginder 由 match/client.js 補在 LINE Bot 後面。
  const extras = `<details class="account-extras" name="account-group"${['/river', '/breakfast', '/friendly-shops', '/routes', '/synastry'].includes(path) ? ' open' : ''}><summary>${extrasIcon}${t('common.extras')}</summary><div>${link('/river', t('common.river_cams'), path === '/river')}<a href="${lineBotUrl}" target="_blank" rel="noopener noreferrer">${lineBotIcon}LINE Bot</a>${link('/synastry', t('synastry.title'), path === '/synastry')}${link('/breakfast', t('breakfast.title'), path === '/breakfast')}${link('/friendly-shops', t('friendlyshops.title'), path === '/friendly-shops')}${link('/routes', t('routes.title'), path === '/routes')}</div></details>`;
  return `<details class="account-menu" data-account-menu${viewerAttribute(viewer, 'member')}><summary aria-label="${t('common.account_menu')}"><span class="account-avatar" data-account-initial aria-hidden="true">${navIcons['/members']}</span><span class="account-name" data-account-name></span></summary>
<div class="account-panel">${routes.filter(route => route.viewer === 'member').sort((a, b) => Number(b.url === '/members') - Number(a.url === '/members')).map(({ url, nav }) => link(url, t(nav), url === path)).join('')}
${link('/feedback', t('feedback.title'), path === '/feedback')}${extras}<details class="account-extras" name="account-group"><summary>${navIcons['/official']}語言 · Language<small>${t.followsSystem ? t('common.follow_system') : t.language.name}</small></summary>${languageLinks(path, t)}</details><details class="account-extras" name="account-group"><summary>${darkIcon}${t('common.dark_mode')}<small>${t(themeChoices[theme][1])}</small></summary>${themeLinks(path, theme, t)}</details><button type="button" class="subtle" data-account-logout>${navIcons.logout}${t('common.log_out')}</button><p data-account-status role="status"></p></div></details>`;
}

// 隊員固定選單：手機在畫面下方，寬螢幕在頁首下方。登入後的每個隊員頁都有；幹部後台有自己的選單。
// 每格除了自己的頁面，也代表同類的頁面，例如練習意願與出席都算行事曆。
// 順序照隊員首頁由上到下：繳費在行事曆之前（阿水 2026/12/26）。
const memberBarItems = [['/home', msg('common.overview'), ['/home']], ['/fees', msg('common.bar_fees'), ['/fees']], ['/activities', msg('common.bar_events'), ['/activities', '/race-entry']], ['/dispatch', msg('common.bar_boats'), ['/dispatch']], ['/calendar', msg('common.calendar'), ['/calendar', '/training', '/attendance']]];
const barHomeIcon = navIcon('<path d="m3.5 11 8.5-7 8.5 7"/><path d="M6 9.5V20h12V9.5M10 20v-5.5h4V20"/>');
const memberBar = (path, viewer, t) => path === '/central' ? '' : `<nav class="member-bar" aria-label="${t('common.member_menu')}"${viewerAttribute(viewer, 'member')}><div class="wrap">${memberBarItems.map(([url, label, group]) => `<a href="${url}"${group.includes(path) ? ` aria-current="${url === path ? 'page' : 'true'}"` : ''}>${url === '/home' ? barHomeIcon : navIcons[url]}<span>${t(label)}</span></a>`).join('')}</div></nav>`;

// 註冊連結、LINE 登入跳轉與認領頁不帶 theme，依系統設定。title 用 msg()：分頁標題依介面語言，分享預覽（og:）固定繁體中文，LINE 或 Facebook 抓預覽時才不會變成別的語言。
// 先讓深色模式產生各自的連結，再替公開資源補上各自的內容版本。受限資源不在表內。
const versionedAssets = html => html.replace(/(<script src="|<link rel="stylesheet" href=")(\/(?:dark\/)?[\w-]+\.(?:js|css))"/g,
  (tag, prefix, path) => Object.hasOwn(publicAssets, path) ? prefix + path + '?v=' + publicAssets[path].hash + '"' : tag);
function shell(title, body, path, script, viewer, t, theme = 'auto', headerSession = '', transition = true) {
  const name = '彩虹重擊 Rainbow Punch';
  const titled = show => {
    const text = path === '/' || title === name ? name : show(title);
    return text.includes('彩虹重擊') ? text : text + '｜' + name;
  };
  const description = msg('common.rainbow_punch_dragon_boat_team_paddle');
  const html = withDarkStyles(`<!doctype html><html lang="${t.language.html}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="${t(description)}">
<meta property="og:type" content="website"><meta property="og:title" content="${titled(String)}">
<meta property="og:description" content="${description}"><meta property="og:url" content="${publicSiteOrigin + path}">
<meta property="og:image" content="${publicSiteOrigin}/team-logo.png">
<meta name="theme-color" content="#0D1C2E"><link rel="icon" type="image/png" href="/brand/rainbow-punch-logo.png"><title>${titled(t)}</title><link rel="stylesheet" href="/site.css">
<link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/app/icon-180.png?v=2"><meta name="apple-mobile-web-app-title" content="${appName}">
${i18nScripts(t.language.code, path === '/central')}<script src="/navigation.js" defer></script><script src="/notifications.js" defer></script>${script}</head><body${path === '/central' ? ' class="central-page"' : ''}><a class="skip" href="#main">${t('common.skip_main_content')}</a>
<header class="top" data-level="${viewer}"${headerSession ? ` data-header-session="${headerSession}"` : ''}><div class="wrap top-inner">
<a class="brand" href="/official" aria-label="${t('common.rainbow_punch_home')}">${teamMark}<span>彩虹重擊 <small>RAINBOW PUNCH</small></span></a>
<nav aria-label="${t('common.site_navigation')}">${navItem('/official', t('common.home'), navIcons.home, ['/', '/official'].includes(path), viewerAttribute(viewer, 'guest', true))}
${routes.filter(route => route.bar || route.viewer === 'guest').map(({ url, viewer: minimum, bar, nav, guestNav }) => {
  const label = guestNav ? `<span${viewerAttribute(viewer, 'guest', true)}>${t(guestNav)}</span><span${viewerAttribute(viewer, 'member')}>${t(nav)}</span>` : t(nav);
  // 登入後的頁首只有「隊員專區」與「幹部後台」；隊員的各功能頁都算在隊員專區之下。
  const current = url === '/home' ? memberSection.includes(path) : url === path;
  return navItem(url, label, navIcons[url], current, viewerAttribute(viewer, minimum, !bar));
}).join('')}
<a href="${instagram}" target="_blank" rel="noopener noreferrer"${viewerAttribute(viewer, 'guest', true)}>${navIcons.instagram}Instagram</a></nav>
<div class="notifications" data-notifications${viewer === 'guest' ? ' hidden' : ''}><button type="button" aria-label="${t('common.notifications')}" aria-expanded="false" aria-controls="notification-panel">${bellIcon}<span class="notification-badge" data-unread hidden></span></button>
<div id="notification-panel" class="notification-panel" data-notification-panel role="region" aria-label="${t('common.notification_list')}" hidden></div></div>
${languageMenu(path, viewer, t)}${themeToggle(path, viewer, theme, t)}${accountMenu(path, viewer, t, theme)}</div></header>${headerSession ? `<script>${headerPrepaintScript}</script>` : ''}${memberBar(path, viewer, t)}
${body}${siteLoading(t('common.changing_page'), true)}${['/', '/official'].includes(path) ? siteFooter(t) : ''}</body></html>`, theme);
  // 只讓已確認身分的同源頁面參與跨頁轉場；受限功能與訪客頁沿用原生導覽。
  return versionedAssets(headerSession && transition && path !== '/match'
    ? html.replace('</head>', '<link rel="stylesheet" href="/page-transition.css"></head>') : html);
}

// 頁尾只放在進站畫面；隊員與幹部的頁面不顯示（阿水，2026/12/24）。
function siteFooter(t) {
  return `<footer><div class="wrap footer-inner">
<div class="footer-identity">
<div class="brand">${teamMark}<span>© 2026 彩虹重擊 Rainbow Punch</span></div>
<div class="footer-links">
<a href="${instagram}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>Instagram</a>
<a href="https://github.com/SoowiiXie/rainbow-punch" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1.01 1.74 2.64 1.24 3.27.94.1-.73.39-1.23.71-1.51-2.5-.29-5.12-1.25-5.12-5.56 0-1.23.44-2.23 1.16-3.02-.12-.29-.5-1.43.11-2.98 0 0 .95-.3 3.09 1.15a10.7 10.7 0 0 1 5.62 0c2.14-1.45 3.08-1.15 3.08-1.15.62 1.55.23 2.69.12 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.03.76 2.08v3.11c0 .3.2.65.78.54A11.25 11.25 0 0 0 12 .75Z"/></svg>GitHub</a>
</div>
<div class="footer-links footer-credits">
<div class="footer-credits-row"><span class="footer-credits-label">${t('common.development_credits')}</span>
<a href="https://antigravity.google/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M21.751 22.607c1.34 1.005 3.35.335 1.508-1.508C17.73 15.74 18.904 1 12.037 1 5.17 1 6.342 15.74.815 21.1c-2.01 2.009.167 2.511 1.507 1.506 5.192-3.517 4.857-9.714 9.715-9.714 4.857 0 4.522 6.197 9.714 9.715z"/></svg>Antigravity</a>
<a href="https://chatgpt.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z"/></svg>ChatGPT</a>
<a href="https://claude.ai/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="m4.7144 15.9555 4.7174-2.6471.079-.2307-.079-.1275h-.2307l-.7893-.0486-2.6956-.0729-2.3375-.0971-2.2646-.1214-.5707-.1215-.5343-.7042.0546-.3522.4797-.3218.686.0608 1.5179.1032 2.2767.1578 1.6514.0972 2.4468.255h.3886l.0546-.1579-.1336-.0971-.1032-.0972L6.973 9.8356l-2.55-1.6879-1.3356-.9714-.7225-.4918-.3643-.4614-.1578-1.0078.6557-.7225.8803.0607.2246.0607.8925.686 1.9064 1.4754 2.4893 1.8336.3643.3035.1457-.1032.0182-.0728-.164-.2733-1.3539-2.4467-1.445-2.4893-.6435-1.032-.17-.6194c-.0607-.255-.1032-.4674-.1032-.7285L6.287.1335 6.6997 0l.9957.1336.419.3642.6192 1.4147 1.0018 2.2282 1.5543 3.0296.4553.8985.2429.8318.091.255h.1579v-.1457l.1275-1.706.2368-2.0947.2307-2.6957.0789-.7589.3764-.9107.7468-.4918.5828.2793.4797.686-.0668.4433-.2853 1.8517-.5586 2.9021-.3643 1.9429h.2125l.2429-.2429.9835-1.3053 1.6514-2.0643.7286-.8196.85-.9046.5464-.4311h1.0321l.759 1.1293-.34 1.1657-1.0625 1.3478-.8804 1.1414-1.2628 1.7-.7893 1.36.0729.1093.1882-.0183 2.8535-.607 1.5421-.2794 1.8396-.3157.8318.3886.091.3946-.3278.8075-1.967.4857-2.3072.4614-3.4364.8136-.0425.0304.0486.0607 1.5482.1457.6618.0364h1.621l3.0175.2247.7892.522.4736.6376-.079.4857-1.2142.6193-1.6393-.3886-3.825-.9107-1.3113-.3279h-.1822v.1093l1.0929 1.0686 2.0035 1.8092 2.5075 2.3314.1275.5768-.3218.4554-.34-.0486-2.2039-1.6575-.85-.7468-1.9246-1.621h-.1275v.17l.4432.6496 2.3436 3.5214.1214 1.0807-.17.3521-.6071.2125-.6679-.1214-1.3721-1.9246L14.38 17.959l-1.1414-1.9428-.1397.079-.674 7.2552-.3156.3703-.7286.2793-.6071-.4614-.3218-.7468.3218-1.4753.3886-1.9246.3157-1.53.2853-1.9004.17-.6314-.0121-.0425-.1397.0182-1.4328 1.9672-2.1796 2.9446-1.7243 1.8456-.4128.164-.7164-.3704.0667-.6618.4008-.5889 2.386-3.0357 1.4389-1.882.929-1.0868-.0062-.1579h-.0546l-6.3385 4.1164-1.1293.1457-.4857-.4554.0608-.7467.2307-.2429 1.9064-1.3114Z"/></svg>Claude</a>
<a href="https://www.cloudflare.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M16.5088 16.8447c.1475-.5068.0908-.9707-.1553-1.3154-.2246-.3164-.6045-.499-1.0615-.5205l-8.6592-.1123a.1559.1559 0 0 1-.1333-.0713c-.0283-.042-.0351-.0986-.021-.1553.0278-.084.1123-.1484.2036-.1562l8.7359-.1123c1.0351-.0489 2.1601-.8868 2.5537-1.9136l.499-1.3013c.0215-.0561.0293-.1128.0147-.168-.5625-2.5463-2.835-4.4453-5.5499-4.4453-2.5039 0-4.6284 1.6177-5.3876 3.8614-.4927-.3658-1.1187-.5625-1.794-.499-1.2026.119-2.1665 1.083-2.2861 2.2856-.0283.31-.0069.6128.0635.894C1.5683 13.171 0 14.7754 0 16.752c0 .1748.0142.3515.0352.5273.0141.083.0844.1475.1689.1475h15.9814c.0909 0 .1758-.0645.2032-.1553l.12-.4268zm2.7568-5.5634c-.0771 0-.1611 0-.2383.0112-.0566 0-.1054.0415-.127.0976l-.3378 1.1744c-.1475.5068-.0918.9707.1543 1.3164.2256.3164.6055.498 1.0625.5195l1.8437.1133c.0557 0 .1055.0263.1329.0703.0283.043.0351.1074.0214.1562-.0283.084-.1132.1485-.204.1553l-1.921.1123c-1.041.0488-2.1582.8867-2.5527 1.914l-.1406.3585c-.0283.0713.0215.1416.0986.1416h6.5977c.0771 0 .1474-.0489.169-.126.1122-.4082.1757-.837.1757-1.2803 0-2.6025-2.125-4.727-4.7344-4.727"/></svg>Cloudflare</a>
<a href="https://github.com/features/copilot" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M23.922 16.992c-.861 1.495-5.859 5.023-11.922 5.023-6.063 0-11.061-3.528-11.922-5.023A.641.641 0 0 1 0 16.736v-2.869a.841.841 0 0 1 .053-.22c.372-.935 1.347-2.292 2.605-2.656.167-.429.414-1.055.644-1.517a10.195 10.195 0 0 1-.052-1.086c0-1.331.282-2.499 1.132-3.368.397-.406.89-.717 1.474-.952 1.399-1.136 3.392-2.093 6.122-2.093 2.731 0 4.767.957 6.166 2.093.584.235 1.077.546 1.474.952.85.869 1.132 2.037 1.132 3.368 0 .368-.014.733-.052 1.086.23.462.477 1.088.644 1.517 1.258.364 2.233 1.721 2.605 2.656a.832.832 0 0 1 .053.22v2.869a.641.641 0 0 1-.078.256ZM12.172 11h-.344a4.323 4.323 0 0 1-.355.508C10.703 12.455 9.555 13 7.965 13c-1.725 0-2.989-.359-3.782-1.259a2.005 2.005 0 0 1-.085-.104L4 11.741v6.585c1.435.779 4.514 2.179 8 2.179 3.486 0 6.565-1.4 8-2.179v-6.585l-.098-.104s-.033.045-.085.104c-.793.9-2.057 1.259-3.782 1.259-1.59 0-2.738-.545-3.508-1.492a4.323 4.323 0 0 1-.355-.508h-.016.016Zm.641-2.935c.136 1.057.403 1.913.878 2.497.442.544 1.134.938 2.344.938 1.573 0 2.292-.337 2.657-.751.384-.435.558-1.15.558-2.361 0-1.14-.243-1.847-.705-2.319-.477-.488-1.319-.862-2.824-1.025-1.487-.161-2.192.138-2.533.529-.269.307-.437.808-.438 1.578v.021c0 .265.021.562.063.893Zm-1.626 0c.042-.331.063-.628.063-.894v-.02c-.001-.77-.169-1.271-.438-1.578-.341-.391-1.046-.69-2.533-.529-1.505.163-2.347.537-2.824 1.025-.462.472-.705 1.179-.705 2.319 0 1.211.175 1.926.558 2.361.365.414 1.084.751 2.657.751 1.21 0 1.902-.394 2.344-.938.475-.584.742-1.44.878-2.497Z"/><path d="M14.5 14.25a1 1 0 0 1 1 1v2a1 1 0 0 1-2 0v-2a1 1 0 0 1 1-1Zm-5 0a1 1 0 0 1 1 1v2a1 1 0 0 1-2 0v-2a1 1 0 0 1 1-1Z"/></svg>Copilot</a>
<a href="https://gemini.google.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 1C12 7.075 16.925 12 23 12C16.925 12 12 16.925 12 23C12 16.925 7.075 12 1 12C7.075 12 12 7.075 12 1Z"/></svg>Gemini</a>
<a href="https://grok.com/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M9.27 15.29l7.978-5.897c.391-.29.95-.177 1.137.272.98 2.369.542 5.215-1.41 7.169-1.951 1.954-4.667 2.382-7.149 1.406l-2.711 1.257c3.889 2.661 8.611 2.003 11.562-.953 2.341-2.344 3.066-5.539 2.388-8.42l.006.007c-.983-4.232.242-5.924 2.75-9.383.06-.082.12-.164.179-.248l-3.301 3.305v-.01L9.267 15.292M7.623 16.723c-2.792-2.67-2.31-6.801.071-9.184 1.761-1.763 4.647-2.483 7.166-1.425l2.705-1.25a7.808 7.808 0 00-1.829-1A8.975 8.975 0 005.984 5.83c-2.533 2.536-3.33 6.436-1.962 9.764 1.022 2.487-.653 4.246-2.34 6.022-.599.63-1.199 1.259-1.682 1.925l7.62-6.815"/></svg>Grok</a>
<a href="https://developers.line.biz/en/services/messaging-api/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M19.365 9.863c.349 0 .63.285.63.631 0 .345-.281.63-.63.63H17.61v1.125h1.755c.349 0 .63.283.63.63 0 .344-.281.629-.63.629h-2.386c-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63h2.386c.346 0 .627.285.627.63 0 .349-.281.63-.63.63H17.61v1.125h1.755zm-3.855 3.016c0 .27-.174.51-.432.596-.064.021-.133.031-.199.031-.211 0-.391-.09-.51-.25l-2.443-3.317v2.94c0 .344-.279.629-.631.629-.346 0-.626-.285-.626-.629V8.108c0-.27.173-.51.43-.595.06-.023.136-.033.194-.033.195 0 .375.104.495.254l2.462 3.33V8.108c0-.345.282-.63.63-.63.345 0 .63.285.63.63v4.771zm-5.741 0c0 .344-.282.629-.631.629-.345 0-.627-.285-.627-.629V8.108c0-.345.282-.63.63-.63.346 0 .628.285.628.63v4.771zm-2.466.629H4.917c-.345 0-.63-.285-.63-.629V8.108c0-.345.285-.63.63-.63.348 0 .63.285.63.63v4.141h1.756c.348 0 .629.283.629.63 0 .344-.282.629-.629.629M24 10.314C24 4.943 18.615.572 12 .572S0 4.943 0 10.314c0 4.811 4.27 8.842 10.035 9.608.391.082.923.258 1.058.59.12.301.079.766.038 1.08l-.164 1.02c-.045.301-.24 1.186 1.049.645 1.291-.539 6.916-4.078 9.436-6.975C23.176 14.393 24 12.458 24 10.314"/></svg>LINE</a>
<a href="https://muse.ai/" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 100 100" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M24.6257 16.1214C28.2365 16.1214 30.8187 18.9408 30.8187 23.3643C30.8185 27.7868 30.1055 31.7765 28.9225 40.2466C28.0743 46.1813 26.62 55.2418 26.0132 59.0088C27.1782 56.7815 29.9074 51.5757 30.3914 50.5982C36.1081 39.061 42.0657 28.7544 43.7826 26.0254C46.0594 22.382 48.062 20.9229 51.1597 20.9229C52.7685 20.923 54.6826 21.7357 55.6315 22.819C56.9178 24.2895 57.1859 26.6602 57.1411 29.244C57.0738 33.2073 56.5599 39.5264 55.8553 46.5698C55.5416 49.7057 54.9365 56.1066 54.5288 60.4004C58.1883 53.8532 64.9609 41.8109 67.6921 37.6058C70.0727 33.9402 72.466 31.5797 75.6836 31.5796C78.4595 31.5796 81.8809 33.5416 81.6772 38.7573C81.3774 46.4556 80.2673 63.2232 79.7607 70.7479C83.1662 65.7913 87.6377 58.4543 89.3148 55.6966C91.0104 52.908 92.75 50.6542 95.3898 50.5778C98.0987 50.4995 99.913 52.341 99.9959 55.1839C100.078 58.0277 98.3835 61.2256 96.1344 64.856C93.6937 68.7957 90.9621 73.0123 87.6383 76.9491C84.3148 80.8856 81.2604 83.8782 76.5991 83.8786C72.4243 83.8786 69.4869 81.1043 69.283 76.0254C69.1768 73.364 69.6804 67.6405 70.0602 63.1673C70.5 57.9875 71.0315 52.9861 71.403 49.6786C67.7337 56.3979 60.0101 70.4676 56.5348 75.9603C53.1343 81.3339 51.4774 83.2269 47.8882 83.2275C44.2977 83.2275 42.7226 80.6416 42.6717 76.7497C42.6142 72.5285 45.7852 47.1821 46.8587 38.737C45.1183 42.4616 40.839 51.6056 38.1551 57.0435C35.5587 62.3055 31.204 71.3978 28.0436 76.6357C25.7668 80.4094 23.2092 83.2273 19.4173 83.2275C15.6252 83.2275 13.4847 80.6784 13.4847 76.5788C13.4847 72.4794 14.6716 65.6492 15.9465 57.1777C16.5839 53.0781 17.3108 48.6133 18.1315 43.8761C18.7324 40.448 19.7764 34.4169 20.4183 30.7129C17.502 35.2539 12.2536 43.4278 10.6567 45.8903C8.88113 48.6291 7.28747 50.626 4.64681 50.6266C1.7329 50.6266 0.000532901 48.3522 0 45.7113C0 43.0703 1.34323 41.0344 3.52376 37.4512C6.32403 32.8465 11.3578 26.57 14.1154 23.2747C17.3656 19.3912 20.6139 16.1219 24.6257 16.1214Z"/></svg>Muse</a>
</div></div></div>
</div></footer>`;
}

