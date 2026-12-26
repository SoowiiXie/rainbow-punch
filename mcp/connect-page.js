// 連接 AI 的外框；內容由 connect-client.js 顯示。從 AI 的網站跳過來時瀏覽器不帶登入 Cookie，所以是否登入一律由前端再問一次。
const connectPage = t => `<main id="main" class="section wrap member-page"><p class="page-back"><a href="/central">${t('connect.back')}</a></p><h1>${t('connect.title')}</h1><div id="connect-app">${siteLoading(t('common.loading'))}</div><noscript>${t('common.enable_javascript')}</noscript></main>`;
