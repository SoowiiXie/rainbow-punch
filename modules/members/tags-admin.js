// 隊員標籤的後台畫面：隊員清單的「貼標籤」、單一隊員的標籤、排船板共用的標籤小標。只有幹部看得到，隊員頁面不可使用。
// 點人會立刻變色，0.5 秒內的變動合併成一次送出，只送有變動的人。
const memberTagState = { tags: [], colors: [], open: false, id: null, query: '', only: false, editing: false, pending: new Map(), sending: false, timer: 0 };
const memberTagColorNames = { blue: t('members.tag_blue'), green: t('members.tag_green'), yellow: t('members.tag_yellow'), orange: t('members.tag_orange'), red: t('members.tag_red'), pink: t('members.tag_pink'), purple: t('members.tag_purple'), gray: t('members.tag_gray') };
// 小標一定寫出名稱，不能只靠顏色分辨。
const memberTagChip = tag => `<span class="member-tag" data-tag-color="${esc(tag.color)}">${esc(tag.name)}</span>`;
const activeMemberTags = () => memberTagState.tags.filter(tag => tag.active);
const tagsOfMember = id => activeMemberTags().filter(tag => tag.member_ids.includes(id));
const memberTagChips = id => { const tags = tagsOfMember(id); return tags.length ? `<span class="member-tags">${tags.map(memberTagChip).join('')}</span>` : ''; };
const resetMemberTags = () => { clearTimeout(memberTagState.timer); Object.assign(memberTagState, { tags: [], colors: [], open: false, id: null, query: '', only: false, editing: false, pending: new Map(), sending: false }); };

function setMemberTags({ tags, colors }) {
  Object.assign(memberTagState, { tags, colors });
  // 伺服器回來時可能又點了別人，還沒送出的先照畫面上的。
  for (const [id, changes] of memberTagState.pending) for (const [member, wanted] of changes) markMemberTag(tags.find(tag => tag.id === id), member, wanted);
}
function markMemberTag(tag, member, wanted) {
  if (!tag || tag.member_ids.includes(member) === wanted) return;
  tag.member_ids = wanted ? [...tag.member_ids, member] : tag.member_ids.filter(id => id !== member);
}
const loadMemberTags = async () => setMemberTags(await api('/admin/member-tags'));

function memberTagStatus(text = '', tone = 'neutral') {
  for (const target of document.querySelectorAll('[data-tag-status]')) inlineStatus(target, text, tone);
}
function toggleMemberTag(id, member) {
  const tag = memberTagState.tags.find(item => item.id === id);
  if (!tag) return;
  const wanted = !tag.member_ids.includes(member);
  markMemberTag(tag, member, wanted);
  if (!memberTagState.pending.has(id)) memberTagState.pending.set(id, new Map());
  memberTagState.pending.get(id).set(member, wanted);
  memberTagStatus(t('members.tag_saving'));
  updateMemberTagMarks();
  clearTimeout(memberTagState.timer);
  memberTagState.timer = setTimeout(sendMemberTags, 500);
}
const memberTagBody = changes => ({ add: [...changes].filter(([, wanted]) => wanted).map(([member]) => member), remove: [...changes].filter(([, wanted]) => !wanted).map(([member]) => member) });
async function sendMemberTags() {
  const { pending } = memberTagState;
  if (memberTagState.sending || !pending.size) return;
  memberTagState.sending = true;
  const [[id, changes]] = pending;
  pending.delete(id);
  try {
    setMemberTags(await api('/admin/member-tags/' + id + '/members', 'PUT', memberTagBody(changes)));
    if (!pending.size) memberTagStatus(t('members.tag_saved'), 'success');
  } catch (error) {
    // 沒存到的要變回來，不能讓畫面看起來已經貼好。
    for (const [member, wanted] of changes) if (!pending.get(id)?.has(member)) markMemberTag(memberTagState.tags.find(tag => tag.id === id), member, !wanted);
    memberTagStatus((error instanceof ApiError ? error.message : t('admin.cant_connect_try_again_later')) + ' ' + t('members.tag_not_saved'), 'error');
    if (error.status === 401) showLogin();
  } finally { memberTagState.sending = false; }
  updateMemberTagMarks();
  if (pending.size) await sendMemberTags();
}
// 點完馬上離開頁面時也要送出。
window.addEventListener('pagehide', () => {
  for (const [id, changes] of memberTagState.pending) fetch('/api/admin/member-tags/' + id + '/members', { method: 'PUT', keepalive: true, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(memberTagBody(changes)) }).catch(() => {});
  memberTagState.pending.clear();
});

