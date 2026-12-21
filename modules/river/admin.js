const cameraModeLabels = { embed: '直播嵌入', image: '靜態影像', link: '外部連結', pending: '待補' };

function cameraForm(camera = {}) {
  const mode = camera.mode ?? 'pending';
  const textbox = (key, label, type = 'text', required = false) =>
    `<label>${label}<input name="${key}" type="${type}" value="${esc(camera[key])}" maxlength="${type === 'url' ? 1000 : 100}" ${required ? 'required' : ''}></label>`;
  return `<h2>${camera.id ? '修改攝影機' : '新增攝影機'}</h2>
  <form class="admin-form" data-form="camera" data-id="${esc(camera.id)}" data-version="${esc(camera.version)}">
    <div class="form-grid">
      ${textbox('location', '練習地點', 'text', true)}${textbox('name', '攝影機名稱', 'text', true)}
      ${textbox('source_name', '來源名稱')}${textbox('source_code', '攝影機識別碼')}
      ${textbox('provider', '影像提供機關')}
      <label>呈現方式<select name="mode">${Object.entries(cameraModeLabels).map(([key, value]) =>
        `<option value="${key}" ${key === mode ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
      ${textbox('image_url', '影像或 YouTube 嵌入網址', 'url')}${textbox('watch_url', '外部觀看網址', 'url')}
      ${textbox('backup_url', '備援觀看網址', 'url')}
      <label>排序<input name="sort_order" type="number" min="0" max="9999" step="1" value="${camera.sort_order ?? 100}" required></label>
    </div>
    <label>公開說明<textarea name="description" maxlength="600" rows="3">${esc(camera.description)}</textarea></label>
    <label class="check"><input type="checkbox" name="active" ${camera.active ?? true ? 'checked' : ''}>啟用並顯示於河道監控頁面</label>
    <small>網址須使用 HTTPS。直播請填 YouTube 的 /embed/ 網址。排在前面的來源使用較小的排序數字。</small>
    <div class="admin-actions"><button>儲存攝影機</button>${camera.id ? '<button class="subtle" type="button" data-action="clear-camera">取消編輯</button>' : ''}</div>
  </form>`;
}

async function showCameras() {
  const panel = document.querySelector('#panel');
  const { cameras } = await api('/admin/river');
  if (!panel.isConnected) return;
  session.cameras = cameras;
  panel.innerHTML = `<section class="admin-card" id="camera-editor">${cameraForm()}</section>
  <section class="admin-card"><div class="section-head"><h2>現有攝影機</h2>
  <a href="/river${campaignAdmin ? '?theme=campaign' : ''}">查看公開河道頁面</a></div>
  ${session.cameras.length ? '<ul class="admin-list">' + session.cameras.map(camera =>
    `<li><strong>${esc(camera.location)} · ${esc(camera.name)}</strong>
    <p>${camera.active ? '啟用' : '停用'} · ${esc(cameraModeLabels[camera.mode])} · 排序 ${camera.sort_order}</p>
    <button class="subtle" type="button" data-action="edit-camera" data-id="${esc(camera.id)}">編輯</button></li>`).join('') + '</ul>' :
    '<p>還沒有攝影機。</p>'}</section>`;
}

