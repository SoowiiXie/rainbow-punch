// 排船板畫面：左邊名單、右邊同場次的各艘船。滑鼠可拖曳；手機與鍵盤先點人再點座位（或先點空位再點人）。
// 調整只存在畫面上，按「儲存排船」才一次寫入有改動的船；狀態放在 dispatch.board。
const boardResponses = { yes: t('common.going'), maybe: t('common.undecided'), no: t('common.not_going'), none: t('common.no_answer') };
const boardRoot = () => document.querySelector('[data-board]');
const boardPractice = () => dispatch.data.practices.find(practice => practice.id === dispatch.board.practiceId);
const boardMember = id => dispatch.board.members.find(member => member.member_id === id);
const boardDirty = () => Boolean(dispatch.board?.dirty.size);
const boardLeave = () => !boardDirty() || confirm(t('dispatch.lineup_changes_arent_saved_discard_them'));
const boardChip = response => `<span class="training-chip" data-response="${response}">${boardResponses[response]}</span>`;
const boardOverlap = (a, b) => a.date === b.date && a.starts < b.ends && a.ends > b.starts;

async function openBoard(practiceId) {
  await refreshDispatchData();
  const practice = dispatch.data.practices.find(item => item.id === practiceId);
  if (!practice) throw new Error(t('dispatch.practice_session_not_found_refresh'));
  const { day, members } = await dispatchApi('candidates?date=' + practice.date);
  dispatch.board = { practiceId, practiceVersion: practice.version, day, members, boats: dispatch.data.boats.filter(boat => boat.practiceId === practiceId), dirty: new Set(), picked: null, notice: null,
    // 沒有練習日就沒有意願可篩，預設列出全部。
    filter: { query: '', side: '', response: 'yes', seated: 'no', min: '', max: '', sort: 'serial', ...dispatch.board?.filter, ...(day ? {} : { response: '' }) } };
  dispatch.editor = null;
  appDisplay();
}

// 同日其他場次的船：重疊的用來擋重複，其餘顯示在隊員旁供二刷參考。
function boardOthers() {
  const practice = boardPractice();
  return dispatch.data.boats.filter(boat => boat.practiceId !== practice.id).map(boat => ({ ...boat, practice: dispatch.data.practices.find(item => item.id === boat.practiceId) })).filter(boat => boat.practice.date === practice.date);
}
function boardAssignments() {
  const map = new Map();
  const add = (id, here, text) => { if (!id) return; const entry = map.get(id) ?? { here: false, texts: [] }; map.set(id, { here: entry.here || here, texts: [...entry.texts, text] }); };
  const practice = boardPractice();
  for (const [boats, here] of [[dispatch.board.boats, true], [boardOthers(), false]]) for (const boat of boats) {
    const time = here ? practice : boat.practice;
    for (const person of boardAboard(boat)) add(person.memberId, here, time.starts + '–' + time.ends + ' ' + boat.name + ' ' + boardSlotName(person.slot));
    add(boat.coachId, false, t('dispatch.starts_ends_name_coach', { starts: time.starts, ends: time.ends, name: boat.name }));
  }
  return map;
}

function boardCell(boat, slot) {
  const person = boardPerson(boat, slot);
  const { picked } = dispatch.board;
  const chosen = picked?.boat === boat.id && picked.slot === slot;
  const base = `role="button" tabindex="0" data-boat="${boat.id}" data-slot="${slot}" aria-pressed="${chosen}"`;
  if (!person) return `<div class="board-seat" data-empty ${base} aria-label="${t('dispatch.d_board_slot_name_empty', { d: d(boat.name), board_slot_name: boardSlotName(slot) })}">${['H', 'C'].includes(slot) ? t('common.not_assigned_2') : t('dispatch.empty')}</div>`;
  const member = person.memberId && boardMember(person.memberId);
  const response = member ? member.response ?? 'none' : null;
  const warn = [boardMismatch(slot, person.preference) && t('dispatch.wrong_side'), !person.memberId && t('dispatch.not_matched'), person.other && t('dispatch.other_boat')].filter(Boolean);
  const weight = slot === 'C' ? '' : (person.weight == null || person.weight === '' ? t('dispatch.no_weight') : Number(person.weight) + ' kg') + ' · ' + (paddleLabels[person.preference] || t('common.not_set'));
  return `<div class="board-seat" draggable="true" ${base}><strong>${d(person.name)}</strong>${weight ? `<small>${weight}</small>` : ''}
${response && response !== 'yes' ? boardChip(response) : ''}${warn.map(text => `<small class="board-flag">${text}</small>`).join('')}</div>`;
}