// 只改按鈕狀態與人數，不重畫名單：連續點人時位置不會跑掉。
function updateMemberTagMarks() {
  for (const button of document.querySelectorAll('[data-action="member-tag-toggle"]')) {
    const tag = memberTagState.tags.find(item => item.id === button.dataset.tag);
    button.setAttribute('aria-pressed', String(Boolean(tag?.member_ids.includes(button.dataset.id))));
  }
  for (const count of document.querySelectorAll('[data-tag-count]')) count.textContent = t('common.count_person', { count: memberTagState.tags.find(tag => tag.id === count.dataset.tagCount)?.member_ids.length ?? 0 });
  if (!memberTagState.open) renderMemberListResults();
}

function memberTagForm(tag) {
  const color = tag?.color ?? memberTagState.colors.find(item => !activeMemberTags().some(other => other.color === item)) ?? memberTagState.colors[0]; // 新標籤先帶還沒用過的顏色
  return `<form class="admin-form" data-form="member-tag" data-id="${esc(tag?.id)}" data-version="${esc(tag?.version)}">
<label>${t('members.tag_name')}<input name="name" maxlength="20" required value="${esc(tag?.name)}" placeholder="${t('members.tag_example')}" autocomplete="off"></label>
<fieldset class="tag-colors"><legend>${t('members.tag_color')}</legend><div>${memberTagState.colors.map(item => `<label class="member-tag" data-tag-color="${item}"><input type="radio" name="color" value="${item}" ${item === color ? 'checked' : ''}>${memberTagColorNames[item] ?? item}</label>`).join('')}</div></fieldset>
<div class="admin-actions"><button>${tag ? t('common.save_changes') : t('members.tag_create')}</button>${tag ? `<button type="button" class="subtle" data-action="member-tag-archive" data-id="${tag.id}">${t('members.tag_archive')}</button><button type="button" class="subtle" data-action="member-tag-edit">${t('common.cancel')}</button>` : ''}</div></form>`;
}

function memberTagPeople(tag) {
  const { query, only } = memberTagState;
  // 停用的隊員平常不列；已經貼著的還是要看得到，才拿得掉。
  const people = filterMembers(session.memberProfiles, query, 'all').filter(member => (member.active || tag.member_ids.includes(member.member_id)) && (!only || tag.member_ids.includes(member.member_id))).sort((a, b) => (a.serial_no ?? Infinity) - (b.serial_no ?? Infinity));
  return people.length ? people.map(member => `<li><button type="button" class="tag-person" data-action="member-tag-toggle" data-tag="${tag.id}" data-id="${esc(member.member_id)}" aria-pressed="${tag.member_ids.includes(member.member_id)}"><strong>#${formatSerial(member.serial_no)} ${esc(member.nickname || member.name)}</strong><small>${member.active ? '' : t('common.inactive_2') + ' · '}${member.weight == null ? t('members.weight_unknown') : esc(member.weight) + ' kg'} · ${esc(memberPreferenceName(member.preference))}</small></button></li>`).join('') : `<li>${t('common.no_matching_members')}</li>`;
}

