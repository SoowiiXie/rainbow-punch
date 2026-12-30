'use strict';
(() => {
  const editor = document.querySelector('[data-shop-editor]');
  if (!editor) return;
  async function save(form, deleting = false) {
    const status = form.querySelector('[data-shop-status]');
    const id = form.dataset.id;
    const body = deleting ? {} : Object.fromEntries(new FormData(form));
    if (id) Object.assign(body, { id, version: Number(form.dataset.version) });
    const buttons = [...form.querySelectorAll('button')];
    buttons.forEach(button => button.disabled = true);
    try {
      const response = await fetch('/api/friendly-shops', { method: deleting ? 'DELETE' : id ? 'PATCH' : 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(i18nError(data, t('common.cant_connect_try_again_later')));
      location.reload();
    } catch (error) {
      status.textContent = error.message;
      buttons.forEach(button => button.disabled = false);
    }
  }
  // 網址欄：離開欄位就檢查（和伺服器同一條規則：空白，或 http／https 網址）；改對了馬上收掉提示。
  function checkLink(input) {
    const value = input.value.trim();
    const good = !value || /^https?:/i.test(value) && URL.canParse(value);
    const note = input.closest('label').nextElementSibling;
    note.textContent = good ? '' : t('friendlyshops.link_invalid');
    note.hidden = good;
    input.setAttribute('aria-invalid', String(!good));
    return good;
  }
  // 直接按按鈕時不在離開欄位當下插提示，否則版面往下推、這一下會按空；交給送出時檢查。
  let onButton = false;
  editor.addEventListener('pointerdown', ({ target }) => { onButton = Boolean(target.closest('button')); });
  editor.addEventListener('keydown', () => { onButton = false; });
  editor.addEventListener('focusout', ({ target }) => { if (!onButton && target.matches('[data-shop-link]')) checkLink(target); });
  editor.addEventListener('input', ({ target }) => { if (target.matches('[data-shop-link][aria-invalid="true"]')) checkLink(target); });
  editor.addEventListener('submit', event => {
    if (!event.target.matches('[data-shop-form]')) return;
    event.preventDefault();
    const wrong = [...event.target.querySelectorAll('[data-shop-link]')].filter(input => !checkLink(input));
    if (wrong.length) { wrong[0].focus(); return; }
    save(event.target);
  });
  editor.addEventListener('click', event => {
    const button = event.target.closest('[data-shop-delete]');
    if (button && confirm(t('friendlyshops.confirm_delete'))) save(button.closest('form'), true);
  });
})();