function boardBoat(boat) {
  const { left, right, difference, total, missing, helmMissing } = weightSummary(boat.seats, boat.helmWeight);
  return `<article class="board-boat"><h3>${d(boat.name)}${dispatch.board.dirty.has(boat.id) ? ' <span class="admin-tag" data-tone="warning">' + t('dispatch.not_saved') + '</span>' : ''}</h3>
<p class="board-weights">${t('dispatch.left_left_right_right_diff_difference', { left, right, difference: (difference > 0 ? '+' : '') + difference, total_label: missing || helmMissing ? t('dispatch.known') : t('dispatch.total'), total })}${missing ? `<br><small>${t('dispatch.missing_person_has_no_weight_arent', { missing })}</small>` : ''}</p>
<div class="board-staff"><span>${t('common.coach')}</span>${boardCell(boat, 'C')}<span>${t('common.steerer')}</span>${boardCell(boat, 'H')}</div>
<div class="board-grid"><span>${t('common.left')}</span><span>${t('dispatch.row')}</span><span>${t('common.right')}</span>${Array.from({ length: boat.rows }, (_, i) => boardCell(boat, 'L' + (i + 1)) + `<span>${i + 1}</span>` + boardCell(boat, 'R' + (i + 1))).join('')}</div></article>`;
}

function boardList() {
  const { members, filter, picked } = dispatch.board;
  const assignments = boardAssignments();
  const list = boardFilter(members, assignments, filter);
  return `<p class="board-count">${t('common.count_person', { count: list.length })}</p><ul>${list.map(member => {
    const assigned = assignments.get(member.member_id);
    return `<li><div class="board-member" role="button" tabindex="0" draggable="${member.active}" data-member="${d(member.member_id)}" aria-pressed="${picked?.member === member.member_id}"${assigned?.here ? ' data-seated' : ''}>
<strong>#${String(member.serial_no ?? '').padStart(3, '0')} ${d(member.nickname || member.name)}</strong> ${boardChip(member.response ?? 'none')}${member.active ? '' : ' <span class="admin-tag">' + t('common.inactive') + '</span>'}
<small>${member.weight == null ? t('dispatch.no_weight') : member.weight + ' kg'} · ${paddleLabels[member.preference] || t('common.not_set')}${member.note ? ' ' + t('dispatch.note_d', { d: d(member.note) }) : ''}</small>${assigned ? `<small class="board-assigned">${assigned.texts.map(d).join('<br>')}</small>` : ''}</div></li>`;
  }).join('') || '<li>' + t('common.no_matching_members') + '</li>'}</ul>`;
}

// 尚未對應主檔的人：列出同名建議，逐筆或一次確認；沒有建議的可能是臨時參與者，保留文字即可。
function boardUnlinked() {
  return dispatch.board.boats.flatMap(boat => [...boat.seats.map(seat => seat.side + seat.row), 'C', 'H'].map(slot => ({ boat, slot, person: boardPerson(boat, slot) })))
    .filter(item => item.person?.name && !item.person.memberId).map(item => ({ ...item, options: linkOptions(item.person.name) })).filter(item => item.options.length || !['C', 'H'].includes(item.slot));
}
function boardLinks() {
  const list = boardUnlinked();
  if (!list.length) return '';
  const ready = list.filter(item => item.options.length === 1);
  return `<details class="board-links" open><summary>${t('dispatch.count_person_isnt_matched_member_record_2', { count: list.length })}</summary><p>${t('dispatch.people_who_arent_matched_cant_see')}</p>
<ul>${list.map(({ boat, slot, person, options }) => `<li>${d(boat.name)} ${boardSlotName(slot)}「${d(person.name)}」${options.length ? options.map(item => `<button type="button" class="subtle" data-d="board-link" data-boat="${boat.id}" data-slot="${slot}" data-id="${d(item.id)}">${t('dispatch.d', { d: d(item.label) })}</button>`).join('') : '<small>' + t('dispatch.no_member_has_name') + '</small>'}</li>`).join('')}</ul>
${ready.length > 1 ? `<button type="button" class="subtle" data-d="board-link-all">${t('dispatch.all_count_unique_suggestions_above_right', { count: ready.length })}</button>` : ''}</details>`;
}