function renderMemberTags() {
  const tags = activeMemberTags(), archived = memberTagState.tags.filter(tag => !tag.active);
  const tag = tags.find(item => item.id === memberTagState.id) ?? null;
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="member-tags-back">← ${t('common.member_list')}</button></p>
<h2>${t('members.tagging')}</h2><p>${t('members.tag_intro')}</p>
${tags.length ? `<div class="tag-picker" role="group" aria-label="${t('members.tag_pick')}">${tags.map(item => `<button type="button" class="member-tag" data-tag-color="${item.color}" data-action="member-tag-pick" data-id="${item.id}" aria-pressed="${item === tag}">${esc(item.name)}<small data-tag-count="${item.id}">${t('common.count_person', { count: item.member_ids.length })}</small></button>`).join('')}</div>` : ''}
<details class="tag-new" ${tags.length ? '' : 'open'}><summary>＋ ${t('members.tag_add')}</summary>${memberTagForm()}</details>
${archived.length ? `<details class="member-optional"><summary>${t('members.tag_archived_count', { count: archived.length })}</summary><ul class="admin-list">${archived.map(item => `<li class="section-head">${memberTagChip(item)}<button type="button" class="subtle" data-action="member-tag-restore" data-id="${item.id}">${t('members.tag_restore')}</button></li>`).join('')}</ul></details>` : ''}</section>
${tag ? `<section class="admin-card tag-people"><div class="tag-bar"><div>${memberTagChip(tag)} <strong data-tag-count="${tag.id}" aria-live="polite">${t('common.count_person', { count: tag.member_ids.length })}</strong></div><button type="button" class="subtle" data-action="member-tag-edit" aria-expanded="${memberTagState.editing}">${t('members.tag_edit')}</button></div>
${memberTagState.editing ? memberTagForm(tag) : ''}
<p>${t('members.tag_tap_hint')}</p>
<div class="tag-find"><input id="member-tag-query" type="search" value="${esc(memberTagState.query)}" aria-label="${t('members.search_by_name_nickname_number')}" placeholder="${t('dispatch.nickname_number')}" autocomplete="off"><label class="check"><input type="checkbox" id="member-tag-only" ${memberTagState.only ? 'checked' : ''}>${t('members.tag_only_tagged')}</label></div>
<ul class="tag-grid" data-tag-people>${memberTagPeople(tag)}</ul><div class="tag-status" data-tag-status data-inline-status role="status"></div></section>` : tags.length ? `<p class="empty">${t('members.tag_pick')}</p>` : ''}`;
}

// 單一隊員的標籤：基本資料與賽務資料兩個編輯區都會放。
function memberTagPanel(member) {
  if (!member?.member_id) return '';
  const tags = activeMemberTags();
  return `<div class="member-tag-panel"><h3>${t('members.tags')}</h3>${tags.length ? `<div class="tag-picker">${tags.map(tag => `<button type="button" class="member-tag" data-tag-color="${tag.color}" data-action="member-tag-toggle" data-tag="${tag.id}" data-id="${esc(member.member_id)}" aria-pressed="${tag.member_ids.includes(member.member_id)}">${esc(tag.name)}</button>`).join('')}</div>` : ''}
<p><small>${tags.length ? t('members.tag_panel_hint') : t('members.tag_none')}</small></p><div data-tag-status data-inline-status role="status"></div></div>`;
}

async function memberTagAdminSubmit(form, data, id) {
  const known = new Set(memberTagState.tags.map(tag => tag.id));
  setMemberTags(await api('/admin/member-tags' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', { name: data.name, color: data.color, ...(id ? { version: Number(form.dataset.version) } : {}) }));
  // 新增完直接選好它，接著點人就行。
  Object.assign(memberTagState, { editing: false, id: id || memberTagState.tags.find(tag => !known.has(tag.id))?.id });
  renderMemberTags();
  if (!id) document.querySelector('.tag-people')?.scrollIntoView({ block: 'start' });
  message(id ? t('members.tag_updated') : t('members.tag_added'));
}

async function memberTagAdminClick(action, id, button) {
  if (action === 'member-tag-toggle') toggleMemberTag(button.dataset.tag, id);
  else if (action === 'member-tags-open') { memberTagState.open = true; await showMemberList(); }
  else if (action === 'member-tags-back') { Object.assign(memberTagState, { open: false, editing: false }); await showMemberList(); }
  else if (action === 'member-tag-pick') { Object.assign(memberTagState, { id: memberTagState.id === id ? null : id, editing: false }); renderMemberTags(); document.querySelector(`[data-action="member-tag-pick"][data-id="${id}"]`)?.focus({ preventScroll: true }); }
  else if (action === 'member-tag-edit') { memberTagState.editing = !memberTagState.editing; renderMemberTags(); if (memberTagState.editing) document.querySelector('.tag-people [name="name"]').focus({ preventScroll: true }); }
  else {
    const tag = memberTagState.tags.find(item => item.id === id), active = action === 'member-tag-restore';
    setMemberTags(await api('/admin/member-tags/' + id, 'PATCH', { active, version: tag.version }));
    Object.assign(memberTagState, { editing: false, id: active ? id : null });
    renderMemberTags();
    message(active ? t('members.tag_restored', { name: tag.name }) : t('members.tag_archived_done', { name: tag.name }));
  }
}

function memberTagAdminInput(target) {
  if (target.id === 'member-tag-query') memberTagState.query = target.value;
  else if (target.id === 'member-tag-only') memberTagState.only = target.checked;
  else return;
  document.querySelector('[data-tag-people]').innerHTML = memberTagPeople(memberTagState.tags.find(tag => tag.id === memberTagState.id));
}
