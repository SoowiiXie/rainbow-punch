const synastryPage = (viewer, t) => viewer === 'guest'
  ? `<main id="main" class="section wrap member-page" data-login-needed><h1>${t('synastry.title')}</h1><a class="button dark" href="/home?next=/synastry">${t('common.log_in')}</a></main>`
  : `<link rel="stylesheet" href="/synastry.css"><main id="main" class="section wrap member-page"><h1>${t('synastry.title')}</h1><p>${t('synastry.intro')}</p><div id="synastry-app"></div><noscript>${t('common.enable_javascript')}</noscript></main>`;
