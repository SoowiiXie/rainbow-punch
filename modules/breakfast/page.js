// 抽早餐的外框；內容由 client.js 顯示。登入的人才會收到，訪客只看到登入連結。
const breakfastPage = (viewer, t) => viewer === 'guest'
  ? `<main id="main" class="section wrap member-page" data-login-needed><h1>${t('breakfast.title')}</h1><section class="admin-card"><p>${t('breakfast.log_in')}</p><div class="admin-actions"><a class="button dark" href="/home?next=/breakfast">${t('common.log_in')}</a></div></section></main>`
  : `<link rel="stylesheet" href="/breakfast.css"><main id="main" class="breakfast-page"><div id="breakfast-app">${siteLoading(t('common.loading'))}</div><noscript>${t('common.enable_javascript')}</noscript></main>`;