function boardAlerts() {
  const { boats, day } = dispatch.board;
  const names = response => boats.flatMap(boat => boardAboard(boat)).filter(person => person.memberId && boardMember(person.memberId)?.response === response).map(person => d(person.name ?? person.label));
  const list = [day?.status === 'cancelled' && t('dispatch.days_practice_cancelled_so_boats_cant'), !day && t('dispatch.training_management_has_no_practice_on'),
    names('no').length && t('dispatch.seated_but_answered_not_going_names', { names: names('no').join(punct.list) }), names('maybe').length && t('dispatch.seated_but_answered_maybe_names', { names: names('maybe').join(punct.list) })].filter(Boolean);
  return list.length ? '<ul class="dispatch-warning">' + list.map(text => '<li>' + text + '</li>').join('') + '</ul>' : '';
}

// 底部固定列一直看得到：放不進座位的原因、儲存結果、儲存鈕與操作提示都在這裡。
function boardBar() {
  const { picked, boats } = dispatch.board;
  if (!picked && boardDirty()) return `<div class="section-head"><strong>${t('dispatch.not_saved')}</strong><button type="button" data-d="board-save">${t('dispatch.save_lineup')}</button></div>`; // 改完座位時人在船次那邊，不用捲回最上面儲存
  if (!picked) return '<p>' + t('dispatch.drag_members_seats_on_phone_tap') + '</p>';
  const person = picked.member ? boardMemberPerson(boardMember(picked.member)) : boardPerson(boats.find(boat => boat.id === picked.boat), picked.slot);
  return `<p>${person ? (picked.slot ? t('dispatch.name_selected_tap_seat_tapping_occupied', { name: d(person.name) }) : t('dispatch.name_selected_tap_seat', { name: d(person.name) })) : t('dispatch.empty_seat_board_slot_name_selected_tap_member', { board_slot_name: boardSlotName(picked.slot) })}</p>
<div class="admin-actions">${person && picked.slot ? '<button type="button" class="subtle" data-d="board-remove">' + t('dispatch.remove_from_boat') + '</button>' : ''}<button type="button" class="subtle" data-d="board-unpick">${t('dispatch.cancel_selection')}</button></div>`;
}

function boardMarkup() {
  const practice = boardPractice();
  const { filter, boats } = dispatch.board;
  const choose = (name, label, options) => `<label>${label}<select name="board-${name}">${options.map(([value, text]) => option(value, text, filter[name] === value)).join('')}</select></label>`;
  return `<section class="admin-card board" data-board><div class="section-head"><h2>${t('dispatch.lineup_d', { d: d(practiceCaption(practice)) })}</h2></div>
<div data-board-alerts></div><div data-board-links></div>
<div class="admin-actions"><button type="button" data-d="board-save">${t('dispatch.save_lineup')}</button><button type="button" class="subtle" data-d="board-publish">${t('dispatch.publish')}</button><button type="button" class="subtle" data-d="board-refresh">${t('dispatch.use_latest_weights_sides')}</button>
<button type="button" class="subtle" data-d="board-reload">${t('dispatch.reload')}</button><button type="button" class="subtle" data-d="board-close">${t('common.close')}</button></div>
${boats.length ? '' : '<p>' + t('dispatch.session_has_no_boats_yet_close') + '</p>'}
<div class="board-layout"><div class="board-members"><h3>${t('dispatch.members')}</h3><div class="board-filters"><label class="board-search">${t('dispatch.search')}<input type="search" name="board-query" value="${d(filter.query)}" placeholder="${t('dispatch.nickname_number')}" autocomplete="off"></label>
${choose('response', t('dispatch.answer_for_day'), [['', t('common.all')], ['yes', t('common.going')], ['maybe', t('common.maybe')], ['no', t('common.not_going')], ['none', t('common.no_answer')]])}${choose('seated', t('dispatch.seat_in_session'), [['', t('common.all')], ['no', t('dispatch.not_seated')], ['yes', t('dispatch.seated')]])}
${choose('side', t('dispatch.side'), [['', t('common.all')], ['left', t('dispatch.left_left_right')], ['right', t('dispatch.right_right_left')], ['both', t('common.either')], ['unset', t('common.not_set')]])}${choose('sort', t('common.order'), [['serial', t('common.no')], ['weight', t('dispatch.heaviest_first')]])}
<label>${t('dispatch.min_weight')}<input name="board-min" inputmode="decimal" value="${d(filter.min)}" placeholder="kg"></label><label>${t('dispatch.max_weight')}<input name="board-max" inputmode="decimal" value="${d(filter.max)}" placeholder="kg"></label></div><div class="board-list" data-board-list data-drop-out></div></div>
<div class="board-boats" data-board-boats></div></div><div class="board-bar" aria-live="polite"><div data-board-status data-inline-status role="status"></div><div data-board-bar></div></div></section>`;
}

