
async function noticesAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'notice':
        data.pinned = Boolean(data.pinned);
        data.visible = Boolean(data.visible);
        await api('/admin/notices' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        await showNotices();
        message(id ? '公告已更新。' : '公告已新增。');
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
        if (confirm('確定要刪除這則公告？')) {
          await api('/admin/notices/' + id, 'DELETE');
          await showNotices();
          message('公告已刪除。');
        }
        break;

  }
}
