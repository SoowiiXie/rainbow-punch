// 排船板畫面：左邊名單、右邊同場次的各艘船。滑鼠可拖曳；手機與鍵盤先點人再點座位（或先點空位再點人）。
// 調整只存在畫面上，按「儲存排船」才一次寫入有改動的船；狀態放在 dispatch.board。
const boardResponses = { yes: '參加', maybe: '未定', no: '不參加', none: '未填寫' };
const boardRoot = () => document.querySelector('[data-board]');
const boardPractice = () => dispatch.data.practices.find(practice => practice.id === dispatch.board.practiceId);
const boardMember = id => dispatch.board.members.find(member => member.member_id === id);
const boardDirty = () => Boolean(dispatch.board?.dirty.size);
const boardLeave = () => !boardDirty() || confirm('排船調整尚未儲存，要放棄嗎？');
const boardChip = response => `<span class="training-chip" data-response="${response}">${boardResponses[response]}</span>`;
const boardOverlap = (a, b) => a.date === b.date && a.starts < b.ends && a.ends > b.starts;

async function openBoard(practiceId) {
  await refreshDispatchData();
  const practice = dispatch.data.practices.find(item => item.id === practiceId);
  if (!practice) throw new Error('找不到練習場次，請重新整理。');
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
    add(boat.coachId, false, time.starts + '–' + time.ends + ' ' + boat.name + ' 教練');
  }
  return map;
}

function boardCell(boat, slot) {
  const person = boardPerson(boat, slot);
  const { picked } = dispatch.board;
  const chosen = picked?.boat === boat.id && picked.slot === slot;
  const base = `role="button" tabindex="0" data-boat="${boat.id}" data-slot="${slot}" aria-pressed="${chosen}"`;
  if (!person) return `<div class="board-seat" data-empty ${base} aria-label="${d(boat.name)} ${boardSlotName(slot)}，空位">${['H', 'C'].includes(slot) ? '未安排' : '空位'}</div>`;
  const member = person.memberId && boardMember(person.memberId);
  const response = member ? member.response ?? 'none' : null;
  const warn = [boardMismatch(slot, person.preference) && '槳側不符', !person.memberId && '未對應', person.other && '他船'].filter(Boolean);
  const weight = slot === 'C' ? '' : (person.weight == null || person.weight === '' ? '體重未填' : Number(person.weight) + ' kg') + ' · ' + (paddleLabels[person.preference] || '未設定');
  return `<div class="board-seat" draggable="true" ${base}><strong>${d(person.name)}</strong>${weight ? `<small>${weight}</small>` : ''}
${response && response !== 'yes' ? boardChip(response) : ''}${warn.map(text => `<small class="board-flag">${text}</small>`).join('')}</div>`;
}

function boardBoat(boat) {
  const { left, right, difference, total, missing, helmMissing } = weightSummary(boat.seats, boat.helmWeight);
  return `<article class="board-boat"><h3>${d(boat.name)}${dispatch.board.dirty.has(boat.id) ? ' <span class="admin-tag" data-tone="warning">未儲存</span>' : ''}</h3>
<p class="board-weights">左 <strong>${left}</strong>　右 <strong>${right}</strong>　差 <strong>${difference > 0 ? '+' : ''}${difference}</strong>　${missing || helmMissing ? '已知小計' : '總重'} <strong>${total}</strong> kg${missing ? `<br><small>${missing} 人體重未填，未列入</small>` : ''}</p>
<div class="board-staff"><span>教練</span>${boardCell(boat, 'C')}<span>舵手</span>${boardCell(boat, 'H')}</div>
<div class="board-grid"><span>左槳</span><span>排</span><span>右槳</span>${Array.from({ length: boat.rows }, (_, i) => boardCell(boat, 'L' + (i + 1)) + `<span>${i + 1}</span>` + boardCell(boat, 'R' + (i + 1))).join('')}</div></article>`;
}

