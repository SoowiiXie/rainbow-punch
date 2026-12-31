const taiwanYear = () => new Intl.DateTimeFormat('en', { timeZone:'Asia/Taipei', year:'numeric' }).format(new Date());

function initialDispatchView() {
  const params = new URLSearchParams(location.search);
  const tab = params.has('import') ? 'import' : params.get('tab');
  return { tab:['boats','import','settings'].includes(tab) ? tab : 'boats', data:null,
    previews:[], year:taiwanYear(), editor:null, selection:new Set(), sessionPages:{}, pasted:'', clipboard:null,
    exampleBackup:null, board:null, resume:null, sourceKey:'', settingsKey:'dispatch.sheet', saving:false };
}

const dispatch = initialDispatchView();
function resetDispatchView() { Object.assign(dispatch, initialDispatchView()); }

function exampleDispatchTsv(year) {
  function boat(name, date, hour, prefix) {
    return [
      [name + year + '/' + date + ' 百齡碼頭'],
      ['大競速' + hour],
      ['教練','虛構教練','','','','熱身','示範熱身'],
      ['L','','','','','R'],
      ['1',prefix + '甲','77.5','左>右','',prefix + '乙','80','','1'],
      ['2',prefix + '丙','73','','',prefix + '丁','75','左<右','2'],
      ['左重','150.5','','','','右重','155'],
      ['舵手','虛構舵手','70','均可','','左右差','-4.5','總重','375.5'],
    ].map(row => Array.from({ length:9 }, (_, i) => row[i] ?? ''));
  }
  return [...boat('範例晨船','10/12','09:00-10:30','虛構晨'), [],
    ...boat('範例午船','10/13','14:00-15:30','虛構午')].map(row => row.join('\t')).join('\n');
}
const dispatchApi = (action, body) => api('/admin/dispatch/' + action, body === undefined ? 'GET' : 'POST', body);
const d = dispatchText;
const checkbox = (name, label, checked) => `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${label}</label>`;

function input(name, label, value, type = 'text', attrs = '') {
  return `<label>${label}<input type="${type}" name="${name}" value="${d(value)}" ${attrs}></label>`;
}

function option(value, label, selected) {
  return `<option value="${d(value)}" ${selected ? 'selected' : ''}>${d(label)}</option>`;
}

function preferenceSelect(pref, name = 'preference', title = t('common.paddling_side')) {
  return `<label>${title}<select name="${name}">${Object.entries(paddleLabels).map(([value, label]) => option(value, label, value === pref)).join('')}</select></label>`;
}

function practiceCaption(p) {
  return p.date + ' ' + p.starts + '–' + p.ends + ' ' + practiceVenueLabel(p.venue);
}

function draftFields(practice = {}) {
  return `<div class="form-grid">${input('date', t('common.practice_date'), practice.date, 'date', 'required')}
    ${input('starts', t('common.start_time'), practice.starts, 'time', 'required')}
    ${input('ends', t('common.end_time'), practice.ends, 'time', 'required')}</div>
    ${venueField(t('common.practice_location'), practice.venue, { required: true })}
    <small>${t('dispatch.location_shown_everyone_in_boat_goes')}</small>`;
}

function notesField(notes, label = t('common.notes'), length = 1200) {
  return `<label>${label}<textarea name="notes" rows="2" maxlength="${length}">${d(notes)}</textarea></label>`;
}

const memberCaption = member => '#' + String(member.serial_no ?? '').padStart(3, '0') + ' ' + [member.nickname, member.name].filter(Boolean).join(' · ') + (member.active ? '' : t('common.inactive_3'));
const memberOptions = (selected, empty) => `<option value="">${empty}</option>` + dispatch.data.members.filter(member => member.active || member.id === selected).map(member => option(member.id, memberCaption(member), member.id === selected)).join('');

function draftMetadata(boat) {
  return `<div class="form-grid">
  ${input('name', t('dispatch.boat_name'), boat.name, 'text', 'required maxlength="100"')}
  ${input('rows', t('dispatch.rows'), boat.rows ?? 10, 'number', 'min="1" max="30" required')}
  ${input('kind', t('dispatch.boat_type'), boat.kind, 'text', 'maxlength="100"')}
  ${input('training', t('dispatch.training_name'), boat.training, 'text', 'maxlength="100"')}
  ${input('coach', t('common.coach'), boat.coach, 'text', 'maxlength="100"')}
  <label>${t('dispatch.coachs_member_account_optional')}<select name="coachId">${memberOptions(boat.coachId, t('dispatch.no_match_e_g_guest_coach'))}</select></label>
  ${input('gatherAt', t('dispatch.gather_time'), boat.gatherAt, 'time')}
  ${input('warmupAt', t('dispatch.warm_up_time'), boat.warmupAt, 'time')}
  ${input('warmup', t('dispatch.warm_up_lead'), boat.warmup, 'text', 'maxlength="100"')}
  ${input('helm', t('common.steerer'), boat.helm, 'text', 'maxlength="100"')}
  <label>${t('dispatch.steerers_member_account_optional')}<select name="helmId">${memberOptions(boat.helmId, t('dispatch.no_match_e_g_one_off'))}</select></label>
  ${input('helmWeight', t('dispatch.steerers_weight_kg'), boat.helmWeight, 'text', 'inputmode="decimal" placeholder="' + t('dispatch.blank_if_unknown') + '\"')}
  ${preferenceSelect(boat.helmPreference ?? '', 'helmPreference', t('dispatch.steerers_paddling_side'))}
  </div>${notesField(boat.notes, t('dispatch.boat_notes'))}`;
}

function seatFields(seat = {}, i) {
  return `<fieldset class="seat-item" data-seat><legend>${t('dispatch.seat_i', { i: i + 1 })}</legend>
  <div class="seat-main">
    <label>${t('dispatch.side_2')}<select name="side">${option('L', t('dispatch.left_2'), seat.side !== 'R')}${option('R', t('dispatch.right_2'), seat.side === 'R')}</select></label>
    ${input('row', t('dispatch.row_2'), seat.row ?? i + 1, 'number', 'min="1" max="30" required')}
    ${input('seatName', t('dispatch.member_name'), seat.name, 'text', 'maxlength="100" placeholder="' + t('dispatch.blank_if_empty') + '\"')}
  </div>
  <details ${seat.memberId || seat.weight || seat.preference || seat.other || seat.notes ? 'open' : ''}><summary>${t('dispatch.member_record_weight_more')}</summary>
  <div class="form-grid">
  <label>${t('dispatch.matching_member_record')}<select name="memberId">${memberOptions(seat.memberId, t('dispatch.no_match_name_only'))}</select></label>
  ${input('weight', t('dispatch.weight_kg'), seat.weight, 'text', 'inputmode="decimal" placeholder="' + t('dispatch.blank_if_unknown') + '\"')}
  ${preferenceSelect(seat.preference ?? '')}
  </div>
  ${input('seatNotes', t('dispatch.seat_notes'), seat.notes, 'text', 'maxlength="300"')}
  </details>${checkbox('other', t('dispatch.other_boat'), seat.other)}<button type="button" class="subtle" data-d="remove-seat">${t('dispatch.remove_seat')}</button></fieldset>`;
}

function seatsMarkup(seats, preview = true) {
  return `<div data-seats class="seat-list">${seats.map(seatFields).join('')}</div>
    <div class="admin-actions"><button type="button" data-d="add-seat" class="subtle">${t('dispatch.add_seat')}</button>
    <button type="button" data-d="preview" class="subtle">${t('dispatch.update_seat_map_weights')}</button></div>${preview ? '<div data-seat-preview></div>' : ''}`;
}

