// 進站畫面：手機佔滿第一個畫面。背景是 web/brand/landing.svg 示意圖，之後換成船隊照片只要換這個檔案（或在 site.css 的 .landing 改檔名）。
// 外面只有這一個畫面：不放公告與隊務功能（隊長與阿水 2026/12/24 決定），避免隊員誤以為公告都在外面。河道監控是公開的河面影像，沒有隊務資料，保留一顆按鈕。
// 之後要招募時，在這一排加一顆招募按鈕即可。
// 沒登入只有一個主要入口；幹部與隊員用同一個登入，登入後才出現「幹部後台」。
function officialHome(viewer, t) {
  return `<main id="main" class="official-home">
<section class="landing"><div class="wrap landing-inner">
<div class="landing-title"><div class="landing-heading"><p class="kicker">${t('home.dragon_boat_team')}</p><h1>彩虹重擊 <span lang="en">Rainbow Punch</span></h1><p class="official-motto">${t('home.paddle_together_move_forward_together')}</p></div><img class="landing-seasonal" src="/brand/new-year-2027-firework-single.webp" alt="2027" width="700" height="233"></div>
<div class="landing-entry"><div class="actions"><a class="button landing-main" href="/home"><span${viewerAttribute(viewer, 'guest', true)}>${t('common.log_in_sign_up')}</span><span${viewerAttribute(viewer, 'member')}>${t('common.members')}</span></a>
<a class="button landing-more" href="/central"${viewerAttribute(viewer, 'staff')}>${t('common.staff_console')}</a><a class="button landing-more" href="/river">${navIcons['/river']}${t('common.river_cams')}</a></div>
${languageLinks('/official', t, true)}</div>
</div></section></main>`;
}
