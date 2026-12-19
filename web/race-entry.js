'use strict';

(() => {
  const form = document.querySelector('[data-race-attachment-form]');
  if (!form) return;
  const fileInput = form.querySelector('input[type="file"][name="file"]');
  const fieldSelect = form.querySelector('select[name="field_id"]');
  const status = document.querySelector('[data-race-attachment-status]');
  const list = document.querySelector('[data-race-attachment-list]');
  const empty = document.querySelector('[data-race-attachment-empty]');
  if (!fileInput || !status) return;

  const setStatus = (text, tone = 'success') => {
    status.textContent = text;
    status.dataset.tone = tone;
  };

  const appendAttachment = attachment => {
    if (!list || !attachment) return;
    empty?.remove();
    const item = document.createElement('li');
    const name = document.createElement('strong');
    name.textContent = attachment.filename;
    const detail = document.createElement('p');
    const fieldLabel = fieldSelect?.value
      ? fieldSelect.selectedOptions[0]?.textContent : '';
    detail.textContent = attachment.content_type + ' · ' +
      Math.max(1, Math.round(attachment.size / 1024)) + ' KB' +
      (fieldLabel ? ' · ' + fieldLabel : '');
    item.append(name, detail);
    if (attachment.content_type?.startsWith('image/')) {
      const view = document.createElement('a');
      view.href = '/race-entry/attachments/' + attachment.id + '?inline=1';
      view.target = '_blank';
      view.rel = 'noopener';
      const thumb = document.createElement('img');
      thumb.className = 'attachment-thumb';
      thumb.src = view.href;
      thumb.alt = attachment.filename + ' 預覽';
      thumb.loading = 'lazy';
      view.append(thumb);
      item.append(view);
    }
    const actions = document.createElement('div');
    actions.className = 'admin-actions';
    const download = document.createElement('a');
    download.className = 'button subtle';
    download.href = '/race-entry/attachments/' + attachment.id;
    download.download = '';
    download.textContent = '下載';
    const deleteForm = document.createElement('form');
    deleteForm.method = 'post';
    deleteForm.action = '/race-entry/attachments/' + attachment.id + '/delete';
    const deleteButton = document.createElement('button');
    deleteButton.className = 'danger';
    deleteButton.textContent = '刪除附件';
    deleteForm.append(deleteButton);
    actions.append(download, deleteForm);
    item.append(actions);
    list.append(item);
  };

  fileInput.addEventListener('change', async () => {
    if (!fileInput.files?.length || form.dataset.busy) return;
    form.dataset.busy = '1';
    const formData = new FormData(form);
    const controls = [fileInput, fieldSelect].filter(Boolean);
    controls.forEach(control => { control.disabled = true; });
    setStatus('附件上傳中…', 'neutral');
    try {
      const response = await fetch(form.action, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { Accept: 'application/json' },
        body: formData,
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? '附件上傳失敗，請稍後再試。');
      appendAttachment(body.attachment);
      setStatus('✓ 附件已上傳。');
      fileInput.value = '';
    } catch (error) {
      setStatus(error instanceof Error ? error.message : '附件上傳失敗，請稍後再試。', 'error');
      fileInput.value = '';
    } finally {
      controls.forEach(control => { control.disabled = false; });
      delete form.dataset.busy;
    }
  });
})();
