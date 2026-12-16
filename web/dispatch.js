const dispatch = { tab: 'boats', data: null, previews: [], year: '', editor: null, selection: new Set() };
const dispatchApi = (action, body) => api('/admin/dispatch/' + action, body === undefined ? 'GET' : 'POST', body);
const d = dispatchText;
const venues = ['三腳渡', '百齡碼頭', '大佳'];
const checkbox = (name, label, checked) => `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${label}</label>`;

function input(name, label, value, type = 'text', attrs = '') {
  return `<label>${label}<input type="${type}" name="${name}" value="${d(value)}" ${attrs}></label>`;
}

function option(value, label, selected) {
  return `<option value="${d(value)}" ${selected ? 'selected' : ''}>${d(label)}</option>`;
}

function preferenceSelect(pref) {
  return `<label>槳側偏好<select name="preference">${Object.entries(paddleLabels).map(([value, label]) => option(value, label, value === pref)).join('')}</select></label>`;
}

function practiceCaption(p) {
  return p.date + ' ' + p.starts + '–' + p.ends + ' ' + p.venue;
}

function draftFields(practice = {}) {
  return `<div class="form-grid">${input('date', '練習日期', practice.date, 'date', 'required')}
    ${input('venue', '練習地點', practice.venue, 'text', 'required list="dispatch-venues" maxlength="100"')}
    ${input('starts', '開始時間', practice.starts, 'time', 'required')}
    ${input('ends', '結束時間', practice.ends, 'time', 'required')}</div>`;
}

function notesField(notes, label = '備註', length = 1200) {
  return `<label>${label}<textarea name="notes" rows="2" maxlength="${length}">${d(notes)}</textarea></label>`;
}

function draftMetadata(boat) {
  return `<div class="form-grid">
  ${input('name', '船次名稱', boat.name, 'text', 'required maxlength="100"')}
  ${input('rows', '座位排數', boat.rows ?? 10, 'number', 'min="1" max="30" required')}
  ${input('kind', '船型', boat.kind, 'text', 'maxlength="100"')}
  ${input('training', '訓練名稱', boat.training, 'text', 'maxlength="100"')}
  ${input('coach', '教練', boat.coach, 'text', 'maxlength="100"')}
  ${input('warmup', '熱身', boat.warmup, 'text', 'maxlength="100"')}
  ${input('helm', '舵手', boat.helm, 'text', 'maxlength="100"')}
  </div>${notesField(boat.notes, '船次備註')}`;
}

function seatFields(seat = {}, i) {
  const members = dispatch.data.members;
  return `<fieldset class="seat-item" data-seat><legend>座位 ${i + 1}</legend>
  <div class="seat-main">
    <label>側別<select name="side">${option('L', '左', seat.side !== 'R')}${option('R', '右', seat.side === 'R')}</select></label>
    ${input('row', '排數', seat.row ?? i + 1, 'number', 'min="1" max="30" required')}
    ${input('seatName', '隊員名稱', seat.name, 'text', 'maxlength="100" placeholder="空位可留白"')}
  </div>
  <details ${seat.memberId || seat.weight || seat.preference || seat.other || seat.notes ? 'open' : ''}><summary>主檔、體重與其他資料</summary>
  <div class="form-grid">
  <label>依隊員主檔帶入<select name="memberId"><option value="">自由輸入</option>
  ${members.filter(m => m.active || m.id === seat.memberId).map(m => option(m.id, [m.nickname, m.name].filter(Boolean).join(' · ') + (m.active ? '' : '（停用）'), seat.memberId === m.id)).join('')}</select></label>
  ${input('weight', '體重（公斤）', seat.weight, 'text', 'inputmode="decimal" placeholder="未知可留白"')}
  ${preferenceSelect(seat.preference ?? '')}${checkbox('other', '他船', seat.other)}
  </div>
  ${input('seatNotes', '座位備註', seat.notes, 'text', 'maxlength="300"')}
  </details><button type="button" class="subtle" data-d="remove-seat">移除此座位</button></fieldset>`;
}

function seatsMarkup(seats) {
  return `<div data-seats class="seat-list">${seats.map(seatFields).join('')}</div>
    <div class="admin-actions"><button type="button" data-d="add-seat" class="subtle">新增座位</button>
    <button type="button" data-d="preview" class="subtle">更新座位圖與重量</button></div><div data-seat-preview></div>`;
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
  return { name: get('name'), rows: Number(get('rows')), kind: get('kind'), training: get('training'), coach: get('coach'),
    warmup: get('warmup'), helm: get('helm'), notes: get('notes'), seats: seatDataFrom(container) };
}

