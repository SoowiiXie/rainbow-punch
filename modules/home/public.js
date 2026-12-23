// 公開首頁與隊務服務卡片：名稱、說明在 shared/page-shell.js 的 routes，圖示與導覽相同。
const serviceIcon = icon => `<span class="portal-icon" aria-hidden="true">${icon}</span>`;
function serviceSection(viewer, t) {
  return `<section id="team-links" class="wrap section"><div class="section-head"><h2>${t('home.team_services')}</h2></div>
<div class="portal-list">
${routes.filter(route => route.title).map(({ url, viewer: minimum, title, description }) => `<a class="portal-card" href="${url}"${viewerAttribute(viewer, minimum)}>
${serviceIcon(navIcons[url])}<div><h3>${t(title)}</h3><p>${t(description)}</p></div></a>`).join('')}
<a class="portal-card" href="${lineBotUrl}" target="_blank" rel="noopener noreferrer">${serviceIcon(lineNavIcon)}<div><h3>LINE Bot</h3><p>${t('home.check_notices_weather_own_team_info')}</p></div></a></div></section>`;
}

function officialHome(notices, viewer, t) {
  return `<main id="main" class="official-home">
<section class="official-hero"><div class="wrap official-hero-inner">
<div><p class="kicker">${t('home.dragon_boat_team')}</p><h1>彩虹重擊 <span lang="en">Rainbow Punch</span></h1><p class="official-motto">${t('home.paddle_together_move_forward_together')}</p>
<div class="actions"><a class="button" href="#team-links">${t('home.team_services')}</a></div></div>
<img src="/brand/rainbow-punch-logo.png" width="171" height="168" alt="" fetchpriority="high">
</div></section>
${noticeSection(notices, t)}
${serviceSection(viewer, t)}</main>`;
}

