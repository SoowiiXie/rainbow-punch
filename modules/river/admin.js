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
  return camera.id ? form : adminAdd(t('common.add_camera'), form);
}

async function showCameras() {
  const panel = document.querySelector('#panel');
  const { cameras } = await api('/admin/river');
  if (!panel.isConnected || session.tab !== 'river') return;
  session.cameras = cameras;
  panel.innerHTML = `<section class="admin-card" id="camera-editor">${cameraForm()}</section>
  <section class="admin-card"><div class="section-head"><h2>${t('river.current_cameras')} ${punct.open}${cameras.length}${punct.close}</h2>
  <a href="/river">${t('river.view_public_river_page')}</a></div>
  ${cameras.length ? '<ul class="admin-list admin-fold-list">' + cameras.map(camera =>
    `<li><details class="admin-fold-row" ${adminFoldAttrs('camera:' + camera.id)}><summary><strong>${esc(camera.location === camera.name ? camera.name : camera.location + ' · ' + camera.name)}</strong>
    <span class="admin-fold-meta">${camera.active ? esc(cameraModeLabels[camera.mode]) : `<span class="admin-tag">${t('common.inactive_2')}</span> · ${esc(cameraModeLabels[camera.mode])}`}</span></summary>
    <div class="admin-fold-body">${cameraForm(camera)}</div></details></li>`).join('') + '</ul>' :
    '<p>' + t('river.no_cameras_yet') + '</p>'}</section>`;
}

