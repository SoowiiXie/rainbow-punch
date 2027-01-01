// 新賽事預填的船別會存進資料庫，不隨介面語言改變。
const defaultRaceDivisions = ['公開組', '混合組', '女子組'];

function raceForm(race = {}) {
  return `<form class="admin-form" data-form="race" data-id="${esc(race.id)}" data-version="${esc(race.version)}">
<label>${t('races.race_name')}<input name="name" maxlength="120" required value="${esc(race.name)}"></label>
<label>${t('races.boats_divisions_one_per_line_add')}<textarea name="groups" rows="4" maxlength="4000" placeholder="${t('races.mens_boat_1_10_mens_boat')}">${esc((race.groups ?? defaultRaceDivisions).join('\n'))}</textarea></label>
<small>${t('races.after_creating_go_registration_list_pick')}</small>
${race.activity_id ? translationCheckbox() : ''}
<div class="admin-actions"><button>${race.id ? t('common.save_changes') : t('common.add_race')}</button>
${race.id ? '<button class="subtle" type="button" data-action="clear-race">' + t('common.cancel_editing') + '</button>' : ''}</div></form>`;
}

function raceOfficerForm(race) {
  const assigned = new Set((race.officers ?? []).map(officer => officer.account_id));
  return `<form class="admin-form" data-form="race-officers" data-id="${esc(race.id)}">
<p>${t('races.race_managers_staff_not_needed_for')}</p>
${session.raceAccounts.length ? session.raceAccounts.map(account =>
  `<label class="check"><input type="checkbox" name="account_ids" value="${esc(account.id)}" ${assigned.has(account.id) ? 'checked' : ''}>${esc(accountLabel(account))}</label>`).join('')
  : '<p>' + t('races.there_no_active_staff_accounts_yet') + '</p>'}
<div class="admin-actions"><button class="subtle">${t('races.save_race_managers')}</button></div></form>`;
}

async function showRaces() {
  const panel = document.querySelector('#panel');
  const { races, accounts } = await api('/admin/races');
  if (!panel.isConnected || session.tab !== 'races') return;
  session.races = races;
  session.raceAccounts = accounts ?? [];
  const isSuper = session.account?.role === 'super';
  const manages = can('race');
  const raceGroups = [
    ['published', t('common.published'), true], ['unlinked', t('races.not_linked_activity'), true],
    ['draft', t('common.draft'), false], ['cancelled', t('common.cancelled'), false],
  ].map(([state, label, opened]) => {
    const list = races.filter(race => (race.activity_status || 'unlinked') === state);
    return list.length ? adminFoldGroup('races:' + state, label + punct.open + list.length + punct.close,
      '<ul class="admin-list admin-fold-list">' + list.map(race => `<li><details class="admin-fold-row" ${adminFoldAttrs('race:' + race.id)}><summary><strong>${esc(race.name)}</strong>${race.activity_id ? ` <span class="admin-tag">${t('common.activity')} ${{ draft: t('common.draft'), published: t('common.published'), cancelled: t('common.cancelled') }[race.activity_status]}</span>` : ''}
<span class="admin-fold-meta">${t('races.race_managers')}${race.officers?.length ? race.officers.map(officer => esc(accountLabel(officer))).join(punct.list) : t('common.not_assigned')}</span></summary><div class="admin-fold-body">
<div class="admin-actions">${manages ? `<button class="subtle" type="button" data-action="edit-race" data-id="${esc(race.id)}">${t('common.edit')}</button>
` : ''}
<button class="subtle" type="button" data-action="race-entries" data-id="${esc(race.id)}">${t('common.registration_list')}</button>
<a class="button subtle" href="/api/admin/races/${esc(race.id)}/export" download>${t('races.export_list_csv')}</a></div>
${isSuper ? `<details class="member-optional"><summary>${t('races.assign_race_managers')}</summary>${raceOfficerForm(race)}</details>` : ''}</div></details></li>`).join('') + '</ul>', opened) : '';
  }).join('');
  panel.innerHTML = `${manages ? `<section class="admin-card" id="race-editor">${adminAdd(t('common.add_race'), raceForm())}</section>` : ''}
<section class="admin-card"><h2>${manages ? t('races.race_list') : t('races.races_assigned_me')}</h2>${raceGroups || '<p>' + (manages ? t('races.no_races_yet') : t('races.no_races_assigned_yet_ask_super')) + '</p>'}</section>${isSuper ? `
<section class="admin-card"><details class="member-optional"><summary>${t('races.test_data_for_trying_things_out')}</summary>
<p>${t('races.creates_sample_race_inactive_test_member')}</p>
<div class="admin-actions"><button class="subtle" type="button" data-action="seed-race-demo">${t('common.create_test_race_members')}</button></div></details></section>` : ''}`;
}