function weightsMarkup(weights) {
  return `<div class="weight-summary" aria-label="重量統計">
  ${[['左重', weights.left], ['右重', weights.right], ['左右差', weights.difference], ['總重', weights.total]].map(([name, amount]) => `<div><span>${name}</span><strong>${amount} kg</strong></div>`).join('')}
  </div>${weights.missing ? `<p class="dispatch-warning">有 ${weights.missing} 筆槳手體重未知，以上為已知重量小計。</p>` : ''}`;
}

function warningsHere(container, warnings) {
  container.innerHTML = warnings.length ? '<ul class="dispatch-warning">' + warnings.map(text => '<li>' + d(text) + '</li>').join('') + '</ul>' : '';
}

function drawing(container) {
  const boat = boatDataFrom(container);
  if (!Number.isInteger(boat.rows) || boat.rows < 1 || boat.rows > 30) throw new Error('座位排數須為 1–30。');
  const seen = new Set();
  const warnings = [];
  const seats = boat.seats.filter(seat => seat.name).map(seat => {
    const key = seat.side + seat.row;
    if (seen.has(key)) warnings.push('重複座位 ' + key + '，請修正。');
    seen.add(key);
    if (seat.row < 1 || seat.row > boat.rows || !Number.isInteger(seat.row)) warnings.push(key + ' 排數超出船次設定。');
    if (['L', 'L>R'].includes(seat.preference) && seat.side !== 'L' ||
      ['R', 'R>L'].includes(seat.preference) && seat.side !== 'R') warnings.push(key + '「' + seat.name + '」槳側偏好不同。');
    const weight = Number(seat.weight);
    if (seat.weight && (!/^\d+(?:\.\d{1,3})?$/.test(seat.weight) || weight > 500 || weight <= 0)) warnings.push(key + ' 的體重格式需修正。');
    return { ...seat, weight: weight > 0 && weight <= 500 ? weight : null };
  });
  const target = container.querySelector('[data-seat-preview]');
  target.innerHTML = '<div data-preview-warnings></div>' + weightsMarkup(weightSummary(seats)) + dragonMarkup({ ...boat, seats }, true);
  warningsHere(target.querySelector('[data-preview-warnings]'), [...new Set(warnings)]);
}

function toolbar() {
  const tabs = [['boats', '練習與船次'], ['import', '匯入排船'], ['members', '隊員主檔']];
  if (session.account.role === 'super') tabs.push(['settings', '公開與 Google Sheets']);
  return `<div class="admin-toolbar" aria-label="智慧交通局導覽">${tabs.map(([key, label]) =>
    `<button type="button" data-d="tab" data-id="${key}" ${dispatch.tab === key ? 'aria-current="page"' : 'class="subtle"'}>${label}</button>`).join('')}
  <a class="button subtle" href="/dispatch">查看公開排船</a></div>`;
}

function practiceEditor(practice = {}) {
  return `<section class="admin-card"><h2>${practice.id ? '編輯練習場次' : '新增練習場次'}</h2>
  <form class="admin-form" data-d-form="practice" data-id="${d(practice.id)}" data-version="${d(practice.version)}">
    ${draftFields(practice)}${notesField(practice.notes, '場次備註')}
    <div class="admin-actions"><button>儲存場次</button><button type="button" class="subtle" data-d="close">取消</button></div>
  </form></section>`;
}

function boatEditor(boat = {}, copying = false) {
  const sourcePractice = dispatch.data.practices.find(p => p.id === boat.practiceId);
  const practice = copying && sourcePractice ? { venue: sourcePractice.venue, starts: sourcePractice.starts, ends: sourcePractice.ends } : {};
  const title = copying ? '複製船次' : boat.id ? '編輯船次草稿' : '手動建立船次';
  const preset = copying ? { ...boat, id: '', name: boat.name + ' 副本' } : boat;
  return `<section class="admin-card"><h2>${title}</h2>
  <form class="admin-form" data-d-form="boat" data-id="${d(preset.id)}" data-version="${d(boat.version)}">
  <label>練習場次<select name="practiceId" data-practice-choice>${option('', '填寫日期、地點與時段', copying || !boat.practiceId)}
  ${dispatch.data.practices.map(p => option(p.id, practiceCaption(p), !copying && p.id === boat.practiceId)).join('')}</select></label>
  <div data-practice-new ${!copying && boat.practiceId ? 'hidden' : ''}>${draftFields(practice)}</div>
  ${draftMetadata(preset)}${seatsMarkup(boat.seats ?? [])}
  <div class="admin-actions"><button>儲存草稿</button><button type="button" class="subtle" data-d="close">取消</button></div></form></section>`;
}

