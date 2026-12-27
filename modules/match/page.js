// 頁面外框、腳本與樣式。沒開放的人不會執行到這裡：三個網址都是一般的 404。畫面由 client.js 向 API 取得。
const matchPage = t => `<link rel="stylesheet" href="/match.css"><main id="main" class="match-page"><div class="match-bar"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p><h1>${t('match.title')}</h1></div>
<div id="match-app">${siteLoading(t('common.loading'))}</div>
<noscript>${t('common.enable_javascript')}</noscript></main>`;

// 文字、腳本與樣式都不放進所有人會下載的檔案（i18n 的 front.js、site.css）。
const matchAsset = (path, code) => path.endsWith('.css')
  ? new Response(path === '/match.css' ? matchStyles : darkStyles[path], { headers: { ...privateHeaders, 'Content-Type': 'text/css; charset=utf-8' } })
  : new Response(i18nMatchTexts[code] + matchScript, { headers: { ...privateHeaders, 'Content-Type': 'text/javascript; charset=utf-8' } });
