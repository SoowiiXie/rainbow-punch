// 訓練管理：賽季 → 練習日 → 當日意願。只有 dispatch 權限時唯讀。
const trainingState = { season: null, plan: null, day: null, filter: 'all', query: '', editing: null, picked: new Set(), dayPages: {}, memberPage: 1, attendance: null, stats: false, list: false };
const resetTrainingView = () => Object.assign(trainingState, { season: null, plan: null, day: null, filter: 'all', query: '', editing: null, picked: new Set(), dayPages: {}, memberPage: 1, attendance: null, stats: false, list: false });
const trainingLabels = { yes: t('common.going'), no: t('common.not_going'), maybe: t('common.maybe'), none: t('common.no_answer') };
const trainingStates = { open: t('training.open_for_answers'), not_open: t('training.not_open_yet_2'), expired: t('training.closed'), closed: t('training.answers_closed'), cancelled: t('common.cancelled'), season_closed: t('training.season_not_open') };
const trainingSeasonStates = { active: t('common.in_progress'), closed: t('common.ended') };
const trainingSkips = { past: t('training.past'), cancelled: t('common.cancelled'), expired: t('training.closed'), unchanged: t('training.no_change') };
const trainingChip = (response, text = trainingLabels[response]) => `<span class="training-chip" data-response="${response}">${text}</span>`;
const trainingRuleText = rule => (rule.mode === 'weekly' ? t('training.last_i18n_weekday_before_practice', { i18n_weekday: i18nWeekday(rule.weekday) }) : rule.days ? t('training.days_day_before_practice', { days: rule.days }) : t('training.on_practice_day')) + ' ' + rule.time;
const trainingNotifyBox = '<label class="check"><input type="checkbox" name="notify" checked>' + t('common.notify_members_in_app_enabled_push') + '</label><p><small>' + t('training.when_create_open_restore_days_change') + '</small></p>';

function trainingSeasonForm(season = {}) {
  const rule = season.deadline_rule ?? { mode: 'weekly', weekday: 4, time: '12:00' };
  const weekly = rule.mode === 'weekly';
  return `<form class="admin-form" data-form="training-season" data-id="${esc(season.id)}" data-version="${esc(season.version)}">
<label>${t('training.season_name')}<input name="name" maxlength="60" required value="${esc(season.name)}" placeholder="${t('training.e_g_spring_2027')}"></label>
<div class="form-grid"><label>${t('common.start_date')}<input type="date" name="start_date" required value="${esc(season.start_date)}"></label>
<label>${t('common.end_date')}<input type="date" name="end_date" required value="${esc(season.end_date)}"></label></div>
<label>${t('training.opening_time_optional_blank_opens_as')}<input type="datetime-local" name="default_open_at" value="${localInput(season.default_open_at)}"></label>
<div class="form-grid"><label>${t('training.closing_rule')}<select name="mode"><option value="weekly">${t('training.weekday_before_each_practice')}</option><option value="days_before" ${weekly ? '' : 'selected'}>${t('training.n_days_before_each_practice')}</option></select></label>
<label data-training-rule="weekly" ${weekly ? '' : 'hidden'}>${t('training.weekday')}<select name="weekday">${[1, 2, 3, 4, 5, 6, 0].map(day => `<option value="${day}" ${(weekly ? rule.weekday : 4) === day ? 'selected' : ''}>${i18nWeekday(day)}</option>`).join('')}</select></label>
<label data-training-rule="days_before" ${weekly ? 'hidden' : ''}>${t('training.days')}<input type="number" name="days" min="0" max="60" value="${weekly ? 3 : rule.days}"></label>
<label>${t('training.closing_time')}<input type="time" name="time" required value="${esc(rule.time)}"></label></div>
<label>${t('training.notes_staff_only')}<textarea name="notes" maxlength="1000" rows="2">${esc(season.notes)}</textarea></label>
${season.id ? '<p><small>' + t('training.changing_rule_doesnt_affect_existing_practice') + '</small></p>' : ''}
<div class="admin-actions"><button>${season.id ? t('common.save_settings') : t('training.create_season')}</button></div></form>`;
}