function boatsTab() {
  return `<section class="admin-card"><h2>練習與船次</h2><div class="admin-actions">
  <button type="button" data-d="new-practice">新增練習場次</button>
  <button type="button" data-d="new-boat">手動建立船次</button>
  <button type="button" class="subtle" data-d="tab" data-id="import">匯入排船</button></div></section>
  <div data-d-editor>${dispatch.editor ?? ''}</div>
  ${dispatch.data.practices.length ? `<section class="admin-card"><h2>已存場次</h2><div class="admin-actions">
  <button type="button" data-d="batch-publish">批次發布勾選船次</button>
  ${checkbox('batchVisible', '允許訪客查看這批發布', false)}</div>
  <ul class="admin-list">${dispatch.data.practices.map(p => {
    const boats = dispatch.data.boats.filter(boat => boat.practiceId === p.id);
    return `<li><strong>${d(practiceCaption(p))}</strong>${p.notes ? '<p>' + d(p.notes) + '</p>' : ''}
    <div class="admin-actions"><button type="button" data-d="edit-practice" data-id="${p.id}" class="subtle">編輯場次</button>
    ${boats.length ? '' : `<button type="button" class="subtle" data-d="delete-practice" data-id="${p.id}">刪除空場次</button>`}</div>
    ${boats.map(boat => `<article class="boat-list-item">
    <div class="section-head"><h3>${d(boat.name)}</h3><span>${boat.snapshotId ? (boat.visible ? '已公開' : '已發布 · 幹部限定') : '草稿'} · ${boat.rows} 排</span></div>
    <div class="admin-actions"><button type="button" class="subtle" data-d="edit-boat" data-id="${boat.id}">編輯</button>
    <button type="button" class="subtle" data-d="copy-boat" data-id="${boat.id}">複製</button>
    <button type="button" data-d="publish-dialog" data-id="${boat.id}">${boat.snapshotId ? '重新發布' : '發布'}</button>
    ${boat.snapshotId ? `<button type="button" class="subtle" data-d="unpublish" data-id="${boat.id}">取消發布</button>` :
      `<button type="button" class="subtle" data-d="delete-boat" data-id="${boat.id}">刪除草稿</button>`}
    <label class="check"><input type="checkbox" name="batchBoat" value="${boat.id}" ${dispatch.selection.has(boat.id) ? 'checked' : ''}>加入批次</label></div>
    <details><summary>座位圖與重量</summary>${weightsMarkup(boat.weights)}${dragonMarkup(boat, true)}</details></article>`).join('')}</li>`;
  }).join('')}</ul></section>` : '<p class="empty">還沒有練習場次。可手動新增，或先匯入排船。</p>'}`;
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
  const match = importMatch(boat);
  const warnings = [...boat.warnings];
  if (match) warnings.push('已有同場次同名船次，請勾選「更新同名既有船次」或略過。');
  const check = Object.entries(boat.sourceStats).map(([key, value]) => ({ left: '左重', right: '右重', difference: '左右差', total: '總重' })[key] + ' ' + value).join(' ／ ');
  return `<section class="admin-card" data-import-card data-index="${i}">
  <div class="section-head"><h2>${d(boat.name || '待補資料的船次')}</h2>${checkbox('selected', '儲存這艘船', !boat.saved && boat.selected !== false)}</div>
  <div data-import-message>${warnings.length ? '<ul class="dispatch-warning">' + warnings.map(warning => '<li>' + d(warning) + '</li>').join('') + '</ul>' : ''}</div>
  ${check ? '<p>原表統計 ' + d(check) + '</p>' : ''}
  <details class="import-boat" open><summary>確認與修正表頭、座位</summary><div class="admin-form">
  ${draftFields(boat.practice)}${draftMetadata(boat)}
  ${checkbox('update', '更新同名既有船次', boat.update === true)}
  ${seatsMarkup(boat.seats)}</div></details></section>`;
}