function practiceDataFrom(form) {
  const get = name => form.querySelector('[name="' + name + '"]')?.value ?? '';
  return { date: get('date'), venue: get('venue'), starts: get('starts'), ends: get('ends'), notes: get('practiceNotes') };
}

function seatDataFrom(container) {
  return [...container.querySelectorAll('[data-seat]')].map(node => {
    const get = name => node.querySelector('[name="' + name + '"]').value.trim();
    return { side: get('side'), row: Number(get('row')), name: get('seatName'), memberId: get('memberId'),
      weight: get('weight'), preference: get('preference'), other: node.querySelector('[name="other"]').checked, notes: get('seatNotes') };
  });
}

function boatDataFrom(container) {
  const get = name => container.querySelector('[name="' + name + '"]').value;
  return { name: get('name'), rows: Number(get('rows')), kind: get('kind'), training: get('training'), coach: get('coach'), coachId: get('coachId'),
    gatherAt: get('gatherAt'), warmupAt: get('warmupAt'), warmup: get('warmup'), helm: get('helm'), helmId: get('helmId'), helmWeight: get('helmWeight').trim(), helmPreference: get('helmPreference'), notes: get('notes'), seats: seatDataFrom(container) };
}

function warningsHere(container, warnings) {
  container.innerHTML = warnings.length ? '<ul class="dispatch-warning">' + warnings.map(text => '<li>' + d(text) + '</li>').join('') + '</ul>' : '';
}

// 同名建議：伺服器比對過的結果（含真實姓名）加上畫面上看得到的主檔名稱。只供確認，不會自動套用。
function linkOptions(name) {
  const key = comparable(name);
  const found = new Map(dispatch.data.members.filter(member => [member.name, member.nickname].some(value => value && comparable(value) === key)).map(member => [member.id, { id:member.id, label:memberCaption(member), active:member.active }]));
  for (const link of dispatch.data.boats.flatMap(boat => boat.links)) if (comparable(link.name) === key) for (const item of link.candidates) if (!found.has(item.id)) found.set(item.id, item);
  return [...found.values()].filter(item => item.active);
}
function formUnlinked(container) {
  const field = name => container.querySelector('[name="' + name + '"]');
  return [...[...container.querySelectorAll('[data-seat]')].map(node => ({ label:(node.querySelector('[name="side"]').value === 'L' ? t('dispatch.left_2') + ' ' : t('dispatch.right_2') + ' ') + node.querySelector('[name="row"]').value, name:node.querySelector('[name="seatName"]').value.trim(), select:node.querySelector('[name="memberId"]') })),
    ...['coach', 'helm'].map(key => ({ label:key === 'coach' ? t('common.coach') : t('common.steerer'), name:field(key).value.trim(), select:field(key + 'Id'), staff:true }))]
    .filter(item => item.name && !item.select.value).map(item => ({ ...item, options:linkOptions(item.name) })).filter(item => item.options.length || !item.staff);
}
function linksMarkup(container) {
  const list = formUnlinked(container);
  if (!list.length) return '';
  const matched = list.filter(item => item.options.length);
  const ready = matched.filter(item => item.options.length === 1);
  return `<div class="board-links"><p>${t('dispatch.count_person_isnt_matched_member_record_3', { count: list.length })}</p>
  ${matched.length ? '<ul>' + matched.map(item => `<li>${t('dispatch.label_d_may_options', { label: item.label, d: d(item.name), options: item.options.map(option => d(option.label)).join(punct.list) })}</li>`).join('') + '</ul>' : ''}
  ${ready.length ? `<button type="button" class="subtle" data-d="link-all">${t('dispatch.all_count_unique_matches_above_right', { count: ready.length })}</button>` : ''}
  <p><small>${t('dispatch.for_others_choose_under_matching_member')}</small></p></div>`;
}

function drawing(container) {
  const boat = boatDataFrom(container);
  if (!Number.isInteger(boat.rows) || boat.rows < 1 || boat.rows > 30) throw new Error(t('dispatch.rows_must_between_1_30'));
  const seen = new Set();
  const warnings = [];
  const seats = boat.seats.filter(seat => seat.name).map(seat => {
    const key = seat.side + seat.row;
    if (seen.has(key)) warnings.push(t('dispatch.seat_key_repeated_fix', { key }));
    seen.add(key);
    if (seat.row < 1 || seat.row > boat.rows || !Number.isInteger(seat.row)) warnings.push(t('dispatch.key_beyond_boats_rows', { key }));
    if (['L', 'L>R'].includes(seat.preference) && seat.side !== 'L' ||
      ['R', 'R>L'].includes(seat.preference) && seat.side !== 'R') warnings.push(t('dispatch.key_name_isnt_on_their_preferred_2', { key, name: seat.name }));
    const weight = Number(seat.weight);
    if (seat.weight && (!/^\d+(?:\.\d{1,3})?$/.test(seat.weight) || weight > 500 || weight <= 0)) warnings.push(t('dispatch.key_correct_weight_format', { key }));
    return { ...seat, weight: weight > 0 && weight <= 500 ? weight : null };
  });
  if (boat.helmWeight && !validDisplayWeight(boat.helmWeight)) warnings.push(t('dispatch.correct_format_steerers_weight'));
  const target = container.querySelector('[data-seat-preview]');
  target.innerHTML = '<div data-preview-warnings></div>' + dragonMarkup({ ...boat, seats }) + weightsMarkup(weightSummary(seats, boat.helmWeight)) + linksMarkup(container);
  warningsHere(target.querySelector('[data-preview-warnings]'), [...new Set(warnings)]);
}

function toolbar() {
  const tabs = [['boats', t('dispatch.practice_boats')], ['import', t('dispatch.import_lineups')]];
  if (session.account.role === 'super') tabs.push(['settings', t('dispatch.settings')]);
  return `<nav class="dispatch-tabs" aria-label="${t('dispatch.lineup_navigation')}">${tabs.map(([key, label]) =>
    `<button type="button" data-d="tab" data-id="${key}" ${dispatch.tab === key ? 'aria-current="page"' : ''}>${label}</button>`).join('')}</nav>`;
}

function practiceEditor(practice = {}) {
  return `<section class="admin-card"><h2>${practice.id ? t('dispatch.edit_practice_session') : t('dispatch.add_practice_session')}</h2>
  <form class="admin-form" data-d-form="practice" data-id="${d(practice.id)}" data-version="${d(practice.version)}">
    ${draftFields(practice)}${notesField(practice.notes, t('dispatch.session_notes'))}
    <div class="admin-actions"><button>${t('dispatch.save_session')}</button><button type="button" class="subtle" data-d="close">${t('common.cancel')}</button></div>
  </form></section>`;
}

function boatEditor(boat = {}, copying = false) {
  const sourcePractice = dispatch.data.practices.find(p => p.id === boat.practiceId);
  const practice = copying && sourcePractice ? { venue: sourcePractice.venue, starts: sourcePractice.starts, ends: sourcePractice.ends } : {};
  const title = copying ? t('dispatch.copy_boat') : boat.id ? t('dispatch.edit_boat_draft') : t('dispatch.create_boat');
  const preset = copying ? { ...boat, id: '', name: boat.name + ' 副本' } : boat;
  return `<section class="admin-card"><h2>${title}</h2>
  <form class="admin-form" data-d-form="boat" data-id="${d(preset.id)}" data-version="${d(boat.version)}">
  <label>${t('dispatch.practice_session')}<select name="practiceId" data-practice-choice>${option('', t('dispatch.enter_date_place_time'), copying || !boat.practiceId)}
  ${dispatch.data.practices.map(p => option(p.id, practiceCaption(p), !copying && p.id === boat.practiceId)).join('')}</select></label>
  <div data-practice-new ${!copying && boat.practiceId ? 'hidden' : ''}>${draftFields(practice)}</div>
  ${draftMetadata(preset)}${seatsMarkup(boat.seats ?? [])}
  <div class="admin-actions"><button>${t('dispatch.save_draft')}</button><button type="button" class="subtle" data-d="close">${t('common.cancel')}</button></div></form></section>`;
}

