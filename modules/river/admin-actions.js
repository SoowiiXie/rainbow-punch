
async function riverAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'camera':
        await api('/admin/river', 'POST', { ...data, id: id || undefined, version: Number(form.dataset.version), active: Boolean(data.active) });
        if (id) adminFoldState.set('camera:' + id, false);
        await showCameras();
        message(t('river.camera_saved_public_page_will_use'));
        break;

  }
}

async function riverAdminClick(action, id, button) {
  switch (action) {
      case 'clear-camera': {
        const row = button.closest('.admin-fold-row');
        if (!row) return;
        button.closest('form').reset();
        adminFoldState.set(row.dataset.adminFold, false);
        row.open = false;
        break;
      }

  }
}