function importTab() {
  return `<section class="admin-card"><h2>匯入排船</h2>
  <p>從 Google Sheets 或 Excel 複製整個範圍後貼上，包含標題與左右排數。手機也可貼上純文字表格。</p>
  <div class="admin-form">${input('importYear', '匯入年份（原表僅有月日時使用）', dispatch.year, 'number', 'min="1900" max="2200" placeholder="例如 2026"')}
  <label>排船表格<textarea rows="5" id="dispatch-paste" placeholder="將試算表複製到這裡"></textarea></label>
  <div class="admin-actions"><button type="button" data-d="parse">辨識貼上內容</button>
  <button type="button" class="subtle" data-d="sheet-read">從 Google Sheets 讀取</button></div>
  ${dispatch.data.googleReady ? '' : '<p>Google Sheets 唯讀來源尚未設定。貼上功能可直接使用。</p>'}
  </div></section><div data-import-results>${dispatch.previews.map(previewCard).join('')}</div>
  <div data-import-submit ${dispatch.previews.length ? '' : 'hidden'}><button type="button" data-d="save-import">儲存勾選船次</button>
  <p>儲存後回「練習與船次」確認，再個別或批次發布。</p></div>`;
}

function memberEditor(member = {}) {
  return `<section class="admin-card"><h2>${member.id ? '編輯隊員' : '新增隊員'}</h2>
  <form class="admin-form" data-d-form="member" data-id="${d(member.id)}" data-version="${d(member.version)}">
  <div class="form-grid">${input('name', '姓名', member.name, 'text', 'maxlength="100"')}
  ${input('nickname', '暱稱', member.nickname, 'text', 'maxlength="100"')}
  ${input('weight', '常用體重（公斤）', member.weight, 'text', 'inputmode="decimal"')}
  ${preferenceSelect(member.preference ?? '')}</div>${notesField(member.notes)}
  ${checkbox('active', '啟用隊員', member.active !== 0)}
  <div class="admin-actions"><button>儲存隊員</button><button type="button" class="subtle" data-d="close">取消</button></div>
  </form></section>`;
}

function membersTab() {
  return `<section class="admin-card"><h2>隊員主檔</h2><button type="button" data-d="new-member">新增隊員</button></section>
  <div data-d-editor>${dispatch.editor ?? ''}</div>
  <section class="admin-card" data-member-list><h2>隊員清單</h2>
  ${dispatch.data.members.length ? `<ul class="admin-list">${dispatch.data.members.map(m => `<li><strong>${d([m.nickname, m.name].filter(Boolean).join(' · '))}</strong>
  <p>${m.active ? '啟用' : '停用'} · ${m.weight == null ? '體重未知' : m.weight + ' kg'} · ${d(paddleLabels[m.preference])}</p>
  <button class="subtle" type="button" data-d="edit-member" data-id="${m.id}">編輯</button></li>`).join('')}</ul>` : '<p>目前沒有隊員主檔。</p>'}</section>
  <section class="admin-card"><h2>批次貼上隊員</h2>
  <p>每列為姓名、暱稱、常用體重、槳側偏好、備註。欄位以 Tab 分隔。可省略表頭。</p>
  <form data-d-form="member-import" class="admin-form"><label>隊員資料<textarea name="list" required rows="6"></textarea></label>
  ${checkbox('update', '姓名或暱稱只有一筆相符時，允許更新該隊員', false)}<div><button>匯入隊員</button></div>
  <div data-member-import-result></div></form></section>`;
}

function settingsTab() {
  const state = dispatch.data;
  return `<section class="admin-card"><h2>公開名單與座位</h2><p>這項設定會立即套用到所有允許訪客查看的排船，包括歷史排船。</p>
  <form data-d-form="privacy" class="admin-form">${checkbox('namesPublic', '公開當次隊員名稱、實際座位與舵手', state.namesPublic)}<div><button>儲存公開設定</button></div></form></section>
  <section class="admin-card"><h2>Google Sheets 唯讀來源</h2>
  <p>試算表擁有者將檔案分享給服務帳戶檢視者。服務帳戶憑證由 Sites 伺服器秘密管理。</p>
  <form data-d-form="sheet" class="admin-form">${input('source', 'Google Sheets 網址或 ID', state.sheet?.id, 'text', 'required')}
  ${input('range', '工作表與 A1 範圍', state.sheet?.range, 'text', 'required placeholder="排船!A1:AM120"')}
  <div><button>儲存來源</button></div></form></section>
  <section class="admin-card"><h2>排船資料匯出</h2><a class="button subtle" href="/api/admin/dispatch/export" download="rainbow-punch-dispatch.json">下載管理用 JSON</a></section>`;
}

