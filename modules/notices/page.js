// 全部公告頁的外框；內容由 client.js 登入後向 API 取得，從 LINE 點進來也一樣。
const noticesPage = t => `<link rel="stylesheet" href="/notices.css"><main id="main" class="section wrap member-page notices-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p><h1>${t('notices.all_notices')}</h1>
<div id="notices-app">${siteLoading(t('common.loading'))}</div><noscript>${t('common.enable_javascript')}</noscript></main>`;
