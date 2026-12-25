// 划船路線的外框；內容由 client.js 向 API 取得。登入的人才會收到，訪客只看到登入連結。
const routesPage = (viewer, t) => viewer === 'guest'
  ? `<main id="main" class="section wrap member-page" data-login-needed><h1>${t('routes.title')}</h1><section class="admin-card"><p>${t('routes.log_in')}</p><div class="admin-actions"><a class="button dark" href="/home?next=/routes">${t('common.log_in')}</a></div></section></main>`
  : `<link rel="stylesheet" href="/routes.css"><main id="main" class="section wrap member-page routes-page"><div id="routes-app">${siteLoading(t('common.loading'))}</div><noscript>${t('common.enable_javascript')}</noscript></main>`;