function appDisplay() {
  const root = document.querySelector('[data-dispatch-root]');
  root.innerHTML = `<datalist id="dispatch-venues">${venues.map(venue => option(venue, venue)).join('')}</datalist>
  ${toolbar()}<div>${({ boats: boatsTab, import: importTab, members: membersTab, settings: settingsTab })[dispatch.tab]()}</div>`;
  hydrateFields(root);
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

function updateImportPreviews(root, matrices, tryTsv) {
  const year = root.querySelector('[name="importYear"]').value;
  dispatch.year = year;
  if (year && !/^(19\d\d|20\d\d|21\d\d|2200)$/.test(year)) throw new Error('請輸入有效的四位數年份。');
  let previews = [];
  const errors = [];
  for (const { cells, title } of matrices) {
    try { previews.push(...parseDispatchMatrix(cells, { year, title })); }
    catch (error) { errors.push((title ? title + '：' : '') + error.message); }
  }
  if (!previews.length && tryTsv) previews = parseDispatchMatrix(tsvMatrix(tryTsv), { year });
  if (!previews.length) throw new Error(errors.join('；') || '剪貼簿沒有表格內容。');
  dispatch.previews = previews;
  root.querySelector('[data-import-results]').innerHTML = previews.map(previewCard).join('');
  root.querySelector('[data-import-submit]').hidden = false;
  message(errors.length ? previews.length + ' 艘船可確認。' + errors.join('；') : '已辨識 ' + previews.length + ' 艘船，請核對年份、座位及他船標記。');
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

function showDispatchError(error) {
  if (error instanceof ApiError) return handleError(error);
  message(error.message || '暫時無法完成操作。', true);
}

function savedMessage(text, warnings = []) {
  message([text, ...warnings].join(' '));
}

async function saveImportedBoats(root) {
  const cards = [...root.querySelectorAll('[data-import-card]')];
  const pending = cards.filter(card => card.querySelector('[name="selected"]').checked);
  if (!pending.length) throw new Error('請先勾選要儲存的船次。');
  const data = cards.map((card, j) => ({
    ...dispatch.previews[j], ...boatDataFrom(card), practice: practiceDataFrom(card),
    update: card.querySelector('[name="update"]').checked, selected: card.querySelector('[name="selected"]').checked,
  }));
  const payload = pending.map(card => {
    const index = Number(card.dataset.index);
    const { warnings, sourceStats, last, saved, selected, ...boat } = data[index];
    return boat;
  });
  const { results } = await dispatchApi('import', { items: payload });
  dispatch.previews = data;
  for (const result of results) {
    const card = pending[result.index];
    warningsHere(card.querySelector('[data-import-message]'), result.error ? [result.error] : ['已儲存草稿', ...(result.warnings ?? [])]);
    if (result.id) {
      dispatch.previews[Number(card.dataset.index)].saved = true;
      card.querySelector('[name="selected"]').checked = false;
    }
  }
  await refreshDispatchData();
  message('已儲存 ' + results.filter(item => item.id).length + ' 艘船。其餘船次可在預覽修正後再送出。');
}

function publishInput(boat, visible, unpublish = false) {
  const practice = dispatch.data.practices.find(p => p.id === boat.practiceId);
  return { id: boat.id, version: boat.version, practiceVersion: practice.version, visible, unpublish };
}

async function submitPublication(items) {
  const { results } = await dispatchApi('publish', { items });
  const errors = results.filter(result => result.error);
  if (errors.length === results.length) throw new Error(errors.map(result => result.error).join('；'));
  dispatch.editor = null;
  dispatch.selection.clear();
  await refreshDispatchData();
  appDisplay();
  message('已更新 ' + (results.length - errors.length) + ' 艘船的發布狀態。' + errors.map(error => error.error).join('；'), Boolean(errors.length));
}

async function dispatchClick(event) {
  const button = event.target.closest('button[data-d]');
  if (!button) return;
  const root = event.currentTarget;
  const id = button.dataset.id;
  const action = button.dataset.d;
  const boat = dispatch.data.boats.find(b => b.id === id);
  message();
  button.disabled = true;
  try {
    switch (action) {
      case 'tab':
        dispatch.tab = id;
        dispatch.editor = null;
        appDisplay();
        break;
      case 'close': openEditor(null); break;
      case 'new-practice': openEditor(practiceEditor()); break;
      case 'edit-practice': openEditor(practiceEditor(boundItem(button, dispatch.data.practices))); break;
      case 'new-boat': openEditor(boatEditor()); break;
      case 'edit-boat': openEditor(boatEditor(boat)); break;
      case 'copy-boat': openEditor(boatEditor(boat, true)); break;
      case 'new-member': openEditor(memberEditor()); break;
      case 'edit-member': openEditor(memberEditor(boundItem(button, dispatch.data.members))); break;
      case 'parse': {
        const value = root.querySelector('#dispatch-paste').value;
        updateImportPreviews(root, [{ cells: tsvMatrix(value) }]);
        break;
      }
      case 'sheet-read': {
        const { matrices } = await dispatchApi('sheet/read', {});
        updateImportPreviews(root, matrices);
        break;
      }
      case 'save-import': await saveImportedBoats(root); break;
      case 'add-seat': {
        const card = button.closest('form,[data-import-card]');
        const list = card.querySelector('[data-seats]');
        const seats = seatDataFrom(list);
        if (seats.length >= 60) throw new Error('每艘船最多 60 個座位。');
        const available = [];
        const rows = Number(card.querySelector('[name="rows"]').value);
        for (let row = 1; row <= Math.min(rows, 30); row++) {
          for (const side of ['L', 'R']) if (!seats.some(seat => seat.row === row && seat.side === side)) available.push({ side, row });
        }
        if (!available.length) throw new Error('這艘船的座位已滿。可修改現有座位或增加排數。');
        list.insertAdjacentHTML('beforeend', seatFields(available[0], seats.length));
        list.lastElementChild.querySelector('[name="seatName"]').focus();
        break;
      }
      case 'remove-seat': button.closest('[data-seat]').remove(); break;
      case 'preview': drawing(button.closest('form,[data-import-card]')); break;
      case 'publish-dialog':
        openEditor(`<section class="admin-card"><h2>發布「${d(boat.name)}」</h2><p>將目前草稿與練習場次一起保存成發布快照。</p>
        <form class="admin-form" data-d-form="publish" data-id="${boat.id}">${checkbox('visible', '允許一般訪客查看', boat.visible)}
        <div class="admin-actions"><button>確認發布</button><button type="button" data-d="close" class="subtle">取消</button></div></form></section>`);
        break;
      case 'batch-publish': {
        const checked = [...dispatch.selection].map(id => dispatch.data.boats.find(b => b.id === id)).filter(Boolean);
        if (!checked.length) throw new Error('請先勾選要發布的船次。');
        const visible = root.querySelector('[name="batchVisible"]').checked;
        if (confirm('發布 ' + checked.length + ' 艘船並保存快照？' + (visible ? '此批允許訪客查看。' : '此批僅限幹部。'))) {
          await submitPublication(checked.map(b => publishInput(b, visible)));
        }
        break;
      }
      case 'unpublish':
        if (confirm('取消發布「' + boat.name + '」？已保存的快照會保留。')) await submitPublication([publishInput(boat, false, true)]);
        break;
      case 'delete-boat':
      case 'delete-practice': {
        const item = boat ?? boundItem(button, dispatch.data.practices);
        if (!confirm('確定刪除這筆草稿資料？')) break;
        await dispatchApi('delete', { type: boat ? 'boat' : 'practice', id: item.id, version: item.version });
        dispatch.editor = null;
        await refreshDispatchData();
        appDisplay();
        message('已刪除。');
        break;
      }
    }
  } catch (error) {
    await showDispatchError(error);
  } finally {
    button.disabled = false;
  }
}

async function dispatchSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement) || !form.dataset.dForm) return;
  event.preventDefault();
  const submitter = event.submitter;
  if (submitter) submitter.disabled = true;
  const action = form.dataset.dForm;
  const values = payloadOf(form);
  const id = form.dataset.id || undefined;
  const version = Number(form.dataset.version);
  let status = '已儲存。';
  let warnings = [];
  message();
  try {
    switch (action) {
      case 'practice': await dispatchApi('practice', { ...values, id, version }); break;
      case 'member': await dispatchApi('member', { ...values, id, version, active: Boolean(values.active) }); break;
      case 'boat': {
        const data = boatDataFrom(form);
        const result = await dispatchApi('boat', { ...data, id, version, practiceId: values.practiceId, practice: practiceDataFrom(form) });
        status = '草稿已儲存。發布前可繼續編輯。';
        warnings = result.warnings;
        break;
      }
      case 'publish':
        await submitPublication([publishInput(boundItem(form, dispatch.data.boats), Boolean(values.visible))]);
        return;
      case 'member-import': {
        const textRows = tsvMatrix(values.list).map(line => line.map(cell => cell.text.trim()));
        const dataRows = textRows[0]?.[0] === '姓名' ? textRows.slice(1) : textRows;
        const items = dataRows.filter(row => row[0] || row[1]).map(([name, nickname, weight, preference, notes]) => ({
          name, nickname, weight, preference: preference === undefined ? undefined : (paddlePreference(preference) ?? 'unrecognized'), notes, update: Boolean(values.update),
        }));
        const { results } = await dispatchApi('members/import', { items });
        const successful = results.filter(result => result.id).length;
        if (successful === results.length) form.reset();
        await refreshDispatchData();
        const memberList = document.createElement('div');
        memberList.innerHTML = membersTab();
        const list = form.closest('[data-dispatch-root]').querySelector('[data-member-list]');
        list.replaceWith(memberList.querySelector('[data-member-list]'));
        warningsHere(form.querySelector('[data-member-import-result]'), results.filter(result => result.error).map(result => '第 ' + (result.index + 1) + ' 筆：' + result.error));
        message('已更新或新增 ' + successful + ' 位隊員。');
        return;
      }
      case 'privacy':
        if (values.namesPublic && !confirm('確認公開所有已允許訪客查看的排船名單及實際座位，包含歷史排船？')) return;
        await dispatchApi('privacy', { namesPublic: Boolean(values.namesPublic) });
        break;
      case 'sheet': await dispatchApi('sheet', values); break;
    }
    dispatch.editor = null;
    await refreshDispatchData();
    appDisplay();
    savedMessage(status, warnings);
  } catch (error) {
    await showDispatchError(error);
  } finally {
    if (submitter) submitter.disabled = false;
  }
}