async function showTraining() {
  if (trainingState.attendance && can('training')) return showAttendance(trainingState.attendance);
  if (trainingState.stats && can('training')) return showAttendanceStats();
  if (trainingState.day) return showTrainingDay(trainingState.day.day.id);
  if (trainingState.season) return showTrainingSeason(trainingState.season.season.id);
  const panel = document.querySelector('#panel');
  const { seasons } = await api('/admin/training/seasons');
  if (!panel.isConnected || session.tab !== 'training') return;
  // 平常只有一個進行中的賽季，直接打開；按「全部賽季」才停在列表。
  const active = seasons.filter(season => season.status === 'active');
  if (!trainingState.list && active.length === 1) return showTrainingSeason(active[0].id);
  panel.innerHTML = `${can('training') ? `<section class="admin-card">${adminAdd(t('common.add_season'), `<p>${t('training.create_season_add_practice_days_members')}</p>${trainingSeasonForm()}`)}</section>` : ''}
<section class="admin-card"><h2>${t('training.seasons_practice_days')}</h2>${can('training') ? '<div class="admin-actions"><button type="button" class="subtle" data-action="attendance-stats-open">' + t('training.attendance_statistics') + '</button></div>' : ''}${seasons.length ? `<ul class="admin-list">${seasons.map(season => `<li><strong>${esc(season.name)}</strong> <span class="admin-tag">${trainingSeasonStates[season.status]}</span>
<p>${t('training.start_date_end_date_day_count_practice_day_close', { start_date: season.start_date, end_date: season.end_date, day_count: season.day_count, training_rule_text: trainingRuleText(season.deadline_rule) })}</p><div class="admin-actions"><button type="button" data-action="training-open" data-id="${season.id}">${t('training.view_practice_days_answers')}</button></div></li>`).join('')}</ul>` : '<p>' + t('training.there_no_seasons') + '</p>'}</section>`;
}

const trainingCounts = counts => ['yes', 'maybe', 'no', 'none'].map(key => trainingChip(key, trainingLabels[key] + ' ' + counts[key])).join(' ');

function trainingPlanCard({ days, unchecked_years: years }) {
  const usable = days.filter(day => !day.used_by && !day.invalid);
  return `<form class="admin-form training-next" data-form="training-create"><h3>${t('training.preview_count_day', { count: days.length })}</h3>
${years.length ? `<p class="dispatch-warning">${t('training.make_up_workdays_for_years_havent', { years: years.join(punct.list) })}</p>` : '<p><small>' + t('training.make_up_workdays_in_period_were') + '</small></p>'}
<fieldset><legend>${t('training.untick_dates_without_practice')}</legend>${days.map(day => `<label class="check"><input type="checkbox" name="dates" value="${day.date}" ${day.used_by || day.invalid ? 'disabled' : 'checked'}><span>${i18nDate(day.date)}${punct.colon}${day.used_by ? t('training.already_in_used_by', { used_by: esc(day.used_by) }) : t('common.closes_closes_at', { closes_at: momentText(day.closes_at) }) + (day.invalid ? t('training.earlier_than_opening_time_adjust_season') : day.expired ? t('training.already_closed') : '')}</span></label>`).join('') || '<p>' + t('training.no_matching_dates') + '</p>'}</fieldset>
${venueField(t('training.location_optional_can_changed_later'), '', { blank: true, hint: t('training.members_see_goes_into_their_phone') })}
${trainingState.season.season.status === 'active' ? trainingNotifyBox : ''}
<div class="admin-actions"><button ${usable.length ? '' : 'disabled'}>${t('training.create_ticked_dates')}</button></div></form>`;
}

