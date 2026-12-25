// 後台「意見信箱」：需要 feedback 權限。匿名的意見伺服器本來就沒有身分資料，這裡只顯示「匿名」。
const feedbackView = { status: 'open', page: 1 };

async function showFeedback() {
  const panel = document.querySelector('#panel');
  const { items, open, total, page, pages } = await api('/admin/feedback?status=' + feedbackView.status + '&page=' + feedbackView.page);
  if (!panel.isConnected) return;
  if (page > pages) { feedbackView.page = pages; return showFeedback(); } // 最後一頁剛好都處理完
  const filter = (status, label) => `<button type="button" class="${feedbackView.status === status ? '' : 'subtle'}" data-action="feedback-filter" data-status="${status}" aria-pressed="${feedbackView.status === status}">${label}</button>`;
  const row = item => `<li><p class="audit-by">${dateText(item.date)} · ${item.nickname === null ? t('feedback.anonymous') : esc(item.nickname)}${item.handled ? ' · ' + t('feedback.handled') : ''}</p>
<p class="feedback-body">${esc(item.body)}</p><div class="admin-actions"><button type="button" class="subtle" data-action="feedback-handle" data-id="${esc(item.id)}" data-handled="${item.handled ? '' : 1}">${item.handled ? t('feedback.mark_open') : t('feedback.mark_handled')}</button></div></li>`;
  panel.innerHTML = `<section class="admin-card"><h2>${t('feedback.title')}</h2><p>${t('feedback.admin_text')}</p><div class="admin-actions" role="group" aria-label="${t('feedback.filter')}">${filter('open', t('feedback.filter_open', { count: open }))}${filter('all', t('feedback.filter_all', { count: total }))}</div>
${items.length ? `<ul class="admin-list">${items.map(row).join('')}</ul>` : `<p>${feedbackView.status === 'open' ? t('feedback.none_open') : t('feedback.none')}</p>`}
${pages > 1 ? `<div class="admin-actions"><button class="subtle" type="button" data-action="feedback-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${t('common.previous')}</button><span>${t('common.page_page_pages', { page, pages })}</span>
<button class="subtle" type="button" data-action="feedback-page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : ''}</section>`;
}

async function feedbackAdminClick(action, id, button) {
  switch (action) {
    case 'feedback-filter': Object.assign(feedbackView, { status: button.dataset.status, page: 1 }); break;
    case 'feedback-page': feedbackView.page = Number(button.dataset.page); break;
    case 'feedback-handle': await api('/admin/feedback/' + id, 'PATCH', { handled: Boolean(button.dataset.handled) }); break;
  }
  await showFeedback();
}