function editRace(race = {}) {
  const editor = document.querySelector('#race-editor');
  if (!race.id) { editor.innerHTML = adminAdd(t('common.add_race'), raceForm()); return editor.querySelector('summary').focus(); }
  editor.innerHTML = `<h2>${t('races.edit_race_draft')}</h2>${raceForm(race)}`;
  editor.querySelector('input').focus();
}

const staleWarning = (...times) => {
  const latest = times.filter(Boolean).sort().at(-1);
  if (!latest) return t('races.no_race_details_yet');
  const months = (Date.now() - Date.parse(latest)) / 2629800000;
  if (months >= 36) return t('races.not_updated_for_over_3_years');
  if (months >= 24) return t('races.not_updated_for_over_2_years');
  if (months >= 12) return t('races.not_updated_for_over_year');
  if (months >= 6) return t('races.not_updated_for_over_6_months');
  return '';
};
const raceMemberName = member => member.nickname ? member.nickname + (member.name ? punct.open + member.name + punct.close : '') : member.name;

function raceEntryForm() {
  return `<form class="admin-form" data-form="race-entry">
<p>${t('races.search_by_number_nickname_name_tick')}</p>
<label>${t('common.search_members')}<input id="race-member-query" type="search" placeholder="${t('common.no_nickname_name')}"></label>
<div id="race-member-picker">${raceMemberPicker()}</div>
${session.raceFee?.mode === 'priced' ? `<label>${t('races.fee_option_for_newly_added_members')}<select name="fee_option_id">${session.raceFee.options.length > 1 ? '<option value="">' + t('common.select') + '</option>' : ''}${session.raceFee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}${punct.pipe}NT$ ${option.amount.toLocaleString('en-US')}</option>`).join('')}</select><small>${t('races.adding_members_creates_charge_for_them')}</small></label>` : ''}
<div class="admin-actions"><button>${t('races.save_registration_list')}</button></div></form>`;
}

function raceMemberPicker(query = '') {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  const matches = session.raceMembers.filter(member => member.enrolled || !q ||
    String(member.serial_no ?? '').includes(q) ||
    String(member.serial_no ?? '').padStart(3, '0').includes(q) ||
    (member.nickname ?? '').toLowerCase().includes(q) ||
    (member.name ?? '').toLowerCase().includes(q));
  if (!matches.length) return '<p>' + t('races.no_matching_members_found') + '</p>';
  return matches.map(member => `<label class="check"><input type="checkbox" name="member_ids" value="${esc(member.id)}" ${member.enrolled ? 'checked' : ''}>#${esc(String(member.serial_no ?? '').padStart(3, '0'))} ${esc(raceMemberName(member))}${member.active ? '' : t('common.inactive_3')}${member.enrolled || member.ready ? '' : `<small>${t('races.details_incomplete')}</small>`}</label>`).join('');
}

function raceGroupInput(entry, groups) {
  const options = [...new Set([...groups, ...(entry.group_name ? [entry.group_name] : [])])];
  return '<select name="group_name"><option value="">' + t('common.no_division_chosen') + '</option>' + options.map(option =>
    '<option value="' + esc(option) + '"' + (option === entry.group_name ? ' selected' : '') + '>' +
    esc(option) + '</option>').join('') + '</select>';
}