const trainingChanges = { rule: t('training.apply_season_closing_rule'), deadline: t('training.set_closing_time'), 'opens-now': t('training.open_now'), opens: t('training.set_opening_time'), close: t('training.close_answers'), auto: t('training.undo_closing_follow_schedule_again'), cancel: t('training.cancel_practice'), restore: t('training.restore_practice'), venue: t('training.change_location'), notes: t('training.change_notes_visible_members'), 'remind-on': t('training.turn_on_automatic_notifications'), 'remind-off': t('training.turn_off_automatic_notifications') };

async function showTrainingSeason(id) {
  const panel = document.querySelector('#panel');
  const detail = await api('/admin/training/seasons/' + id);
  if (!panel.isConnected || session.tab !== 'training') return;
  Object.assign(trainingState, { season: detail, day: null, editing: null });
  renderTrainingSeason();
}

function trainingDayGroups(days, edit, date = today()) {
  // 近期含今天起 14 個日曆日；其餘未來及過往日期各自分頁，不改意願開放規則。
  const cutoff = new Date(Date.parse(date + 'T00:00:00Z') + 14 * 86400000).toISOString().slice(0, 10);
  const sorted = [...days].sort((a,b) => a.practice_date.localeCompare(b.practice_date));
  const groups = [
    ['near', t('training.next_two_weeks'), sorted.filter(day => day.practice_date >= date && day.practice_date < cutoff)],
    ['later', t('training.later_practice_days'), sorted.filter(day => day.practice_date >= cutoff)],
    ['past', t('training.past'), sorted.filter(day => day.practice_date < date).reverse()]
  ];
  const row = day => `<li${edit ? ' class="admin-check-fold-row"' : ''}>${edit ? `<label class="admin-fold-check"><input type="checkbox" data-training-row="${esc(day.id)}" aria-label="${esc(dateText(day.practice_date))}" ${trainingState.picked.has(day.id) ? 'checked' : ''}></label>` : ''}<details class="admin-fold-row" ${adminFoldAttrs('training-day:' + day.id)}><summary><strong>${dateText(day.practice_date)}</strong> <span class="admin-tag">${trainingStates[day.state]}</span>${['open','finalized'].includes(day.attendance_state) ? ` <span class="admin-tag" data-tone="${day.attendance_state === 'open' ? 'warning' : 'success'}">${attendanceDayTags[day.attendance_state]}</span>` : ''}<span class="admin-fold-meta training-day-counts">${trainingCounts(day.counts)}</span></summary>
<div class="admin-fold-body"><p>${[day.venue && esc(practiceVenueLabel(day.venue)), day.state === 'not_open' && t('training.opens_opens_at', { opens_at: momentText(day.opens_at) }), t('common.closes_closes_at', { closes_at: momentText(day.closes_at) }), ['not_open', 'open'].includes(day.state) && !day.auto_notify_from && t('training.no_automatic_notifications'), day.exception_count && t('training.exception_count_individual_extension', { exception_count: day.exception_count }), day.notes && esc(day.notes)].filter(Boolean).join(' · ')}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="training-day" data-id="${esc(day.id)}">${t('training.view_answers')}</button>${edit && ['open', 'upcoming', 'finalized'].includes(day.attendance_state) ? `<button type="button" class="subtle" data-action="attendance-open" data-id="${esc(day.id)}">${{ open: t('common.record_attendance'), upcoming: t('training.pre_record_attendance'), finalized: t('training.view_attendance') }[day.attendance_state]}</button>` : ''}</div></div></details></li>`;
  const first = groups.find(([, , values]) => values.length)?.[0];
  return groups.map(([key,label,values]) => {
    const {items,page,pages,total} = paginateMembers(values, trainingState.dayPages[key] ?? 1);
    trainingState.dayPages[key] = page;
    return total ? adminFoldGroup('training:days:' + key, label + punct.open + total + punct.close,
      '<ul class="admin-list admin-fold-list">' + items.map(row).join('') + '</ul>' + adminPageControls('training-day-page',key,page,pages), key === first) : '';
  }).join('');
}
function renderTrainingDayGroups() {
  const target = document.querySelector('#training-day-results');
  if (target) target.innerHTML = trainingDayGroups(trainingState.season.days, can('training'));
}

