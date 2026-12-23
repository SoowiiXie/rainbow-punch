// 本人船次頁的外框；內容由可重用的元件 member-boats.js 登入後向 /api/me/boats 取得，頁面本身不含任何排船資料。
function dispatchPage(viewer, t) {
  return `<main id="main" class="dispatch-page">
<div class="dispatch-hero"><div class="wrap"><p class="kicker">${t('common.rainbow_punch_dragon_boat_team')}</p><h1>${t('common.my_boats')}</h1>
<p>${t('dispatch.shows_only_published_boats_in')}</p></div></div>
<div class="wrap dispatch-content"><p><a href="/central?dispatch=1"${viewerAttribute(viewer, 'staff')}>${t('dispatch.staff_manage_lineups')}</a></p>
<div data-my-boats>${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></div></main>`;
}