function dispatchChange(event) {
  const element = event.target;
  if (element.matches('[data-practice-choice]')) updatePracticeForm(element.form);
  if (element.name === 'importYear') dispatch.year = element.value;
  if (element.name === 'batchBoat') {
    if (element.checked) dispatch.selection.add(element.value);
    else dispatch.selection.delete(element.value);
  }
  if (element.name !== 'memberId' || !element.value) return;
  const member = dispatch.data.members.find(m => m.id === element.value);
  if (!member) return;
  const seat = element.closest('[data-seat]');
  seat.querySelector('[name="seatName"]').value = member.nickname || member.name;
  seat.querySelector('[name="weight"]').value = member.weight ?? '';
  seat.querySelector('[name="preference"]').value = member.preference;
}

function dispatchPaste(event) {
  if (event.target.id !== 'dispatch-paste') return;
  const html = event.clipboardData?.getData('text/html');
  const tsv = event.clipboardData?.getData('text/plain');
  if (!html && !tsv) return;
  event.preventDefault();
  if (tsv) event.target.value = tsv;
  try {
    const matrix = htmlMatrix(html);
    try {
      if (!matrix.length) throw new Error();
      updateImportPreviews(event.currentTarget, [{ cells: matrix }], tsv);
    } catch {
      if (!tsv) throw new Error('無法辨識剪貼簿的 HTML 表格，請改貼純文字 TSV。');
      updateImportPreviews(event.currentTarget, [{ cells: tsvMatrix(tsv) }]);
    }
  } catch (error) {
    message(error.message, true);
  }
}

async function showDispatch() {
  const panel = document.querySelector('#panel');
  panel.innerHTML = '<section data-dispatch-root aria-label="智慧交通局排船管理"><p>正在讀取排船資料…</p></section>';
  const root = panel.firstElementChild;
  try {
    await refreshDispatchData();
    if (!root.isConnected) return;
    if (dispatch.tab === 'settings' && session.account.role !== 'super') dispatch.tab = 'boats';
    appDisplay();
    root.addEventListener('click', dispatchClick);
    root.addEventListener('submit', dispatchSubmit);
    root.addEventListener('change', dispatchChange);
    root.addEventListener('paste', dispatchPaste);
  } catch (error) {
    root.textContent = '無法載入智慧交通局。';
    await showDispatchError(error);
  }
}
