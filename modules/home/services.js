function serviceSection(theme, viewer) {
  return `<section id="team-links" class="wrap section"><div class="section-head portal-heading">
<h2>隊務服務</h2><a href="${stickers}" target="_blank" rel="noopener noreferrer">LINE 貼圖「龍舟三槳」</a></div>
<div class="portal-list">
${routes.filter(route => route.title).map(({ url, viewer: minimum, title, line, description, image }) => `<a class="portal-card" href="${themedUrl(url,theme)}"${viewerAttribute(viewer, minimum)}>
<span class="portal-art-frame"><img class="portal-art" src="/campaign/${image}" alt="" loading="lazy"></span>
<div><h3>${title}</h3><p class="portal-line">（${line}）</p><p>${description}</p></div></a>`).join('')}
<a class="portal-card" href="https://line.me/R/ti/p/@838rusyp" target="_blank" rel="noopener noreferrer"><span class="portal-art-frame"><img class="portal-art" src="/campaign/campaign-open-paddle.webp?v=2" alt="" loading="lazy"></span>
<div><h3>歐噴槳：LINE Bot</h3><p class="portal-line">（比起彩虹，更喜歡你🌈）</p><p>LINE 隊務小幫手</p></div></a></div></section>`;
}

function teamPhoto(alt) {
  return `<figure class="campaign-team"><a href="${stickers}" target="_blank" rel="noopener noreferrer" aria-label="前往龍舟三槳 LINE 貼圖商店（另開新分頁）"><img class="campaign-wide-image" src="/campaign/campaign-team.webp" width="1440" height="960" alt="${alt}" loading="lazy"></a></figure>`;
}

function officialHome(notices, viewer) {
  return `<main id="main" class="official-home">
<section class="official-hero"><div class="wrap official-hero-inner">
<div><p class="kicker">龍舟隊</p><h1>彩虹重擊 <span lang="en">Rainbow Punch</span></h1><p class="official-motto">一起划槳，一起前進。</p>
<div class="actions"><a class="button" href="#team-links">隊務服務</a></div></div>
<img src="/campaign/rainbow-punch-logo.png" width="171" height="168" alt="" fetchpriority="high">
</div></section>
${noticeSection(notices)}
${serviceSection('official', viewer)}</main>`;
}

