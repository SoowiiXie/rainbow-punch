const memberEditPart = (label, content) => `<details class="member-optional member-edit-part"><summary>${label}</summary><div class="member-edit-part-body">${content}</div></details>`;

function memberProfileForm(member = {}) {
  return `<form class="admin-form" data-form="member-profile" data-id="${esc(member.member_id)}" data-version="${esc(member.version ?? 0)}" data-member-version="${esc(member.member_version)}">
<div class="form-grid"><label>${t('common.full_name')}<input name="name" maxlength="100" value="${esc(member.name)}" ${member.name ? 'required' : ''} placeholder="${t('members.legal_name_optional')}"></label>
</div>
${memberEditPart(t('members.identity_details'), `<div class="form-grid"><label>${t('common.nationality')}<select name="nationality"><option value="">${t('common.not_set')}</option>${nationalityCodes.map(code => `<option value="${code}"${member.nationality === code ? ' selected' : ''}>${esc(nationalityName(code, i18nLanguage()))}</option>`).join('')}</select></label>
<label>${t('common.sex')}<select name="sex">${[['', t('common.not_set')], ['male', t('common.male')], ['female', t('common.female')]].map(([value, label]) => `<option value="${value}"${(member.sex ?? '') === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
<label>${t('common.date_birth')}<input name="birthday" type="date" value="${esc(member.birthday)}"></label>
<label>${t('common.national_id_arc_number')}<input name="national_id" maxlength="20" value="${esc(member.national_id)}" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
</div>`)}
${memberEditPart(t('members.contact_details'), `<div class="form-grid"><label>${t('common.phone')}<input name="contact" maxlength="200" value="${esc(member.contact)}" placeholder="${t('members.mobile_number')}"></label>
<label>${t('common.emergency_contact')}<input name="emergency_contact_name" maxlength="100" value="${esc(member.emergency_contact_name)}" placeholder="${t('common.full_name')}"></label>
<label>${t('common.emergency_contact_phone')}<input name="emergency_contact_phone" maxlength="40" value="${esc(member.emergency_contact_phone)}" placeholder="${t('members.phone')}"></label>
<label>${t('common.address')}<input name="address" maxlength="300" value="${esc(member.address)}" autocomplete="off"></label></div>`)}
${memberEditPart(t('common.notes'), `<label>${t('common.notes')}<textarea name="notes" rows="2" maxlength="1200" placeholder="${t('members.optional_race_notes')}">${esc(member.notes)}</textarea></label>`)}
<small>${t('members.race_details_kept_long_term_filled')}</small>
<p><small>${t('members.race_details_last_updated')}${member.updated_at ? esc(i18nDateTime(member.updated_at, 'medium')) : t('members.not_entered_yet')}</small></p>
<div class="admin-actions"><button>${t('members.save_race_details')}</button>
<button class="subtle" type="button" data-action="clear-member-profile">${t('common.cancel_editing')}</button><span id="member-race-link-slot"></span>
</div></form>`;
}

const memberPreferences = [['',t('common.not_set')],['L',t('common.left')],['R',t('common.right')],['both',t('common.either')],['L>R',t('common.left_right')],['R>L',t('common.right_left')]];
const memberPreferenceName = value => memberPreferences.find(([key]) => key === value)?.[1] ?? value;

// 直接連到 LINE 官方加好友入口，點擊時同步複製 ID；個人 ID 不能推導出好友分享連結。
function memberContactLinks(member, manages = false) {
  const addContact = (field, brand) => manages ? `<button class="subtle member-social-add" type="button" data-action="edit-member" data-id="${esc(member.member_id)}" data-social-field="${field}" aria-label="${t('members.add_social_account', { brand })}">＋ ${brand}</button>` : '';
  const line = member.line_contact_id ? `<a class="button subtle" href="https://line.me/R/nv/addFriends" target="_blank" rel="noopener noreferrer" data-member-contact-line data-id="${esc(member.member_id)}">${t('members.line_line_contact_id_copy', { line_contact_id: esc(member.line_contact_id) })}</a>` : addContact('line_contact_id', 'LINE');
  const instagram = member.instagram_account ? `<a class="button subtle" href="https://www.instagram.com/${encodeURIComponent(member.instagram_account)}/" target="_blank" rel="noopener noreferrer">IG${punct.colon}${esc(member.instagram_account)}</a>` : addContact('instagram_account', 'IG');
  return [line, instagram];
}

function memberAccountPanel(member) {
  const id = esc(member.member_id);
  if (member.account_username) return `<p>${t('members.username_username_role', { username: esc(member.account_username), role: roleName(member.account_role) + (member.account_active ? '' : punct.comma + t('common.inactive')) })} · ${member.account_line_bound ? t('common.line_linked') + (member.account_line_name ? punct.colon + esc(member.account_line_name) : '') : t('members.line_not_linked')}</p>`;
  return `<div><p>${t('members.no_account_yet')}${member.claim_expires_at ? t('members.claim_link_exists_valid_until_i18n_date_time', { i18n_date_time: esc(i18nDateTime(member.claim_expires_at)) }) : t('members.send_claim_link_privately_member_registering')}</p>
<div class="admin-actions"><button class="subtle" type="button" data-action="member-claim" data-id="${id}">${member.claim_expires_at ? t('members.create_new_claim_link') : t('common.create_claim_link')}</button>
${member.claim_expires_at ? `<button class="subtle" type="button" data-action="member-claim-revoke" data-id="${id}">${t('common.revoke_claim_link')}</button>` : ''}</div><div data-claim-result></div></div>`;
}

// LINE Bot 舊綁定（僅超級管理員）。
function memberBotPanel(member) {
  if (!member.line_bound) return '';
  return `<p><small>${t('members.old_bot_link_retired_grants_nothing')}</small></p><div class="member-line">${member.line_picture ? `<img class="member-thumb" src="${esc(member.line_picture)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : '<span class="member-thumb-placeholder line-thumb-placeholder" role="img" aria-label="' + t('common.no_line_picture_yet') + '">' + t('common.no_picture') + '</span>'}${member.line_name ? `<button class="member-line-name copyable" type="button" data-action="member-line-copy" data-id="${esc(member.member_id)}" title="${t('members.tap_copy_line_name')}">${esc(member.line_name)}</button>` : `<span class="member-line-name">${t('common.linked')}</span>`}
<button class="subtle" type="button" data-action="member-line-unbind" data-id="${esc(member.member_id)}">${t('members.remove_record')}</button></div>`;
}

function memberMasterForm(member = {}) {
  const editing = Boolean(member.member_id);
  const manages = can('member_management');
  return `<form class="admin-form" data-form="member-create" data-id="${esc(member.member_id)}" data-version="${esc(member.member_version)}" data-name="${esc(member.name)}">
<div class="form-grid">${editing ? '' : '<label>' + t('common.full_name') + '<input name="name" maxlength="100" placeholder="' + t('members.legal_name_leave_blank_if_unknown') + '"></label>'}
<label>${t('members.nickname')}<input name="nickname" maxlength="100" value="${esc(member.nickname)}"><small>${t('members.nickname_rule')}</small></label>
<label>${t('members.usual_weight_kg')}<input name="weight" inputmode="decimal" value="${esc(member.weight ?? '')}" placeholder="${t('members.optional')}"></label>
<label>${t('common.paddling_side')}<select name="preference">${memberPreferences.map(([v,l]) => `<option value="${esc(v)}" ${member.preference === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
</div>
${manages || !editing ? memberEditPart(t('members.social_accounts'), `<div class="form-grid"><label>LINE ID<input name="line_contact_id" maxlength="100" value="${esc(member.line_contact_id)}" placeholder="${t('members.id_for_friend_search_not_public')}"></label>
<label>${t('members.instagram_account')}<input name="instagram_account" maxlength="100" value="${esc(member.instagram_account)}" placeholder="${t('members.not_public')}"></label></div>`) : ''}
${editing && session.account?.role === 'super' ? `<details class="member-optional member-edit-part" ${adminFoldAttrs('member-account:' + member.member_id)}><summary>${t('common.accounts_permissions')}</summary><div class="member-edit-part-body">${memberAccountPanel(member)}${memberBotPanel(member)}</div></details>` : ''}
${manages ? `<label class="check"><input type="checkbox" name="active" ${member.active === false ? '' : 'checked'}>${t('members.active_member')}</label>` : ''}
<p><small>${manages || !editing ? t('members.social_accounts_only_for_team_contact') : ''}${editing ? t('members.basic_details_last_updated') + (member.member_updated_at ? esc(i18nDateTime(member.member_updated_at, 'medium')) : t('members.not_updated_yet')) : ''}</small></p>
<small>${editing ? can('race') ? t('members.edit_name_notes_under_race_details') : '' : t('members.new_members_appear_in_lineup_roster')}</small>
<div class="admin-actions"><button>${t('common.save_member')}</button>
<button class="subtle" type="button" data-action="clear-member">${t('common.cancel')}</button></div></form>`;
}

function memberImportForm() {
  return `<form class="admin-form" data-form="member-import">
<p>${t('members.one_member_per_line_name_nickname')}</p>
<p><small>${t('members.nickname')}${punct.colon}${t('members.nickname_rule')}</small></p>
<label>${t('common.member_records')}<textarea name="list" required rows="6"></textarea></label>
<label class="check"><input type="checkbox" name="update">${t('members.update_member_when_name_nickname_matches')}</label>
<div class="admin-actions"><button>${t('members.import_members')}</button></div>
<div data-member-import-result></div></form>`;
}

// 百人規模先前端篩選分頁（API 一次回全部名冊）；未來千人規模再改後端分頁。
const memberListPageSize = 10;
const formatSerial = serial => serial == null ? '—' : String(serial).padStart(3, '0');
function filterMembers(members, query, status, tagged = null) {
  const keyword = String(query ?? '').trim().toLowerCase();
  const serialKeyword = keyword.replace(/^#/, '');
  return members.filter(member =>
    (status === 'all' || (status === 'active') === Boolean(member.active)) && (!tagged || tagged.includes(member.member_id)) &&
    (!keyword || ((member.name ?? '') + ' ' + member.nickname).toLowerCase().includes(keyword) ||
      (/^\d+$/.test(serialKeyword) && Number(serialKeyword) === member.serial_no)));
}
function paginateMembers(members, page, pageSize = memberListPageSize) {
  const pages = Math.max(1, Math.ceil(members.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  return { items: members.slice((current - 1) * pageSize, current * pageSize), page: current, pages, total: members.length };
}

// 只寫例外：啟用、已註冊是常態，不寫；停用、未註冊才標。伺服器沒給的欄位（沒有權限）不列。
function memberFacts(member) {
  const tag = label => `<span class="admin-tag">${label}</span>`;
  return [member.weight === undefined ? '' : (member.weight === null ? t('members.weight_unknown') : esc(member.weight) + ' kg') + ' · ' + esc(memberPreferenceName(member.preference)), member.active ? '' : tag(t('common.inactive_2')), member.registered === false ? tag(t('common.not_registered')) : ''].filter(Boolean).join(' ');
}
// 賽務資料還缺哪些，直接列出名稱；照片在右邊的縮圖看。
function memberGaps(member, compact = false) {
  if (member.has_profile === undefined) return '';
  const fields = [['nationality', t('common.nationality')], ['sex', t('common.sex')], ['birthday', t('common.date_birth')], ['has_national_id', t('common.national_id_arc_number')], ['contact', t('common.phone')], ['emergency_contact_name', t('common.emergency_contact')], ['emergency_contact_phone', t('common.emergency_contact_phone')], ['has_address', t('common.address')]];
  const gaps = member.has_profile ? fields.filter(([key]) => key in member && !member[key]).map(([, label]) => label) : [t('common.race_details')];
  if (!compact && !gaps.length) return ''; // 已填齊在摘要顯示一次就好。
  return `<span class="member-gaps" data-done="${!gaps.length}">${gaps.length ? compact ? t('members.missing_fields_count', { count: gaps.length }) : t('members.still_missing', { items: gaps.join(punct.list) }) : t('members.race_details_complete')}</span>`;
}

// 常用操作與社群連結依閱讀順序並排；只有可維護社群的幹部才有快速代填入口。
function memberDetailActions(member, basic, race) {
  const [line, instagram] = memberContactLinks(member, basic && can('member_management'));
  const edit = basic ? `<button class="subtle" type="button" data-action="edit-member" data-id="${esc(member.member_id)}">${t('members.edit_basic_details')}</button>` : '';
  const profile = race ? `<button class="subtle" type="button" data-action="edit-member-profile" data-id="${esc(member.member_id)}">${member.has_profile ? t('members.edit_race_details') : t('members.add_race_details')}</button>` : `<button class="subtle" type="button" data-action="view-member-profile" data-id="${esc(member.member_id)}">${t('members.view_race_details')}</button>`;
  const photo = member.latest_image_attachment_id ? `<a class="member-thumb-link" href="/api/admin/member-profiles/${encodeURIComponent(member.member_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" target="_blank" rel="noopener"><img class="member-thumb" src="/api/admin/member-profiles/${encodeURIComponent(member.member_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" alt="${t('members.preview_race_member_names_race_photo', { race_member_name: esc(raceMemberName(member)) })}" loading="lazy"></a>` : !race ? '' : `<span class="member-thumb-link member-thumb-placeholder" role="img" aria-label="${member.has_attachment ? t('members.race_photo_pdf_cant_previewed') : t('members.no_race_photo_yet')}">${member.has_attachment ? 'PDF' : t('members.no_photo')}</span>`;
  return `<div class="member-detail-actions">${edit}${line}${profile}${instagram}${photo}</div>`;
}

// 預設人像做為底層，LINE 圖床載入失敗時共用 member-thumb 的錯誤處理會留下預設人像。
function memberListAvatar(member) {
  return `<span class="member-list-avatar" aria-hidden="true"><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="3.5"/><path d="M5 20v-2a7 7 0 0 1 14 0v2"/></svg>${member.line_avatar ? `<img class="member-thumb member-list-avatar-image" src="${esc(member.line_avatar)}" alt="" width="36" height="36" loading="lazy" referrerpolicy="no-referrer">` : ''}</span>`;
}

function memberListResults() {
  const race = can('race');
  const basic = can('member_management', 'dispatch');
  const filtered = filterMembers(session.memberProfiles, session.memberListQuery, session.memberListStatus, activeMemberTags().find(tag => tag.id === session.memberListTag)?.member_ids);
  const { items, page, pages, total } = paginateMembers(filtered, session.memberListPage);
  session.memberListPage = page;
  return `<p>${t('members.count_member_total_matching_page_page', { count: session.memberProfiles.length, total, page, pages, member_list_page_size: memberListPageSize })}</p>
${items.length ? `<ul class="admin-list admin-fold-list member-list">${items.map(member => `<li><details class="admin-fold-row" ${adminFoldAttrs('member:' + member.member_id)}><summary>${memberListAvatar(member)}<span class="member-list-summary"><strong>#${formatSerial(member.serial_no)} ${esc(raceMemberName(member))}</strong><span class="admin-fold-meta">${memberFacts(member)} ${memberGaps(member, true)}${race && !member.has_attachment ? ' · ' + t('members.no_photo') : ''} ${memberTagChips(member.member_id)}</span></span></summary><div class="admin-fold-body member-fold-body">${memberGaps(member)}
${memberDetailActions(member, basic, race)}</div></details></li>`).join('')}</ul>` : '<p>' + t('common.no_matching_members') + '</p>'}
<div class="admin-actions"><button class="subtle" type="button" data-action="member-list-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${t('common.previous')}</button>
<span>${t('common.page_page_pages', { page, pages })}</span>
<button class="subtle" type="button" data-action="member-list-page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${t('common.next')}</button></div>`;
}

function renderMemberListResults() {
  const target = document.querySelector('#member-list-results');
  if (target) target.innerHTML = memberListResults();
}

async function showMemberList() {
  const panel = document.querySelector('#panel');
  const [{ members }] = await Promise.all([api('/admin/member-profiles'), loadMemberTags()]);
  if (!panel.isConnected || session.tab !== 'member-list') return;
  // 和排船名單一樣照編號排；停用的放最後。
  session.memberProfiles = members.sort((a, b) => b.active - a.active || (a.serial_no ?? Infinity) - (b.serial_no ?? Infinity) || 0);
  if (memberTagState.open) return renderMemberTags();
  const tags = activeMemberTags();
  panel.innerHTML = `<section class="admin-card">
<div class="admin-form"><div class="form-grid"><label>${t('members.search_by_name_nickname_number')}<input id="member-list-query" type="search" value="${esc(session.memberListQuery)}" placeholder="${t('members.filters_as_type')}"></label>
<label>${t('members.status')}<select id="member-list-status">${[['all',t('common.all')],['active',t('common.active')],['inactive',t('common.inactive_2')]].map(([value,label]) =>
  `<option value="${value}" ${session.memberListStatus === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>${tags.length ? `<label>${t('members.tags')}<select id="member-list-tag"><option value="">${t('common.all')}</option>${tags.map(tag => `<option value="${tag.id}" ${session.memberListTag === tag.id ? 'selected' : ''}>${esc(tag.name)}${punct.open}${tag.member_ids.length}${punct.close}</option>`).join('')}</select></label>` : ''}</div>
<div class="admin-actions"><button type="button" class="subtle" data-action="new-member">${t('members.add_member')}</button><button type="button" class="subtle" data-action="member-tags-open">${t('members.tagging')}</button></div></div>
${can('member_management') ? adminFoldGroup('member-import', t('members.paste_members_in_bulk'), memberImportForm()) : ''}
<div id="member-list-results">${memberListResults()}</div></section>
<div id="member-editor"></div>
<section class="admin-card" id="member-profile-editor"></section>`;
}

function editMember(member = {}, socialField = null) {
  const editor = document.querySelector('#member-editor');
  editor.innerHTML = `<section class="admin-card"><h2>${member.member_id ? esc(raceMemberName(member)) + ' · ' + t('members.edit_basic_details') : t('members.add_member')}</h2>${memberMasterForm(member)}${memberTagPanel(member)}</section>`;
  const field = can('member_management') && ['line_contact_id', 'instagram_account'].includes(socialField)
    ? editor.querySelector(`input[name="${socialField}"]`) : null;
  if (field) {
    field.closest('details').open = true;
    field.focus({ preventScroll: true });
    field.scrollIntoView({ block: 'center' });
  } else {
    editor.scrollIntoView({ block: 'start' });
    editor.querySelector('input').focus({ preventScroll: true });
  }
}

function memberAttachmentList(attachments) {
  if (!attachments.length) return '<div class="attachment-placeholder">' + t('common.no_photo_yet') + '</div><p>' + t('members.member_has_no_race_photo_yet') + '</p>';
  return `<ul class="admin-list">${attachments.map(item => `<li><h3>${{ id_front: t('common.id_front'), id_back: t('common.id_back') }[item.kind] ?? t('members.race_photo')}</h3><p><small>${esc(item.filename)}<br>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · ${t('members.uploaded_by_uploaded_by', { uploaded_by: esc(item.uploaded_by) })}</p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}?inline=1" alt="${t('common.preview_filename', { filename: esc(item.filename) })}" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}" download>${t('common.download_race_photo')}</a>
${can('race') ? `<button class="danger" type="button" data-action="delete-member-attachment" data-id="${esc(item.id)}" data-member-id="${esc(session.profileAttachmentMemberId)}">${t('common.delete_race_photo')}</button>` : ''}</div></li>`).join('')}</ul>`;
}

async function loadMemberAttachments(memberId) {
  const target = document.querySelector('#member-attachments');
  if (!target) return;
  try {
    const { attachments } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/attachments');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = memberAttachmentList(attachments) +
'<div data-inline-status data-member-attachment-status role="status" aria-live="polite"></div>';
  } catch (error) {
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = `<h3>${t('members.race_photo')}</h3><div class="attachment-placeholder">${t('members.couldnt_load_photo')}</div><p>${esc(error instanceof ApiError ? error.message : t('members.couldnt_load_race_photo'))}</p>`;
  }
}

async function loadMemberRaces(memberId) {
  const target = document.querySelector('#member-races');
  if (!target) return;
  try {
    const { races } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/races');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = races.length ? memberEditPart(t('members.past_races') + punct.open + races.length + punct.close, races.map(race => {
      return `<p>${esc(race.race_name)}${punct.pipe}${esc(race.group_name ?? t('common.no_division_chosen'))}</p>`; }).join('')) : '';
    const slot = document.querySelector('#member-race-link-slot');
    if (slot && races.length) slot.innerHTML = races.map(race =>
      '<button class="subtle" type="button" data-action="member-race-link" data-race-id="' + esc(race.race_id) + '" data-member-id="' + esc(memberId) + '">' + t('members.create_info_link') + (races.length > 1 ? punct.open + esc(race.race_name) + punct.close : '') + '</button>').join('');
  } catch (error) {
    if (target.isConnected) target.innerHTML = '<p>' + t('members.couldnt_load_info_links') + '</p>';
  }
}

const memberReadFacts = rows => `<dl class="member-facts">${rows.map(([label,value]) => `<dt>${label}</dt><dd>${value ? esc(value) : t('common.not_set')}</dd>`).join('')}</dl>`;
// 沒有賽務管理的幹部：同一位置只供查看。
async function viewMemberProfile(member) {
  const viewer = document.querySelector('#member-profile-editor');
  session.profileAttachmentMemberId = member.member_id;
  const profile = await api('/admin/member-profiles/' + encodeURIComponent(member.member_id));
  if (!viewer.isConnected || session.profileAttachmentMemberId !== member.member_id) return;
  const rows = [[t('common.full_name'), member.name], [t('common.nationality'), profile.nationality && nationalityName(profile.nationality, i18nLanguage())],
    [t('common.sex'), { male: t('common.male'), female: t('common.female') }[profile.sex]], [t('common.national_id_arc_number'), profile.national_id], [t('common.phone'), profile.contact],
    [t('common.emergency_contact'), profile.emergency_contact_name], [t('common.emergency_contact_phone'), profile.emergency_contact_phone],
    [t('common.date_birth'), profile.birthday], [t('common.address'), profile.address], [t('common.notes'), profile.notes]];
  viewer.innerHTML = `<h2>${t('members.race_member_name_race_details', { race_member_name: esc(raceMemberName(member)) })}</h2>
<dl class="member-facts"><dt>${rows[0][0]}</dt><dd>${rows[0][1] ? esc(rows[0][1]) : t('common.not_set')}</dd></dl>
${memberEditPart(t('members.identity_details'), memberReadFacts([rows[1],rows[2],rows[3],rows[7]]))}
${memberEditPart(t('members.contact_details'), memberReadFacts([rows[4],rows[5],rows[6],rows[8]]))}
${memberEditPart(t('common.notes'), memberReadFacts([rows[9]]))}
${memberTagPanel(member)}
${memberEditPart(t('members.race_attachments'), `<div id="member-attachments"><p>${t('members.loading_race_photo')}</p></div>`)}`;
  viewer.insertAdjacentHTML('beforeend', `<div class="admin-actions"><button type="button" class="subtle" data-action="clear-member-profile">${t('common.close')}</button></div>`);
  viewer.scrollIntoView({ block: 'start' });
  loadMemberAttachments(member.member_id);
}

// 證號與地址只在開啟單一隊員時讀取，不隨清單下載。
async function editMemberProfile(member) {
  const editor = document.querySelector('#member-profile-editor');
  session.profileAttachmentMemberId = member.member_id;
  const { national_id, address } = await api('/admin/member-profiles/' + encodeURIComponent(member.member_id));
  if (!editor.isConnected || session.profileAttachmentMemberId !== member.member_id) return;
  member = { ...member, national_id, address };
  editor.innerHTML = `<h2>${t('members.race_member_name_race_details', { race_member_name: esc(raceMemberName(member)) })}</h2>${memberTagPanel(member)}${memberProfileForm(member)}
<div id="member-race-link-result"></div>
${memberEditPart(t('members.race_attachments'), `<div id="member-attachments"><p>${t('members.loading_race_photo')}</p></div>`)}
<div id="member-races"></div>`;
  editor.querySelector('input').focus();
  loadMemberAttachments(member.member_id);
  loadMemberRaces(member.member_id);
}