const boatStatus = boat => !boat.snapshotId ? t('dispatch.draft_not_published') : !boat.visible ? t('dispatch.snapshot_saved_hidden_from_members') : boat.changed ? t('dispatch.published_draft_has_unpublished_changes') : t('dispatch.published_crew');

// 公布前的確認：同日有未公布調整的船一起列出，跨船移動才不會只更新其中一艘。
function publishForm(ids) {
  const chosen = dispatch.data.boats.filter(boat => ids.includes(boat.id));
  const day = id => dispatch.data.practices.find(practice => practice.id === id);
  const dates = new Set(chosen.map(boat => day(boat.practiceId).date));
  const list = dispatch.data.boats.filter(boat => ids.includes(boat.id) || boat.snapshotId && boat.changed && dates.has(day(boat.practiceId).date))
    .sort((a, b) => practiceCaption(day(a.practiceId)).localeCompare(practiceCaption(day(b.practiceId))));
  const row = boat => {
    const missing = boat.links.length, guests = boat.seats.filter(seat => !seat.memberId && !boat.links.some(link => link.slot === seat.side + seat.row)).length;
    const notes = [boatStatus(boat), day(boat.practiceId).cancelled && t('dispatch.days_practice_cancelled_so_cant_published'), missing && t('dispatch.missing_person_isnt_matched_member_record', { missing }), guests && t('dispatch.count_not_on_list', { count: guests })].filter(Boolean);
    return `<li>${`<label class="check"><input type="checkbox" name="publishBoat" value="${boat.id}" ${day(boat.practiceId).cancelled ? 'disabled' : boat.snapshotId && boat.visible && !boat.changed ? '' : 'checked'}>${d(boat.name)}</label>`}<small>${d(practiceCaption(day(boat.practiceId)))}<br>${notes.join('<br>')}</small></li>`;
  };
  return `<section class="admin-card"><h2>${t('common.publish_boats')}</h2><p>${t('dispatch.whole_boat_published_at_once_only')}</p>
  <form class="admin-form" data-d-form="publish"><ul class="publish-list">${list.map(row).join('')}</ul>
  ${list.some(boat => !day(boat.practiceId).cancelled) ? checkbox('notify', t('dispatch.notify_members_affected'), true) + `<div class="admin-actions"><button>${t('dispatch.publish_now')}</button>` : '<div class="admin-actions">'}<button type="button" data-d="close" class="subtle">${t('common.cancel')}</button></div></form></section>`;
}

function dispatchSessionGroups(practices, date = today()) {
  const sorted = [...practices].sort((a,b) => a.date.localeCompare(b.date) || a.starts.localeCompare(b.starts));
  const upcoming = sorted.filter(p => p.date >= date), past = sorted.filter(p => p.date < date).reverse();
  const row = p => {
    const boats = dispatch.data.boats.filter(boat => boat.practiceId === p.id);
    const published = boats.filter(boat => boat.snapshotId && boat.visible && !boat.changed).length;
    return `<li><details class="admin-fold-row" ${adminFoldAttrs('dispatch:practice:' + p.id)}><summary><strong>${d(practiceCaption(p))}</strong>${p.cancelled ? ' <span class="admin-tag" data-tone="warning">' + t('common.practice_cancelled') + '</span>' : ''}<span class="admin-fold-meta">${t('dispatch.session_published_count', { published, total: boats.length })}${boardDraft(p.id) ? ' · ' + t('dispatch.has_unsaved_seats') : ''}</span></summary><div class="admin-fold-body">${p.notes ? '<p>' + d(p.notes) + '</p>' : ''}
    <div class="admin-actions">${boats.length ? `<button type="button" data-d="open-board" data-id="${p.id}">${t('dispatch.lineup')}</button>` : ''}<button type="button" data-d="edit-practice" data-id="${p.id}" class="subtle">${t('dispatch.edit_session')}</button>
    ${p.date >= today() && !p.cancelled ? `<button type="button"${boats.length ? ' class="subtle"' : ''} data-d="new-boat" data-id="${p.id}">${t('dispatch.create_boat_here')}</button>` : ''}
    ${boats.length ? '' : `<button type="button" class="subtle" data-d="delete-practice" data-id="${p.id}">${t('dispatch.delete_empty_session')}</button>`}</div>
    ${p.cancelled && boats.length ? `<p><small>${t('dispatch.days_practice_cancelled_so_cant_published')}</small></p>` : ''}
    ${boats.length ? '<ul class="admin-list admin-fold-list">' + boats.map(boat => `<li${p.cancelled ? '' : ' class="admin-check-fold-row"'}>${p.cancelled ? '' : `<label class="admin-fold-check" title="${esc(t('dispatch.add_batch'))}"><input type="checkbox" name="batchBoat" value="${d(boat.id)}" aria-label="${esc(t('dispatch.add_batch') + ' ' + boat.name)}" ${dispatch.selection.has(boat.id) ? 'checked' : ''}></label>`}<details class="admin-fold-row" ${adminFoldAttrs('dispatch:boat:' + boat.id)}><summary><strong>${d(boat.name)}</strong><span class="admin-fold-meta">${t('dispatch.boat_status_rows_row', { boat_status: boatStatus(boat), rows: boat.rows })}</span></summary><div class="admin-fold-body">
    <div class="admin-actions"><button type="button" class="subtle" data-d="edit-boat" data-id="${boat.id}">${t('dispatch.edit_boat_details')}</button>
    <button type="button" class="subtle" data-d="copy-boat" data-id="${boat.id}">${t('dispatch.copy')}</button>
    ${p.cancelled ? '' : `<button type="button"${boat.snapshotId && boat.visible && !boat.changed ? ' class="subtle"' : ''} data-d="publish-dialog" data-id="${boat.id}">${boat.snapshotId ? t('dispatch.publish_again') : t('dispatch.publish_2')}</button>`}
    ${boat.snapshotId ? `<button type="button" class="subtle" data-d="unpublish" data-id="${boat.id}">${t('dispatch.unpublish')}</button>` :
      `<button type="button" class="subtle" data-d="delete-boat" data-id="${boat.id}">${t('common.delete_draft')}</button>`}
    </div>
    <details><summary>${t('dispatch.seat_map_weights')}</summary>${dragonMarkup(boat)}${weightsMarkup(boat.weights)}</details></div></details></li>`).join('') + '</ul>' : ''}</div></details></li>`;
  };
  return [['upcoming', t('dispatch.upcoming_sessions'), upcoming], ['past', t('dispatch.past_sessions'), past]].map(([key,label,values]) => {
    const {items,page,pages,total} = paginateMembers(values, dispatch.sessionPages[key] ?? 1);
    dispatch.sessionPages[key] = page;
    return total ? adminFoldGroup('dispatch:sessions:' + key, label + punct.open + total + punct.close,
      '<ul class="admin-list admin-fold-list">' + items.map(row).join('') + '</ul>' + adminPageControls('session-page',key,page,pages,'data-d'), key === 'upcoming' || !upcoming.length) : '';
  }).join('');
}
function updateDispatchBatchCount(root) {
  const count = root.querySelector('[data-dispatch-batch-count]');
  if (count) count.textContent = t('dispatch.batch_selected_count', { count: dispatch.selection.size });
}

