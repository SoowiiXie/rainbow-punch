'use strict';

(() => {
  const form = document.querySelector('[data-race-attachment-form]');
  if (!form) return;
  const fileInput = form.querySelector('input[type="file"][name="file"]');
  const status = document.querySelector('[data-race-attachment-status]');
  const state = document.querySelector('[data-race-attachment-state]');
  if (!fileInput || !status) return;

  const setStatus = (text, tone = 'success') => {
    status.textContent = text;
    status.dataset.tone = tone;
  };

  fileInput.addEventListener('change', async () => {
    if (!fileInput.files?.length || form.dataset.busy) return;
    form.dataset.busy = '1';
    const formData = new FormData(form);
    const controls = [fileInput];
    controls.forEach(control => { control.disabled = true; });
    setStatus('參賽個人照片上傳中…', 'neutral');
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        body: formData,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? '參賽個人照片上傳失敗，請稍後再試。');
      if (state) state.textContent = '✓ 已上傳照片。';
      setStatus('✓ 參賽個人照片已上傳。');
      fileInput.value = '';
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '參賽個人照片上傳失敗，請稍後再試。', 'error');
      fileInput.value = '';
    } finally {
      controls.forEach(control => { control.disabled = false; });
      delete form.dataset.busy;
    }
  });
})();
