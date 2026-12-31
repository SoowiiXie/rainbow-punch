
async function noticesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'notice':
        data.pinned = Boolean(data.pinned);
        data.visible = Boolean(data.visible);
        data.notify = Boolean(data.notify);
        {
          const { translate, ...fields } = data;
          if (!fields.notify) delete fields.notify;
          const saved = await api('/admin/notices' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', fields);
          await showNotices();
          message((id ? t('notices.notice_updated') : t('notices.notice_added')) + (!fields.notify ? '' : saved.notified ? t('notices.notified_count', { count: saved.notified }) : t('notices.not_notified')) + (translate ? t('translation.translating_now') : ''));
          if (translate) void generateTranslations('notice', id || saved.id);
        }
        break;

  }
}

async function noticesAdminClick(action, id, button) {
  switch (action) {
      case 'notice-page':
        session.noticePages[button.dataset.group] = Number(button.dataset.page);
        adminFoldState.set('notices:' + button.dataset.group, true);
        renderNotices();
        break;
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