const raceFieldText = ({ field_id, value }) => value === null ? t('races.not_filled_in') : field_id === 'nationality' ? nationalityName(value, i18nLanguage()) : field_id === 'sex' ? { male: t('common.male'), female: t('common.female') }[value] ?? value : value;

// 名單上還缺的欄位與證件照片；選手證照片另有提示。
const raceEntryMissing = entry => [...entry.missing, ...[['id_front', t('common.id_front')], ['id_back', t('common.id_back')]].filter(([kind]) => raceCollects[kind] && !entry.attachments?.some(item => item.kind === kind)).map(([, label]) => label)];

const raceEntryReady = entry => !raceEntryMissing(entry).length && Boolean(entry.attachments?.some(item => item.kind === 'athlete'));

// 縮合名單的單筆資料，搜尋及狀態篩選不重新載入 API。
const raceRosterView = { raceId: null, query: '', filter: 'all', page: 1 };
const resetRaceRoster = () => Object.assign(raceRosterView, { raceId: null, query: '', filter: 'all', page: 1 });
function raceEntryMatches(entry, query, filter, serial) {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  return (!q || [entry.member_name, entry.member_nickname, serial == null ? '' : formatSerial(serial)].some(value => String(value ?? '').toLowerCase().includes(q))) &&
    (filter === 'all' || filter === 'submitted' && entry.submitted || filter === 'unsubmitted' && !entry.submitted || filter === 'missing' && !entry.submitted && !raceEntryReady(entry) || filter === 'ready' && !entry.submitted && raceEntryReady(entry));
}
function updateRaceSelectedCount() {
  const count = document.querySelector('[data-race-selected-count]');
  if (count) count.textContent = t('races.roster_selected_count', { count: document.querySelectorAll('[data-submission]:checked').length });
}
function filterRaceRoster(resetPage = true) {
  const entries = new Map(session.raceEntries.map(entry => [entry.id, entry]));
  const serials = new Map(session.raceMembers.map(member => [member.id, member.serial_no]));
  const rows = [...document.querySelectorAll('[data-race-entry-row]')];
  const matching = rows.filter(row => {
    const entry = entries.get(row.dataset.raceEntryRow);
    const matches = raceEntryMatches(entry, raceRosterView.query, raceRosterView.filter, serials.get(entry.member_id));
    row.dataset.rosterMatch = String(matches);
    if (!matches) row.querySelector('[data-submission]').checked = false;
    return matches;
  });
  if (resetPage) raceRosterView.page = 1;
  const { items, page, pages } = paginateMembers(matching, raceRosterView.page);
  raceRosterView.page = page;
  const visible = new Set(items);
  for (const row of rows) row.hidden = !visible.has(row);
  const result = document.querySelector('[data-race-roster-count]');
  if (result) result.textContent = matching.length ? t('races.roster_matching_count', { count: matching.length }) : t('races.no_matching_members_found');
  const controls = document.querySelector('[data-race-roster-pages]');
  if (controls) controls.innerHTML = adminPageControls('race-roster-page', 'roster', page, pages);
  updateRaceSelectedCount();
}
function raceRosterFilters(entries) {
  const counts = { all: entries.length, unsubmitted: entries.filter(e => !e.submitted).length, missing: entries.filter(e => !e.submitted && !raceEntryReady(e)).length, ready: entries.filter(e => !e.submitted && raceEntryReady(e)).length, submitted: entries.filter(e => e.submitted).length };
  const options = [['all', t('common.all')], ['unsubmitted', t('races.not_submitted')], ['missing', t('races.missing_details_filter')], ['ready', t('races.ready_to_submit')], ['submitted', t('races.submitted_filter')]];
  return `<div class="admin-form"><div class="form-grid"><label>${t('common.search_members')}<input id="race-entry-query" type="search" value="${esc(raceRosterView.query)}" placeholder="${t('common.no_nickname_name')}"></label><label>${t('members.status')}<select id="race-entry-filter">${options.map(([key, label]) => `<option value="${key}" ${raceRosterView.filter === key ? 'selected' : ''}>${label}${punct.open}${counts[key]}${punct.close}</option>`).join('')}</select></label></div></div><p data-race-roster-count role="status"></p>`;
}
async function showRaceEntries(raceId = session.raceEntryRaceId) {
  const panel = document.querySelector('#panel');
  const race = session.races.find(item => item.id === raceId);
  const [{ entries, members, groups, fee }, { links }] = await Promise.all([
    api('/admin/races/' + raceId + '/entries'), api('/admin/races/' + raceId + '/links')]);
  if (!panel.isConnected || session.tab !== 'races') return;
  if (raceRosterView.raceId !== raceId) Object.assign(raceRosterView, { raceId, query: '', filter: 'all', page: 1 });
  session.raceEntryRaceId = raceId;
  session.raceEntries = entries;
  session.raceMembers = members;
  session.raceFee = fee;
  session.raceLinks = links;
  panel.innerHTML = `<section class="admin-card" id="race-entry-editor"><p><button class="subtle" type="button" data-action="back-races">← ${t('races.back_race_list')}</button></p><h2>${esc(race?.name ?? t('common.race'))}${t('races.registration_list')}</h2><p>${t('races.count_person_on_list_including_reserves', { count: entries.length })}</p>
<details class="member-optional"${entries.length ? '' : ' open'}><summary>${t('races.choose_members')}</summary>${raceEntryForm()}${race?.activity_id ? '<p><small>' + t('races.members_can_register_for_race_themselves') + '</small></p>' : ''}</details>
<a class="button subtle" href="/api/admin/races/${esc(raceId)}/export" download>${t('races.export_list_csv')}</a></section>
<section class="admin-card"><h2>${t('races.members_missing_details')}</h2>${entries.length ? `${raceRosterFilters(entries)}<p><small>${t('races.submission_explained')}</small></p>
<div class="admin-actions"><button class="subtle" type="button" data-action="select-unsubmitted">${t('races.select_all_unsubmitted')}</button><button class="subtle" type="button" data-action="clear-race-selection">${t('races.clear_roster_selection')}</button><span data-race-selected-count role="status"></span></div><div class="admin-actions"><button type="button" data-action="mark-submitted">${t('races.mark_submitted')}</button><button class="subtle" type="button" data-action="unmark-submitted">${t('races.unmark_submitted')}</button></div><ul class="admin-list admin-fold-list attendance-list race-roster-list">${entries.map(entry => `<li data-race-entry-row="${esc(entry.id)}">
<label class="race-roster-checkbox"><input type="checkbox" data-submission="${esc(entry.id)}" aria-label="${esc(raceMemberName({ name: entry.member_name, nickname: entry.member_nickname }))}"></label><details class="admin-fold-row" ${adminFoldAttrs('race-entry:' + entry.id)}><summary><strong>${esc(raceMemberName({ name: entry.member_name, nickname: entry.member_nickname }))}</strong><span class="admin-fold-meta"><span class="admin-tag" data-tone="${entry.submitted || raceEntryReady(entry) ? 'success' : 'warning'}">${entry.submitted ? t('races.submitted_filter') : t('races.not_submitted')}</span> ${entry.submitted ? '' : raceEntryReady(entry) ? t('races.ready_to_submit') : t('races.missing_details_filter')} · ${esc(entry.group_name || t('common.no_division_chosen'))}</span></summary><div class="admin-fold-body">${entry.submitted ? '<p>' + t('races.submitted_at', { time: i18nDateTime(entry.submitted_at) }) + '</p>' : ''}
<p>${entry.submitted ? '' : raceEntryMissing(entry).length ? t('races.incomplete_missing_missing', { missing: esc(raceEntryMissing(entry).join(punct.list)) }) : t('races.all_required_fields_complete')}${entry.submitted || entry.attachments?.some(item => item.kind === 'athlete') ? '' : ' ' + t('races.no_race_photo')}${staleWarning(entry.profile.updated_at, entry.attachments?.[0]?.created_at) ? ' · ' + staleWarning(entry.profile.updated_at, entry.attachments?.[0]?.created_at) : ''}</p>
<form class="admin-form" data-form="race-entry-group" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}"><label>${t('races.race_division_chosen_by_staff_race_group_input', { race_group_input: raceGroupInput(entry, groups ?? []) })}${!entry.group_name && entry.previous_group ? `<small>${t('races.registered_again_previous_division_previous_grou', { previous_group: esc(entry.previous_group) })}</small>` : ''}</label></form>
<details class="member-optional"><summary>${t('races.details_and_files')}</summary><p>${t('races.saved_details')}${[[t('common.phone'), entry.profile.contact], [t('common.emergency_contact'), entry.profile.emergency_contact_name], [t('common.emergency_contact_phone'), entry.profile.emergency_contact_phone], [t('common.date_birth'), entry.profile.birthday]].map(([label, value]) => label + ' ' + (value ? t('races.yes') : t('common.not_filled_in'))).join(' · ')}</p>
${entry.fields.filter(field => field.field_id !== 'group_name').map(field => `<p>${esc(field.label)}${punct.colon}${esc(raceFieldText(field))}</p>`).join('')}
<p>${t('races.race_photo')}${entry.attachments?.length ? '' : t('races.none')}</p>
${entry.attachments?.length ? `<ul class="admin-list">${entry.attachments.map(item => `<li><strong>${{ id_front: t('common.id_front'), id_back: t('common.id_back') }[item.kind] ?? t('members.race_photo')}</strong> ${esc(item.filename)}
<p>${t('races.content_type_max_kb_uploaded_by_uploaded_by', { content_type: esc(item.content_type), max: Math.max(1, Math.round(item.size / 1024)), uploaded_by: esc(item.uploaded_by) })}</small></p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" alt="${t('common.preview_filename', { filename: esc(item.filename) })}" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}" download>${t('common.download_race_photo')}</a>
<button class="danger" type="button" data-action="delete-race-attachment" data-id="${esc(item.id)}" data-entry-id="${esc(entry.id)}">${t('common.delete_race_photo')}</button></div></li>`).join('')}</ul>` : '<div class="attachment-placeholder">' + t('common.no_photo_yet') + '</div>'}
<div class="admin-actions"><button class="danger" type="button" data-action="remove-race-entry" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}">${t('common.remove_from_list')}</button></div></details></div></details></li>`).join('')}</ul><div data-race-roster-pages></div>` : '<p>' + t('races.no_members_yet_tick_them_above') + '</p>'}</section>
<section class="admin-card"><h2>${t('races.timed_links_for_missing_details')}</h2>
<p>${t('races.create_personal_link_on_members_race')}</p>
<form class="admin-form" data-form="race-link"><label>${t('races.member_for_info_link')}<select name="member_id" required><option value="">${t('common.select')}</option>${members.filter(member => member.active).map(member => `<option value="${esc(member.id)}">#${esc(String(member.serial_no ?? '').padStart(3, '0'))} ${esc(raceMemberName(member))}${member.ready ? '' : ' ' + t('races.details_incomplete')}</option>`).join('')}</select></label>
<div class="admin-actions"><button>${t('members.create_info_link')}</button></div><div data-race-link-once></div></form>
${links.length ? `<ul class="admin-list">${links.map(link => `<li>
<strong>${esc(raceMemberName({ name: link.member_name, nickname: link.member_nickname }))}</strong>
<p>${{ active: t('races.valid'), expired: t('races.expired'), revoked: t('races.revoked') }[link.status] ?? esc(link.status)} ${t('races.expires_expires_at', { expires_at: esc(link.expires_at.replace('T', ' ').slice(0, 16)) })}${link.last_used_at ? ' ' + t('races.last_used_last_used_at', { last_used_at: esc(link.last_used_at.replace('T', ' ').slice(0, 16)) }) : ''}</p>
${link.status === 'active' ? `<div class="admin-actions"><button class="danger" type="button" data-action="revoke-race-link" data-id="${esc(link.id)}">${t('races.revoke_link')}</button></div>` : ''}
</li>`).join('')}</ul>` : '<p>' + t('races.no_links_created_yet') + '</p>'}</section>`;
  filterRaceRoster(false);
}

