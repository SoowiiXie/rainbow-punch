const cameraModeLabels = { embed: t('river.embedded_live_video'), image: t('river.still_image'), link: t('common.external_link'), pending: t('river.added') };

function cameraForm(camera = {}) {
  const mode = camera.mode ?? 'pending';
  const textbox = (key, label, type = 'text', required = false) =>
    `<label>${label}<input name="${key}" type="${type}" value="${esc(camera[key])}" maxlength="${type === 'url' ? 1000 : 100}" ${required ? 'required' : ''}></label>`;
  const form = `<form class="admin-form" data-form="camera" data-id="${esc(camera.id)}" data-version="${esc(camera.version)}">
    <div class="form-grid">
      ${textbox('location', t('common.practice_location'), 'text', true)}${textbox('name', t('river.camera_name'), 'text', true)}
      ${textbox('source_name', t('common.source_name'))}${textbox('source_code', t('river.camera_id'))}
      ${textbox('provider', t('river.image_provider'))}
      <label>${t('river.display')}<select name="mode">${Object.entries(cameraModeLabels).map(([key, value]) =>
        `<option value="${key}" ${key === mode ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
      ${textbox('image_url', t('river.image_youtube_embed_url'), 'url')}${textbox('watch_url', t('river.external_viewing_url'), 'url')}
      ${textbox('backup_url', t('river.backup_viewing_url'), 'url')}
      <label>${t('common.order')}<input name="sort_order" type="number" min="0" max="9999" step="1" value="${camera.sort_order ?? 100}" required></label>
    </div>
    <label>${t('river.public_description')}<textarea name="description" maxlength="600" rows="3">${esc(camera.description)}</textarea></label>
    <label class="check"><input type="checkbox" name="active" ${camera.active ?? true ? 'checked' : ''}>${t('river.active_shown_on_river_page')}</label>
    <small>${t('river.addresses_must_use_https_for_live')}</small>
    <div class="admin-actions"><button>${t('river.save_camera')}</button>${camera.id ? '<button class="subtle" type="button" data-action="clear-camera">' + t('common.cancel_editing') + '</button>' : ''}</div>
  </form>`;
  return camera.id ? `<h2>${t('common.edit_camera')}</h2>${form}` : adminAdd(t('common.add_camera'), form);
}

async function showCameras() {
  const panel = document.querySelector('#panel');
  const { cameras } = await api('/admin/river');
  if (!panel.isConnected) return;
  session.cameras = cameras;
  panel.innerHTML = `<section class="admin-card" id="camera-editor">${cameraForm()}</section>
  <section class="admin-card"><div class="section-head"><h2>${t('river.current_cameras')}</h2>
  <a href="/river">${t('river.view_public_river_page')}</a></div>
  ${session.cameras.length ? '<ul class="admin-list">' + session.cameras.map(camera =>
    `<li><strong>${esc(camera.location)} · ${esc(camera.name)}</strong>
    <p>${camera.active ? t('common.active') : t('common.inactive_2')} ${t('river.camera_mode_labels_order_sort_order', { camera_mode_labels: esc(cameraModeLabels[camera.mode]), sort_order: camera.sort_order })}</p>
    <button class="subtle" type="button" data-action="edit-camera" data-id="${esc(camera.id)}">${t('common.edit')}</button></li>`).join('') + '</ul>' :
    '<p>' + t('river.no_cameras_yet') + '</p>'}</section>`;
}

