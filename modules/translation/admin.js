// 後台的翻譯區塊，公告與活動共用。放一個 translationCard(類型, id)，再呼叫 loadTranslations() 即可。
const translationCheckbox = () => `<label class="check"><input type="checkbox" name="translate" checked>${t('translation.also_translate')}</label><small>${t('translation.sent_to_cloudflare_check_no_personal_data')}</small>`;
const translationCard = (type, id) => `<div data-translation-card data-type="${type}" data-id="${esc(id)}"><h2>${t('translation.translations')}</h2><p>${t('translation.how_it_works')}</p><div data-translation-list></div></div>`;
const translationCardOf = (type, id) => document.querySelector(`[data-translation-card][data-type="${type}"][data-id="${id}"]`);
const translationPath = card => '/admin/translations/' + card.dataset.type + '/' + card.dataset.id;

function translationStatus({ status, origin, needs_review, error }) {
  if (status === 'done') return needs_review ? t('translation.done_needs_check') : origin === 'staff' ? t('translation.done_edited') : t('translation.done');
  if (status === 'pending') return error === 'quota' ? t('translation.waiting_for_quota') : error ? t('translation.waiting_to_retry') : t('translation.in_progress');
  if (status === 'failed') return { quota: t('translation.failed_quota'), output: t('translation.failed_output') }[error] ?? t('translation.failed');
  return status === 'outdated' ? t('translation.outdated') : t('translation.none');
}
const translationEdited = card => [...card.querySelectorAll('input,textarea')].some(field => field.value !== field.defaultValue);
function drawTranslations(card, state) {
  // 重畫會清掉還沒儲存的修改；自動更新前由呼叫端以 translationEdited() 確認。
  card.translationState = state;
  const opened = new Set([...card.querySelectorAll('details[open]')].map(item => item.dataset.language));
  const missing = state.translations.some(item => ['none', 'outdated', 'failed'].includes(item.status));
  card.querySelector('[data-translation-list]').innerHTML = `${missing ? `<div class="admin-actions"><button type="button" data-action="translation-generate">${t('translation.generate_missing')}</button></div>` : ''}
${state.translations.map(item => `<details class="member-optional" data-language="${item.language}" ${opened.has(item.language) ? 'open' : ''}><summary>${esc(item.name)} <span class="admin-tag">${translationStatus(item)}</span></summary>
<form class="admin-form" data-form="translation" data-language="${item.language}" data-version="${item.version}">
${item.status === 'outdated' ? `<p><small>${t('translation.outdated_explained')}</small></p>` : ''}
<label>${t('translation.translated_title')}<input name="title" maxlength="400" required value="${esc(item.title)}"></label>
${state.source.body ? `<label>${t('translation.translated_text')}<textarea name="body" rows="6" maxlength="12000" required>${esc(item.body)}</textarea></label>` : ''}
<div class="admin-actions"><button>${t('translation.save_edit')}</button><button type="button" class="subtle" data-action="translation-regenerate" data-id="${item.language}" ${item.status === 'pending' ? 'disabled' : ''}>${t('translation.generate_again')}</button>
${item.version ? `<button type="button" class="danger" data-action="translation-remove" data-id="${item.language}">${t('translation.remove')}</button>` : ''}</div></form></details>`).join('')}`;
}
// 處理中時每 5 秒更新一次，最多 3 分鐘；其餘由排程完成，重新開啟就看得到。
async function loadTranslations(type, id, until = Date.now() + 180000) {
  const card = translationCardOf(type, id);
  if (!card) return;
  const state = await api(translationPath(card));
  if (!card.isConnected) return;
  if (!translationEdited(card)) drawTranslations(card, state);
  if (state.translations.some(item => item.status === 'pending' && !item.error) && Date.now() < until) setTimeout(() => { void loadTranslations(type, id, until).catch(() => {}); }, 5000);
}

// 儲存原文時由伺服器安排翻譯；僅回報結果，不另發請求。
function translationSaveMessage(status) {
  if (status === 'queued') return ' ' + t('translation.translating_now');
  const reason = { private: t('translation.looks_like_personal_data'), unavailable: t('translation.service_not_set_up'), failed: t('common.cant_connect_try_again_later') }[status];
  return reason ? ' ' + t('translation.saved_but_not_translated', { reason }) : '';
}

// 送出翻譯。不等待結果就回到畫面；原文已經儲存，翻譯失敗只會顯示訊息。
async function generateTranslations(type, id, options = {}) {
  const sending = api('/admin/translations/' + type + '/' + id, 'POST', { confirmed: true, ...options });
  setTimeout(() => { void loadTranslations(type, id).catch(() => {}); }, 800);
  try {
    const state = await sending;
    const card = translationCardOf(type, id);
    if (card && !translationEdited(card)) drawTranslations(card, state);
    const done = state.translations.filter(item => item.status === 'done').length;
    message(done === state.translations.length ? t('translation.all_done') : t('translation.partly_done', { done, total: state.translations.length }), done < state.translations.length);
  } catch (error) { message(t('translation.saved_but_not_translated', { reason: error instanceof ApiError ? error.message : t('common.cant_connect_try_again_later') }), true); }
}

async function translationAdminSubmit(form, data) {
  const card = form.closest('[data-translation-card]');
  const { source } = card.translationState;
  drawTranslations(card, await api(translationPath(card), 'PUT', { ...data, language: form.dataset.language, version: Number(form.dataset.version), source }));
  message(t('translation.edit_saved'));
}
async function translationAdminClick(action, language, button) {
  const card = button.closest('[data-translation-card]');
  const { type, id } = card.dataset;
  if (action === 'translation-remove') {
    const { version } = card.translationState.translations.find(item => item.language === language);
    if (!confirm(t('translation.confirm_remove'))) return;
    drawTranslations(card, await api(translationPath(card), 'DELETE', { language, version }));
    message(t('translation.removed'));
    return;
  }
  const edited = action === 'translation-regenerate' && card.translationState.translations.find(item => item.language === language).origin === 'staff';
  if (!confirm((edited ? t('translation.will_replace_edit') : '') + t('translation.confirm_send'))) return;
  await generateTranslations(type, id, action === 'translation-regenerate' ? { languages: [language], regenerate: true } : {});
}