function boatsTab() {
  if (dispatch.board) return boardMarkup(); // 排船時只顯示排船板，避免與單船表單同時修改
  // 刪除已不存在的船次，保留跨頁選取。
  dispatch.selection = new Set([...dispatch.selection].filter(id => dispatch.data.boats.some(boat => boat.id === id)));
  return `<section class="admin-card"><h2>${t('dispatch.practices_boats')}</h2><div class="admin-actions">
  <button type="button" data-d="new-practice">${t('dispatch.add_practice_session')}</button>
  <button type="button" class="subtle" data-d="new-boat">${t('dispatch.create_boat')}</button>
  <a class="button subtle" href="/dispatch">${t('common.my_boats')}</a></div></section>
  <div data-d-editor>${dispatch.editor ?? ''}</div>
  ${dispatch.data.practices.length ? `<section class="admin-card"><h2>${t('dispatch.saved_sessions')}</h2><div class="admin-actions">
  <button type="button" class="subtle" data-d="batch-publish">${t('dispatch.publish_ticked_boats')}</button>
  <button type="button" class="subtle" data-d="batch-clear">${t('training.clear_selection')}</button><span data-dispatch-batch-count role="status">${t('dispatch.batch_selected_count', { count: dispatch.selection.size })}</span></div>
  <div data-dispatch-sessions>${dispatchSessionGroups(dispatch.data.practices)}</div></section>` : '<p class="empty">' + t('dispatch.no_practice_sessions_yet_add_one') + '</p>'}`;
}

