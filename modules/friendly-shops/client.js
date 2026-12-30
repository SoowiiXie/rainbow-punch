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
  editor.addEventListener('submit', event => {
    if (!event.target.matches('[data-shop-form]')) return;
    event.preventDefault();
    save(event.target);
  });
  editor.addEventListener('click', event => {
    const button = event.target.closest('[data-shop-delete]');
    if (button && confirm(t('friendlyshops.confirm_delete'))) save(button.closest('form'), true);
  });
})();
