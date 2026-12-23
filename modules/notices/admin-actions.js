
async function noticesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'notice':
        data.pinned = Boolean(data.pinned);
        data.visible = Boolean(data.visible);
        await api('/admin/notices' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        await showNotices();
        message(id ? t('notices.notice_updated') : t('notices.notice_added'));
        break;

  }
}

async function noticesAdminClick(action, id, button) {
  switch (action) {
      case 'edit-notice':
        editNotice(session.notices.find(n => n.id === id));
        break;
      case 'clear-notice':
        editNotice({});
        break;
      case 'delete-notice':
        if (confirm(t('notices.delete_notice'))) {
          await api('/admin/notices/' + id, 'DELETE');
          await showNotices();
          message(t('notices.notice_deleted'));
        }
        break;

  }
}
