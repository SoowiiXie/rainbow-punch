// 出席管理：由賽季頁的練習日進入。平常只點例外，再按「完成當日出席紀錄」，或等隔天中午自動完成；完成後改用「更正」。每次點選立即儲存。
const attendanceView = { detail: null, query: '', filter: 'all', editing: null, addQuery: '' };
const attendanceLabels = { pending: t('training.confirm'), present: t('training.present'), no_show: t('training.no_show'), excused: t('training.excused'), not_expected: t('training.not_expected'), extra: t('training.walk_in') };
const attendanceTones = { pending: 'none', present: 'yes', no_show: 'no', excused: 'maybe', not_expected: 'none', extra: 'yes' };
const attendanceDayTags = { finalized: t('training.attendance_final'), open: t('training.attendance_not_final'), upcoming: t('training.upcoming'), cancelled: t('common.cancelled'), draft: t('training.season_not_active') };
const attendanceKind = entry => entry.status === 'present' && !entry.expected ? 'extra' : entry.status;
const attendanceChip = kind => `<span class="training-chip" data-response="${attendanceTones[kind]}">${attendanceLabels[kind]}</span>`;
const attendanceName = member => '#' + String(member.serial_no).padStart(3, '0') + ' ' + esc(member.nickname || member.name);
const attendancePath = (suffix = '') => '/admin/training/days/' + attendanceView.detail.day.id + '/attendance' + suffix;
const attendanceRoles = { coach: t('common.coach'), helm: t('common.steerer'), paddler: t('training.paddler') };

async function showAttendance(id) {
  const panel = document.querySelector('#panel');
  const detail = await api('/admin/training/days/' + id + '/attendance');
  if (!panel.isConnected || session.tab !== 'training') return;
  Object.assign(attendanceView, { detail, editing: null });
  renderAttendance();
}

const attendanceSummary = counts => ['pending', 'present', 'no_show', 'excused', 'extra', 'not_expected'].filter(key => counts[key]).map(key => `<span class="training-chip" data-response="${attendanceTones[key]}">${attendanceLabels[key]} ${counts[key]}</span>`).join(' ');

