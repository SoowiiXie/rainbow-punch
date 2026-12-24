
async function riverAdminSubmit(form, data, id, feedback) {
  switch (form.dataset.form) {
      case 'camera':
        await api('/admin/river', 'POST', { ...data, id: id || undefined, version: Number(form.dataset.version), active: Boolean(data.active) });
        await showCameras();
        message(t('river.camera_saved_public_page_will_use'));
        break;

  }
}

async function riverAdminClick(action, id, button) {
  switch (action) {
      case 'edit-camera':
      case 'clear-camera': {
        const editor = document.querySelector('#camera-editor');
        editor.innerHTML = cameraForm(session.cameras.find(camera => camera.id === id));
        editor.querySelector(id ? 'input' : 'summary').focus();
        break;
      }

  }
}