function comparable(value) {
  return String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

function importMatch(boat) {
  const p = dispatch.data.practices.find(p => p.date === boat.practice.date && p.starts === boat.practice.starts && p.ends === boat.practice.ends &&
    comparable(p.venue) === comparable(boat.practice.venue));
  return dispatch.data.boats.find(b => b.practiceId === p?.id && comparable(b.name) === comparable(boat.name));
}

function previewCard(boat, i) {
  const example = dispatch.exampleBackup !== null;
  const match = importMatch(boat);
  const warnings = [...boat.warnings, ...(boat.resultWarnings ?? [])];
  if (match && !boat.saved) warnings.push(t('dispatch.boat_with_name_already_exists_in_2'));
  const check = Object.entries(boat.sourceStats).map(([key, value]) => ({ left:t('dispatch.left'), right:t('dispatch.right'), difference:t('dispatch.difference'), total:t('dispatch.total') })[key] + ' ' + value).join(' ／ ');
  const { date, venue, starts, ends } = boat.practice;
  return `<section class="admin-card import-preview" data-import-card data-index="${i}">
  <div class="section-head"><h3>${d(boat.name || t('dispatch.boat_name_needed'))}</h3>
  <span data-import-state class="admin-tag" data-tone="${boat.saved ? 'success' : 'neutral'}">${example ? t('dispatch.made_up_example') : boat.saved ? t('dispatch.draft_saved_not_published') : t('dispatch.not_saved_yet')}</span></div>
  <p class="import-summary">${d([date || t('dispatch.date_needed'), practiceVenueLabel(venue) || t('dispatch.location_needed'), starts && ends ? starts + '–' + ends : t('dispatch.time_needed')].join(' · '))}
  ${boat.dateBasis ? ` <span class="admin-tag" data-tone="warning">${t('dispatch.guessed_date')} ${boat.dateBasis === 'worksheet' ? t('dispatch.year_from_sheet') : t('dispatch.import_year')}</span>` : ''}</p>
  <div data-import-message>${boat.resultError ? `<p class="inline-state" data-tone="error">${d(boat.resultError)}</p>` : ''}${warnings.length ? '<ul class="dispatch-warning">' + warnings.map(warning => '<li>' + d(warning) + '</li>').join('') + '</ul>' : ''}</div>
  ${check ? '<small>' + t('dispatch.figures_in_table_d', { d: d(check) }) + '</small>' : ''}
  ${!example && !boat.saved ? checkbox('selected',t('dispatch.save_boat'),boat.selected !== false) : ''}
  <details class="import-boat" ${boat.editOpen ? 'open' : ''}><summary>${t('dispatch.fix_header_seats')}</summary><div class="admin-form">
  ${draftFields(boat.practice)}${draftMetadata(boat)}
  ${checkbox('update', t('dispatch.update_existing_boat_with_same_name'), boat.update === true)}
  ${seatsMarkup(boat.seats, false)}</div></details>
  <div data-seat-preview></div></section>`;
}

function importPreviewSection() {
  const example = dispatch.exampleBackup !== null;
  const saved = dispatch.previews.filter(boat => boat.saved).length;
  return `<section class="import-section" aria-label="${t('dispatch.check_lineup')}">
  <div class="section-head"><h2>${t('dispatch.check_preview')}</h2>
  ${dispatch.previews.length ? `<p>${saved ? t('dispatch.found_count_boat_saved_saved', { count: dispatch.previews.length, saved }) : t('dispatch.found_count_boat', { count: dispatch.previews.length })}</p>` : ''}</div>
  ${example ? '<p class="inline-state" data-tone="neutral">' + t('dispatch.made_up_data_for_practice_only') + '</p><button type="button" class="subtle" data-d="close-example">' + t('dispatch.close_example') + '</button>' : ''}
  <div data-import-results>${dispatch.previews.map(previewCard).join('') || '<p class="empty">' + t('dispatch.boats_appear_here_after_read_spreadsheet') + '</p>'}</div>
  <div data-import-submit ${dispatch.previews.length && !example ? '' : 'hidden'}>
  <div data-save-feedback role="status"></div><div class="admin-actions">
  ${dispatch.previews.some(boat => !boat.saved) ? '<button type="button" data-d="save-import">' + t('dispatch.save_ticked_boats_as_drafts') + '</button><button type="button" class="subtle" data-d="publish-import">' + t('dispatch.save_publish') + '</button>' : ''}
  ${saved ? '<button type="button" class="subtle" data-d="review-saved">' + t('dispatch.go_lineups_publishing') + '</button>' : ''}
  </div><small>${t('dispatch.once_published_only_crew_can_see')}</small></div></section>`;
}

function importTab() {
  const { googleConfigured, sheetSources = [] } = dispatch.data;
  const setup = session.account.role === 'super' ? '<button class="subtle" type="button" data-d="sheet-settings">' + t('dispatch.go_source_settings') + '</button>' : '';
  const ready = googleConfigured && sheetSources.length > 0;
  return `<section class="admin-card import-start"><h2>${t('dispatch.import_lineups')}</h2>
  <ol class="import-steps"><li>${t('dispatch.choose_source')}</li><li>${t('dispatch.check_seats_member_matches')}</li><li>${t('dispatch.save_arrange_publish')}</li></ol>
  ${input('importYear', t('dispatch.used_when_dates_have_no_year'), dispatch.year, 'number', 'min="1900" max="2200" inputmode="numeric"')}
  <small>${t('dispatch.if_table_has_full_dates_those')}</small>
  <details class="range-guide"><summary>${t('dispatch.how_importing_works')}</summary>
  <ol class="paste-steps">
  <li>${t('dispatch.from_google_sheets_site_owner_first')}</li>
  <li>${t('dispatch.copy_paste_open_spreadsheet_copy_full')}</li>
  <li>${t('dispatch.preview_confirm_preview_lists_boats_found')}</li>
  <li>${t('dispatch.duplicates_boat_with_same_name_in')}</li>
  </ol>
  <p>${t('dispatch.linksample_rainbow_punch_lineup_test_made', { link: '<a href="https://docs.google.com/spreadsheets/d/11uDlXEbiyQOexlUW5lgWAZb7zQXHePBFlGkp677divY/edit?usp=drivesdk" target="_blank" rel="noopener noreferrer">' })}</p>
  </details></section>
  <section class="admin-card import-source"><h3>${t('dispatch.read_from_google_sheets')}</h3>
  <p>${t('dispatch.choose_source_team_has_set_up')}</p>
  <label>${t('dispatch.spreadsheet_source')}<select name="importSource" ${ready ? '' : 'disabled'}>${sheetSources.length ? sheetSources.map((source,i) =>
    option(source.key, source.label, source.key === dispatch.sourceKey || (!dispatch.sourceKey && i === 0))).join('') : '<option value="">' + t('dispatch.no_spreadsheet_source_saved') + '</option>'}</select></label>
  ${ready ? '' : '<p class="inline-state" data-tone="neutral">' + (googleConfigured ? t('dispatch.no_spreadsheet_source_saved_yet') : t('dispatch.read_only_google_sheets_connection_isnt')) + t('dispatch.can_use_copy_paste_below_for') + '</p>'}
  <div class="admin-actions"><button type="button" data-d="sheet-read" ${ready ? '' : 'disabled'}>${t('dispatch.read_selected_source')}</button>${setup}</div>
  <div data-sheet-feedback role="status"></div></section>
  <section class="admin-card import-source"><h3>${t('dispatch.copy_paste_lineup_table')}</h3>
  <ol class="paste-steps">
  <li>${t('dispatch.open_original_google_sheets_excel_file')}</li>
  <li>${t('dispatch.select_full_range_from_boat_name')}</li>
  <li>${t('dispatch.copy_long_press_box_below_paste')}</li>
  <li>${t('dispatch.check_content_member_matches_then_save')}</li></ol>
  <details class="range-guide"><summary>${t('dispatch.what_full_range_looks_like')}</summary>
  <p>${t('dispatch.select_whole_rectangle_outlined_below_including')}</p>
  <div class="range-sample" aria-label="${t('dispatch.existing_nine_column_format_first_boat')}">
  <div>範例晨船10/12 百齡碼頭</div><div>大競速09:00–10:30</div><div>${t('dispatch.coach_warm_up_l_r_labels')}</div>
  <div class="range-sides"><span>${t('dispatch.l_row_member_weight_side')}</span><span>${t('dispatch.empty_column')}</span><span>${t('dispatch.r_member_weight_side_row')}</span></div>
  <div>${t('dispatch.same_boats_left_right_weights_steerer')}</div></div></details>
  <div class="admin-form">
  <label>${t('dispatch.lineup_table')}<textarea rows="4" id="dispatch-paste" aria-describedby="dispatch-paste-hint" placeholder="${t('dispatch.long_press_here_paste_lineup_table')}">${d(dispatch.pasted)}</textarea></label>
  <small id="dispatch-paste-hint">${dispatch.clipboard ? t('dispatch.table_columns_format_kept') : t('dispatch.paste_spreadsheet_table_tab_separated_text')}</small>
  <div class="admin-actions"><button type="button" data-d="parse">${t('dispatch.recognize_preview')}</button><button type="button" class="subtle" data-d="sample">${t('dispatch.load_example')}</button></div>
  <div data-paste-feedback role="status"></div></div></section>
  <div data-import-preview>${importPreviewSection()}</div>`;
}

function splitSheetRange(range = '') {
  const boundary = range.lastIndexOf('!');
  const tab = boundary >= 0 ? range.slice(0,boundary) : '';
  return { name: tab.startsWith("'") ? tab.slice(1,-1).replaceAll("''","'") : tab,
    cells:range.slice(boundary + 1) };
}

function settingsTab() {
  const state = dispatch.data;
  const sources = state.sheetSettings ?? [];
  const source = sources.find(item => item.key === dispatch.settingsKey);
  const range = splitSheetRange(source?.range);
  const hasDefault = sources.some(item => item.key === 'dispatch.sheet');
  const tabs = [option('dispatch.sheet',hasDefault ? t('dispatch.default_source') : t('dispatch.add_default_source'),dispatch.settingsKey === 'dispatch.sheet'),
    ...sources.filter(item => item.key !== 'dispatch.sheet').map(item => option(item.key,item.label,dispatch.settingsKey === item.key)),
    option('new',t('dispatch.add_another_source'),dispatch.settingsKey === 'new')];
  return `<section class="admin-card import-source" data-sheet-settings><h2>${t('dispatch.google_sheets_sources')}</h2>
  <p class="inline-state" data-tone="neutral">${state.googleConfigured ? t('dispatch.connection_set_up_use_test_read') : t('dispatch.read_only_connection_isnt_set_up')}</p>
  <label>${t('dispatch.source_manage')}<select name="settingsSource">${tabs.join('')}</select></label>
  <form data-d-form="sheet" class="admin-form" data-key="${d(dispatch.settingsKey)}">
  ${input('label',t('dispatch.display_name'),source?.label,'text','maxlength="60" placeholder="' + t('dispatch.e_g_weekend_practice_lineups') + '\"')}
  ${input('source',t('dispatch.google_sheets_address_spreadsheet_id'),source?.id ?? '11uDlXEbiyQOexlUW5lgWAZb7zQXHePBFlGkp677divY','text','required maxlength="300" autocapitalize="none"')}
  <div class="form-grid">${input('sheetName',t('dispatch.sheet_tab_name_at_bottom'),range.name || '排船測試','text','required maxlength="90" placeholder="' + t('dispatch.e_g') + '\"')}
  ${input('cells',t('dispatch.from_which_cell_which_cell'),range.cells || 'A1:AM120','text','required maxlength="30" autocapitalize="characters" placeholder="' + t('dispatch.e_g_a1_am120') + '\"')}</div>
  <small>${t('dispatch.for_example_if_tab_called_want')}</small>
  <div class="admin-actions"><button>${t('dispatch.save_source')}</button><button type="button" class="subtle" data-d="sheet-test">${t('dispatch.test_read')}</button>
  <button type="button" class="subtle" data-d="tab" data-id="import">${t('dispatch.back_import')}</button></div>
  <div data-sheet-settings-feedback role="status"></div></form></section>
  <section class="admin-card"><h2>${t('dispatch.export_lineup_data')}</h2><a class="button subtle" href="/api/admin/dispatch/export" download="rainbow-punch-dispatch.json">${t('dispatch.download_json_for_administration')}</a></section>`;
}

function appDisplay() {
  const root = document.querySelector('[data-dispatch-root]');
  root.innerHTML = `${toolbar()}<div>${({ boats: boatsTab, import: importTab, settings: settingsTab })[dispatch.tab]()}</div>`;
  hydrateFields(root);
  drawImportPreviews(root);
  drawBoard();
}

function hydrateFields(root) {
  for (const form of root.querySelectorAll('form[data-d-form="boat"]')) {
    updatePracticeForm(form);
    if (form.querySelector('[data-seat]')) drawing(form);
  }
}

function updatePracticeForm(form) {
  const saved = Boolean(form.elements.practiceId.value);
  form.querySelector('[data-practice-new]').hidden = saved;
  for (const element of form.querySelectorAll('[data-practice-new] input')) element.disabled = saved;
}

function openEditor(markup) {
  const target = document.querySelector('[data-d-editor]');
  dispatch.editor = markup;
  target.innerHTML = markup ?? '';
  hydrateFields(target);
  target.querySelector('input,select,button')?.focus();
}

function drawImportPreviews(root) {
  for (const card of root.querySelectorAll('[data-import-card]')) {
    try { drawing(card); }
    catch (error) { inlineStatus(statusIn(card.querySelector('[data-seat-preview]')), error.message, 'warning'); }
  }
}

function renderImportPreviews(root) {
  const preview = root.querySelector('[data-import-preview]');
  if (!preview) return;
  preview.innerHTML = importPreviewSection();
  drawImportPreviews(preview);
}

function stashDispatchImport(root) {
  if (!root?.querySelector('#dispatch-paste')) return;
  dispatch.year = root.querySelector('[name="importYear"]').value;
  dispatch.pasted = root.querySelector('#dispatch-paste').value;
  dispatch.sourceKey = root.querySelector('[name="importSource"]')?.value ?? dispatch.sourceKey;
  for (const card of root.querySelectorAll('[data-import-card]')) {
    const index = Number(card.dataset.index);
    dispatch.previews[index] = { ...dispatch.previews[index], ...boatDataFrom(card), practice:practiceDataFrom(card),
      update:card.querySelector('[name="update"]').checked,
      selected:card.querySelector('[name="selected"]')?.checked ?? false, editOpen:card.querySelector('.import-boat').open };
  }
}

function updateImportPreviews(root, matrices, feedback, tryTsv = '', example = false) {
  if (dispatch.saving) throw new Error(t('dispatch.saving_drafts_wait'));
  stashDispatchImport(root);
  const year = dispatch.year;
  if (!/^(19\d\d|20\d\d|21\d\d|2200)$/.test(year)) throw new Error(t('dispatch.enter_valid_four_digit_year'));
  const previews = [];
  const errors = [];
  for (const { cells, title } of matrices) {
    try { previews.push(...parseDispatchMatrix(cells, { year, title })); }
    catch (error) { errors.push((title ? title + punct.colon : '') + error.message); }
  }
  if (!previews.length && tryTsv) previews.push(...parseDispatchMatrix(tsvMatrix(tryTsv), { year }));
  if (!previews.length) throw new Error(errors.join(punct.semicolon) || t('dispatch.paste_lineup_table_first'));
  if (example && dispatch.exampleBackup === null) dispatch.exampleBackup = dispatch.previews;
  if (!example) dispatch.exampleBackup = null;
  dispatch.previews = previews;
  renderImportPreviews(root);
  inlineStatus(feedback, errors.length && previews.length ? t('dispatch.some_tables_need_more_information_errors', { errors: errors.join(punct.semicolon) }) : t('dispatch.found_count_boat_check_them_below', { count: previews.length }), errors.length ? 'warning' : 'success');
  root.querySelector('[data-import-preview] h2').scrollIntoView({ block:'nearest' });
}

function previewInput(root, feedback) {
  const pasted = root.querySelector('#dispatch-paste').value;
  if (!pasted.trim() && !dispatch.clipboard) throw new Error(t('dispatch.long_press_box_paste_lineup_table'));
  const matrices = [{ cells:dispatch.clipboard ?? tsvMatrix(pasted) }];
  updateImportPreviews(root, matrices, feedback, dispatch.clipboard ? pasted : '');
}

function payloadOf(form) {
  return Object.fromEntries(new FormData(form));
}

function boundItem(body, list) {
  return list.find(item => item.id === body.dataset.id);
}

async function refreshDispatchData() {
  dispatch.data = await dispatchApi('state');
}

function showDispatchError(error, target) {
  if (error?.status === 401) return handleError(error);
  // fetch 連不上時丟的是 TypeError，內容是瀏覽器的英文，不直接給使用者看。
  message(error instanceof TypeError ? t('dispatch.cant_connect_right_now_try_again') : error.message || t('dispatch.something_went_wrong'), true, target);
}

async function saveImportedBoats(root, publish) {
  const feedback = root.querySelector('[data-save-feedback]');
  if (dispatch.exampleBackup !== null || dispatch.saving) return;
  stashDispatchImport(root);
  const pending = dispatch.previews.map((boat, index) => ({ boat, index })).filter(({ boat }) => !boat.saved && boat.selected);
  if (!pending.length) throw new Error(t('dispatch.tick_boats_save_first'));
  const payload = pending.map(({ boat }) => {
    const { warnings, sourceStats, last, saved, selected, editOpen, dateBasis, savedId, resultError, resultWarnings, ...draft } = boat;
    return draft;
  });
  dispatch.saving = true;
  inlineStatus(feedback, publish ? t('dispatch.saving_publishing') : t('dispatch.saving'));
  try {
    const results = await apiBatch('/admin/dispatch/import', payload);
    // Preserve any unsubmitted edits made while the request was in flight.
    if (root.isConnected && dispatch.tab === 'import') stashDispatchImport(root);
    let saved = 0;
    for (const result of results) {
      const entry = dispatch.previews[pending[result.index].index];
      entry.resultError = result.error ?? '';
      entry.resultWarnings = result.warnings ?? [];
      if (result.id) {
        entry.saved = true;
        entry.savedId = result.id;
        entry.selected = false;
        saved++;
      }
    }
    await refreshDispatchData();
    const savedIds = results.filter(result => result.id).map(result => result.id);
    const toPublish = dispatch.data.boats.filter(boat => savedIds.includes(boat.id));
    if (publish && toPublish.length) {
      const { results: publishResults } = await dispatchApi('publish', { items: toPublish.map(boat => publishInput(boat)) });
      const publishErrors = publishResults.filter(result => result.error);
      if (publishErrors.length) throw new Error(t('dispatch.drafts_saved_but_publishing_failed_publish_error', { publish_errors: publishErrors.map(result => result.error).join(punct.semicolon) }));
      await refreshDispatchData();
    }
    if (root.isConnected && dispatch.tab === 'import') {
      renderImportPreviews(root);
      inlineStatus(root.querySelector('[data-save-feedback]'), (publish ? t('dispatch.published_count_boat', { count: saved }) : t('dispatch.saved_count_boat_as_drafts', { count: saved })) + (saved < pending.length ? ' ' + t('dispatch.fix_unsaved_boats_in_their_previews') : ''),
      saved === pending.length ? 'success' : saved ? 'warning' : 'error');
    }
  } finally { dispatch.saving = false; }
}

function publishInput(boat, options = {}) {
  const practice = dispatch.data.practices.find(p => p.id === boat.practiceId);
  return { id: boat.id, version: boat.version, practiceVersion: practice.version, ...options };
}

async function submitPublication(items) {
  const { results } = await dispatchApi('publish', { items });
  const errors = results.filter(result => result.error);
  if (errors.length === results.length) throw new Error(errors.map(result => result.error).join(punct.semicolon));
  dispatch.editor = null;
  dispatch.selection.clear();
  await refreshDispatchData();
  appDisplay();
  message(t('dispatch.updated_count_boat_errors', { count: results.length - errors.length, errors: errors.map(error => error.error).join(punct.semicolon) }), Boolean(errors.length));
}

function changeDispatchTab(root, id, focus = true) {
  stashDispatchImport(root);
  dispatch.tab = id;
  dispatch.editor = null;
  rememberAdminLocation();
  appDisplay();
  if (focus) root.querySelector('.dispatch-tabs [aria-current="page"]')?.focus({ preventScroll:true });
}

async function dispatchClick(event) {
  const button = event.target.closest('button[data-d]');
  if (!button) return;
  const root = event.currentTarget;
  const id = button.dataset.id;
  const action = button.dataset.d;
  const boat = dispatch.data.boats.find(b => b.id === id);
  const feedback = {
    parse: root.querySelector('[data-paste-feedback]'), sample: root.querySelector('[data-paste-feedback]'),
    'sheet-read': root.querySelector('[data-sheet-feedback]'),
    'sheet-test': root.querySelector('[data-sheet-settings-feedback]'),
    'save-import': root.querySelector('[data-save-feedback]'), 'publish-import': root.querySelector('[data-save-feedback]'),
  }[action] ?? (button.closest('[data-import-card]') ? statusIn(button.closest('[data-import-card]')) : null);
  inlineStatus(feedback);
  button.disabled = true;
  try {
    if (await boardAction(action, button)) return;
    switch (action) {
      case 'tab': if (boardLeave()) { dispatch.board = null; changeDispatchTab(root, id); } break;
      case 'sheet-settings':
        changeDispatchTab(root, 'settings', false);
        root.querySelector('[name="settingsSource"]')?.focus({ preventScroll:true });
        break;
      case 'close': openEditor(null); break;
      case 'new-practice': openEditor(practiceEditor()); break;
      case 'edit-practice': openEditor(practiceEditor(boundItem(button, dispatch.data.practices))); break;
      case 'new-boat': // 從場次卡片進來時場次已經選好，直接填船名
        openEditor(boatEditor(button.dataset.id ? { practiceId: button.dataset.id } : {}));
        if (button.dataset.id) { document.querySelector('[data-d-editor]').scrollIntoView({ block: 'start' }); document.querySelector('[data-d-editor] [name="name"]').focus({ preventScroll: true }); }
        break;
      case 'edit-boat': openEditor(boatEditor(boat)); break;
      case 'copy-boat': openEditor(boatEditor(boat, true)); break;
      case 'parse': previewInput(root, feedback); break;
      case 'sample':
        updateImportPreviews(root, [{ cells:tsvMatrix(exampleDispatchTsv(taiwanYear())) }], feedback, '', true);
        break;
      case 'close-example':
        dispatch.previews = dispatch.exampleBackup ?? [];
        dispatch.exampleBackup = null;
        renderImportPreviews(root);
        root.querySelector('[data-d="sample"]')?.focus({ preventScroll:true });
        break;
      case 'sheet-read': {
        if (dispatch.saving) throw new Error(t('dispatch.saving_drafts_wait'));
        const key = root.querySelector('[name="importSource"]').value;
        inlineStatus(feedback,t('dispatch.reading_spreadsheet'));
        const { matrices } = await dispatchApi('sheet/read', { key });
        if (feedback.isConnected) updateImportPreviews(root, matrices, feedback);
        break;
      }
      case 'sheet-test': {
        const form = button.form;
        if (!form.reportValidity()) break;
        inlineStatus(feedback,t('dispatch.testing'));
        const result = await dispatchApi('sheet/test', payloadOf(form));
        inlineStatus(feedback,t('dispatch.read_successfully_sheets_rows_row', { sheets: result.sheets.join(punct.list), rows: result.rows }),'success');
        break;
      }
      case 'save-import': await saveImportedBoats(root, false); break;
      case 'publish-import':
        if (confirm(t('dispatch.save_publish_ticked_boats_now_crew'))) await saveImportedBoats(root, true);
        break;
      case 'link-all': {
        const card = button.closest('form,[data-import-card]');
        for (const item of formUnlinked(card)) if (item.options.length === 1) item.select.value = item.options[0].id;
        drawing(card);
        break;
      }
      case 'review-saved':
        for (const entry of dispatch.previews) if (entry.savedId) dispatch.selection.add(entry.savedId);
        changeDispatchTab(root,'boats', false);
        root.querySelector('[data-d="batch-publish"]')?.focus();
        break;
      case 'add-seat': {
        const card = button.closest('form,[data-import-card]');
        const list = card.querySelector('[data-seats]');
        const seats = seatDataFrom(list);
        if (seats.length >= 60) throw new Error(t('dispatch.boat_can_have_up_60_seats'));
        const available = [];
        const rows = Number(card.querySelector('[name="rows"]').value);
        for (let row = 1; row <= Math.min(rows, 30); row++) {
          for (const side of ['L', 'R']) if (!seats.some(seat => seat.row === row && seat.side === side)) available.push({ side, row });
        }
        if (!available.length) throw new Error(t('dispatch.boat_full_edit_existing_seat_add'));
        list.insertAdjacentHTML('beforeend', seatFields(available[0], seats.length));
        list.lastElementChild.querySelector('[name="seatName"]').focus();
        break;
      }
      case 'remove-seat': button.closest('[data-seat]').remove(); break;
      case 'preview': drawing(button.closest('form,[data-import-card]')); break;
      case 'publish-dialog': openEditor(publishForm([boat.id])); break;
      case 'session-page': {
        const group = button.dataset.group;
        dispatch.sessionPages[group] = Number(button.dataset.page);
        adminFoldState.set('dispatch:sessions:' + group, true);
        root.querySelector('[data-dispatch-sessions]').innerHTML = dispatchSessionGroups(dispatch.data.practices);
        break;
      }
      case 'batch-clear':
        dispatch.selection.clear();
        for (const input of root.querySelectorAll('input[name="batchBoat"]')) input.checked = false;
        updateDispatchBatchCount(root);
        break;
      case 'batch-publish': {
        const checked = [...dispatch.selection].filter(value => dispatch.data.boats.some(b => b.id === value));
        if (!checked.length) throw new Error(t('dispatch.tick_boats_publish_first'));
        openEditor(publishForm(checked));
        break;
      }
      case 'unpublish':
        if (confirm(t('dispatch.unpublish_name_crew_wont_see_boat', { name: boat.name }))) await submitPublication([publishInput(boat, { unpublish: true })]);
        break;
      case 'delete-boat':
      case 'delete-practice': {
        const item = boat ?? boundItem(button, dispatch.data.practices);
        if (!confirm(t('dispatch.delete_draft'))) break;
        await dispatchApi('delete', { type: boat ? 'boat' : 'practice', id: item.id, version: item.version });
        dispatch.editor = null;
        await refreshDispatchData();
        appDisplay();
        message(t('dispatch.deleted'));
        break;
      }
    }
  } catch (error) {
    if (!feedback || feedback.isConnected || error.status === 401) await showDispatchError(error, feedback);
  } finally {
    button.disabled = false;
  }
}

async function dispatchSubmit(event) {
  if (boardGuestSubmit(event)) return;
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.dForm) return;
  event.preventDefault();
  const submitter = event.submitter;
  if (submitter) submitter.disabled = true;
  const action = form.dataset.dForm;
  const values = payloadOf(form);
  const id = form.dataset.id || undefined;
  const version = Number(form.dataset.version);
  let status = t('common.saved');
  let warnings = [];
  const feedback = form.querySelector('[data-sheet-settings-feedback]') ?? statusIn(form);
  inlineStatus(feedback);
  try {
    switch (action) {
      case 'practice': await dispatchApi('practice', { ...practiceDataFrom(form), notes: values.notes, id, version }); break;
      case 'boat': {
        const data = boatDataFrom(form);
        const result = await dispatchApi('boat', { ...data, id, version, practiceId: values.practiceId, practice: practiceDataFrom(form) });
        status = t('dispatch.draft_saved_members_wont_see_these');
        warnings = result.warnings;
        break;
      }
      case 'publish':
        {
          const ids = new FormData(form).getAll('publishBoat');
          if (!ids.length) throw new Error(t('dispatch.tick_boats_publish'));
          await submitPublication(dispatch.data.boats.filter(boat => ids.includes(boat.id)).map(boat => publishInput(boat, { notify: Boolean(values.notify) })));
        }
        return;
      case 'sheet': {
        const saved = await dispatchApi('sheet', { ...values, key:form.dataset.key });
        dispatch.settingsKey = saved.key;
        await refreshDispatchData();
        if (form.isConnected) {
          appDisplay();
          inlineStatus(document.querySelector('[data-sheet-settings-feedback]'), t('dispatch.source_saved_can_test_go_back'), 'success');
        }
        return;
      }
    }
    dispatch.editor = null;
    await refreshDispatchData();
    appDisplay();
    if (warnings.length) status += ' ' + warnings.join(' ');
    inlineStatus(statusIn(document.querySelector('[data-dispatch-root] .admin-card')), status, warnings.length ? 'warning' : 'success');
  } catch (error) {
    if (feedback.isConnected || error.status === 401) await showDispatchError(error, feedback);
  } finally {
    if (submitter) submitter.disabled = false;
  }
}

