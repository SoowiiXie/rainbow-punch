// 活動管理：一般活動（activity）與賽事（race 或單場賽務）共用入口，伺服器依權限只回傳可管理的活動。
const activityState = { list: null, detail: null, query: '', filter: 'joined' };
const resetActivityView = () => Object.assign(activityState, { list: null, detail: null, query: '', filter: 'joined' });
const activityStatuses = { draft: t('common.draft'), published: t('common.published'), cancelled: t('common.cancelled') };
const activityNotifyBox = '<label class="check"><input type="checkbox" name="notify" checked>' + t('common.notify_members_in_app_enabled_push') + '</label>';
const activityWhenText = item => !item.start_date ? t('activities.date_announced') : dateText(item.start_date) + (item.start_time ? ' ' + item.start_time : '') + (item.end_date && item.end_date !== item.start_date ? ' – ' + dateText(item.end_date) : '') + (item.end_time ? '–' + item.end_time : '');

function activityForm(item, categories, races = []) {
  const field = (name, label, type, value, extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const kinds = [can('activity') && ['general', t('activities.general_activity')], can('race') && ['race', t('common.race')]].filter(Boolean);
  return `<form class="admin-form" data-form="activity" data-id="${esc(item?.id)}" data-version="${esc(item?.version)}">
${item ? '' : `<label>${t('activities.type_cant_changed_later')}<select name="kind">${kinds.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<label data-activity-race ${kinds[0]?.[0] === 'race' ? '' : 'hidden'}>${t('activities.link_existing_race')}<select name="race_id"><option value="">${t('activities.dont_link_create_new_race')}</option>${races.map(race => `<option value="${race.id}">${esc(race.name)}</option>`).join('')}</select><small>${t('activities.after_linking_everyone_on_race_list')}</small></label>`}
<label>${t('common.name')}<input name="title" maxlength="120" required value="${esc(item?.title)}"></label>
<label>${t('activities.category_optional')}<select name="category_id"><option value="">${t('activities.no_category')}</option>${categoryOptions(categories, item?.category_id, 'id')}</select></label>
<div class="form-grid">${field('start_date', t('activities.start_date_blank_if_undecided'), 'date', item?.start_date)}${field('start_time', t('common.start_time'), 'time', item?.start_time)}${field('end_date', t('activities.end_date_blank_if_same_day'), 'date', item?.end_date)}${field('end_time', t('common.end_time'), 'time', item?.end_time)}</div>
${field('venue', t('activities.location_goes_into_members_phone_calendars'), 'text', item?.venue, 'maxlength="200"')}
<label>${t('common.description')}<textarea name="description" rows="5" maxlength="3000">${esc(item?.description)}</textarea></label>
${field('registration_opens_at', t('activities.registration_opens_blank_as_soon_as'), 'datetime-local', localInput(item?.registration_opens_at))}
${field('registration_closes_at', t('activities.registration_closes_required_before_publishing'), 'datetime-local', localInput(item?.registration_closes_at))}
${field('modification_closes_at', t('activities.deadline_cancel_register_again_blank_same'), 'datetime-local', localInput(item?.modification_closes_at))}
${item?.status === 'published' ? activityNotifyBox.replace(t('activities.notify_members'), t('activities.notify_registered_members_when_date_time')) + '<label class="check"><input type="checkbox" name="auto_notify" ' + (item.auto_notify_from ? 'checked' : '') + '>' + t('activities.automatic_notifications_when_registration_opens') + '</label>' : ''}
${translationCheckbox()}
<div class="admin-actions"><button>${item ? t('common.save_changes') : t('activities.create_draft')}</button></div></form>`;
}

async function showActivities() {
  if (activityState.detail) return showActivity(activityState.detail.activity.id);
  const panel = document.querySelector('#panel');
  const list = await api('/admin/activities');
  if (!panel.isConnected || session.tab !== 'activities') return;
  activityState.list = list;
  panel.innerHTML = `<section class="admin-card"><h2>${t('common.activity')}</h2>${list.activities.length ? `<ul class="admin-list">${list.activities.map(item => `<li><strong>${esc(item.title)}</strong> <span class="admin-tag">${activityStatuses[item.status]}</span>${item.kind === 'race' ? ' <span class="admin-tag">' + t('common.race') + '</span>' : ''}${item.category ? ` <span class="admin-tag">${esc(item.category)}</span>` : ''}
<p>${[activityWhenText(item), item.venue && esc(item.venue), item.registration_closes_at && t('activities.closes_registration_closes_at', { registration_closes_at: momentText(item.registration_closes_at) }), t('activities.joined_count_registered', { joined_count: item.joined_count })].filter(Boolean).join(' · ')}</p>
<div class="admin-actions"><button type="button" data-action="activity-open" data-id="${item.id}">${t('activities.manage')}</button></div></li>`).join('')}</ul>` : '<p>' + t('activities.there_no_activities_manage') + '</p>'}</section>
${can('activity', 'race') ? `<section class="admin-card"><h2>${t('common.add_activity')}</h2><p>${t('activities.create_draft_first_then_add_cover')}</p>${activityForm(null, list.categories, list.unlinked_races)}</section>` : ''}
${can('activity') ? categoryCard('activities', list.categories, t('activities.categories_for_display_only_dont_affect')) : ''}`;
}

// 收費方案。金額只影響之後的報名；已報名但沒有計費的人要另外明確建立應收。
const activityMoney = amount => 'NT$ ' + amount.toLocaleString('en-US');
const activityFeeRow = (option = {}) => `<div class="form-grid" data-fee-option data-id="${esc(option.id)}"><label>${t('common.option_name')}<input data-fee-name maxlength="60" value="${esc(option.name)}" placeholder="${t('activities.e_g_four_person_room')}"></label><label>${t('activities.amount_per_person_nt')}<input data-fee-amount type="number" min="0" step="1" value="${esc(option.amount)}"></label><button type="button" class="subtle" data-action="activity-fee-remove">${t('activities.remove_option')}</button></div>`;
function activityFeeCard(item, members) {
  const fee = item.fee;
  const priced = fee?.mode === 'priced';
  const uncharged = priced ? members.filter(member => member.status === 'joined' && member.fee_amount === null) : [];
  const modes = { free: t('activities.free'), priced: t('activities.paid'), pending: t('activities.decided_members_can_register_no_charge') };
  return `<section class="admin-card"><h2>${t('activities.fee')}</h2>${item.status === 'cancelled' ? `<p>${fee ? modes[fee.mode] : t('common.not_set')}</p>` : `<form class="admin-form" data-form="activity-fees" data-version="${fee?.version ?? 0}">
<label>${t('activities.how_charge')}<select name="mode" data-activity-fee-mode>${fee ? '' : '<option value="">' + t('activities.not_set_no_charge_members_see') + '</option>'}${Object.entries(modes).map(([key, label]) => `<option value="${key}" ${fee?.mode === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<div class="admin-form" data-activity-fee-options ${priced ? '' : 'hidden'}><p><small>${t('activities.if_theres_just_one_price_add')}</small></p>
<div data-activity-fee-list>${(priced ? fee.options : [{ name: '報名費' }]).map(activityFeeRow).join('')}</div><div class="admin-actions"><button type="button" class="subtle" data-action="activity-fee-add">${t('activities.add_option')}</button></div></div>
<div class="admin-actions"><button>${t('activities.save_fee_settings')}</button></div></form>`}
${uncharged.length && item.status !== 'cancelled' ? `<details class="member-optional"><summary>${t('activities.count_registered_member_hasnt_been_charged', { count: uncharged.length })}</summary><form class="admin-form" data-form="activity-charges"><p>${t('activities.charges_never_added_retroactively_on_their')}</p>
<label>${t('activities.fee_option')}<select name="fee_option_id">${fee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}${punct.pipe}${activityMoney(option.amount)}</option>`).join('')}</select></label>
<div>${uncharged.map(member => `<label class="check"><input type="checkbox" name="member_ids" value="${esc(member.member_id)}" checked>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</label>`).join('')}</div><div class="admin-actions"><button>${t('activities.create_charges')}</button></div></form></details>` : ''}
<p><small>${t('activities.only_sets_prices_doesnt_show_who')}</small></p></section>`;
}

async function showActivity(id, detail) {
  const panel = document.querySelector('#panel');
  const next = detail ?? await api('/admin/activities/' + id);
  if (!panel.isConnected || session.tab !== 'activities') return;
  activityState.detail = next;
  const { activity: item, categories, members } = next;
  panel.innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="activity-back">${t('activities.all_activities')}</button></p>
<h2>${esc(item.title)} <span class="admin-tag">${activityStatuses[item.status]}</span></h2><p>${activityWhenText(item)}${item.venue ? ' · ' + esc(item.venue) : ''}</p>
<div class="admin-form">${activityNotifyBox}${item.status === 'published' ? `<p><small>${t('activities.automatic_notifications_at_opening_time_24', { status: item.auto_notify_from ? t('activities.on') : t('activities.off') })}</small></p>` : '<p><small>' + t('activities.if_unticked_there_will_no_automatic') + '</small></p>'}</div><div class="admin-actions">${item.status === 'published' ? '<button type="button" class="danger" data-action="activity-status" data-id="cancelled">' + t('common.cancel_activity') + '</button>' : `<button type="button" data-action="activity-status" data-id="published">${item.status === 'draft' ? t('activities.publish') : t('activities.restore')}</button>`}
${item.status === 'draft' ? '<button type="button" class="danger" data-action="activity-delete">' + t('common.delete_draft') + '</button>' : `<a class="button subtle" href="/activities?id=${item.id}">${t('activities.view_member_page')}</a>`}</div>
${item.race_id ? '<p><small>' + t('activities.handle_missing_details_divisions_photos_csv') + '</small></p>' : ''}</section>
<section class="admin-card"><h2>${t('activities.cover_optional')}</h2>${item.cover_url ? `<img class="activity-cover" src="${esc(item.cover_url)}" alt="${t('activities.activity_cover')}">` : '<p>' + t('activities.without_upload_members_see_default_layout') + '</p>'}
<div class="admin-form"><label>${item.cover_url ? t('activities.replace_cover') : t('activities.upload_cover')}${t('activities.jpg_png_up_5_mb_landscape')}<input type="file" data-activity-cover accept="image/jpeg,image/png"></label></div>
${item.cover_url ? '<div class="admin-actions"><button type="button" class="danger" data-action="activity-cover-delete">' + t('activities.remove_cover') + '</button></div>' : ''}</section>
${item.status === 'cancelled' ? '' : `<section class="admin-card"><details class="member-optional" ${item.status === 'draft' ? 'open' : ''}><summary>${t('activities.edit_details')}</summary>${activityForm(item, categories)}</details></section>`}
<section class="admin-card">${translationCard('activity', item.id)}</section>
${activityFeeCard(item, members)}
<section class="admin-card"><h2>${t('common.registration_list')}</h2><div class="admin-form">${item.status !== 'cancelled' && item.fee?.mode === 'priced' && item.fee.options.length > 1 ? `<label>${t('activities.fee_option_when_registering_for_someone')}<select id="activity-join-fee"><option value="">${t('common.select')}</option>${item.fee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}${punct.pipe}${activityMoney(option.amount)}</option>`).join('')}</select></label>` : ''}<label>${t('common.show')}<select id="activity-filter">${Object.entries({ joined: t('common.registered'), declined: t('common.not_going'), none: t('activities.no_answer'), all: t('common.all') }).map(([key, label]) => `<option value="${key}" ${activityState.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>${t('common.search_by_number_nickname')}<input id="activity-query" type="search" value="${esc(activityState.query)}"></label></div><div id="activity-members"></div></section>`;
  renderActivityMembers();
  void loadTranslations('activity', item.id).catch(() => {});
}

function renderActivityMembers() {
  const target = document.querySelector('#activity-members');
  if (!target) return;
  const { activity: item, members } = activityState.detail;
  const query = activityState.query.trim().toLowerCase();
  const shown = members.filter(member => (activityState.filter === 'all' || (member.status ?? 'none') === activityState.filter) &&
    (!query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query)));
  const chip = { joined: ['yes', t('common.registered')], declined: ['no', t('common.not_going')] };
  target.innerHTML = `<p>${t('common.count_person', { count: shown.length })}</p><ul class="admin-list">${shown.map(member => { const [tone, text] = chip[member.status] ?? ['none', t('activities.no_answer')]; return `<li><strong>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</strong> <span class="training-chip" data-response="${tone}">${text}</span>
${[!member.active && t('common.inactive_2'), !member.registered && t('common.not_registered'), member.by_staff && t('activities.entered_by_staff'), member.status === 'joined' && member.fee_amount !== null && esc(member.fee_option_name) + ' ' + activityMoney(member.fee_amount)].filter(Boolean).map(label => `<span class="admin-tag">${label}</span>`).join(' ')}${member.updated_at ? `<p>${t('common.updated_updated_at', { updated_at: momentText(member.updated_at) })}</p>` : ''}
${item.status === 'cancelled' ? '' : `<div class="admin-actions">${member.status !== 'joined' ? member.active ? `<button type="button" class="subtle" data-action="activity-join" data-id="${esc(member.member_id)}">${t('activities.register_for_them')}</button>` : '' : `<button type="button" class="subtle" data-action="activity-decline" data-id="${esc(member.member_id)}">${t('activities.cancel_registration')}</button>`}</div>`}</li>`; }).join('')}</ul>`;
}

// 由 shared/admin-router.js 的共用 input／change 事件呼叫。
function activityAdminInput(target) {
  if (target.id === 'activity-query') { activityState.query = target.value; renderActivityMembers(); }
}
async function activityAdminChange(target) {
  if (target.id === 'activity-filter') { activityState.filter = target.value; renderActivityMembers(); }
  if (target.matches?.('[data-activity-fee-mode]')) target.form.querySelector('[data-activity-fee-options]').hidden = target.value !== 'priced';
  const form = target.closest?.('form[data-form="activity"]');
  if (form && target.name === 'kind') form.querySelector('[data-activity-race]').hidden = target.value !== 'race';
  if (form && target.name === 'race_id' && target.value && !form.elements.title.value) form.elements.title.value = activityState.list.unlinked_races.find(race => race.id === target.value).name;
  if (target.matches?.('[data-activity-cover]') && target.files.length) {
    const data = new FormData();
    data.append('file', target.files[0]);
    target.disabled = true;
    message(t('activities.uploading_cover'));
    try { await showActivity(null, await apiForm('/admin/activities/' + activityState.detail.activity.id + '/cover', data)); message(t('activities.cover_updated')); }
    catch (error) { target.disabled = false; target.value = ''; await handleError(error); }
  }
}