function boardList() {
  const { members, filter, picked } = dispatch.board;
  const assignments = boardAssignments();
  const list = boardFilter(members, assignments, filter);
  return `<p class="board-count">${list.length} 人</p><ul>${list.map(member => {
    const assigned = assignments.get(member.member_id);
    return `<li><div class="board-member" role="button" tabindex="0" draggable="${member.active}" data-member="${d(member.member_id)}" aria-pressed="${picked?.member === member.member_id}"${assigned?.here ? ' data-seated' : ''}>
<strong>#${String(member.serial_no ?? '').padStart(3, '0')} ${d(member.nickname || member.name)}</strong> ${boardChip(member.response ?? 'none')}${member.active ? '' : ' <span class="admin-tag">已停用</span>'}
<small>${member.weight == null ? '體重未填' : member.weight + ' kg'} · ${paddleLabels[member.preference] || '未設定'}${member.note ? ' · 備註：' + d(member.note) : ''}</small>${assigned ? `<small class="board-assigned">${assigned.texts.map(d).join('<br>')}</small>` : ''}</div></li>`;
  }).join('') || '<li>沒有符合條件的隊員。</li>'}</ul>`;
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
  return `<details class="board-links" open><summary>${list.length} 人尚未對應隊員主檔</summary><p>沒有對應的人看不到自己的船次。姓名相同不一定是同一人，請核對後確認；外聘教練與臨時參與者可以不對應。</p>
<ul>${list.map(({ boat, slot, person, options }) => `<li>${d(boat.name)} ${boardSlotName(slot)}「${d(person.name)}」${options.length ? options.map(item => `<button type="button" class="subtle" data-d="board-link" data-boat="${boat.id}" data-slot="${slot}" data-id="${d(item.id)}">是 ${d(item.label)}</button>`).join('') : '<small>沒有同名的隊員</small>'}</li>`).join('')}</ul>
${ready.length > 1 ? `<button type="button" class="subtle" data-d="board-link-all">以上 ${ready.length} 筆唯一相符的建議都正確，全部確認</button>` : ''}</details>`;
}

function boardAlerts() {
  const { boats, day } = dispatch.board;
  const names = response => boats.flatMap(boat => boardAboard(boat)).filter(person => person.memberId && boardMember(person.memberId)?.response === response).map(person => d(person.name ?? person.label));
  const list = [day?.status === 'cancelled' && '當日練習已取消，船次不能公布，已公布的船會對隊員顯示已取消。', !day && '訓練管理沒有這一天的練習日，因此沒有練習意願可參考。',
    names('no').length && '已排入但意願為不參加：' + names('no').join('、'), names('maybe').length && '已排入但意願未定：' + names('maybe').join('、')].filter(Boolean);
  return list.length ? '<ul class="dispatch-warning">' + list.map(text => '<li>' + text + '</li>').join('') + '</ul>' : '';
}

function boardBar() {
  const { picked, boats } = dispatch.board;
  if (!picked) return '<p>拖曳隊員到座位；手機可先點隊員，再點座位。</p>';
  const person = picked.member ? boardMemberPerson(boardMember(picked.member)) : boardPerson(boats.find(boat => boat.id === picked.boat), picked.slot);
  return `<p>${person ? '已選「' + d(person.name) + '」，請點要放的座位' + (picked.slot ? '；點有人的座位會互換。' : '。') : '已選空位 ' + boardSlotName(picked.slot) + '，請點要排入的隊員。'}</p>
<div class="admin-actions">${person && picked.slot ? '<button type="button" class="subtle" data-d="board-remove">移出船次</button>' : ''}<button type="button" class="subtle" data-d="board-unpick">取消選取</button></div>`;
}