function renderAttendance() {
  const { detail } = attendanceView;
  const { day, boats, counts } = detail;
  const unlinked = boats.flatMap(boat => boat.unlinked.map(person => boat.name + ' ' + attendanceRoles[person.role] + '「' + person.name + '」'));
  const done = day.state === 'finalized';
  const intro = { open: t('training.list_comes_from_days_published_boats'), upcoming: t('training.practice_day_hasnt_come_yet_can_2'),
    finalized: t('training.official_attendance_record_later_boat_changes'), cancelled: t('training.practice_cancelled_isnt_counted_attendance_cant'), draft: t('training.season_isnt_active_yet_so_attendance') }[day.state];
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="attendance-back">← ${esc(day.season_name)}</button></p>
<h2>${t('training.attendance_for_practice_date', { practice_date: dateText(day.practice_date) })} <span class="admin-tag">${attendanceDayTags[day.state]}</span></h2>${day.venue ? `<p>${esc(day.venue)}</p>` : ''}<p>${intro}</p>
${done ? `<p><small>${t('training.finalized_finalized_at_by_finalized_by', { finalized_at: momentText(day.finalized_at), finalized_by: day.auto_finalized ? t('training.attendance_system') : esc(day.finalized_by ?? t('training.deleted_account')) })}</small></p>` : ''}
<p>${t('training.expected_expected_attendance_summary', { expected: counts.expected, attendance_summary: attendanceSummary(counts) })}</p>
${unlinked.length ? `<div class="dispatch-warning"><p>${t('training.these_people_arent_matched_member_record')}</p><p>${unlinked.map(esc).join(punct.list)}</p></div>` : ''}
${!done && !detail.entries.length && ['open', 'upcoming'].includes(day.state) ? '<p>' + t('training.no_boats_were_published_for_day') + '</p>' : ''}
<div class="admin-actions"><button type="button" class="subtle" data-action="attendance-reload">${t('training.reload_list')}</button></div></section>
<section class="admin-card"><h2>${done ? t('training.attendance_record') : t('training.todays_list')}</h2><div class="admin-form"><label>${t('common.search_by_number_nickname')}<input id="attendance-query" type="search" value="${esc(attendanceView.query)}" autocomplete="off"></label>
<label>${t('common.show')}<select id="attendance-filter">${Object.entries({ all: t('common.all'), exception: t('training.exceptions_walk_ins_only'), ...attendanceLabels }).map(([key, label]) => `<option value="${key}" ${attendanceView.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div><div id="attendance-entries"></div></section>
${['open', 'upcoming', 'finalized'].includes(day.state) ? `<section class="admin-card"><h2>${done ? t('training.add_missed_member') : t('training.add_someone_not_on_list')}</h2><p><small>${done ? t('training.late_additions_recorded_in_activity_log') : t('training.for_walk_ins_members_who_came')}</small></p><div class="admin-form"><label>${t('common.search_by_number_nickname')}<input id="attendance-add-query" type="search" value="${esc(attendanceView.addQuery)}" autocomplete="off"></label></div><div id="attendance-others"></div></section>` : ''}
${day.state === 'open' ? `<section class="admin-card attendance-finish"><h2>${t('common.finalize_days_attendance')}</h2><p>${t('training.after_finalize_pending_still_confirm_will', { pending: counts.pending })}</p><div class="admin-actions"><button type="button" data-action="attendance-finalize">${t('common.finalize_days_attendance')}</button></div></section>` : ''}`;
  renderAttendanceEntries();
  renderAttendanceOthers();
}

function attendanceEditor(entry) {
  const done = attendanceView.detail.day.state === 'finalized';
  return `<form class="admin-form" data-form="attendance-edit" data-id="${esc(entry.member_id)}">
${done ? `<label>${t('training.correct')}<select name="kind">${['present', 'extra', 'no_show', 'excused', 'not_expected'].map(key => `<option value="${key}" ${attendanceKind(entry) === key ? 'selected' : ''}>${{ present: t('training.present_expected'), extra: t('training.walk_in_not_expected') }[key] ?? attendanceLabels[key]}</option>`).join('')}</select></label>` : ''}
<label>${t('training.notes_training_staff_only')}<input name="note" maxlength="200" value="${esc(entry.note)}" autocomplete="off"></label><div class="admin-actions"><button>${done ? t('common.save_correction') : t('training.save_note')}</button><button type="button" class="subtle" data-action="attendance-edit" data-id="">${t('common.cancel')}</button></div></form>`;
}

const attendanceMatch = (member, query) => !query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query);

function renderAttendanceEntries() {
  const target = document.querySelector('#attendance-entries');
  if (!target) return;
  const { day, entries } = attendanceView.detail;
  const editable = ['open', 'upcoming'].includes(day.state);
  const query = attendanceView.query.trim().toLowerCase();
  const shown = entries.filter(entry => attendanceMatch(entry, query) && (attendanceView.filter === 'all' || (attendanceView.filter === 'exception' ? !['pending', 'present'].includes(attendanceKind(entry)) : attendanceKind(entry) === attendanceView.filter)));
  const mark = (entry, status, label) => `<button type="button" class="subtle" data-action="attendance-mark" data-id="${esc(entry.member_id)}" data-status="${status}" aria-pressed="${entry.status === status}">${label}</button>`;
  target.innerHTML = shown.length ? `<p>${t('common.count_person', { count: shown.length })}</p><ul class="admin-list attendance-list">${shown.map(entry => `<li><div class="attendance-head"><strong>${attendanceName(entry)}</strong> ${attendanceChip(attendanceKind(entry))}${[!entry.active && t('common.inactive'), entry.source === 'manual' && t('training.added_manually'), editable && entry.on_roster && !entry.places.length && t('common.going'), entry.corrected && t('training.corrected'), !entry.on_roster && entry.source === 'roster' && editable && t('training.no_longer_in_published_boat')].filter(Boolean).map(text => `<span class="admin-tag">${text}</span>`).join('')}</div>
${entry.places.length && editable ? `<p><small>${entry.places.map(place => place.starts + ' ' + esc(place.boat) + ' ' + attendanceRoles[place.role]).join(punct.list)}</small></p>` : ''}${entry.note ? `<p><small>${t('common.note_note', { note: esc(entry.note) })}</small></p>` : ''}
${attendanceView.editing === entry.member_id ? attendanceEditor(entry) : editable ? `<div class="attendance-marks" role="group" aria-label="${t('training.attendance_for_attendance_name', { attendance_name: attendanceName(entry) })}">${day.state === 'open' ? mark(entry, 'no_show', t('training.no_show')) : ''}${mark(entry, 'excused', t('training.excused'))}${mark(entry, 'not_expected', t('training.not_expected'))}${entry.on_roster || ['no_show', 'excused', 'not_expected'].includes(entry.status) ? `<button type="button" class="subtle" data-action="attendance-mark" data-id="${esc(entry.member_id)}" data-status="pending" ${entry.status === 'pending' ? 'disabled' : ''}>${t('training.undo')}</button>` : ''}
${entry.on_roster ? '' : `<button type="button" class="subtle" data-action="attendance-remove" data-id="${esc(entry.member_id)}">${t('common.remove_from_list')}</button>`}<button type="button" class="subtle" data-action="attendance-edit" data-id="${esc(entry.member_id)}">${t('common.notes')}</button></div>`
    : day.state === 'finalized' ? `<div class="attendance-marks"><button type="button" class="subtle" data-action="attendance-edit" data-id="${esc(entry.member_id)}">${t('training.correct_2')}</button></div>` : ''}</li>`).join('')}</ul>` : `<p>${entries.length ? t('training.no_matching_members') : t('training.list_empty')}</p>`;
}

function renderAttendanceOthers() {
  const target = document.querySelector('#attendance-others');
  if (!target) return;
  const { day, others } = attendanceView.detail;
  const query = attendanceView.addQuery.trim().toLowerCase();
  if (!query) { target.innerHTML = '<p><small>' + t('training.type_find_members_who_arent_on') + '</small></p>'; return; }
  const shown = others.filter(member => member.active && attendanceMatch(member, query));
  const add = (member, kind, label) => `<button type="button" class="subtle" data-action="attendance-add" data-id="${esc(member.member_id)}" data-kind="${kind}">${label}</button>`;
  target.innerHTML = shown.length ? `<ul class="admin-list attendance-list">${shown.slice(0, 20).map(member => `<li><strong>${attendanceName(member)}</strong><div class="attendance-marks">${day.state === 'upcoming' ? add(member, 'expected', t('training.add_as_expected')) + add(member, 'excused', t('training.record_as_excused'))
    : add(member, 'extra', t('training.walk_in_came')) + (day.state === 'finalized' ? add(member, 'present', t('training.expected_came')) + add(member, 'no_show', t('training.expected_no_show')) + add(member, 'excused', t('training.expected_excused')) : add(member, 'expected', t('training.add_as_expected')))}</div></li>`).join('')}</ul>${shown.length > 20 ? '<p><small>' + t('training.too_many_results_type_fuller_number') + '</small></p>' : ''}` : '<p>' + t('training.no_members_outside_list_were_found') + '</p>';
}

// kind 為畫面上的分類；extra 是非應到但已出席，expected 是列入應到、待確認。
const attendanceStatus = kind => ({ extra: { status: 'present', expected: false }, present: { status: 'present', expected: true }, expected: { status: 'pending', expected: true } })[kind] ?? { status: kind, ...(kind === 'not_expected' ? {} : { expected: true }) };

async function saveAttendanceItem(id, change, text) {
  const { detail } = attendanceView;
  const entry = detail.entries.find(item => item.member_id === id);
  const member = entry ?? detail.others.find(item => item.member_id === id);
  try {
    attendanceView.detail = await api(attendancePath(), 'PUT', { items: [{ member_id: id, version: entry?.version ?? 0, ...change }], correction: detail.day.state === 'finalized' });
  } catch (error) {
    // 名單或狀態已變動：載入最新內容再顯示原因，避免畫面停在舊狀態。
    if (error.status === 409) await showAttendance(detail.day.id);
    throw error;
  }
  attendanceView.editing = null;
  renderAttendance();
  message((member.nickname || member.name) + punct.colon + text);
}

// 名單很長時頁首的訊息可能在畫面外：失敗時捲回頁首，成功時由該列的標籤直接反映。
async function attendanceAdminClick(action, id, button) {
  try { await attendanceAction(action, id, button); }
  catch (error) { document.querySelector('#panel')?.scrollIntoView({ block: 'start' }); throw error; }
}

async function attendanceAction(action, id, button) {
  const { detail } = attendanceView;
  const entry = detail?.entries.find(item => item.member_id === id);
  switch (action) {
    case 'attendance-open': Object.assign(attendanceView, { query: '', addQuery: '', filter: 'all' }); trainingState.attendance = id; await showAttendance(id); break;
    case 'attendance-back': trainingState.attendance = null; attendanceView.detail = null; await showTraining(); break;
    case 'attendance-reload': await showAttendance(detail.day.id); message(t('training.latest_list_loaded')); break;
    case 'attendance-mark': {
      const { status } = button.dataset;
      const next = entry.status === status ? 'pending' : status; // 再點一次即取消
      await saveAttendanceItem(id, { status: next, ...(next === 'pending' ? { note: '' } : {}) }, next === 'pending' ? t('training.set_back_confirm') : t('training.marked_as_attendance_labels', { attendance_labels: attendanceLabels[next] }));
      document.querySelector(`#attendance-entries [data-id="${CSS.escape(id)}"][data-status="${status}"]`)?.focus({ preventScroll: true });
      break;
    }
    case 'attendance-remove': await saveAttendanceItem(id, { status: null }, t('common.removed_from_list')); break;
    case 'attendance-add': {
      const { kind } = button.dataset;
      const { state } = detail.day;
      if (state === 'finalized' && !confirm(t('training.days_record_already_final_add_text_content', { text_content: button.textContent }))) break;
      attendanceView.addQuery = '';
      await saveAttendanceItem(id, attendanceStatus(kind), t('training.added_text_content', { text_content: button.textContent }));
      break;
    }
    case 'attendance-edit': attendanceView.editing = id || null; renderAttendanceEntries(); document.querySelector('form[data-form="attendance-edit"] [name="note"]')?.focus({ preventScroll: true }); break;
    case 'attendance-finalize': {
      const { counts, day } = detail;
      const lines = [t('training.present_expected_pending', { pending: counts.pending + counts.present }), ...['no_show', 'excused', 'extra', 'not_expected'].filter(key => counts[key]).map(key => attendanceLabels[key] + ' ' + counts[key])];
      if (!confirm(t('training.finalize_attendance_for_practice_date_lines_beco', { practice_date: dateText(day.practice_date), lines: lines.join('\n') }))) break;
      try { attendanceView.detail = await api(attendancePath('/finalize'), 'POST', { version: day.version, roster_key: detail.roster_key }); }
      catch (error) { if (error.status === 409) await showAttendance(day.id); throw error; }
      renderAttendance();
      message(t('training.days_attendance_final'));
      break;
    }
  }
}

async function attendanceAdminSubmit(form, data, id) {
  const entry = attendanceView.detail.entries.find(item => item.member_id === id);
  if (!data.kind) return saveAttendanceItem(id, { status: entry.status, expected: entry.expected, note: data.note }, t('training.note_saved'));
  if (!confirm(t('training.correct_nickname_attendance_labels_attendance_la', { nickname: entry.nickname || entry.name, attendance_labels: attendanceLabels[attendanceKind(entry)], attendance_labels2: attendanceLabels[data.kind] }))) return;
  await saveAttendanceItem(id, { ...attendanceStatus(data.kind), note: data.note }, t('training.corrected_attendance_labels', { attendance_labels: attendanceLabels[data.kind] }));
}

function attendanceAdminInput(target) {
  if (target.id === 'attendance-query') { attendanceView.query = target.value; renderAttendanceEntries(); }
  if (target.id === 'attendance-add-query') { attendanceView.addQuery = target.value; renderAttendanceOthers(); }
}
function attendanceAdminChange(target) {
  if (target.id === 'attendance-filter') { attendanceView.filter = target.value; renderAttendanceEntries(); }
}

// 賽季頁上方：已到日期但還沒完成的紀錄。
function attendanceDue(days) {
  const due = days.filter(day => day.attendance_state === 'open');
  return due.length ? `<section class="admin-card"><h2>${t('training.attendance_finalize_count', { count: due.length })}</h2><p><small>${t('training.until_finalized_these_days_arent_counted')}</small></p><div class="admin-actions">${due.slice(-12).map(day => `<button type="button" data-action="attendance-open" data-id="${day.id}">${dateText(day.practice_date)}</button>`).join('')}</div>${due.length > 12 ? '<p><small>' + t('training.only_latest_12_days_listed_open') + '</small></p>' : ''}</section>` : '';
}