function renderTrainingSeason() {
  const { season, days, unchecked_years: years } = trainingState.season;
  const edit = can('training');
  trainingState.picked = new Set([...trainingState.picked].filter(id => days.some(day => day.id === id)));
  const notes = edit ? '' : '<p><small>' + t('training.have_lineup_permission_so_can_view') + '</small></p>';
  const head = `<section class="admin-card"><p><button type="button" class="subtle" data-action="training-back">${t('training.all_seasons')}</button></p>
<h2>${esc(season.name)} <span class="admin-tag">${trainingSeasonStates[season.status]}</span></h2><p>${t('training.start_date_end_date_closing_rule_training_rule_t', { start_date: season.start_date, end_date: season.end_date, training_rule_text: trainingRuleText(season.deadline_rule) })}${season.default_open_at ? ' ' + t('training.opens_default_open_at', { default_open_at: momentText(season.default_open_at) }) : ''}</p>${notes}</section>`;
  const settings = edit ? `<section class="admin-card"><details class="member-optional" ${adminFoldAttrs('training:settings:' + season.id)}><summary>${t('training.season_settings')}</summary>${season.status === 'active' ? '' : '<div class="admin-form">' + trainingNotifyBox + '</div>'}<div class="admin-actions">${season.status === 'active' ? '<button type="button" class="subtle" data-action="training-status" data-id="closed">' + t('common.end_season') + '</button>'
    : `<button type="button" data-action="training-status" data-id="active">${t('training.reopen_season')}</button>`}
${days.length ? '' : '<button type="button" class="danger" data-action="training-season-delete">' + t('common.delete_season') + '</button>'}</div>
<details class="member-optional"><summary>${t('training.edit_season_settings')}</summary>${trainingSeasonForm(season)}</details></details></section>` : '';
  // 最常用，放在最上面；還沒有練習日或正在預覽時展開。
  const add = edit && season.status !== 'closed' ? `<section class="admin-card"><details class="member-optional" ${days.length && !trainingState.plan ? '' : 'open'}><summary>${t('training.add_practice_dates')}</summary>
<form class="admin-form" data-form="training-plan"><fieldset><legend>${t('training.every_week_on')}</legend><div class="admin-actions">${[6, 0, 1, 2, 3, 4, 5].map(day => `<label class="check"><input type="checkbox" name="weekdays" value="${day}" ${[6, 0].includes(day) ? 'checked' : ''}>${i18nWeekday(day)}</label>`).join('')}</div></fieldset>
<label>${t('training.extra_dates_optional_one_per_line')}<textarea name="add" rows="2" placeholder="2027-03-01"></textarea></label>
<label>${t('training.dates_leave_out_e_g_make')}<textarea name="skip" rows="2" placeholder="2027-02-06"></textarea></label>
${years.length ? `<p class="dispatch-warning">${t('training.make_up_workdays_for_years_havent_2', { years: years.join(punct.list) })}</p>` : ''}<p><small>${t('training.public_holidays_on_weekdays_arent_added')}</small></p>
<div class="admin-actions"><button>${t('training.preview_dates')}</button></div></form>${trainingState.plan ? trainingPlanCard(trainingState.plan) : ''}</details></section>` : '';
  document.querySelector('#panel').innerHTML = `${head}${add}
${edit ? attendanceDue(days) : ''}
<section class="admin-card"><h2>${t('training.practice_days_count', { count: days.length })}</h2>${days.length ? `${edit ? `<details class="member-optional" data-training-batch ${adminFoldAttrs('training:batch:' + season.id)}><summary>${t('training.change_several_days')} <small class="training-batch-picked" aria-live="polite">${t('training.strongsize_selected', { strong: '<strong data-training-picked>', size: trainingState.picked.size })}</small></summary><form class="admin-form" data-form="training-change"><div class="admin-actions"><button type="button" class="subtle" data-action="training-pick" data-id="future">${t('training.select_upcoming')}</button><button type="button" class="subtle" data-action="training-pick" data-id="none">${t('training.clear_selection')}</button></div>
<label>${t('training.for_selected_dates')}<select name="kind">${Object.entries(trainingChanges).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<label data-training-value="moment" hidden>${t('training.time')}<input type="datetime-local" name="moment"></label><label data-training-value="text" hidden>${t('training.text_blank_clear')}<input name="text" maxlength="500"></label>${venueField(t('common.location'), '', { required: true, blank: true, attributes: 'data-training-value="venue" hidden disabled' })}
${trainingNotifyBox}<div class="admin-actions"><button data-training-apply ${trainingState.picked.size ? '' : 'disabled'}>${t('training.preview_apply')}</button></div></form></details>` : ''}
<div id="training-day-results">${trainingDayGroups(days, edit)}</div>` : '<p>' + t('training.no_practice_days_yet') + '</p>'}</section>${settings}`;
}

