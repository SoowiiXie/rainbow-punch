// 活動管理：一般活動（activity）與賽事（race 或單場賽務）共用入口，伺服器依權限只回傳可管理的活動。
const activityState = { list: null, detail: null, query: '', filter: 'joined', order: null, rosterPage: 1, openGroups: new Set(['active']), openItems: new Set() };
const resetActivityView = () => Object.assign(activityState, { list: null, detail: null, query: '', filter: 'joined', order: null, rosterPage: 1 });
const activityStatuses = { draft: t('common.draft'), published: t('common.published'), cancelled: t('common.cancelled') };
const activityNotifyBox = '<label class="check"><input type="checkbox" name="notify" checked>' + t('common.notify_members_in_app_enabled_push') + '</label>';
const activityWhenText = item => item.collect ? '' : !item.start_date ? t('activities.date_announced') : dateText(item.start_date) + (item.start_time ? ' ' + item.start_time : '') + (item.end_date && item.end_date !== item.start_date ? ' – ' + dateText(item.end_date) + (item.end_time ? ' ' + item.end_time : '') : item.end_time ? '–' + item.end_time : '');

function activityForm(item, categories, races = []) {
  const field = (name, label, type, value, extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const kinds = [can('activity') && ['general', t('activities.general_activity')], can('activity') && ['order', t('activities.order_type')], can('race') && ['race', t('common.race')]].filter(Boolean);
  // 採買沒有活動日期與地點，時間欄位的說法也不同；新增時隨類型切換。
  const order = Boolean(item?.collect);
  const dual = (event, collect) => `<span data-activity-event ${order ? 'hidden' : ''}>${event}</span><span data-activity-order ${order ? '' : 'hidden'}>${collect}</span>`;
  return `<form class="admin-form" data-form="activity" data-id="${esc(item?.id)}" data-version="${esc(item?.version)}">
${item ? '' : `<label>${t('activities.type_cant_changed_later')}<select name="kind">${kinds.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<label data-activity-race ${kinds[0]?.[0] === 'race' ? '' : 'hidden'}>${t('activities.link_existing_race')}<select name="race_id"><option value="">${t('activities.dont_link_create_new_race')}</option>${races.map(race => `<option value="${race.id}">${esc(race.name)}</option>`).join('')}</select><small>${t('activities.after_linking_everyone_on_race_list')}</small></label>`}
<p data-activity-order ${order && !item ? '' : 'hidden'}><small>${t('activities.order_admin_note')}</small></p>
<label>${t('common.name')}<input name="title" maxlength="120" required value="${esc(item?.title)}"></label>
<label>${t('activities.category_optional')}<select name="category_id"><option value="">${t('activities.no_category')}</option>${categoryOptions(categories, item?.category_id, 'id')}</select></label>
<div class="activity-when" data-activity-event ${order ? 'hidden' : ''}><div class="admin-form form-pair">${field('start_date', t('activities.start_date_blank_if_undecided'), 'date', item?.start_date)}${field('start_time', t('common.start_time'), 'time', item?.start_time)}${field('end_date', t('activities.end_date_blank_if_same_day'), 'date', item?.end_date)}${field('end_time', t('common.end_time'), 'time', item?.end_time)}</div>
${field('venue', t('activities.location_goes_into_members_phone_calendars'), 'text', item?.venue, 'maxlength="200"')}</div>
<label>${t('common.description')}<textarea name="description" rows="5" maxlength="3000">${esc(item?.description)}</textarea></label>
${field('registration_closes_at', dual(t('activities.registration_closes_required_before_publishing'), t('activities.order_closes_label')), 'datetime-local', localInput(item?.registration_closes_at))}
<details class="member-optional" ${item?.registration_opens_at || item?.modification_closes_at ? 'open' : ''}><summary>${t('activities.more_times')}</summary><div class="admin-form">${field('registration_opens_at', dual(t('activities.registration_opens_blank_as_soon_as'), t('activities.order_opens_label')), 'datetime-local', localInput(item?.registration_opens_at))}
${field('modification_closes_at', dual(t('activities.deadline_cancel_register_again_blank_same'), t('activities.order_modify_label')), 'datetime-local', localInput(item?.modification_closes_at))}</div></details>
${item?.status === 'published' ? activityNotifyBox.replace(t('activities.notify_members'), t('activities.notify_registered_members_when_date_time')) + '<label class="check"><input type="checkbox" name="auto_notify" ' + (item.auto_notify_from ? 'checked' : '') + '>' + t('activities.automatic_notifications_when_registration_opens') + '</label>' : ''}
${translationCheckbox()}
<div class="admin-actions"><button>${item ? t('common.save_changes') : t('activities.create_draft')}</button></div></form>`;
}

// 後台依處理狀態分組；採買與一般活動共用截止時間，避免無活動日期的採買永遠排最後。
function groupAdminActivities(activities, now = new Date().toISOString()) {
  const groups = { draft: [], active: [], closed: [], cancelled: [] };
  const today = new Date(Date.parse(now) + 8 * 3600000).toISOString().slice(0, 10);
  const byDate = new Map();
  for (const item of activities) {
    const deadlines = [item.registration_closes_at, item.modification_closes_at].filter(Boolean).sort();
    const next = deadlines.find(at => at > now), last = deadlines.at(-1);
    const ended = !item.collect && (item.end_date ?? item.start_date ?? today) < today;
    const group = item.status === 'draft' ? 'draft' : item.status === 'cancelled' ? 'cancelled' : ended || last && !next ? 'closed' : 'active';
    const sortDate = group === 'draft' ? item.created_at : group === 'cancelled' ? item.cancelled_at ?? item.updated_at : group === 'closed' ? last ?? item.end_date ?? item.start_date : next;
    byDate.set(item, sortDate ?? (group === 'active' ? '9999' : ''));
    groups[group].push(item);
  }
  for (const [group, items] of Object.entries(groups)) items.sort((a, b) =>
    (group === 'active' ? 1 : -1) * byDate.get(a).localeCompare(byDate.get(b)) ||
    (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.id.localeCompare(b.id));
  return groups;
}

function renderAdminActivityGroups(activities, openGroups = activityState.openGroups, now, openItems = activityState.openItems) {
  const groups = groupAdminActivities(activities, now);
  const headings = {
    draft: t('activities.admin_group_draft', { count: groups.draft.length }),
    active: t('activities.admin_group_active', { count: groups.active.length }),
    closed: t('activities.admin_group_closed', { count: groups.closed.length }),
    cancelled: t('activities.admin_group_cancelled', { count: groups.cancelled.length }),
  };
  return Object.entries(groups).filter(([, items]) => items.length).map(([group, items]) => `<details class="member-optional" data-activity-group="${group}" ${openGroups.has(group) ? 'open' : ''}><summary>${headings[group]}</summary><ul class="admin-list activity-admin-list">${items.map(item => adminActivityListItem(item, openItems.has(item.id))).join('')}</ul></details>`).join('');
}

function adminActivityListItem(item, open) {
  const when = [activityWhenText(item), item.venue && esc(practiceVenueLabel(item.venue))].filter(Boolean).join(' · ');
  const deadlines = [item.registration_closes_at && t('activities.closes_registration_closes_at', { registration_closes_at: momentText(item.registration_closes_at) }), item.modification_closes_at && item.modification_closes_at !== item.registration_closes_at && t('activities.change_deadline') + punct.colon + momentText(item.modification_closes_at)].filter(Boolean);
  return `<li><details class="member-optional" data-activity-item="${esc(item.id)}" ${open ? 'open' : ''}><summary>${esc(item.title)}</summary><div class="activity-admin-info">
<div class="activity-admin-tags"><span class="admin-tag">${activityStatuses[item.status]}</span>${item.kind === 'race' ? '<span class="admin-tag">' + t('common.race') + '</span>' : ''}${item.collect ? '<span class="admin-tag">' + t('activities.order_type') + '</span>' : ''}${item.category ? `<span class="admin-tag">${esc(item.category)}</span>` : ''}</div>
${when ? `<p>${when}</p>` : ''}${deadlines.map(text => `<p>${text}</p>`).join('')}
<div class="admin-actions"><span>${item.collect ? t('activities.order_people_count', { count: item.joined_count }) : t('activities.joined_count_registered', { joined_count: item.joined_count })}</span><button type="button" class="subtle" data-action="activity-open" data-id="${esc(item.id)}">${t('activities.manage')}</button></div>
</div></details></li>`;
}

async function showActivities() {
  if (activityState.detail) return showActivity(activityState.detail.activity.id);
  const panel = document.querySelector('#panel');
  const list = await api('/admin/activities');
  if (!panel.isConnected || session.tab !== 'activities') return;
  activityState.list = list;
  panel.innerHTML = `${can('activity', 'race') ? `<section class="admin-card">${adminAdd(t('common.add_activity'), `<p>${t('activities.create_draft_first_then_add_cover')}</p>${activityForm(null, list.categories, list.unlinked_races)}`)}</section>` : ''}
<section class="admin-card"><h2>${t('common.activity')}</h2>${list.activities.length ? renderAdminActivityGroups(list.activities) : '<p>' + t('activities.there_no_activities_manage') + '</p>'}</section>
${can('activity') ? categoryCard('activities', list.categories, t('activities.categories_for_display_only_dont_affect')) : ''}`;
  // 初次只展開進行中；本次操作展開的分組與活動在返回清單時保留。
  for (const details of panel.querySelectorAll('[data-activity-group], [data-activity-item]')) details.addEventListener('toggle', event => {
    if (event.target !== details) return;
    const key = details.dataset.activityGroup ?? details.dataset.activityItem;
    const opened = details.dataset.activityGroup ? activityState.openGroups : activityState.openItems;
    if (details.open) opened.add(key);
    else opened.delete(key);
  });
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

// ---- 採買：商品設定、訂購統計 ----
const orderSizeRow = (size = {}) => `<li data-order-size-row data-id="${esc(size.id)}"><strong>${esc(size.name)}</strong><label class="check"><input type="checkbox" data-size-stop ${size.sold_out ? 'checked' : ''}>${t('activities.order_sold_out')}</label><button type="button" class="subtle" data-action="order-size-remove" aria-label="${t('activities.order_remove_size', { name: esc(size.name) })}">✕</button></li>`;
const orderItemRow = (item = { sizes: [] }) => `<fieldset class="order-edit" data-order-edit data-id="${esc(item.id)}"><div class="form-grid"><label>${t('activities.order_item_name')}<input data-item-name maxlength="60" value="${esc(item.name)}"></label><label>${t('activities.order_price')}<input data-item-amount type="number" inputmode="numeric" min="0" step="1" value="${esc(item.amount)}"></label></div>
<label>${t('activities.order_max')}<input data-item-max type="number" inputmode="numeric" min="1" max="99" step="1" value="${esc(item.max)}"></label>
<div><p><strong>${t('activities.order_sizes_optional')}</strong></p><ul class="order-size-list" data-order-sizes>${item.sizes.map(orderSizeRow).join('')}</ul>
<label>${t('activities.order_sizes_hint')}<input data-size-new maxlength="200"></label><div class="admin-actions"><button type="button" class="subtle" data-action="order-size-add">${t('activities.order_add_sizes')}</button></div></div>
<label class="check"><input type="checkbox" data-item-stop ${item.sold_out ? 'checked' : ''}>${t('activities.order_mark_sold_out')}</label>
<div class="admin-actions"><button type="button" class="subtle" data-action="order-item-remove">${t('activities.order_remove_item')}</button></div></fieldset>`;
// 輸入框裡的尺寸加進清單；同名的不重複加。
function addOrderSizes(row) {
  const input = row.querySelector('[data-size-new]');
  const list = row.querySelector('[data-order-sizes]');
  const known = new Set([...list.querySelectorAll('strong')].map(node => node.textContent));
  for (const name of input.value.split(/[、,，;；\n]/).map(text => text.trim()).filter(Boolean)) if (!known.has(name)) { known.add(name); list.insertAdjacentHTML('beforeend', orderSizeRow({ name })); }
  input.value = '';
}
const orderNumber = input => input.value === '' ? null : Number(input.value);
const readOrderItems = form => [...form.querySelectorAll('[data-order-edit]')].map(row => {
  addOrderSizes(row);
  return { id: row.dataset.id || undefined, name: row.querySelector('[data-item-name]').value, amount: orderNumber(row.querySelector('[data-item-amount]')), max: orderNumber(row.querySelector('[data-item-max]')), sold_out: row.querySelector('[data-item-stop]').checked,
    sizes: [...row.querySelectorAll('[data-order-size-row]')].map(size => ({ id: size.dataset.id || undefined, name: size.querySelector('strong').textContent, sold_out: size.querySelector('[data-size-stop]').checked })) };
});
const orderItemsCard = item => item.status === 'cancelled' ? '' : `<section class="admin-card"><details class="member-optional" ${item.fee?.items.length && item.status !== 'draft' ? '' : 'open'}><summary>${t('activities.order_items')}</summary><p><small>${t('activities.order_items_note')}</small></p>
<form class="admin-form" data-form="activity-items" data-version="${item.fee?.version ?? 0}"><div data-order-items>${(item.fee?.items.length ? item.fee.items : [undefined]).map(entry => orderItemRow(entry)).join('')}</div>
<div class="admin-actions"><button type="button" class="subtle" data-action="order-item-add">${t('activities.order_add_item')}</button><button>${t('activities.order_save_items')}</button></div></form></details></section>`;
const orderReportCard = (item, { people, count, total, items }) => item.status === 'draft' ? '' : `<section class="admin-card"><h2>${t('activities.order_report')}</h2>${people ? `<p>${t('activities.order_report_total', { people, count, amount: activityMoney(total) })}</p>
<table class="order-table"><thead><tr><th scope="col">${t('activities.order_item')}</th><th scope="col">${t('activities.order_to_buy')}</th></tr></thead><tbody>${items.map(line => `<tr><th scope="row">${esc(line.name)}${line.size ? '・' + esc(line.size) : ''}</th><td>${line.quantity}</td></tr>`).join('')}</tbody></table>
<div class="admin-actions"><a class="button dark" href="/api/admin/activities/${item.id}/orders" download>${t('activities.order_export')}</a><button type="button" class="subtle" data-action="order-everyone">${t('activities.order_everyone')}</button></div>` : `<p>${t('activities.order_none_yet')}</p>`}</section>`;

async function showActivity(id, detail) {
  const panel = document.querySelector('#panel');
  const next = detail ?? await api('/admin/activities/' + id);
  if (!panel.isConnected || session.tab !== 'activities') return;
  if (activityState.detail?.activity.id !== next.activity.id) activityState.rosterPage = 1;
  activityState.detail = next;
  const { activity: item, categories, members } = next;
  // 平常打開是看誰報名了，名單排最前；草稿要先把內容填完，設定排前面。
  const cover = `<section class="admin-card"><details class="member-optional"><summary>${t('activities.cover_optional')}</summary>${item.cover_url ? `<img class="activity-cover" src="${esc(item.cover_url)}" alt="${t('activities.activity_cover')}">` : '<p>' + t('activities.without_upload_members_see_default_layout') + '</p>'}
<div class="admin-form"><label>${item.cover_url ? t('activities.replace_cover') : t('activities.upload_cover')}${t('activities.jpg_png_up_5_mb_landscape')}<input type="file" data-activity-cover accept="image/jpeg,image/png"></label></div>
${item.cover_url ? '<div class="admin-actions"><button type="button" class="danger" data-action="activity-cover-delete">' + t('activities.remove_cover') + '</button></div>' : ''}</details></section>`;
  const edit = item.status === 'cancelled' ? '' : `<section class="admin-card"><details class="member-optional" ${item.status === 'draft' ? 'open' : ''}><summary>${t('activities.edit_details')}</summary>${activityForm(item, categories)}</details></section>`;
  const translation = `<section class="admin-card">${translationCard('activity', item.id)}</section>`;
  const fees = item.collect ? orderItemsCard(item) : activityFeeCard(item, members);
  const roster = `<section class="admin-card" id="activity-list"><h2>${item.collect ? t('activities.order_list') : t('common.registration_list')}</h2><div class="admin-form">${item.status !== 'cancelled' && item.fee?.mode === 'priced' && item.fee.options.length > 1 ? `<label>${t('activities.fee_option_when_registering_for_someone')}<select id="activity-join-fee"><option value="">${t('common.select')}</option>${item.fee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}${punct.pipe}${activityMoney(option.amount)}</option>`).join('')}</select></label>` : ''}<div class="admin-form form-pair"><label>${t('common.show')}<select id="activity-filter">${Object.entries(item.collect ? { joined: t('activities.order_signed_up'), declined: t('activities.order_withdrawn'), none: t('activities.order_status_none'), all: t('common.all') } : { joined: t('common.registered'), declined: t('common.not_going'), none: t('activities.no_answer'), all: t('common.all') }).map(([key, label]) => `<option value="${key}" ${activityState.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>${t('common.search_by_number_nickname')}<input id="activity-query" type="search" value="${esc(activityState.query)}"></label></div></div><div id="activity-members"></div></section>`;
  panel.innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="activity-back">${t('activities.all_activities')}</button></p>
<h2>${esc(item.title)} <span class="admin-tag">${activityStatuses[item.status]}</span>${item.collect ? ' <span class="admin-tag">' + t('activities.order_type') + '</span>' : ''}</h2><p>${item.collect ? item.registration_closes_at ? t('activities.order_closes_at', { at: momentText(item.registration_closes_at) }) : '' : activityWhenText(item)}${item.venue ? ' · ' + esc(practiceVenueLabel(item.venue)) : ''}</p>
<div class="admin-form">${activityNotifyBox}${item.status === 'published' ? `<p><small>${t('activities.automatic_notifications_at_opening_time_24', { status: item.auto_notify_from ? t('activities.on') : t('activities.off') })}</small></p>` : '<p><small>' + t('activities.if_unticked_there_will_no_automatic') + '</small></p>'}</div><div class="admin-actions">${item.status === 'published' ? '<button type="button" class="danger" data-action="activity-status" data-id="cancelled">' + (item.collect ? t('activities.order_cancel_button') : t('common.cancel_activity')) + '</button>' : `<button type="button" data-action="activity-status" data-id="published">${item.status === 'draft' ? t('activities.publish') : item.collect ? t('activities.order_restore_button') : t('activities.restore')}</button>`}
${item.status === 'draft' ? '<button type="button" class="danger" data-action="activity-delete">' + t('common.delete_draft') + '</button>' : `<a class="button subtle" href="/activities?id=${item.id}">${t('activities.view_member_page')}</a>`}</div>
${item.race_id ? '<p><small>' + t('activities.handle_missing_details_divisions_photos_csv') + '</small></p>' : ''}</section>
${item.collect ? orderReportCard(item, next.orders) : ''}
${item.status === 'draft' ? edit + fees + cover + translation + roster : roster + fees + edit + cover + translation}`;
  renderActivityMembers();
  void loadTranslations('activity', item.id).catch(() => {});
}

// 幹部代為登記、修改或取消；一次只開一個人的選擇畫面。
let orderPicker = null;
const orderMemberActions = (item, member) => activityState.order === member.member_id ? `<div data-order-form></div><div class="admin-actions"><button type="button" class="subtle" data-action="order-close">${t('common.cancel_editing')}</button></div>`
  : `<div class="admin-actions">${member.active && item.fee?.items.length ? `<button type="button" class="subtle" data-action="order-open" data-id="${esc(member.member_id)}">${member.status === 'joined' ? t('activities.order_edit_for_them') : t('activities.order_for_them')}</button>` : ''}${member.status === 'joined' ? `<button type="button" class="subtle" data-action="order-decline" data-id="${esc(member.member_id)}">${t('activities.order_cancel')}</button>` : ''}</div>`;

function renderActivityMembers() {
  const target = document.querySelector('#activity-members');
  if (!target) return;
  const { activity: item, members } = activityState.detail;
  const query = activityState.query.trim().toLowerCase();
  const shown = members.filter(member => (activityState.filter === 'all' || (member.status ?? 'none') === activityState.filter) &&
    (!query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query)));
  const chip = item.collect ? { joined: ['yes', t('activities.order_signed_up')], declined: ['no', t('activities.order_withdrawn')] } : { joined: ['yes', t('common.registered')], declined: ['no', t('common.not_going')] };
  const editing = activityState.order;
  target.innerHTML = `<p>${t('common.count_person', { count: shown.length })}</p><ul class="admin-list${item.collect ? '' : ' entry-list'}">${shown.map(member => { const [tone, text] = chip[member.status] ?? ['none', item.collect ? t('activities.order_status_none') : t('activities.no_answer')]; return `<li data-activity-roster-row${editing === member.member_id ? ' data-order-member' : ''}><div><strong>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</strong>${activityState.filter === 'all' ? ` <span class="training-chip" data-response="${tone}">${text}</span>` : ''}
${[!member.active && t('common.inactive_2'), !member.registered && t('common.not_registered'), member.by_staff && t('activities.entered_by_staff'), item.collect ? member.status === 'joined' && member.fee_amount > 0 && (member.paid ? t('activities.order_paid') : t('activities.order_unpaid')) : member.status === 'joined' && member.fee_amount !== null && esc(member.fee_option_name) + ' ' + activityMoney(member.fee_amount)].filter(Boolean).map(label => `<span class="admin-tag">${label}</span>`).join(' ')}${member.updated_at ? `<p><small>${t('common.updated_updated_at', { updated_at: momentText(member.updated_at) })}</small></p>` : ''}${item.collect && member.lines.length && editing !== member.member_id ? `<details class="member-optional" ${adminFoldAttrs('activity:order:' + item.id + ':' + member.member_id)}><summary>${t('activities.order_sum', { count: member.lines.reduce((sum,line) => sum + line.quantity, 0) })}${punct.pipe}${activityMoney(member.fee_amount)}</summary>${globalThis.rpOrderForm.table(member.lines)}</details>` : ''}</div>
${item.status === 'cancelled' ? '' : item.collect ? orderMemberActions(item, member) : `<div class="admin-actions">${member.status !== 'joined' ? member.active ? `<button type="button" class="subtle" data-action="activity-join" data-id="${esc(member.member_id)}">${t('activities.register_for_them')}</button>` : '' : `<button type="button" class="subtle" data-action="activity-decline" data-id="${esc(member.member_id)}">${t('activities.cancel_registration')}</button>`}</div>`}</li>`; }).join('')}</ul><div data-activity-roster-pages></div>`;
  filterActivityRosterPage();
  const form = target.querySelector('[data-order-form]');
  orderPicker = form && globalThis.rpOrderForm.mount(form, { items: item.fee.items, saved: members.find(member => member.member_id === editing).lines, note: t('activities.order_for_them_note'), submit: `<button type="button" class="order-submit" data-action="order-save" data-id="${esc(editing)}">${t('activities.confirm_submit')}</button>` });
}

// 只切換既有列的可見性，翻頁不重建採買編輯器或已填數量。
function filterActivityRosterPage() {
  const target = document.querySelector('#activity-members');
  if (!target) return;
  const rows = [...target.querySelectorAll('[data-activity-roster-row]')];
  const { items, page, pages } = paginateMembers(rows, activityState.rosterPage);
  activityState.rosterPage = page;
  const visible = new Set(items);
  for (const row of rows) row.hidden = !visible.has(row);
  const controls = target.querySelector('[data-activity-roster-pages]');
  if (controls) controls.innerHTML = adminPageControls('activity-roster-page', 'roster', page, pages);
}

// 由 shared/admin-router.js 的共用 input／change 事件呼叫。
function activityAdminInput(target) {
  if (target.id === 'activity-query') { activityState.query = target.value; activityState.rosterPage = 1; renderActivityMembers(); }
}
async function activityAdminChange(target) {
  if (target.id === 'activity-filter') { activityState.filter = target.value; activityState.rosterPage = 1; renderActivityMembers(); }
  if (target.matches?.('[data-activity-fee-mode]')) target.form.querySelector('[data-activity-fee-options]').hidden = target.value !== 'priced';
  const form = target.closest?.('form[data-form="activity"]');
  if (form && target.name === 'kind') form.querySelector('[data-activity-race]').hidden = target.value !== 'race';
  if (form && target.name === 'kind') { for (const node of form.querySelectorAll('[data-activity-event]')) node.hidden = target.value === 'order'; for (const node of form.querySelectorAll('[data-activity-order]')) node.hidden = target.value !== 'order'; }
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