function drawBoard() {
  const root = boardRoot();
  if (!root) return;
  root.querySelector('[data-board-boats]').innerHTML = dispatch.board.boats.map(boardBoat).join('');
  const list = root.querySelector('[data-board-list]');
  const scroll = list.scrollTop;
  list.innerHTML = boardList();
  list.scrollTop = scroll;
  root.querySelector('[data-board-alerts]').innerHTML = boardAlerts();
  root.querySelector('[data-board-links]').innerHTML = boardLinks();
  root.querySelector('[data-board-bar]').innerHTML = boardBar();
  root.querySelector('[data-d="board-save"]').disabled = !boardDirty();
  const { notice } = dispatch.board;
  inlineStatus(root.querySelector('[data-board-status]'), notice?.text ?? '', notice?.tone);
}

const boardFocus = ({ boat, slot, member }) => boardRoot()?.querySelector(member ? `[data-member="${CSS.escape(member)}"]` : `[data-boat="${boat}"][data-slot="${slot}"]`)?.focus({ preventScroll: true });

// 套用新的船次內容，並記下有變動的船。
function boardApply(boats, notice = null) {
  const { board } = dispatch;
  boats.forEach((boat, index) => { if (boat !== board.boats[index]) board.dirty.add(boat.id); });
  Object.assign(board, { boats, notice, picked: null });
}

function boardPlace(source, target) {
  const { board } = dispatch;
  const practice = boardPractice();
  const result = boardMove({ boats: board.boats, members: board.members, others: boardOthers().filter(boat => boardOverlap(boat.practice, practice)) }, source, target);
  if (result.error) Object.assign(board, { notice: { text: result.error, tone: 'warning' }, picked: null });
  else boardApply(result.boats);
  drawBoard();
  if (target) boardFocus(target);
}