async function showTrainingDay(id, detail) {
  const panel = document.querySelector('#panel');
  const next = detail ?? await api('/admin/training/days/' + id);
  if (!panel.isConnected || session.tab !== 'training') return;
  trainingState.day = next;
  renderTrainingDay();
}

function renderTrainingDay() {
  const { day, members } = trainingState.day;
  const edit = can('training');
  const counts = { yes: 0, no: 0, maybe: 0, none: 0 };
  for (const member of members) if (member.active) counts[member.response ?? 'none']++;
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="training-day-back">← ${esc(day.season_name)}</button></p>
<h2>${t('training.answers_for_practice_date', { practice_date: dateText(day.practice_date) })} <span class="admin-tag">${trainingStates[day.state]}</span></h2><p>${[day.venue && esc(practiceVenueLabel(day.venue)), t('common.closes_closes_at', { closes_at: momentText(day.closes_at) })].filter(Boolean).join(' · ')}</p>
<p class="training-day-counts training-intent-counts">${trainingCounts(counts)}</p><p><small>${t('training.these_answers_only_not_lineups_attendance')}</small></p>
${edit && members.every(member => !member.response) ? '<div class="admin-actions"><button type="button" class="danger" data-action="training-day-delete">' + t('training.delete_practice_day') + '</button></div>' : ''}</section>
<section class="admin-card"><div class="admin-form training-intent-filters"><label>${t('common.show')}<select id="training-filter">${Object.entries({ all: t('common.all'), ...trainingLabels }).map(([key, label]) => `<option value="${key}" ${trainingState.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>${t('common.search_by_number_nickname')}<input id="training-query" type="search" value="${esc(trainingState.query)}"></label></div><div id="training-members"></div></section>`;
  renderTrainingMembers();
}

function trainingMemberEditor(member) {
  const { day } = trainingState.day;
  return `<form class="admin-form" data-form="training-intention" data-id="${esc(member.member_id)}"><label>${t('training.enter_answer')}<select name="response"><option value="">${t('common.no_answer')}</option>${['yes', 'maybe', 'no'].map(key => `<option value="${key}" ${member.response === key ? 'selected' : ''}>${trainingLabels[key]}</option>`).join('')}</select></label>
<label>${t('common.notes')}<input name="note" maxlength="200" value="${esc(member.note)}"></label><div class="admin-actions"><button>${t('training.save_answer')}</button></div></form>
${!member.registered ? '<p><small>' + t('training.no_account_yet_so_only_staff') + '</small></p>' : `<form class="admin-form training-next" data-form="training-exception" data-id="${esc(member.member_id)}"><label>${t('training.let_them_answer_until')}<input type="datetime-local" name="expires_at" required value="${localInput(member.exception_expires_at)}" max="${day.practice_date}T23:59"></label>
<p><small>${t('training.only_member_notified_no_one_else')}</small></p><div class="admin-actions"><button>${t('training.open')}</button>${member.exception_expires_at ? `<button type="button" class="danger" data-action="training-exception-revoke" data-id="${esc(member.member_id)}">${t('training.withdraw')}</button>` : ''}</div></form>`}`;
}

function renderTrainingMembers() {
  const target = document.querySelector('#training-members');
  if (!target) return;
  const query = trainingState.query.trim().toLowerCase();
  const members = trainingState.day.members.filter(member => (trainingState.filter === 'all' || (member.response ?? 'none') === trainingState.filter) &&
    (!query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query)));
  const {items,page,pages,total} = paginateMembers(members, trainingState.memberPage);
  trainingState.memberPage = page;
  const sides = { L: t('common.left'), R: t('common.right'), both: t('common.either'), 'L>R': t('common.left_right'), 'R>L': t('common.right_left') };
  const now = new Date().toISOString();
  const row = member => {
    const editable = can('training') && member.active && trainingState.day.day.status === 'scheduled';
    const expanded = editable && trainingState.editing === member.member_id;
    const meta = [sides[member.preference] ?? t('training.side_not_set'), member.weight && member.weight + ' kg', member.updated_at && t('common.updated_updated_at', { updated_at: momentText(member.updated_at) })].filter(Boolean).join(' · ');
    return `<li><div class="training-intent-row"><div class="training-intent-person"><strong>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</strong> ${trainingChip(member.response ?? 'none')}
${[!member.active && t('common.inactive_2'), !member.registered && t('common.not_registered'), member.by_staff && t('common.entered_by_staff'), member.exception_expires_at > now && t('training.extended_until_exception_expires_at', { exception_expires_at: momentText(member.exception_expires_at) })].filter(Boolean).map(text => `<span class="admin-tag">${text}</span>`).join(' ')}
<span class="admin-fold-meta">${meta}</span>${member.note ? `<p class="training-intent-note">${t('common.note_note', { note: esc(member.note) })}</p>` : ''}</div>
${editable ? `<button type="button" class="subtle training-intent-action" data-action="training-edit" data-id="${esc(member.member_id)}" aria-expanded="${expanded}">${expanded ? t('common.close') : t('training.enter_for_them_extend')}</button>` : ''}</div>
${expanded ? `<div class="admin-fold-body training-intent-editor">${trainingMemberEditor(member)}</div>` : ''}</li>`;
  };
  target.innerHTML = `<p class="training-intent-total">${t('common.count_person', { count: total })}</p><ul class="admin-list training-intent-list">${items.map(row).join('')}</ul>${adminPageControls('training-member-page','members',page,pages)}`;
}

// 勾選只更新計數，不自動展開上方表單，保留練習日的位置。
function updateTrainingPicked() {
  const count = document.querySelector('[data-training-picked]');
  const apply = document.querySelector('[data-training-apply]');
  if (count) count.textContent = trainingState.picked.size;
  if (apply) apply.disabled = !trainingState.picked.size;
}

// 由 shared/admin-router.js 的共用 input／change 事件呼叫。
function trainingAdminInput(target) {
  if (target.id === 'training-query') { trainingState.query = target.value; trainingState.memberPage = 1; trainingState.editing = null; renderTrainingMembers(); }
}
function trainingAdminChange(target) {
  if (target.id === 'training-filter') { trainingState.filter = target.value; trainingState.memberPage = 1; trainingState.editing = null; renderTrainingMembers(); }
  if (target.dataset.trainingRow) {
    if (target.checked) trainingState.picked.add(target.dataset.trainingRow); else trainingState.picked.delete(target.dataset.trainingRow);
    updateTrainingPicked();
  }
  const form = target.closest?.('form[data-form]');
  if (form?.dataset.form === 'training-season' && target.name === 'mode') for (const field of form.querySelectorAll('[data-training-rule]')) field.hidden = field.dataset.trainingRule !== target.value;
  if (form?.dataset.form === 'training-change' && target.name === 'kind') {
    const kind = { deadline: 'moment', opens: 'moment', venue: 'venue', notes: 'text' }[target.value];
    for (const field of form.querySelectorAll('[data-training-value]')) {
      field.hidden = field.dataset.trainingValue !== kind;
      if (field.matches('fieldset')) field.disabled = field.hidden; // 藏起來的必選項目不能擋住送出
    }
  }
}
