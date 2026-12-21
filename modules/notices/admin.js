function noticeForm(notice = {}) {
  return `<form data-form="notice" data-id="${esc(notice.id)}" class="admin-form">
<label>標題<input name="title" maxlength="120" required value="${esc(notice.title)}"></label>
<label>內文<textarea name="body" rows="5" maxlength="3000" required>${esc(notice.body)}</textarea></label>
<div class="form-grid"><label>類型<select name="category">${labels.map(label => `<option ${notice.category === label ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>發布日期<input name="publish_date" type="date" required value="${esc(notice.publish_date || today())}"></label></div>
<label>適用主題<select name="audience">${audienceOptions.map(([value,label]) => `<option value="${value}"${notice.audience === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
<div class="form-grid"><label>外部連結<input name="link_url" type="url" maxlength="1500" placeholder="https://" value="${esc(notice.link_url)}"></label>
<label>連結按鈕文字<input name="link_label" maxlength="60" value="${esc(notice.link_label)}"></label></div>
<div class="form-grid"><label class="check"><input name="pinned" type="checkbox" ${notice.pinned ? 'checked' : ''}>置頂</label>
<label class="check"><input name="visible" type="checkbox" ${notice.visible ? 'checked' : ''}>顯示於首頁</label></div>
<small>顯示中的公告會於發布日期到達後登上首頁。</small>
<div class="admin-actions"><button>${notice.id ? '儲存變更' : '新增公告'}</button>
${notice.id ? '<button type="button" class="subtle" data-action="clear-notice">取消編輯</button>' : ''}</div></form>`;
}

async function showNotices() {
  const panel = document.querySelector('#panel');
  const { notices } = await api('/admin/notices');
  if (!panel.isConnected) return;
  session.notices = notices;
  panel.innerHTML = `<section class="admin-card" id="editor"><h2>新增公告</h2>${noticeForm()}</section>
<section class="admin-card"><h2>公告列表</h2>${session.notices.length ? `<ul class="admin-list">${session.notices.map(n => `<li>
<strong>${esc(n.title)}</strong><p>${esc(n.category)} · ${esc(audienceOptions.find(([value]) => value === n.audience)?.[1])} · ${esc(n.publish_date)} · ${n.visible ? (n.publish_date <= today() ? '公開' : '預定發布') : '隱藏'}${n.pinned ? ' · 置頂' : ''}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-notice" data-id="${n.id}">編輯</button>
<button type="button" class="danger" data-action="delete-notice" data-id="${n.id}">刪除</button></div></li>`).join('')}</ul>` : '<p>還沒有公告。</p>'}</section>`;
}

function editNotice(notice) {
  const editor = document.querySelector('#editor');
  editor.innerHTML = `<h2>${notice.id ? '編輯公告' : '新增公告'}</h2>${noticeForm(notice)}`;
  editor.querySelector('input').focus();
}


