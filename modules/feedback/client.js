'use strict';

// /feedback 的表單。沒有預設匿名或具名，要自己選；選了之後說明與送出按鈕都會寫清楚是哪一種。內容只留在畫面上，不存草稿。
(() => {
  const root = document.querySelector('#feedback-app');
  if (!root) return;
  const limit = 2000;
  const choice = (value, label, text) => `<label class="feedback-choice"><input type="radio" name="identity" value="${value}" required><span><strong>${label}</strong>${text}</span></label>`;

  function showForm() {
    root.innerHTML = `<section class="admin-card"><form class="admin-form"><label>${t('feedback.label')}<textarea name="text" rows="8" maxlength="${limit}" required></textarea></label>
<p class="feedback-count"><small data-count></small></p>
<p class="feedback-note"><small>${t('feedback.ai_note')}</small></p>
<fieldset><legend>${t('feedback.how')}</legend>${choice('anonymous', t('feedback.anonymous'), t('feedback.anonymous_text'))}${choice('named', t('feedback.named'), t('feedback.named_text'))}</fieldset>
<p class="feedback-status" data-status role="status" aria-live="polite"></p><div class="admin-actions"><button>${t('feedback.send')}</button></div></form></section>`;
    const form = root.querySelector('form'), button = form.querySelector('button'), status = form.querySelector('[data-status]');
    const update = () => {
      const { value } = form.elements.identity;
      button.textContent = value === 'anonymous' ? t('feedback.send_anonymous') : value === 'named' ? t('feedback.send_named') : t('feedback.send');
      form.querySelector('[data-count]').textContent = t('feedback.count', { count: [...form.elements.text.value].length, limit });
    };
    form.addEventListener('input', update);
    form.addEventListener('submit', async event => {
      event.preventDefault();
      button.disabled = true;
      status.textContent = '';
      let response, data = {};
      try {
        response = await fetch('/api/feedback', { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: form.elements.text.value, anonymous: form.elements.identity.value === 'anonymous' }) });
        data = await response.json();
      } catch { /* 連不上，用下面的通用訊息；內容留在畫面上 */ }
      if (response?.ok) return showDone();
      status.textContent = i18nError(data, t('common.cant_connect_try_again_later'));
      button.disabled = false;
    });
    update();
  }

  function showDone() {
    root.innerHTML = `<section class="admin-card" role="status" tabindex="-1"><h2>${t('feedback.received')}</h2><p>${t('feedback.received_text')}</p><div class="admin-actions"><a class="button dark" href="/home">${t('common.back_member_home')}</a><button type="button" class="subtle">${t('feedback.another')}</button></div></section>`;
    root.querySelector('button').addEventListener('click', showForm);
    root.firstElementChild.focus();
  }
  showForm();
})();
