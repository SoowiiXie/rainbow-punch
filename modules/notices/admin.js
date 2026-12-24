const noticeScopeOptions = [['public',t('notices.public_everyone'),t('notices.public')],['member',t('notices.team_logged_in_members_staff'),t('common.team_notice')],['staff',t('notices.staff_staff_only'),t('notices.staff_notice')]];
function noticeForm(notice = {}) {
  return `<form data-form="notice" data-id="${esc(notice.id)}" class="admin-form">
<label>${t('notices.title')}<input name="title" maxlength="120" required value="${esc(notice.title)}"></label>
<label>${t('notices.text')}<textarea name="body" rows="5" maxlength="3000" required>${esc(notice.body)}</textarea></label>
<div class="form-grid"><label>${t('notices.category')}<select name="category">${categoryOptions(session.noticeCategories, notice.category, 'name')}</select></label>
<label>${t('notices.publish_date')}<input name="publish_date" type="date" required value="${esc(notice.publish_date || today())}"></label></div>
<label>${t('notices.show_until')}<input name="end_date" type="date" value="${esc(notice.id ? notice.end_date : noticeDefaultEnd(today(), today()))}"${notice.id ? '' : ' data-notice-end'}></label>
<small>${t('notices.show_until_hint')}</small>
<label>${t('notices.visible')}<select name="viewer_scope">${noticeScopeOptions.map(([value,label]) => `<option value="${value}"${(notice.viewer_scope ?? 'member') === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
<div class="form-grid"><label>${t('common.external_link')}<input name="link_url" type="url" maxlength="1500" placeholder="https://" value="${esc(notice.link_url)}"></label>
<label>${t('notices.link_button_text')}<input name="link_label" maxlength="60" value="${esc(notice.link_label)}"></label></div>
<div class="form-grid"><label class="check"><input name="pinned" type="checkbox" ${notice.pinned ? 'checked' : ''}>${t('common.pinned')}</label>
<label class="check"><input name="visible" type="checkbox" ${!notice.id || notice.visible ? 'checked' : ''}>${t('notices.show_notice')}</label></div>
<small>${t('notices.active_notices_shown_chosen_audience_from')}</small>
${translationCheckbox()}
<label class="check"><input name="notify" type="checkbox"${notice.id ? '' : ' checked'}>${t('notices.notify_after_saving')}</label>
<small>${t('notices.notify_hint')}</small>
<div class="admin-actions"><button>${notice.id ? t('common.save_changes') : t('common.add_notice')}</button>
${notice.id ? '<button type="button" class="subtle" data-action="clear-notice">' + t('common.cancel_editing') + '</button>' : ''}</div></form>`;
}

async function showNotices() {
  const panel = document.querySelector('#panel');
  const { notices, categories } = await api('/admin/notices');
  if (!panel.isConnected) return;
  session.notices = notices;
  session.noticeCategories = categories;
  panel.innerHTML = `<section class="admin-card" id="editor">${adminAdd(t('common.add_notice'), noticeForm())}</section>
<section class="admin-card"><h2>${t('notices.notice_list')}</h2>${session.notices.length ? `<ul class="admin-list">${session.notices.map(n => `<li>
<strong>${esc(n.title)}</strong><p>${esc(noticeScopeOptions.find(([value]) => value === n.viewer_scope)?.[2])} · ${esc(n.category)} · ${esc(n.publish_date)} · ${!n.visible ? t('notices.hidden') : n.publish_date > today() ? t('notices.scheduled') : n.end_date && n.end_date < today() ? t('notices.expired') : t('common.published')}${n.end_date ? ' · ' + t('notices.until_date', { date: esc(n.end_date) }) : ''}${n.pinned ? ' · ' + t('common.pinned') : ''}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-notice" data-id="${n.id}">${t('common.edit')}</button>
<button type="button" class="danger" data-action="delete-notice" data-id="${n.id}">${t('notices.delete')}</button></div></li>`).join('')}</ul>` : '<p>' + t('notices.no_notices_yet') + '</p>'}</section>${categoryCard('notices', categories, t('notices.renaming_also_updates_notices_use_category'))}`;
}

// 新公告改發布日期時，還沒自己改過的下架日期跟著往後一個月。由 shared/admin-router.js 的共用 change 事件呼叫。
function noticeAdminChange(target) {
  const form = target.closest?.('form[data-form="notice"]');
  if (!form) return;
  if (target.name === 'end_date') delete target.dataset.noticeEnd;
  const end = form.querySelector('[data-notice-end]');
  if (end && target.name === 'publish_date' && target.value) end.value = noticeDefaultEnd(target.value, today());
}

function editNotice(notice) {
  const editor = document.querySelector('#editor');
  if (!notice.id) { editor.innerHTML = adminAdd(t('common.add_notice'), noticeForm()); return editor.querySelector('summary').focus(); }
  editor.innerHTML = `<h2>${t('notices.edit_notice')}</h2>${noticeForm(notice)}${translationCard('notice', notice.id)}`;
  editor.querySelector('input').focus();
  void loadTranslations('notice', notice.id).catch(handleError);
}


