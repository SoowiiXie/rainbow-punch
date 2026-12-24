// 公開首頁與隊務服務卡片：名稱、說明在 shared/page-shell.js 的 routes，圖示與導覽相同。
const serviceIcon = icon => `<span class="portal-icon" aria-hidden="true">${icon}</span>`;
function serviceSection(viewer, t) {
  return `<section id="team-links" class="wrap section"><div class="section-head"><h2>${t('home.team_services')}</h2></div>
<div class="portal-list">
${routes.filter(route => route.title).map(({ url, viewer: minimum, title, description }) => `<a class="portal-card" href="${url}"${viewerAttribute(viewer, minimum)}>
${serviceIcon(navIcons[url])}<div><h3>${t(title)}</h3><p>${t(description)}</p></div></a>`).join('')}
<a class="portal-card" href="${lineBotUrl}" target="_blank" rel="noopener noreferrer">${serviceIcon(lineNavIcon)}<div><h3>LINE Bot</h3><p>${t('home.check_notices_weather_own_team_info')}</p></div></a></div></section>`;
}

// 進站畫面：手機佔滿第一個畫面。背景是 web/brand/landing.svg 示意圖，之後換成船隊照片只要換這個檔案（或在 site.css 的 .landing 改檔名）。
// 沒登入只有一個主要入口；幹部與隊員用同一個登入，登入後才出現「幹部後台」。
function officialHome(notices, viewer, t) {
  return `<main id="main" class="official-home">
<section class="landing"><div class="wrap landing-inner">
<div class="landing-title"><p class="kicker">${t('home.dragon_boat_team')}</p><h1>彩虹重擊 <span lang="en">Rainbow Punch</span></h1><p class="official-motto">${t('home.paddle_together_move_forward_together')}</p></div>
<div class="landing-entry"><div class="actions"><a class="button landing-main" href="/home"><span${viewerAttribute(viewer, 'guest', true)}>${t('common.log_in_sign_up')}</span><span${viewerAttribute(viewer, 'member')}>${t('common.members')}</span></a>
<a class="button landing-more" href="/central"${viewerAttribute(viewer, 'staff')}>${t('common.staff_console')}</a><a class="button landing-more" href="#notices">${t('home.see_notices')}</a></div>
${languageLinks('/official', t)}</div>
</div></section>
${noticeSection(notices, t)}
${serviceSection(viewer, t)}</main>`;
}