function boardMarkup() {
  const practice = boardPractice();
  const { filter, boats } = dispatch.board;
  const choose = (name, label, options) => `<label>${label}<select name="board-${name}">${options.map(([value, text]) => option(value, text, filter[name] === value)).join('')}</select></label>`;
  return `<section class="admin-card board" data-board><div class="section-head"><h2>排船：${d(practiceCaption(practice))}</h2></div>
<div data-board-status data-inline-status role="status"></div><div data-board-alerts></div><div data-board-links></div>
<div class="admin-actions"><button type="button" data-d="board-save">儲存排船</button><button type="button" class="subtle" data-d="board-publish">公布…</button><button type="button" class="subtle" data-d="board-refresh">帶入最新體重與槳側</button>
<button type="button" class="subtle" data-d="board-reload">重新載入</button><button type="button" class="subtle" data-d="board-close">關閉</button></div>
${boats.length ? '' : '<p>這個場次還沒有船次，請先關閉，再用「手動建立船次」或匯入建立。</p>'}
<div class="board-layout"><div class="board-members"><h3>隊員名單</h3><div class="board-filters"><label class="board-search">搜尋<input type="search" name="board-query" value="${d(filter.query)}" placeholder="暱稱或編號" autocomplete="off"></label>
${choose('response', '當日意願', [['', '全部'], ['yes', '參加'], ['maybe', '尚未確定'], ['no', '不參加'], ['none', '未填寫']])}${choose('seated', '本場次座位', [['', '全部'], ['no', '尚未排入'], ['yes', '已排入']])}
${choose('side', '槳側', [['', '全部'], ['left', '左槳／左>右'], ['right', '右槳／左<右'], ['both', '均可'], ['unset', '未設定']])}${choose('sort', '排序', [['serial', '編號'], ['weight', '體重重到輕']])}
<label>體重下限<input name="board-min" inputmode="decimal" value="${d(filter.min)}" placeholder="kg"></label><label>體重上限<input name="board-max" inputmode="decimal" value="${d(filter.max)}" placeholder="kg"></label></div><div class="board-list" data-board-list data-drop-out></div></div>
<div class="board-boats" data-board-boats></div></div><div class="board-bar" data-board-bar aria-live="polite"></div></section>`;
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
  dispatch.board.notice = { text: '已儲存 ' + results.length + ' 艘船的草稿。' + (published ? '隊員看到的仍是先前公布的內容，確認後請再公布。' : '尚未通知隊員。'), tone: 'success' };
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
    boardApply(boats, { text: boats.some((boat, index) => boat !== board.boats[index]) ? '已帶入主檔最新的體重與槳側，請儲存。' : '體重與槳側已是最新，意願也已更新。', tone: 'neutral' });
    drawBoard();
  } else if (action === 'board-link' || action === 'board-link-all') {
    const wanted = action === 'board-link' ? [{ boat: button.dataset.boat, slot: button.dataset.slot, id: button.dataset.id }]
      : boardUnlinked().filter(item => item.options.length === 1).map(item => ({ boat: item.boat.id, slot: item.slot, id: item.options[0].id }));
    const boats = board.boats.map(boat => wanted.filter(item => item.boat === boat.id).reduce((next, { slot, id }) => boardSet(next, slot, { ...boardPerson(next, slot), memberId: id }), boat));
    const error = boardConflict(boats, boardOthers().filter(boat => boardOverlap(boat.practice, boardPractice())));
    if (error) board.notice = { text: error, tone: 'warning' };
    else boardApply(boats, { text: '已對應 ' + wanted.length + ' 人，請儲存。', tone: 'neutral' });
    drawBoard();
  } else if (action === 'board-save') {
    try { await saveBoard(); }
    catch (error) {
      if (error.status === 401) throw error;
      board.notice = { text: (error.status ? error.message : '無法連線，調整尚未儲存，請稍後再試。') + (error.status === 409 ? '按「重新載入」可取得最新內容。' : ''), tone: 'error' };
      drawBoard();
    }
  } else if (action === 'board-publish') {
    if (boardDirty()) { board.notice = { text: '請先儲存排船，再公布。', tone: 'warning' }; drawBoard(); }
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