// 改了顯示名稱而與原本對應的隊員不符時解除對應，避免把船次給錯人看。
function clearStaleLink(input, select) {
  const member = dispatch.data.members.find(item => item.id === select.value);
  if (member && ![member.nickname, member.name].some(value => value && comparable(value) === comparable(input.value))) select.value = '';
}

function dispatchChange(event) {
  const element = event.target;
  if (boardFilterChange(event)) return;
  const root = event.currentTarget;
  if (element.matches('[data-practice-choice]')) updatePracticeForm(element.form);
  if (element.name === 'importYear') dispatch.year = element.value;
  if (element.name === 'importSource') dispatch.sourceKey = element.value;
  if (element.name === 'settingsSource') {
    dispatch.settingsKey = element.value;
    appDisplay();
    root.querySelector('[name="settingsSource"]')?.focus({ preventScroll:true });
    return;
  }
  if (element.name === 'batchBoat') {
    if (element.checked) dispatch.selection.add(element.value);
    else dispatch.selection.delete(element.value);
    updateDispatchBatchCount(root);
  }
  if (element.name === 'memberId' && element.value) {
    const member = dispatch.data.members.find(m => m.id === element.value);
    if (member) {
      const seat = element.closest('[data-seat]');
      seat.querySelector('[name="seatName"]').value = member.nickname || member.name;
      seat.querySelector('[name="weight"]').value = member.weight ?? '';
      seat.querySelector('[name="preference"]').value = member.preference;
    }
  }
  const scope = element.closest('form,[data-import-card]');
  if (element.name === 'seatName') clearStaleLink(element, element.closest('[data-seat]').querySelector('[name="memberId"]'));
  if (['coach', 'helm'].includes(element.name)) clearStaleLink(element, scope.querySelector('[name="' + element.name + 'Id"]'));
  if (['coachId', 'helmId'].includes(element.name) && element.value) {
    const member = dispatch.data.members.find(m => m.id === element.value);
    scope.querySelector('[name="' + element.name.slice(0, -2) + '"]').value = member.nickname || member.name;
    if (element.name === 'helmId') {
      scope.querySelector('[name="helmWeight"]').value = member.weight ?? '';
      scope.querySelector('[name="helmPreference"]').value = member.preference;
    }
  }
  const card = element.closest('[data-import-card]');
  if (card && (element.name === 'date' || element.closest('[data-venue-field]'))) {
    if (element.name === 'date') dispatch.previews[Number(card.dataset.index)].dateBasis = undefined;
    const { date, venue, starts, ends } = practiceDataFrom(card);
    card.querySelector('.import-summary').textContent = [date || t('dispatch.date_needed'), practiceVenueLabel(venue) || t('dispatch.location_needed'), starts && ends ? starts + '–' + ends : t('dispatch.time_needed')].join(' · ');
  }
  if (card && !['selected','update'].includes(element.name)) {
    try { drawing(card); } catch (error) { inlineStatus(statusIn(card.querySelector('[data-seat-preview]')), error.message,'warning'); }
  }
}

