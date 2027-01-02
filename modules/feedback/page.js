// 意見信箱的外框；內容由 client.js 顯示。登入的人才會收到，訪客只看到登入連結。
const feedbackPage = (viewer, t) => viewer === 'guest'
  ? `<main id="main" class="section wrap member-page" data-login-needed><h1>${t('feedback.title')}</h1><section class="admin-card"><p>${t('feedback.log_in')}</p><div class="admin-actions"><a class="button dark" href="/home?next=/feedback">${t('common.log_in')}</a></div></section></main>`
  : `<link rel="stylesheet" href="/feedback.css"><main id="main" class="section wrap member-page feedback-page"><p class="page-back"><a href="/home">${t('common.back_member_home')}</a></p>${pageHead('feedback', t('feedback.title'))}<div id="feedback-app">${siteLoading(t('common.loading'))}</div><noscript>${t('common.enable_javascript')}</noscript></main>`;
