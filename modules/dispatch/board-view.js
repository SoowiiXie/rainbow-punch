// 排船板畫面：左邊名單、右邊同場次的各艘船。滑鼠可拖曳；手機與鍵盤先點人再點座位（或先點空位再點人）。
// 窄螢幕的名單是底部滑出的面板（board.sheet）：點空位打開，點人就排入並跳到下一個空位，可以一直點下去。
// 調整只存在畫面上，按「儲存排船」才一次寫入有改動的船；狀態放在 dispatch.board。
const boardResponses = { yes: t('common.going'), maybe: t('common.undecided'), no: t('common.not_going'), none: t('common.no_answer') };
const boardRoot = () => document.querySelector('[data-board]');
const boardPractice = () => dispatch.data.practices.find(practice => practice.id === dispatch.board.practiceId);
const boardMember = id => dispatch.board.members.find(member => member.member_id === id);
const boardDirty = () => Boolean(dispatch.board?.dirty.size);
const boardLeave = () => !boardDirty() || confirm(t('dispatch.lineup_changes_arent_saved_discard_them')) && (boardForget(dispatch.board.practiceId), true);

// 還沒儲存的座位留在這個分頁（sessionStorage），切去隊員專區、重新整理或再打開同一場時接回來；儲存、確定放棄或登出後清掉。
const boardDraftKey = 'rp-lineup';
function boardDrafts() {
  try { const saved = JSON.parse(sessionStorage.getItem(boardDraftKey)); return saved?.who === session.account?.username ? saved.drafts : {}; } catch { return {}; }
}
const boardDraft = practiceId => boardDrafts()[practiceId] ?? null;
function boardWriteDrafts(drafts) {
  try { sessionStorage.setItem(boardDraftKey, JSON.stringify({ who: session.account?.username, drafts })); return true; } catch { return false; }
}
function boardForget(practiceId) { const { [practiceId]: gone, ...drafts } = boardDrafts(); if (gone) boardWriteDrafts(drafts); }
function boardStash() {
  const { board } = dispatch;
  if (!boardDirty()) { if (board) boardForget(board.practiceId); return true; }
  return boardWriteDrafts({ ...boardDrafts(), [board.practiceId]: board.boats.filter(boat => board.dirty.has(boat.id)) });
}
// 接回草稿。版本沒變就照自己的；這段時間別人改過的船先保留自己的內容與舊版本（直接儲存會被伺服器擋下），請人選要用哪一份。
function boardResume(board) {
  const mine = boardDraft(board.practiceId);
  if (!mine) return;
  const names = [];
  for (const kept of mine) {
    const index = board.boats.findIndex(boat => boat.id === kept.id), latest = board.boats[index];
    if (!latest) { names.push(kept.name); continue; }
    if (latest.version !== kept.version) {
      if (!boardDifferences(kept, latest).length) continue; // 內容一樣，不用選
      board.conflicts.push({ id: kept.id, latest });
    }
    board.boats[index] = kept;
    board.dirty.add(kept.id);
  }
  board.notice = names.length ? { text: t('dispatch.draft_boat_deleted', { names }), tone: 'warning' } : board.conflicts.length ? { text: t('dispatch.choose_version_first'), tone: 'warning' } : board.dirty.size ? { text: t('dispatch.draft_restored'), tone: 'neutral' } : null;
}
function boardDifferences(mine, latest) {
  const slots = new Set([...mine.seats, ...latest.seats].map(seat => seat.side + seat.row));
  const text = person => person ? JSON.stringify([person.name, person.memberId || null, person.weight ?? null, person.preference || '', Boolean(person.other)]) : '';
  return ['C', 'H', ...[...slots].sort((a, b) => a.slice(1) - b.slice(1) || a.localeCompare(b))].filter(slot => text(boardPerson(mine, slot)) !== text(boardPerson(latest, slot)));
}
function boardConflicts() {
  return dispatch.board.conflicts.map(({ id, latest }) => {
    const mine = dispatch.board.boats.find(boat => boat.id === id), slots = boardDifferences(mine, latest);
    const name = (boat, slot) => d(boardPerson(boat, slot)?.name || t('dispatch.empty'));
    return `<section class="board-conflict" aria-label="${d(mine.name)}"><p><strong>${t('dispatch.boat_changed_by_others', { name: d(mine.name) })}</strong></p><ul>${slots.slice(0, 8).map(slot => `<li>${boardSlotName(slot)}${punct.colon}${t('dispatch.mine_and_theirs', { mine: name(mine, slot), theirs: name(latest, slot) })}</li>`).join('')}${slots.length > 8 ? `<li>${t('dispatch.more_differences', { count: slots.length - 8 })}</li>` : ''}</ul>
<div class="admin-actions"><button type="button" data-d="board-use-mine" data-id="${id}">${t('dispatch.use_mine')}</button><button type="button" class="subtle" data-d="board-use-latest" data-id="${id}">${t('dispatch.use_theirs')}</button></div></section>`;
  }).join('');
}
const boardChip = response => `<span class="training-chip" data-response="${response}">${boardResponses[response]}</span>`;
const boardCompact = () => matchMedia('(max-width: 999px)').matches; // 與 site.css 的 .board 斷點一致
// 正在排的座位：boardPickedSeat() 含有人的（點名單就換掉他），boardTargetSeat() 只算空位。
const boardPickedSeat = () => { const { picked, boats } = dispatch.board; const boat = picked?.slot && boats.find(item => item.id === picked.boat); return boat ? { boat, slot: picked.slot, person: boardPerson(boat, picked.slot) } : null; };
const boardTargetSeat = () => { const seat = boardPickedSeat(); return seat && !seat.person ? seat : null; };
const boardCancelled = () => dispatch.board.day?.status === 'cancelled' || Boolean(boardPractice().cancelled); // 練習取消就不能公布
const boardOverlap = (a, b) => a.date === b.date && a.starts < b.ends && a.ends > b.starts;

