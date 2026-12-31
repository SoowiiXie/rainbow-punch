const noticeScopeOptions = [['public',t('notices.public_everyone'),t('notices.public')],['member',t('notices.team_logged_in_members_staff'),t('common.team_notice')],['staff',t('notices.staff_staff_only'),t('notices.staff_notice')]];
function noticeForm(notice = {}) {
  return `<form data-form="notice" data-id="${esc(notice.id)}" class="admin-form">
<label>${t('notices.title')}<input name="title" maxlength="120" required value="${esc(notice.title)}"></label>
<label>${t('notices.text')}<textarea name="body" rows="5" maxlength="3000" required>${esc(notice.body)}</textarea></label>
<div class="form-grid"><label>${t('notices.category')}<select name="category">${categoryOptions(session.noticeCategories, notice.category, 'name')}</select></label>
<label>${t('notices.publish_date')}<input name="publish_date" type="date" required value="${esc(notice.publish_date || today())}"></label></div>
<label>${t('notices.show_until')}<input name="end_date" type="date" value="${esc(notice.end_date)}"></label>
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

// 與隊員公告的有效日期定義一致：發布當天與截止當天都算顯示中。
const noticeAdminStatus = (n, date) => !n.visible ? 'hidden' : n.publish_date > date ? 'scheduled' : n.end_date && n.end_date < date ? 'ended' : 'active';
function noticeAdminGroups(notices, date = today()) {
  const groups = [['active', t('notices.showing_now')], ['scheduled', t('notices.scheduled')], ['ended', t('notices.ended')], ['hidden', t('notices.hidden')]];
  return groups.map(([status, label]) => {
    const group = notices.filter(n => noticeAdminStatus(n, date) === status);
    const { items, page, pages, total } = paginateMembers(group, session.noticePages[status] ?? 1, 10);
    session.noticePages[status] = page;
    if (!total) return '';
    const controls = pages > 1 ? `<div class="admin-actions"><button class="subtle" type="button" data-action="notice-page" data-group="${status}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${t('common.previous')}</button><span>${t('common.page_page_pages', { page, pages })}</span><button class="subtle" type="button" data-action="notice-page" data-group="${status}" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : '';
    return adminFoldGroup('notices:' + status, label + punct.open + total + punct.close,
      '<ul class="admin-list admin-fold-list">' + items.map(n => `<li><details class="admin-fold-row" ${adminFoldAttrs('notice:' + n.id)}><summary><strong>${esc(n.title)}</strong> ${n.pinned ? '<span class="admin-tag">' + t('common.pinned') + '</span>' : ''}<span class="admin-fold-meta">${esc(noticeScopeOptions.find(([value]) => value === n.viewer_scope)?.[2])} · ${esc(n.category)} · ${dateText(n.publish_date)}</span></summary>
<div class="admin-fold-body">${n.end_date ? '<p>' + t('notices.until_date', { date: esc(dateText(n.end_date)) }) + '</p>' : ''}
<p class="pre-wrap">${esc(n.body)}</p><div class="admin-actions"><button type="button" class="subtle" data-action="edit-notice" data-id="${esc(n.id)}">${t('common.edit')}</button>
<button type="button" class="danger" data-action="delete-notice" data-id="${esc(n.id)}">${t('notices.delete')}</button></div></div></details></li>`).join('') + '</ul>' + controls, status === 'active');
  }).join('') || '<p>' + t('notices.no_notices_yet') + '</p>';
}

function renderNotices() {
  const target = document.querySelector('#notice-results');
  if (target) target.innerHTML = noticeAdminGroups(session.notices);
}

async function showNotices() {
  const panel = document.querySelector('#panel');
  const { notices, categories } = await api('/admin/notices');
  if (!panel.isConnected || session.tab !== 'notices') return;
  session.notices = notices;
  session.noticeCategories = categories;
  panel.innerHTML = `<section class="admin-card" id="editor">${adminAdd(t('common.add_notice'), noticeForm())}</section>
<section class="admin-card"><h2>${t('notices.notice_list')}</h2><div id="notice-results">${noticeAdminGroups(notices)}</div></section>${categoryCard('notices', categories, t('notices.renaming_also_updates_notices_use_category'))}`;
}

function editNotice(notice) {
  const editor = document.querySelector('#editor');
  if (!notice.id) { editor.innerHTML = adminAdd(t('common.add_notice'), noticeForm()); return editor.querySelector('summary').focus(); }
  editor.innerHTML = `<h2>${t('notices.edit_notice')}</h2>${noticeForm(notice)}${translationCard('notice', notice.id)}`;
  editor.querySelector('input').focus();
  void loadTranslations('notice', notice.id).catch(handleError);
}