const boardTarget = element => element.dataset.member ? { member: element.dataset.member } : { boat: element.dataset.boat, slot: element.dataset.slot };
// 點選：先選人再選座位，或先選空位再選人；再點一次同一個即取消。
function boardPick(element) {
  const { board } = dispatch;
  const item = boardTarget(element);
  const { picked } = board;
  const occupied = place => Boolean(place.slot && boardPerson(board.boats.find(boat => boat.id === place.boat), place.slot));
  if (picked && picked.member === item.member && picked.boat === item.boat && picked.slot === item.slot) board.picked = null;
  else if (picked && item.slot && (picked.member || occupied(picked))) return boardPlace(picked, item);
  else if (picked?.slot && !occupied(picked) && (item.member || occupied(item))) return boardPlace(item, picked);
  else board.picked = item;
  board.notice = null;
  drawBoard();
  boardFocus(item);
  // 窄螢幕的名單在船次上方，選好後帶到船次；反之亦然。
  if (board.picked && matchMedia('(max-width: 900px)').matches) boardRoot().querySelector(item.member ? '[data-board-boats]' : occupied(item) ? null : '.board-members')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

const boardSeatInput = ({ side, row, name, memberId, weight, preference, other, notes }) => ({ side, row, name, memberId: memberId ?? '', weight, preference, other: Boolean(other), notes: notes ?? '' });
async function saveBoard() {
  const { board } = dispatch;
  const items = board.boats.filter(boat => board.dirty.has(boat.id)).map(({ id, version, coach, coachId, helm, helmId, helmWeight, helmPreference, seats }) =>
    ({ id, version, coach, coachId, helm, helmId, helmWeight, helmPreference, seats: seats.map(boardSeatInput) }));
  if (!items.length) return;
  const { results } = await dispatchApi('boats', { items });
  await openBoard(board.practiceId);
  const published = dispatch.board.boats.some(boat => boat.snapshotId && boat.changed);
  dispatch.board.notice = { text: t('dispatch.saved_drafts_for_count_boat', { count: results.length }) + (published ? t('dispatch.members_still_see_earlier_published_version') : t('dispatch.members_havent_been_notified_yet')), tone: 'success' };
  drawBoard();
}

// 回傳 true 表示已處理。
async function boardAction(action, button) {
  const { board } = dispatch;
  if (action === 'open-board') { if (boardLeave()) { dispatch.board = null; await openBoard(button.dataset.id); boardRoot()?.scrollIntoView({ block: 'start' }); } }
  else if (!action.startsWith('board-') || !board) return false;
  else if (action === 'board-close') { if (boardLeave()) { dispatch.board = null; appDisplay(); } }
  else if (action === 'board-reload') { if (boardLeave()) await openBoard(board.practiceId); }
  else if (action === 'board-unpick') { board.picked = null; drawBoard(); }
  else if (action === 'board-remove') boardPlace(board.picked, null);
  else if (action === 'board-refresh') {
    const fresh = await dispatchApi('candidates?date=' + boardPractice().date);
    Object.assign(board, { members: fresh.members, day: fresh.day });
    const boats = boardRefresh(board.boats, board.members).map((boat, index) => JSON.stringify(boat) === JSON.stringify(board.boats[index]) ? board.boats[index] : boat);
    boardApply(boats, { text: boats.some((boat, index) => boat !== board.boats[index]) ? t('dispatch.latest_weights_sides_loaded_save') : t('dispatch.weights_sides_already_up_date_answers'), tone: 'neutral' });
    drawBoard();
  } else if (action === 'board-link' || action === 'board-link-all') {
    const wanted = action === 'board-link' ? [{ boat: button.dataset.boat, slot: button.dataset.slot, id: button.dataset.id }]
      : boardUnlinked().filter(item => item.options.length === 1).map(item => ({ boat: item.boat.id, slot: item.slot, id: item.options[0].id }));
    const boats = board.boats.map(boat => wanted.filter(item => item.boat === boat.id).reduce((next, { slot, id }) => boardSet(next, slot, { ...boardPerson(next, slot), memberId: id }), boat));
    const error = boardConflict(boats, boardOthers().filter(boat => boardOverlap(boat.practice, boardPractice())));
    if (error) board.notice = { text: error, tone: 'warning' };
    else boardApply(boats, { text: t('dispatch.matched_count_person_save', { count: wanted.length }), tone: 'neutral' });
    drawBoard();
  } else if (action === 'board-save') {
    try { await saveBoard(); }
    catch (error) {
      if (error.status === 401) throw error;
      board.notice = { text: (error.status ? error.message : t('dispatch.cant_connect_so_changes_arent_saved')) + (error.status === 409 ? t('dispatch.press_reload_get_latest_version') : ''), tone: 'error' };
      drawBoard();
    }
  } else if (action === 'board-publish') {
    if (boardDirty()) { board.notice = { text: t('dispatch.save_lineup_before_publishing'), tone: 'warning' }; drawBoard(); }
    else {
      const boats = board.boats.map(boat => boat.id);
      dispatch.board = null;
      appDisplay();
      openEditor(publishForm(boats));
    }
  }
  return true;
}

// 事件：由 showDispatch() 掛在排船後台的根元素上。
function boardClick(event) {
  const cell = event.target.closest('[data-board] [data-slot]:not(button),[data-board] [data-member]');
  if (cell) boardPick(cell);
}
function boardKeydown(event) {
  if (!['Enter', ' '].includes(event.key) || !event.target.matches('[data-board] [role="button"]')) return;
  event.preventDefault();
  boardPick(event.target);
}
function boardFilterChange(event) {
  const name = event.target.name?.match(/^board-(\w+)$/)?.[1];
  if (!name || !dispatch.board) return false;
  dispatch.board.filter[name] = event.target.value.trim();
  boardRoot().querySelector('[data-board-list]').innerHTML = boardList();
  return true;
}
window.addEventListener('beforeunload', event => { if (boardDirty()) event.preventDefault(); });
let boardDragged = null;
const boardDropZone = event => event.target.closest?.('[data-board] [data-slot]:not(button),[data-board] [data-drop-out]');
function boardDrag(event) {
  if (event.type === 'dragstart') {
    const item = event.target.closest?.('[data-board] [draggable="true"]');
    if (!item) return;
    boardDragged = boardTarget(item);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', item.querySelector('strong')?.textContent ?? ''); // Firefox 需要有資料才會開始拖曳
    return;
  }
  document.querySelector('[data-board] [data-over]')?.removeAttribute('data-over');
  if (event.type === 'dragend') { boardDragged = null; return; }
  const zone = boardDragged && boardDropZone(event);
  if (!zone) return;
  event.preventDefault();
  if (event.type === 'dragover') { zone.setAttribute('data-over', ''); return; }
  const source = boardDragged;
  boardDragged = null;
  boardPlace(source, zone.dataset.slot ? boardTarget(zone) : null);
}