async function openBoard(practiceId) {
  await refreshDispatchData();
  const practice = dispatch.data.practices.find(item => item.id === practiceId);
  if (!practice) throw new Error(t('dispatch.practice_session_not_found_refresh'));
  const { day, members, tags } = await dispatchApi('candidates?date=' + practice.date);
  const last = dispatch.board?.filter;
  dispatch.board = { practiceId, practiceVersion: practice.version, day, members, tags, boats: dispatch.data.boats.filter(boat => boat.practiceId === practiceId), dirty: new Set(), undo: [], picked: null, notice: null, sheet: false, guest: null, conflicts: [],
    // 沒有練習日，或還沒有人填「參加」：不篩意願，免得一打開是空的。
    filter: { query: '', side: '', response: 'yes', seated: 'no', min: '', max: '', sort: 'serial', ...last, tag: tags.some(tag => tag.id === last?.tag) ? last.tag : '', ...(day && ((last?.response ?? 'yes') !== 'yes' || members.some(member => member.response === 'yes')) ? {} : { response: '' }) } };
  boardResume(dispatch.board);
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

// 標籤小標。名單列出全部；座位位置小，只放一個：選了標籤時看得出誰是、誰不是，沒選時放第一個，其餘寫 +1。
const boardTags = member => (member?.tags ?? []).map(id => dispatch.board.tags.find(tag => tag.id === id)).filter(Boolean);
function boardSeatTag(member) {
  const tags = boardTags(member), chosen = dispatch.board.filter.tag;
  if (chosen) return tags.some(tag => tag.id === chosen) ? memberTagChip(tags.find(tag => tag.id === chosen)) : `<span class="member-tag" data-outside>${t('dispatch.not_in_tag')}</span>`;
  return tags.length ? memberTagChip(tags[0]) + (tags.length > 1 ? `<small class="board-more-tags">+${tags.length - 1}</small>` : '') : '';
}

function boardCell(boat, slot) {
  const person = boardPerson(boat, slot);
  const { picked } = dispatch.board;
  const chosen = picked?.boat === boat.id && picked.slot === slot;
  const base = `role="button" tabindex="0" data-boat="${boat.id}" data-slot="${slot}" aria-pressed="${chosen}"`;
  if (!person) return `<div class="board-seat" data-empty ${base} aria-label="${t('dispatch.d_board_slot_name_empty', { d: d(boat.name), board_slot_name: boardSlotName(slot) })}">${['H', 'C'].includes(slot) ? t('common.not_assigned_2') : t('dispatch.empty')}</div>`;
  const member = person.memberId && boardMember(person.memberId);
  const response = member ? member.response ?? 'none' : null;
  // 沒有對應：有同名隊員才提醒去核對；其餘就是隊外的人，中性標示，不當成警告。
  const unlinked = !person.memberId && linkOptions(person.name).length;
  const warn = [boardMismatch(slot, person.preference) && t('dispatch.wrong_side'), unlinked && t('dispatch.not_matched')].filter(Boolean);
  const weight = slot === 'C' ? '' : (person.weight == null || person.weight === '' ? t('dispatch.no_weight') : Number(person.weight) + ' kg') + ' · ' + (paddleLabels[person.preference] || t('common.not_set'));
  return `<div class="board-seat"${person.other ? ' data-other' : ''} draggable="true" ${base}><strong>${d(person.name)}</strong>${weight ? `<small>${weight}</small>` : ''}${member && dispatch.board.tags.length ? boardSeatTag(member) : ''}
${person.other ? `<span class="seat-other">${t('dispatch.other_boat')}</span> ` : ''}${!person.memberId && !unlinked ? `<span class="seat-guest">${t('dispatch.not_on_list')}</span> ` : ''}${response && response !== 'yes' ? boardChip(response) : ''}${warn.map(text => `<small class="board-flag">${text}</small>`).join('')}</div>`;
}

// 伺服器上的狀態，和「未儲存」是兩件事：存了但隊員還看不到，或看到的是舊的。
const boardUnpublished = boat => boat.snapshotId && boat.visible && !boat.changed ? '' : ` <span class="admin-tag">${boat.snapshotId && boat.visible ? t('dispatch.unpublished_update') : t('dispatch.unpublished')}</span>`;

function boardBoat(boat) {
  const { left, right, difference, total, missing, helmMissing } = weightSummary(boat.seats, boat.helmWeight);
  return `<article class="board-boat"${(dispatch.board.sheet ? boardPickedSeat() : boardTargetSeat())?.boat === boat ? ' data-target' : ''}><div class="board-boat-head"><h3>${d(boat.name)}${dispatch.board.dirty.has(boat.id) ? ' <span class="admin-tag" data-tone="warning">' + t('dispatch.not_saved') + '</span>' : ''}${boardUnpublished(boat)}</h3>
<p class="board-weights">${t('dispatch.left_left_right_right_diff_difference', { left, right, difference: (difference > 0 ? '+' : '') + difference, total_label: missing || helmMissing ? t('dispatch.known') : t('dispatch.total'), total })}${missing ? `<br><small>${t('dispatch.missing_person_has_no_weight_arent', { missing })}</small>` : ''}</p></div>
<div class="board-staff"><span>${t('common.coach')}</span>${boardCell(boat, 'C')}<span>${t('common.steerer')}</span>${boardCell(boat, 'H')}</div>
<div class="board-grid"><span>${t('common.left')}</span><span>${t('dispatch.row')}</span><span>${t('common.right')}</span>${Array.from({ length: boat.rows }, (_, i) => boardCell(boat, 'L' + (i + 1)) + `<span>${i + 1}</span>` + boardCell(boat, 'R' + (i + 1))).join('')}</div></article>`;
}

function boardList() {
  const { members, filter, picked } = dispatch.board;
  const assignments = boardAssignments();
  const list = boardFilter(members, assignments, filter);
  // 選了標籤時每個人都有它，只列其他標籤，一次多看到幾個人。
  const others = member => { const tags = boardTags(member).filter(tag => tag.id !== filter.tag); return tags.length ? `<span class="member-tags">${tags.map(memberTagChip).join('')}</span>` : ''; };
  const guest = `<li><button type="button" class="board-guest-open" data-d="board-guest">＋ ${filter.query && !boardFilter(members, assignments, { query: filter.query }).length ? t('dispatch.add_typed_name', { name: d(filter.query) }) : t('dispatch.add_member')}</button></li>`;
  // 名單預設只列「參加」：寫出還有誰沒列，才不會以為少了人，又去新增一筆重複的。
  const hidden = boardHidden(members, assignments, filter);
  const more = hidden ? `<li class="board-more"><button type="button" data-d="board-show-all">${t('dispatch.more_not_listed', { count: hidden.count, answers: ['yes', 'maybe', 'no', 'none'].filter(answer => hidden.answers[answer]).map(answer => boardResponses[answer] + ' ' + hidden.answers[answer]).join(punct.list) })}${filter.tag || filter.side || filter.min || filter.max ? `<small>${t('dispatch.tap_clears_all_filters')}</small>` : ''}</button></li>` : '';
  return `<ul${filter.response ? ' data-one-answer' : ''}>${list.map(member => {
    const assigned = assignments.get(member.member_id);
    return `<li><div class="board-member" role="button" tabindex="0" draggable="${member.active}" data-member="${d(member.member_id)}" aria-pressed="${picked?.member === member.member_id}"${assigned?.here ? ' data-seated' : ''}>
<strong>#${String(member.serial_no ?? '').padStart(3, '0')} ${d(member.nickname || member.name)}</strong> ${boardChip(member.response ?? 'none')}${member.active ? '' : ' <span class="admin-tag">' + t('common.inactive') + '</span>'}
<small>${member.weight == null ? t('dispatch.no_weight') : member.weight + ' kg'} · ${paddleLabels[member.preference] || t('common.not_set')}${member.note ? ' ' + t('dispatch.note_d', { d: d(member.note) }) : ''}</small>${others(member)}${assigned ? `<small class="board-assigned">${assigned.texts.map(d).join('<br>')}</small>` : ''}</div></li>`;
  }).join('') || '<li class="board-none">' + (!hidden && (filter.tag || filter.response || filter.seated || filter.side || filter.min || filter.max) ? t('dispatch.nobody_matches_show_all') : t('common.no_matching_members')) + '</li>'}${more}${guest}</ul>`;
}

// 預設只列出當日參加、尚未排入的人，所以一定要寫出來，避免以為名單少了人。
function boardApplied() {
  const { filter } = dispatch.board;
  const chosen = name => boardRoot().querySelector(`[name="board-${name}"]`).selectedOptions[0].textContent;
  return [dispatch.board.tags.find(tag => tag.id === filter.tag)?.name, ...['response', 'seated', 'side'].filter(name => filter[name]).map(chosen), filter.min !== '' && '≥ ' + filter.min + ' kg', filter.max !== '' && '≤ ' + filter.max + ' kg'].filter(Boolean);
}
function drawBoardList() {
  const root = boardRoot();
  const list = root.querySelector('[data-board-list]');
  const scroll = list.scrollTop;
  list.innerHTML = boardList();
  list.scrollTop = scroll;
  const applied = boardApplied();
  const nobody = !dispatch.board.filter.response && !dispatch.board.members.some(member => member.response === 'yes');
  root.querySelector('[data-board-count]').innerHTML = `<span>${t('dispatch.showing_count_total', { count: list.querySelectorAll('[data-member]').length, total: dispatch.board.members.length })}${applied.length ? ' <strong>' + t('dispatch.only_applied', { applied: d(applied.join(punct.list)) }) + '</strong>' : ''}${nobody ? ' ' + t('dispatch.no_yes_yet_others_listed') : ''}</span>`;
  root.querySelector('.board-count [data-d="board-show-all"]').hidden = !applied.length;
  root.querySelector('[data-board-filter-count]').textContent = applied.length - Number(Boolean(dispatch.board.filter.tag)) || ''; // 標籤在外面看得到，不算進「篩選」
}

// 尚未對應主檔、但有同名隊員的人：列出建議，逐筆或一次確認。沒有同名的是隊外的人，不列。
function boardUnlinked() {
  return dispatch.board.boats.flatMap(boat => [...boat.seats.map(seat => seat.side + seat.row), 'C', 'H'].map(slot => ({ boat, slot, person: boardPerson(boat, slot) })))
    .filter(item => item.person?.name && !item.person.memberId).map(item => ({ ...item, options: linkOptions(item.person.name) })).filter(item => item.options.length);
}
function boardLinks() {
  const list = boardUnlinked();
  if (!list.length) return '';
  const ready = list.filter(item => item.options.length === 1);
  return `<details class="board-links" open><summary>${t('dispatch.count_person_isnt_matched_member_record_2', { count: list.length })}</summary><p>${t('dispatch.people_who_arent_matched_cant_see')}</p>
<ul>${list.map(({ boat, slot, person, options }) => `<li>${d(boat.name)} ${boardSlotName(slot)}「${d(person.name)}」${options.map(item => `<button type="button" class="subtle" data-d="board-link" data-boat="${boat.id}" data-slot="${slot}" data-id="${d(item.id)}">${t('dispatch.d', { d: d(item.label) })}</button>`).join('')}</li>`).join('')}</ul>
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
  const open = `<button type="button" class="subtle board-open" data-d="board-list" aria-controls="board-members">${t('dispatch.members')}</button>`;
  const undo = dispatch.board.undo.length && !dispatch.board.guest && dispatch.board.notice?.action !== 'undo' ? boardUndoButton() : '';
  if (!picked && boardDirty()) return `<div class="section-head"><strong>${t('dispatch.not_saved')}</strong><div class="admin-actions">${undo}${open}${boardSaveButton()}</div></div>`; // 改完座位時人在船次那邊，不用捲回最上面儲存
  if (!picked) return `<div class="section-head"><p><span class="board-wide">${t('dispatch.drag_members_seats_on_phone_tap')}</span><span class="board-narrow">${t('dispatch.tap_empty_seat_to_open_members')}</span></p>${undo ? `<div class="admin-actions">${undo}${open}</div>` : open}</div>`;
  const person = picked.guest ?? (picked.member ? boardMemberPerson(boardMember(picked.member)) : boardPerson(boats.find(boat => boat.id === picked.boat), picked.slot));
  return `<p>${person ? (picked.slot ? t('dispatch.name_selected_tap_seat_tapping_occupied', { name: d(person.name) }) : t('dispatch.name_selected_tap_seat', { name: d(person.name) })) : t('dispatch.empty_seat_board_slot_name_selected_tap_member', { board_slot_name: boardSlotName(picked.slot) })}</p>
<div class="admin-actions">${person && picked.slot ? '<button type="button" class="subtle" data-d="board-remove">' + t('dispatch.remove_from_boat') + '</button>' : ''}${person && picked.slot && !person.memberId ? `<button type="button" class="subtle" data-d="board-guest-edit">${t('dispatch.edit_seat_name')}</button>` : ''}${person && /^[LR]/.test(picked.slot ?? '') ? `<button type="button" class="subtle" data-d="board-other">${person.other ? t('dispatch.unmark_other_boat') : t('dispatch.mark_other_boat')}</button>` : ''}${open}<button type="button" class="subtle" data-d="board-unpick">${t('dispatch.cancel_selection')}</button></div>`;
}

const boardUndoButton = () => `<button type="button" class="subtle" data-d="board-undo">${t('dispatch.undo')}</button>`;
const boardSaveButton = () => `<button type="button" data-d="board-save">${t('dispatch.save_lineup')}</button>`;

function boardMarkup() {
  const practice = boardPractice();
  const { filter, boats, tags } = dispatch.board;
  const choose = (name, label, options) => `<label>${label}<select name="board-${name}">${options.map(([value, text]) => option(value, text, filter[name] === value)).join('')}</select></label>`;
  return `<section class="admin-card board" data-board><div class="section-head"><h2>${t('dispatch.lineup_d', { d: d(practiceCaption(practice)) })}</h2></div>
<div data-board-conflicts></div><div data-board-alerts></div><div data-board-links></div>
<div class="admin-actions"><button type="button" data-d="board-save">${t('dispatch.save_lineup')}</button><button type="button" class="subtle" data-d="board-publish">${t('dispatch.publish')}</button><button type="button" class="subtle" data-d="board-refresh">${t('dispatch.use_latest_weights_sides')}</button>
<button type="button" class="subtle" data-d="board-reload">${t('dispatch.reload')}</button><button type="button" class="subtle" data-d="board-close">${t('common.close')}</button></div>
${boats.length ? '' : '<p>' + t('dispatch.session_has_no_boats_yet_close') + '</p>'}
<div class="board-layout"><div class="board-members" id="board-members" role="group" aria-label="${t('dispatch.members')}"><div class="board-sheet-head"><p data-board-target aria-live="polite"></p><div data-board-sheet-save></div><button type="button" class="sheet-close" data-d="board-list-close" aria-label="${t('dispatch.close_members')}">✕</button></div><h3>${t('dispatch.members')}</h3>
<div class="board-find"><input type="search" name="board-query" value="${d(filter.query)}" aria-label="${t('dispatch.search')}" placeholder="${t('dispatch.nickname_number')}" autocomplete="off"><button type="button" class="subtle" data-d="board-filters" aria-expanded="false" aria-controls="board-filters">${t('dispatch.filter')} <span data-board-filter-count></span></button></div>
<div class="board-filters" id="board-filters" hidden>${choose('response', t('dispatch.answer_for_day'), [['', t('common.all')], ['yes', t('common.going')], ['maybe', t('common.maybe')], ['no', t('common.not_going')], ['none', t('common.no_answer')]])}${choose('seated', t('dispatch.seat_in_session'), [['', t('common.all')], ['no', t('dispatch.not_seated')], ['yes', t('dispatch.seated')]])}
${choose('side', t('dispatch.side'), [['', t('common.all')], ['left', t('dispatch.left_left_right')], ['right', t('dispatch.right_right_left')], ['both', t('common.either')], ['unset', t('common.not_set')]])}${choose('sort', t('common.order'), [['serial', t('common.no')], ['weight', t('dispatch.heaviest_first')]])}
<label>${t('dispatch.min_weight')}<input name="board-min" inputmode="decimal" value="${d(filter.min)}" placeholder="kg"></label><label>${t('dispatch.max_weight')}<input name="board-max" inputmode="decimal" value="${d(filter.max)}" placeholder="kg"></label></div><div class="board-count">${tags.length ? `<select name="board-tag" aria-label="${t('members.tags')}">${[['', t('dispatch.all_tags')], ...tags.map(tag => [tag.id, tag.name])].map(([value, text]) => option(value, text, filter.tag === value)).join('')}</select>` : ''}<button type="button" class="subtle" data-d="board-show-all">${t('dispatch.show_everyone')}</button><p data-board-count></p></div>
<form class="admin-form board-guest" data-d-form="board-guest" hidden><div class="board-guest-head"><p data-guest-intro><strong>${t('dispatch.add_member')}</strong> <small>${t('dispatch.add_member_hint')}</small></p><button type="button" class="subtle" data-d="board-guest-cancel">${t('common.cancel')}</button></div><label>${t('members.nickname')}<input name="guestName" maxlength="100" required autocomplete="off"></label><div data-guest-similar></div>
<div class="form-pair" data-guest-paddler><label>${t('dispatch.weight_optional')}<input name="guestWeight" inputmode="decimal" pattern="[0-9]{1,3}([.][0-9]{1,3})?" placeholder="kg" autocomplete="off"></label>${preferenceSelect('', 'guestPreference', t('dispatch.side_optional'))}</div>
<div class="admin-actions"><span data-guest-actions></span><button type="button" class="subtle" data-d="board-guest-once" data-guest-once>${t('dispatch.only_this_time')}<small>${t('dispatch.no_attendance_or_fees')}</small></button></div></form><div class="board-list" data-board-list data-drop-out></div>
<div class="board-sheet-foot"><div data-board-status data-inline-status role="status"></div></div></div>
<div class="board-boats" data-board-boats></div></div><div class="board-bar" aria-live="polite"><div data-board-status data-inline-status role="status"></div><div data-board-bar></div></div></section>`;
}

function drawBoard() {
  const root = boardRoot();
  if (!root) return;
  const boats = root.querySelector('[data-board-boats]');
  const top = boats.childElementCount ? boats.getBoundingClientRect().top : null;
  const { sheet } = dispatch.board;
  boats.innerHTML = dispatch.board.boats.map(boardBoat).join('');
  drawBoardList();
  boardStash();
  root.querySelector('[data-board-conflicts]').innerHTML = boardConflicts();
  root.querySelector('[data-board-alerts]').innerHTML = boardAlerts();
  root.querySelector('[data-board-links]').innerHTML = boardLinks();
  root.querySelector('[data-board-bar]').innerHTML = boardBar();
  const seat = boardPickedSeat();
  drawBoardGuest(root, seat);
  root.querySelector('[data-board-target]').innerHTML = dispatch.board.guest?.edit ? `<span>${d(dispatch.board.boats.find(boat => boat.id === dispatch.board.guest.edit.boat).name)}</span>` + t('dispatch.editing_slot', { slot: `<strong>${boardSlotName(dispatch.board.guest.edit.slot)}</strong>` }) : seat?.person ? `<span>${t('dispatch.replacing_name', { name: d(seat.person.name) })}</span><strong>${boardSlotName(seat.slot)}</strong>` : seat ? `<span>${d(seat.boat.name)}</span>` + t('dispatch.seating_slot', { slot: `<strong>${boardSlotName(seat.slot)}</strong>` }) : t('dispatch.tap_member_then_seat');
  root.querySelector('[data-board-sheet-save]').innerHTML = boardDirty() ? boardSaveButton() : '';
  for (const button of root.querySelectorAll('[data-d="board-save"]')) button.disabled = !boardDirty();
  const { notice } = dispatch.board;
  const act = notice?.action === 'undo' ? boardUndoButton() : notice?.action ? `<button type="button" data-d="board-publish">${notice.action === 'again' ? t('dispatch.publish_again') : t('dispatch.publish_2')}</button>` : '';
  for (const status of root.querySelectorAll('[data-board-status]')) {
    inlineStatus(status, notice?.text ?? '', notice?.tone);
    status.toggleAttribute('data-action', Boolean(act));
    if (act) status.innerHTML = `<span>${d(notice.text)}</span>${act}`;
  }
  for (const button of root.querySelectorAll('.admin-actions [data-d="board-publish"]')) button.hidden = boardCancelled(); // 按了一定失敗；原因寫在上方提醒
  root.toggleAttribute('data-sheet', sheet);
  if (top !== null && boardCompact()) boardSteady(boats, top);
}

// 名單上找不到人：表單取代名單的位置，還沒儲存的座位不動。欄位只在打開時填一次，中途換座位也不會清掉打好的字。
// 主要是「新增並排入」（建立隊員資料，之後才算得到出席和費用）；「只排這一次」只存名字，memberId 為 null。
function drawBoardGuest(root, seat) {
  const { guest } = dispatch.board, slot = guest?.edit?.slot ?? seat?.slot, form = root.querySelector('.board-guest');
  root.querySelector('.board-members').toggleAttribute('data-guest', Boolean(guest));
  form.hidden = !guest;
  if (!guest) return;
  form.querySelector('[data-guest-paddler]').hidden = slot === 'C'; // 教練不用填體重和槳側
  for (const field of form.querySelectorAll('[data-guest-paddler] :is(input,select)')) field.disabled = slot === 'C';
  form.querySelector('[data-guest-intro]').hidden = Boolean(guest.edit);
  const similar = guest.edit ? [] : boardSimilar(dispatch.data.members, form.elements.guestName.value);
  form.querySelector('[data-guest-similar]').innerHTML = similar.length ? `<p role="status">${guest.warned === form.elements.guestName.value.trim() ? t('dispatch.similar_members_check') : t('dispatch.similar_members')}</p><div class="admin-actions">${similar.map(member => `<button type="button" class="subtle" data-d="board-guest-use" data-id="${d(member.id)}" ${member.active ? '' : 'disabled'}>${d(memberCaption(member))}</button>`).join('')}</div>` : '';
  const place = slot ? punct.pipe + boardSlotName(slot) : '';
  form.querySelector('[data-guest-actions]').innerHTML = guest.edit ? `<button>${t('dispatch.update_seat')}</button>`
    : `<button ${guest.busy ? 'disabled' : ''}>${guest.busy ? t('dispatch.adding_member') : similar.length && guest.warned === form.elements.guestName.value.trim() ? t('dispatch.none_of_them_add') : t('dispatch.add_member_and_seat') + place}</button>`;
  form.querySelector('[data-guest-once]').hidden = Boolean(guest.edit);
  form.querySelector('[data-guest-once]').disabled = Boolean(guest.busy);
}
function boardOpenGuest(edit = null) {
  const { board } = dispatch, form = boardRoot().querySelector('.board-guest');
  const person = edit && boardPerson(board.boats.find(boat => boat.id === edit.boat), edit.slot);
  board.guest = { edit, warned: null, busy: false };
  board.notice = null;
  form.elements.guestName.value = person?.name ?? board.filter.query;
  form.elements.guestWeight.value = person?.weight ?? '';
  form.elements.guestPreference.value = person?.preference ?? '';
  if (boardCompact()) board.sheet = true;
  drawBoard();
  form.scrollTop = 0;
  form.elements.guestName.focus({ preventScroll: true });
}
function boardGuestNotice(text) { dispatch.board.notice = { text, tone: 'warning' }; drawBoard(); }
// 有選座位就排進去；沒有就先選好這個人，等人點座位。
function boardGuestPlace(source) {
  const { board } = dispatch, seat = boardPickedSeat();
  if (seat) return boardPlace(source, { boat: seat.boat.id, slot: seat.slot });
  Object.assign(board, { picked: source, guest: null, sheet: false, notice: null });
  board.filter.query = boardRoot().querySelector('[name="board-query"]').value = '';
  drawBoard();
  boardRoot().querySelector('[data-board-boats] [data-slot]')?.focus({ preventScroll: true });
}
async function boardCreateMember({ name, weight, preference }) {
  const { board } = dispatch, form = boardRoot().querySelector('.board-guest');
  if (boardSimilar(dispatch.data.members, name).length && board.guest.warned !== name) {
    board.guest.warned = name;
    board.notice = null;
    drawBoard();
    form.querySelector('[data-guest-actions] button')?.scrollIntoView({ block: 'nearest' });
    return;
  }
  board.guest.busy = true;
  board.notice = null;
  drawBoard();
  let id;
  // 只送新增隊員收的欄位：沒有隊員管理權限的幹部，多帶一個就會被伺服器擋下。
  try { ({ id } = await dispatchApi('member', { nickname: name, weight, preference })); }
  catch (error) {
    if (dispatch.board !== board || !board.guest) return;
    board.guest.busy = false;
    boardGuestNotice((error.status ? error.message : t('dispatch.cant_connect_right_now_try_again')) + ' ' + t('dispatch.member_not_added_retry'));
    if (error.status === 401) await showDispatchError(error);
    return;
  }
  // 隊員已經建好。只更新名單，座位上的人（含體重）照畫面現在的內容，不重新載入排船板。
  let member = { member_id: id, serial_no: null, name: '', nickname: name, weight, preference, active: true, response: null, note: '', tags: [] };
  try {
    const fresh = await dispatchApi('candidates?date=' + boardPractice().date);
    member = fresh.members.find(item => item.member_id === id) ?? member;
    Object.assign(board, { members: fresh.members, tags: fresh.tags });
  } catch { /* 名單晚點再更新，先用剛填的內容 */ }
  if (!board.members.some(item => item.member_id === id)) board.members = [...board.members, member];
  dispatch.data.members.push({ id, serial_no: member.serial_no, name: '', nickname: name, weight, preference, active: true });
  if (dispatch.board !== board) return;
  if (board.guest) board.guest = null;
  boardGuestPlace({ member: id });
  // 換人、坐滿或排不進去的說明接在後面，不要蓋掉。
  board.notice = { tone: 'success', ...board.notice, text: [t('dispatch.member_added_seat_unsaved', { name }), board.notice?.text].filter(Boolean).join(' ') };
  drawBoard();
}
// 回傳 true 表示已處理。
function boardGuestSubmit(event, once = false) {
  const form = event.target.closest?.('.board-guest');
  if (!form) return false;
  event.preventDefault();
  const { board } = dispatch, { elements } = form, { edit, busy } = board.guest;
  if (busy || !form.reportValidity()) return true;
  const name = elements.guestName.value.trim(), coach = elements.guestWeight.disabled, weight = coach ? '' : elements.guestWeight.value.trim();
  if (!name) return true;
  const typed = { name, memberId: null, weight: weight ? Number(weight) : null, preference: coach ? '' : elements.guestPreference.value };
  if (edit) {
    const boats = board.boats.map(boat => boat.id === edit.boat ? boardSet(boat, edit.slot, { ...boardPerson(boat, edit.slot), ...typed }) : boat);
    const error = boardConflict(boats, boardOthers().filter(boat => boardOverlap(boat.practice, boardPractice())));
    if (error) { boardGuestNotice(error); return true; }
    Object.assign(board, { guest: null, sheet: false });
    boardApply(boats);
    drawBoard();
    boardFocus(edit);
  } else if (once) boardGuestPlace({ guest: { ...typed, other: false, notes: '' } });
  else void boardCreateMember(typed);
  return true;
}

// 上方的提醒增減、名單收起時頁面變短，都不能讓眼前的座位跑掉。
function boardSteady(boats, top) {
  boats.style.paddingBottom = '';
  const wanted = scrollY + boats.getBoundingClientRect().top - top;
  const short = Math.ceil(wanted - (document.documentElement.scrollHeight - innerHeight));
  if (short > 0) boats.style.paddingBottom = parseFloat(getComputedStyle(boats).paddingBottom) + short + 'px';
  if (Math.abs(wanted - scrollY) > .5) scrollTo({ top: wanted, behavior: 'instant' });
}
// 正在排的座位要留在船名配重和名單之間；看得到就不捲，看不到才捲一點，並多露出下一排。
function boardReveal() {
  const { picked } = dispatch.board;
  const seat = boardRoot().querySelector(`[data-boat="${picked.boat}"][data-slot="${picked.slot}"]`);
  const panel = boardRoot().querySelector('.board-members');
  const top = seat.closest('.board-boat').querySelector('.board-boat-head').offsetHeight + 8;
  const bottom = innerHeight - (panel.offsetWidth < innerWidth ? 0 : panel.offsetHeight); // 手機橫放時面板在右邊，不擋下方
  const box = seat.getBoundingClientRect();
  const under = box.bottom + box.height + 12 - bottom;
  const by = box.top < top ? box.top - top : under > 0 ? Math.min(under, box.top - top) : 0;
  if (by) scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
const boardFocusMember = index => { const list = boardRoot().querySelectorAll('[data-board-list] [data-member]'); (list[Math.min(index, list.length - 1)] ?? boardRoot().querySelector('[name="board-query"]')).focus({ preventScroll: true }); };
function boardOpenList() {
  const { board } = dispatch;
  board.sheet = true;
  drawBoard();
  if (board.picked?.slot) boardReveal();
  if (boardRoot().querySelector('[data-board-list] [data-member]')) boardFocusMember(0);
}
function boardCloseList() {
  const { board } = dispatch;
  const seat = boardTargetSeat();
  Object.assign(board, { sheet: false, notice: board.notice?.action ? board.notice : null, guest: null, picked: seat ? null : board.picked }); // 附「復原」「公布」的留著，收起名單才不會跟著不見
  drawBoard();
  if (seat) boardFocus({ boat: seat.boat.id, slot: seat.slot });
  else boardRoot().querySelector('[data-d="board-list"]')?.focus({ preventScroll: true });
}

const boardFocus = ({ boat, slot, member }) => boardRoot()?.querySelector(member ? `[data-member="${CSS.escape(member)}"]` : `[data-boat="${boat}"][data-slot="${slot}"]`)?.focus({ preventScroll: true });

// 套用新的船次內容，並記下有變動的船。
function boardApply(boats, notice = null) {
  const { board } = dispatch;
  const changed = boats.filter((boat, index) => boat !== board.boats[index]);
  if (changed.length) board.undo = boardRemember(board);
  for (const boat of changed) board.dirty.add(boat.id);
  Object.assign(board, { boats, notice, picked: null });
}

// 換人、對調、移出都寫出誰去了哪裡，並附「復原」。沒有隊員資料的人換下來就不在了，要講清楚。
function boardMoved(boats, person, { replaced, swapped, target }) {
  const gone = replaced ?? (target ? null : person);
  if (swapped) return t('dispatch.swapped_names', { a: person.name, b: swapped.name });
  if (!gone) return null;
  const aboard = gone.memberId && boats.some(boat => boat.coachId === gone.memberId || boardAboard(boat).some(item => item.memberId === gone.memberId));
  if (!replaced) return aboard ? t('dispatch.removed_name', { name: gone.name }) : gone.memberId ? t('dispatch.removed_back_on_list', { name: gone.name }) : t('dispatch.removed_not_on_list', { name: gone.name });
  const names = { name: person.name, old: gone.name };
  return aboard ? t('dispatch.replaced_name', names) : gone.memberId ? t('dispatch.replaced_back_on_list', names) : t('dispatch.replaced_not_on_list', names);
}

function boardPlace(source, target) {
  const { board } = dispatch;
  const before = place => place?.slot ? boardPerson(board.boats.find(boat => boat.id === place.boat), place.slot) : null;
  const from = source.member && target?.slot !== 'C' ? boardFind(board.boats, source.member) ?? source : source;
  const person = before(from) ?? source.guest ?? (source.member ? boardMemberPerson(boardMember(source.member)) : null), occupant = before(target);
  const practice = boardPractice();
  const result = boardMove({ boats: board.boats, members: board.members, others: boardOthers().filter(boat => boardOverlap(boat.practice, practice)) }, source, target);
  const onward = board.sheet && boardCompact() && (source.member || source.guest) && target; // 名單開著：排完接著下一個空位，排不進去就留在原位換人
  if (result.error) Object.assign(board, { notice: { text: result.error, tone: 'warning' }, picked: onward || source.guest ? target : null });
  else {
    const text = result.boats === board.boats ? null : boardMoved(result.boats, person, { replaced: result.replaced, swapped: from.slot ? occupant : null, target });
    boardApply(result.boats, text ? { text, tone: 'success', action: 'undo' } : null);
    if (board.guest || source.guest) board.filter.query = boardRoot().querySelector('[name="board-query"]').value = '';
    board.guest = null;
  }
  if (!onward) { drawBoard(); if (target) boardFocus(target); return; }
  const index = [...boardRoot().querySelectorAll('[data-board-list] [data-member]')].findIndex(item => item.dataset.member === source.member);
  if (result.error && source.guest) { drawBoard(); return; } // 名字重複等原因：留在表單讓他改
  if (!result.error) {
    const boat = board.boats.find(item => item.id === target.boat);
    const slot = boardNextSeat(boat, target.slot);
    if (slot) board.picked = { boat: boat.id, slot };
    else Object.assign(board, { sheet: false, notice: { tone: 'success', ...board.notice, text: [board.notice?.text, t('dispatch.boat_is_full', { name: boat.name })].filter(Boolean).join(' ') } });
    board.filter.query = boardRoot().querySelector('[name="board-query"]').value = ''; // 搜到的人已排入，不清掉會變成空名單
  }
  drawBoard();
  if (!board.sheet) return boardFocus(target);
  boardReveal();
  boardFocusMember(Math.max(index, 0));
}

// 名單開著時復原：回到剛才那個座位繼續排（空的話），不然留在原本要排的空位。
function boardUndo() {
  const { board } = dispatch, last = board.undo.at(-1);
  if (!last) return;
  const seat = board.boats.flatMap((boat, index) => boardDifferences(boat, last.boats[index]).map(slot => ({ boat: boat.id, slot })))[0];
  Object.assign(board, boardUndone(board.undo), { guest: null, notice: { text: t('dispatch.undone'), tone: 'neutral' } });
  const free = place => place?.slot && !boardPerson(board.boats.find(boat => boat.id === place.boat), place.slot);
  board.picked = board.sheet ? [seat, board.picked].find(free) ?? null : null;
  drawBoard();
  if (board.sheet && board.picked) boardReveal();
  if (seat) boardFocus(seat);
}

const boardTarget = element => element.dataset.member ? { member: element.dataset.member } : { boat: element.dataset.boat, slot: element.dataset.slot };
// 點選：先選人再選座位，或先選座位再選人，有人的座位就換人；再點一次同一個即取消。
function boardPick(element) {
  const { board } = dispatch;
  const item = boardTarget(element);
  const { picked } = board;
  const sheet = board.sheet && boardCompact();
  const occupied = place => Boolean(place.slot && boardPerson(board.boats.find(boat => boat.id === place.boat), place.slot));
  if (picked && picked.member === item.member && picked.boat === item.boat && picked.slot === item.slot) board.picked = null;
  else if (picked && item.slot && (picked.member || picked.guest || occupied(picked))) return boardPlace(picked, item);
  else if (picked?.slot && (item.member || !occupied(picked) && occupied(item) && !sheet)) return boardPlace(item, picked);
  else board.picked = item;
  board.notice = null;
  // 窄螢幕：選了空位就打開名單；選了人（名單或座位上的）就收起，露出座位。
  if (boardCompact() && boardTargetSeat()) {
    if (!sheet) return boardOpenList();
    drawBoard();
    boardReveal();
    return boardFocus(item);
  }
  board.sheet = false;
  drawBoard();
  if (sheet && item.member) boardRoot().querySelector('[data-board-boats] [data-slot]')?.focus({ preventScroll: true });
  else boardFocus(item);
}

const boardSeatInput = ({ side, row, name, memberId, weight, preference, other, notes }) => ({ side, row, name, memberId: memberId ?? '', weight, preference, other: Boolean(other), notes: notes ?? '' });
// 存檔只寫草稿，所以存完一定要講隊員現在看到什麼，並直接接到公布（不自動公布）。
function boardSaved(boats) {
  if (boardCancelled()) return { text: t('dispatch.saved_practice_cancelled'), tone: 'warning' };
  const old = boats.filter(boat => boat.snapshotId && boat.visible), hidden = boats.filter(boat => !old.includes(boat));
  const names = list => list.map(boat => boat.name).join(punct.list);
  return { tone: 'success', action: hidden.length ? 'publish' : 'again', text: !old.length ? t('dispatch.saved_not_visible_yet') : !hidden.length ? t('dispatch.saved_old_version_visible')
    : t('dispatch.saved_some_not_visible', { hidden: names(hidden), old: names(old) }) };
}
async function saveBoard() {
  const { board } = dispatch;
  const items = board.boats.filter(boat => board.dirty.has(boat.id)).map(({ id, version, coach, coachId, helm, helmId, helmWeight, helmPreference, seats }) =>
    ({ id, version, coach, coachId, helm, helmId, helmWeight, helmPreference, seats: seats.map(boardSeatInput) }));
  if (!items.length) return;
  if (board.conflicts.length) { board.notice = { text: t('dispatch.choose_version_first'), tone: 'warning' }; drawBoard(); boardRoot().querySelector('.board-conflict').scrollIntoView({ block: 'center' }); return; }
  await dispatchApi('boats', { items });
  boardForget(board.practiceId);
  const { sheet, picked } = board, y = scrollY;
  await openBoard(board.practiceId);
  Object.assign(dispatch.board, { sheet, picked: sheet ? picked : null }); // 名單開著時存檔，存完可以接著排
  scrollTo({ top: y, behavior: 'instant' });
  dispatch.board.notice = boardSaved(dispatch.board.boats.filter(boat => items.some(item => item.id === boat.id)));
  drawBoard();
}

// 回傳 true 表示已處理。
async function boardAction(action, button) {
  const { board } = dispatch;
  if (action === 'open-board') { if (boardLeave()) { dispatch.board = null; await openBoard(button.dataset.id); boardRoot()?.scrollIntoView({ block: 'start' }); } }
  else if (!action.startsWith('board-') || !board) return false;
  else if (action === 'board-close') { if (boardLeave()) { dispatch.board = null; appDisplay(); } }
  else if (action === 'board-reload') { if (boardLeave()) await openBoard(board.practiceId); }
  else if (action === 'board-list') { if (boardTargetSeat()) board.picked = null; board.notice = null; boardOpenList(); }
  else if (action === 'board-list-close') boardCloseList();
  else if (action === 'board-filters') { const panel = boardRoot().querySelector('#board-filters'); panel.hidden = !panel.hidden; button.setAttribute('aria-expanded', String(!panel.hidden)); }
  else if (action === 'board-show-all') {
    Object.assign(board.filter, { tag: '', response: '', seated: '', side: '', min: '', max: '' });
    for (const name of ['tag', 'response', 'seated', 'side', 'min', 'max']) { const field = boardRoot().querySelector(`[name="board-${name}"]`); if (field) field.value = ''; }
    drawBoard();
    boardRoot().querySelector('[data-board-list]').scrollTop = 0; // 從最下面那一行按的，回到開頭看
    boardFocusMember(0);
  }
  else if (action === 'board-use-mine' || action === 'board-use-latest') {
    const { latest } = board.conflicts.find(item => item.id === button.dataset.id), mine = action === 'board-use-mine';
    board.conflicts = board.conflicts.filter(item => item.id !== latest.id);
    board.boats = board.boats.map(boat => boat.id !== latest.id ? boat : mine ? { ...boat, version: latest.version } : latest);
    if (!mine) board.dirty.delete(latest.id);
    board.undo = []; // 再往前是另一個版本，不能復原回去
    Object.assign(board, { picked: null, notice: { text: mine ? t('dispatch.kept_mine', { name: latest.name }) : t('dispatch.kept_theirs', { name: latest.name }), tone: 'neutral' } });
    drawBoard();
  }
  else if (action === 'board-unpick') { board.picked = null; drawBoard(); }
  else if (action === 'board-remove') boardPlace(board.picked, null);
  else if (action === 'board-undo') boardUndo();
  else if (action === 'board-guest') boardOpenGuest();
  else if (action === 'board-guest-once') boardGuestSubmit({ target: button, preventDefault() {} }, true);
  else if (action === 'board-guest-use') boardGuestPlace({ member: button.dataset.id });
  else if (action === 'board-guest-edit') boardOpenGuest(board.picked);
  else if (action === 'board-guest-cancel') { const { edit } = board.guest; Object.assign(board, { guest: null, notice: null, sheet: board.sheet && !edit }); drawBoard(); if (edit) boardFocus(edit); else boardRoot().querySelector('[data-d="board-guest"]')?.focus({ preventScroll: true }); }
  else if (action === 'board-other') {
    // 他船註記跟著座位上的人走（boardMove() 連同整筆資料搬動）；標完仍選著他，看得到結果也能改回來。
    const { picked } = board;
    boardApply(board.boats.map(boat => boat.id === picked.boat ? boardSet(boat, picked.slot, { ...boardPerson(boat, picked.slot), other: !boardPerson(boat, picked.slot).other }) : boat));
    board.picked = picked;
    drawBoard();
    boardRoot().querySelector('[data-d="board-other"]')?.focus({ preventScroll: true });
  }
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
  if (event.target.name === 'guestName' && event.type === 'input' && dispatch.board?.guest) { drawBoardGuest(boardRoot(), boardPickedSeat()); return true; } // 邊打邊列出很像的人
  const name = event.target.name?.match(/^board-(\w+)$/)?.[1];
  if (!name || !dispatch.board) return false;
  const value = event.target.value.trim();
  if (dispatch.board.filter[name] === value) return true; // 離開搜尋框也會觸發 change；這時重畫名單，正要點的人會被換掉，變成點了沒反應
  dispatch.board.filter[name] = value;
  if (name === 'tag') drawBoard(); // 座位上也要標出誰不在這個標籤
  else drawBoardList();
  return true;
}
// 名單開著時：點旁邊或按 Esc 收起。點座位、按鈕另有動作，不算旁邊；重畫後原本的元素已不在頁面上，所以看 composedPath()。
document.addEventListener('click', event => {
  if (boardRoot() && dispatch.board?.sheet && boardCompact() && !event.composedPath().some(node => node.matches?.('.board-members,[data-slot],button,a'))) boardCloseList();
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && boardRoot() && dispatch.board?.sheet && boardCompact()) boardCloseList(); });
// 手機鍵盤會蓋住貼在底部的名單，打開時把名單往上推。
for (const type of ['resize', 'scroll']) window.visualViewport?.addEventListener(type, () => {
  const { height, offsetTop, scale } = window.visualViewport;
  boardRoot()?.style.setProperty('--board-lift', (scale > 1.01 ? 0 : Math.max(0, Math.round(innerHeight - height - offsetTop))) + 'px');
});
// 由站內連結離開時草稿會留著，不跳提醒；關掉分頁、重新整理或存不下來時照舊提醒。
window.addEventListener('beforeunload', event => { if (boardDirty() && !(window.rpPlaces?.leaving && boardStash())) event.preventDefault(); });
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