function dispatchPaste(event) {
  if (event.target.id !== 'dispatch-paste') return;
  const html = event.clipboardData?.getData('text/html');
  const tsv = event.clipboardData?.getData('text/plain');
  if (!html && !tsv) return;
  event.preventDefault();
  const root = event.currentTarget;
  const matrix = htmlMatrix(html);
  dispatch.clipboard = matrix.length ? matrix : null;
  dispatch.pasted = tsv || (matrix.length ? matrix.map(row => row.map(cell => cell?.text ?? '').join('\t')).join('\n') : '');
  event.target.value = dispatch.pasted;
  root.querySelector('#dispatch-paste-hint').textContent = dispatch.clipboard ? t('dispatch.table_columns_format_kept') : t('dispatch.pasted_as_plain_text');
  inlineStatus(root.querySelector('[data-paste-feedback]'), t('dispatch.pasted_check_year_then_press_recognize'));
}

function dispatchInput(event) {
  if (boardFilterChange(event)) return;
  if (event.target.id !== 'dispatch-paste') return;
  dispatch.clipboard = null;
  dispatch.pasted = event.target.value;
  event.currentTarget.querySelector('#dispatch-paste-hint').textContent = t('dispatch.paste_spreadsheet_table_tab_separated_text');
}

async function showDispatch() {
  const panel = document.querySelector('#panel');
  panel.innerHTML = '<section data-dispatch-root aria-label="' + t('dispatch.lineup_management') + '"><p>' + t('dispatch.loading_lineups') + '</p></section>';
  const root = panel.firstElementChild;
  try {
    await refreshDispatchData();
    if (!root.isConnected) return;
    if (dispatch.board && !dispatch.data.practices.some(practice => practice.id === dispatch.board.practiceId)) dispatch.board = null;
    if (dispatch.tab === 'settings' && session.account.role !== 'super') dispatch.tab = 'boats';
    appDisplay();
    root.addEventListener('click', dispatchClick);
    root.addEventListener('click', boardClick);
    root.addEventListener('keydown', boardKeydown);
    for (const type of ['dragstart', 'dragover', 'drop', 'dragend']) root.addEventListener(type, boardDrag);
    root.addEventListener('submit', dispatchSubmit);
    root.addEventListener('change', dispatchChange);
    root.addEventListener('paste', dispatchPaste);
    root.addEventListener('input', dispatchInput);
    const { resume } = dispatch;
    dispatch.resume = null;
    if (resume && !dispatch.board) {
      // 切去隊員專區再回來：直接回到同一場。那一場已經被刪掉時留在場次清單，說明原因。
      if (dispatch.data.practices.some(practice => practice.id === resume)) await openBoard(resume);
      else { if (boardDraft(resume)) message(t('dispatch.draft_session_deleted'), true); boardForget(resume); }
    }
  } catch (error) {
    if (!root.isConnected) return;
    root.innerHTML = '<p>' + t('dispatch.couldnt_load_lineup_management') + '</p><div class="admin-actions"><button type="button">' + t('dispatch.reload') + '</button></div>';
    root.querySelector('button').addEventListener('click', () => { message(); void showDispatch(); });
    await showDispatchError(error);
  }
}
