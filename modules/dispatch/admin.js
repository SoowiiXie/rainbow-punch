const taiwanYear = () => new Intl.DateTimeFormat('en', { timeZone:'Asia/Taipei', year:'numeric' }).format(new Date());

function initialDispatchView() {
  const params = new URLSearchParams(location.search);
  const tab = params.has('import') ? 'import' : params.get('tab');
  return { tab:['boats','import','settings'].includes(tab) ? tab : 'boats', data:null,
    previews:[], year:taiwanYear(), editor:null, selection:new Set(), pasted:'', clipboard:null,
    exampleBackup:null, board:null, sourceKey:'', settingsKey:'dispatch.sheet', saving:false };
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
const venues = ['三腳渡', '百齡碼頭', '大佳'];
const checkbox = (name, label, checked) => `<label class="check"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}>${label}</label>`;

function input(name, label, value, type = 'text', attrs = '') {
  return `<label>${label}<input type="${type}" name="${name}" value="${d(value)}" ${attrs}></label>`;
}

function option(value, label, selected) {
  return `<option value="${d(value)}" ${selected ? 'selected' : ''}>${d(label)}</option>`;
}

function preferenceSelect(pref, name = 'preference', title = '槳側偏好') {
  return `<label>${title}<select name="${name}">${Object.entries(paddleLabels).map(([value, label]) => option(value, label, value === pref)).join('')}</select></label>`;
}

function practiceCaption(p) {
  return p.date + ' ' + p.starts + '–' + p.ends + ' ' + p.venue;
}

function draftFields(practice = {}) {
  return `<div class="form-grid">${input('date', '練習日期', practice.date, 'date', 'required')}
    ${input('venue', '練習地點', practice.venue, 'text', 'required list="dispatch-venues" maxlength="100"')}
    ${input('starts', '開始時間', practice.starts, 'time', 'required')}
    ${input('ends', '結束時間', practice.ends, 'time', 'required')}</div>
    <small>地點會顯示給同船隊員，也會帶到隊員的手機行事曆，請勿填寫電話或私人聯絡資訊。</small>`;
}

function notesField(notes, label = '備註', length = 1200) {
  return `<label>${label}<textarea name="notes" rows="2" maxlength="${length}">${d(notes)}</textarea></label>`;
}

const memberCaption = member => '#' + String(member.serial_no ?? '').padStart(3, '0') + ' ' + [member.nickname, member.name].filter(Boolean).join(' · ') + (member.active ? '' : '（停用）');
const memberOptions = (selected, empty) => `<option value="">${empty}</option>` + dispatch.data.members.filter(member => member.active || member.id === selected).map(member => option(member.id, memberCaption(member), member.id === selected)).join('');

function draftMetadata(boat) {
  return `<div class="form-grid">
  ${input('name', '船次名稱', boat.name, 'text', 'required maxlength="100"')}
  ${input('rows', '座位排數', boat.rows ?? 10, 'number', 'min="1" max="30" required')}
  ${input('kind', '船型', boat.kind, 'text', 'maxlength="100"')}
  ${input('training', '訓練名稱', boat.training, 'text', 'maxlength="100"')}
  ${input('coach', '教練', boat.coach, 'text', 'maxlength="100"')}
  <label>教練的隊員帳號（選填）<select name="coachId">${memberOptions(boat.coachId, '不對應，例如外聘教練')}</select></label>
  ${input('warmup', '熱身', boat.warmup, 'text', 'maxlength="100"')}
  ${input('helm', '舵手', boat.helm, 'text', 'maxlength="100"')}
  <label>舵手的隊員帳號（選填）<select name="helmId">${memberOptions(boat.helmId, '不對應，例如臨時參與者')}</select></label>
  ${input('helmWeight', '舵手體重（公斤）', boat.helmWeight, 'text', 'inputmode="decimal" placeholder="未知可留白"')}
  ${preferenceSelect(boat.helmPreference ?? '', 'helmPreference', '舵手槳側偏好')}
  </div>${notesField(boat.notes, '船次備註')}`;
}

function seatFields(seat = {}, i) {
  return `<fieldset class="seat-item" data-seat><legend>座位 ${i + 1}</legend>
  <div class="seat-main">
    <label>側別<select name="side">${option('L', '左', seat.side !== 'R')}${option('R', '右', seat.side === 'R')}</select></label>
    ${input('row', '排數', seat.row ?? i + 1, 'number', 'min="1" max="30" required')}
    ${input('seatName', '隊員名稱', seat.name, 'text', 'maxlength="100" placeholder="空位可留白"')}
  </div>
  <details ${seat.memberId || seat.weight || seat.preference || seat.other || seat.notes ? 'open' : ''}><summary>主檔、體重與其他資料</summary>
  <div class="form-grid">
  <label>對應隊員主檔<select name="memberId">${memberOptions(seat.memberId, '不對應（只有文字姓名）')}</select></label>
  ${input('weight', '體重（公斤）', seat.weight, 'text', 'inputmode="decimal" placeholder="未知可留白"')}
  ${preferenceSelect(seat.preference ?? '')}
  </div>
  ${input('seatNotes', '座位備註', seat.notes, 'text', 'maxlength="300"')}
  </details>${checkbox('other', '他船', seat.other)}<button type="button" class="subtle" data-d="remove-seat">移除此座位</button></fieldset>`;
}

function seatsMarkup(seats, preview = true) {
  return `<div data-seats class="seat-list">${seats.map(seatFields).join('')}</div>
    <div class="admin-actions"><button type="button" data-d="add-seat" class="subtle">新增座位</button>
    <button type="button" data-d="preview" class="subtle">更新座位圖與重量</button></div>${preview ? '<div data-seat-preview></div>' : ''}`;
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
    warmup: get('warmup'), helm: get('helm'), helmId: get('helmId'), helmWeight: get('helmWeight').trim(), helmPreference: get('helmPreference'), notes: get('notes'), seats: seatDataFrom(container) };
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
  return [...[...container.querySelectorAll('[data-seat]')].map(node => ({ label:(node.querySelector('[name="side"]').value === 'L' ? '左 ' : '右 ') + node.querySelector('[name="row"]').value, name:node.querySelector('[name="seatName"]').value.trim(), select:node.querySelector('[name="memberId"]') })),
    ...['coach', 'helm'].map(key => ({ label:key === 'coach' ? '教練' : '舵手', name:field(key).value.trim(), select:field(key + 'Id'), staff:true }))]
    .filter(item => item.name && !item.select.value).map(item => ({ ...item, options:linkOptions(item.name) })).filter(item => item.options.length || !item.staff);
}
function linksMarkup(container) {
  const list = formUnlinked(container);
  if (!list.length) return '';
  const matched = list.filter(item => item.options.length);
  const ready = matched.filter(item => item.options.length === 1);
  return `<div class="board-links"><p><strong>${list.length} 人尚未對應隊員主檔</strong>，公布後本人看不到這艘船。姓名相同不一定是同一人，請核對。</p>
  ${matched.length ? '<ul>' + matched.map(item => `<li>${item.label}「${d(item.name)}」可能是 ${item.options.map(option => d(option.label)).join('、')}</li>`).join('') + '</ul>' : ''}
  ${ready.length ? `<button type="button" class="subtle" data-d="link-all">以上 ${ready.length} 筆唯一相符的都正確，確認對應</button>` : ''}
  <p><small>其他人可在各座位的「對應隊員主檔」選擇；臨時參與者可以不對應。</small></p></div>`;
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
  if (boat.helmWeight && !validDisplayWeight(boat.helmWeight)) warnings.push('舵手的體重格式需修正。');
  const target = container.querySelector('[data-seat-preview]');
  target.innerHTML = '<div data-preview-warnings></div>' + dragonMarkup({ ...boat, seats }) + weightsMarkup(weightSummary(seats, boat.helmWeight)) + linksMarkup(container);
  warningsHere(target.querySelector('[data-preview-warnings]'), [...new Set(warnings)]);
}

function toolbar() {
  const tabs = [['boats', '練習船次'], ['import', '匯入排船']];
  if (session.account.role === 'super') tabs.push(['settings', '設定']);
  return `<nav class="dispatch-tabs" aria-label="智慧交通局導覽">${tabs.map(([key, label]) =>
    `<button type="button" data-d="tab" data-id="${key}" ${dispatch.tab === key ? 'aria-current="page"' : ''}>${label}</button>`).join('')}</nav>`;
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

const boatStatus = boat => !boat.snapshotId ? '草稿 · 尚未公布' : !boat.visible ? '已保存快照 · 隊員看不到' : boat.changed ? '已公布 · 草稿有未公布的調整' : '已公布給同船隊員';

// 公布前的確認：同日有未公布調整的船一起列出，跨船移動才不會只更新其中一艘。
function publishForm(ids) {
  const chosen = dispatch.data.boats.filter(boat => ids.includes(boat.id));
  const day = id => dispatch.data.practices.find(practice => practice.id === id);
  const dates = new Set(chosen.map(boat => day(boat.practiceId).date));
  const list = dispatch.data.boats.filter(boat => ids.includes(boat.id) || boat.snapshotId && boat.changed && dates.has(day(boat.practiceId).date))
    .sort((a, b) => practiceCaption(day(a.practiceId)).localeCompare(practiceCaption(day(b.practiceId))));
  const row = boat => {
    const missing = boat.seats.filter(seat => !seat.memberId).length;
    const notes = [boatStatus(boat), day(boat.practiceId).cancelled && '當日練習已取消，不能公布', missing && missing + ' 人沒有對應隊員主檔，公布後本人看不到'].filter(Boolean);
    return `<li>${`<label class="check"><input type="checkbox" name="publishBoat" value="${boat.id}" ${boat.snapshotId && boat.visible && !boat.changed ? '' : 'checked'}>${d(boat.name)}</label>`}<small>${d(practiceCaption(day(boat.practiceId)))}<br>${notes.join('<br>')}</small></li>`;
  };
  return `<section class="admin-card"><h2>公布船次</h2><p>整艘船一次公布。只有同船的隊員、教練與舵手看得到，內容包含同船暱稱、座位與體重。</p>
  <form class="admin-form" data-d-form="publish"><ul class="publish-list">${list.map(row).join('')}</ul>
  ${checkbox('notify', '通知受影響的隊員', true)}
  <div class="admin-actions"><button>確認公布</button><button type="button" data-d="close" class="subtle">取消</button></div></form></section>`;
}

function boatsTab() {
  if (dispatch.board) return boardMarkup(); // 排船時只顯示排船板，避免與單船表單同時修改
  return `<section class="admin-card"><h2>練習與船次</h2><div class="admin-actions">
  <button type="button" data-d="new-practice">新增練習場次</button>
  <button type="button" data-d="new-boat">手動建立船次</button>
  <a class="button subtle" href="/dispatch">我的船次</a></div></section>
  <div data-d-editor>${dispatch.editor ?? ''}</div>
  ${dispatch.data.practices.length ? `<section class="admin-card"><h2>已存場次</h2><div class="admin-actions">
  <button type="button" data-d="batch-publish">公布勾選的船次</button></div>
  <ul class="admin-list">${dispatch.data.practices.map(p => {
    const boats = dispatch.data.boats.filter(boat => boat.practiceId === p.id);
    return `<li><strong>${d(practiceCaption(p))}</strong>${p.cancelled ? ' <span class="admin-tag" data-tone="warning">練習已取消</span>' : ''}${p.notes ? '<p>' + d(p.notes) + '</p>' : ''}
    <div class="admin-actions">${boats.length ? `<button type="button" data-d="open-board" data-id="${p.id}">排船</button>` : ''}<button type="button" data-d="edit-practice" data-id="${p.id}" class="subtle">編輯場次</button>
    ${boats.length ? '' : `<button type="button" class="subtle" data-d="delete-practice" data-id="${p.id}">刪除空場次</button>`}</div>
    ${boats.map(boat => `<article class="boat-list-item">
    <div class="section-head"><h3>${d(boat.name)}</h3><span>${boatStatus(boat)} · ${boat.rows} 排</span></div>
    <div class="admin-actions"><button type="button" class="subtle" data-d="edit-boat" data-id="${boat.id}">編輯</button>
    <button type="button" class="subtle" data-d="copy-boat" data-id="${boat.id}">複製</button>
    <button type="button" data-d="publish-dialog" data-id="${boat.id}">${boat.snapshotId ? '重新公布' : '公布'}</button>
    ${boat.snapshotId ? `<button type="button" class="subtle" data-d="unpublish" data-id="${boat.id}">取消公布</button>` :
      `<button type="button" class="subtle" data-d="delete-boat" data-id="${boat.id}">刪除草稿</button>`}
    <label class="check"><input type="checkbox" name="batchBoat" value="${boat.id}" ${dispatch.selection.has(boat.id) ? 'checked' : ''}>加入批次</label></div>
    <details><summary>座位圖與重量</summary>${dragonMarkup(boat)}${weightsMarkup(boat.weights)}</details></article>`).join('')}</li>`;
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
  const example = dispatch.exampleBackup !== null;
  const match = importMatch(boat);
  const warnings = [...boat.warnings, ...(boat.resultWarnings ?? [])];
  if (match && !boat.saved) warnings.push('已有同場次同名船次。可勾選更新，或略過這艘船。');
  const check = Object.entries(boat.sourceStats).map(([key, value]) => ({ left:'左重', right:'右重', difference:'左右差', total:'總重' })[key] + ' ' + value).join(' ／ ');
  const { date, venue, starts, ends } = boat.practice;
  return `<section class="admin-card import-preview" data-import-card data-index="${i}">
  <div class="section-head"><h3>${d(boat.name || '待補船名')}</h3>
  <span data-import-state class="admin-tag" data-tone="${boat.saved ? 'success' : 'neutral'}">${example ? '虛構範例' : boat.saved ? '草稿已儲存 · 尚未發布' : '尚未儲存'}</span></div>
  <p class="import-summary">${d([date || '日期待補', venue || '地點待補', starts && ends ? starts + '–' + ends : '時間待補'].join(' · '))}
  ${boat.dateBasis ? ` <span class="admin-tag" data-tone="warning">推定日期 · ${boat.dateBasis === 'worksheet' ? '工作表年份' : '匯入年份'}</span>` : ''}</p>
  <div data-import-message>${boat.resultError ? `<p class="inline-state" data-tone="error">${d(boat.resultError)}</p>` : ''}${warnings.length ? '<ul class="dispatch-warning">' + warnings.map(warning => '<li>' + d(warning) + '</li>').join('') + '</ul>' : ''}</div>
  ${check ? '<small>原表統計 ' + d(check) + '</small>' : ''}
  ${!example && !boat.saved ? checkbox('selected','儲存這艘船',boat.selected !== false) : ''}
  <details class="import-boat" ${boat.editOpen ? 'open' : ''}><summary>修正表頭與座位</summary><div class="admin-form">
  ${draftFields(boat.practice)}${draftMetadata(boat)}
  ${checkbox('update', '更新同名既有船次', boat.update === true)}
  ${seatsMarkup(boat.seats, false)}</div></details>
  <div data-seat-preview></div></section>`;
}

function importPreviewSection() {
  const example = dispatch.exampleBackup !== null;
  const saved = dispatch.previews.filter(boat => boat.saved).length;
  return `<section class="import-section" aria-label="核對排船">
  <div class="section-head"><h2>核對預覽</h2>
  ${dispatch.previews.length ? `<p>辨識到 ${dispatch.previews.length} 艘船${saved ? '，已儲存 ' + saved + ' 艘' : ''}</p>` : ''}</div>
  ${example ? '<p class="inline-state" data-tone="neutral">這些是虛構資料，只供練習，無法儲存或發布。</p><button type="button" class="subtle" data-d="close-example">關閉範例</button>' : ''}
  <div data-import-results>${dispatch.previews.map(previewCard).join('') || '<p class="empty">讀取試算表或貼上資料後，船次會顯示於此。</p>'}</div>
  <div data-import-submit ${dispatch.previews.length && !example ? '' : 'hidden'}>
  <div data-save-feedback role="status"></div><div class="admin-actions">
  ${dispatch.previews.some(boat => !boat.saved) ? '<button type="button" data-d="save-import">儲存勾選船次為草稿</button><button type="button" class="subtle" data-d="publish-import">儲存並直接公布</button>' : ''}
  ${saved ? '<button type="button" class="subtle" data-d="review-saved">前往排船與公布</button>' : ''}
  </div><small>公布後只有同船隊員看得到，並會通知已對應的人。</small></div></section>`;
}

function importTab() {
  const { googleConfigured, sheetSources = [] } = dispatch.data;
  const setup = session.account.role === 'super' ? '<button class="subtle" type="button" data-d="sheet-settings">前往來源設定</button>' : '';
  const ready = googleConfigured && sheetSources.length > 0;
  return `<section class="admin-card import-start"><h2>匯入排船</h2>
  <ol class="import-steps"><li>選擇來源</li><li>核對座位與隊員對應</li><li>儲存、排船、公布</li></ol>
  ${input('importYear', '月日未標年份時使用', dispatch.year, 'number', 'min="1900" max="2200" inputmode="numeric"')}
  <small>有完整年份時按原表日期。推定日期會在預覽標示。</small>
  <details class="range-guide"><summary>匯入操作說明</summary>
  <ol class="paste-steps">
  <li>Google Sheets 網址匯入：站主先在「來源設定」貼上試算表網址或 ID 並儲存來源，之後在下方選擇來源、按「讀取所選來源」即可。試算表需分享給網站的唯讀服務帳戶。</li>
  <li>複製貼上匯入：開啟試算表，選取完整排船範圍複製，貼到下方文字框後按「辨識並預覽」。</li>
  <li>匯入預覽與確認：預覽會列出辨識到的船次與警告，確認隊員對應後，勾選要保留的船次並儲存為草稿，再到「練習船次」排船與公布；也可儲存並直接公布。</li>
  <li>重複資料處理：同場次的同名船次預設會被擋下，可在預覽勾選「更新同名既有船次」或略過。若同一槳手被排進同場次的另一艘船，須先修正座位。</li>
  </ol>
  <p><a href="https://docs.google.com/spreadsheets/d/11uDlXEbiyQOexlUW5lgWAZb7zQXHePBFlGkp677divY/edit?usp=drivesdk" target="_blank" rel="noopener noreferrer">測試範例：彩虹重擊排船測試（合成資料）</a>，可開啟複製內容貼上試用，或由站主設定為來源讀取。</p>
  </details></section>
  <section class="admin-card import-source"><h3>從 Google Sheets 讀取</h3>
  <p>選擇隊上已設定的來源，讀取後核對船次。幹部使用網站帳號即可。</p>
  <label>試算表來源<select name="importSource" ${ready ? '' : 'disabled'}>${sheetSources.length ? sheetSources.map((source,i) =>
    option(source.key, source.label, source.key === dispatch.sourceKey || (!dispatch.sourceKey && i === 0))).join('') : '<option value="">尚未儲存試算表來源</option>'}</select></label>
  ${ready ? '' : '<p class="inline-state" data-tone="neutral">' + (googleConfigured ? '尚未儲存試算表來源。' : 'Google Sheets 唯讀連線尚未設定。') + '可以先用下方的複製貼上。</p>'}
  <div class="admin-actions"><button type="button" data-d="sheet-read" ${ready ? '' : 'disabled'}>讀取所選來源</button>${setup}</div>
  <div data-sheet-feedback role="status"></div></section>
  <section class="admin-card import-source"><h3>複製貼上排船表</h3>
  <ol class="paste-steps">
  <li>開啟原本的 Google Sheets 或 Excel。</li>
  <li>選取從船名、日期及時間到左右座位的完整範圍。有其他船次時可一起選取。</li>
  <li>複製後，在下方文字框長按貼上，再按「辨識並預覽」。</li>
  <li>核對內容與隊員對應後儲存。</li></ol>
  <details class="range-guide"><summary>完整範圍示意</summary>
  <p>選取下框標示的完整矩形，包含左右側中間的空欄。</p>
  <div class="range-sample" aria-label="既有九欄格式，先選船名日期地點與時間，再選左右座位">
  <div>範例晨船10/12 百齡碼頭</div><div>大競速09:00–10:30</div><div>教練、熱身、L 與 R 標示</div>
  <div class="range-sides"><span>L 排號、隊員、體重、槳側</span><span>空欄</span><span>R 隊員、體重、槳側、排號</span></div>
  <div>同一艘船的左重、右重及舵手（如有）</div></div></details>
  <div class="admin-form">
  <label>排船表格<textarea rows="4" id="dispatch-paste" aria-describedby="dispatch-paste-hint" placeholder="長按這裡貼上排船表">${d(dispatch.pasted)}</textarea></label>
  <small id="dispatch-paste-hint">${dispatch.clipboard ? '已保留表格欄位與格式。' : '可貼上試算表表格或以 Tab 分隔的文字。'}</small>
  <div class="admin-actions"><button type="button" data-d="parse">辨識並預覽</button><button type="button" class="subtle" data-d="sample">載入範例排船</button></div>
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
  const tabs = [option('dispatch.sheet',hasDefault ? '預設來源' : '新增預設來源',dispatch.settingsKey === 'dispatch.sheet'),
    ...sources.filter(item => item.key !== 'dispatch.sheet').map(item => option(item.key,item.label,dispatch.settingsKey === item.key)),
    option('new','新增其他來源',dispatch.settingsKey === 'new')];
  return `<section class="admin-card import-source" data-sheet-settings><h2>Google Sheets 來源</h2>
  <p class="inline-state" data-tone="neutral">${state.googleConfigured ? '連線設定已登錄，可用「測試讀取」檢查選取的來源。' : '唯讀連線尚未設定，仍可先儲存試算表來源。'}</p>
  <label>選擇要管理的來源<select name="settingsSource">${tabs.join('')}</select></label>
  <form data-d-form="sheet" class="admin-form" data-key="${d(dispatch.settingsKey)}">
  ${input('label','來源顯示名稱',source?.label,'text','maxlength="60" placeholder="例如 週末練習排船"')}
  ${input('source','Google Sheets 網址或試算表 ID',source?.id ?? '11uDlXEbiyQOexlUW5lgWAZb7zQXHePBFlGkp677divY','text','required maxlength="300" autocapitalize="none"')}
  <div class="form-grid">${input('sheetName','底部的工作表分頁名稱',range.name || '排船測試','text','required maxlength="90" placeholder="例如 排船"')}
  ${input('cells','從哪一格讀到哪一格',range.cells || 'A1:AM120','text','required maxlength="30" autocapitalize="characters" placeholder="例如 A1:AM120"')}</div>
  <small>例如分頁叫「排船」，要從 A 欄第 1 列讀到 AM 欄第 120 列，兩欄分別填「排船」與「A1:AM120」。</small>
  <div class="admin-actions"><button>儲存來源</button><button type="button" class="subtle" data-d="sheet-test">測試讀取</button>
  <button type="button" class="subtle" data-d="tab" data-id="import">回匯入排船</button></div>
  <div data-sheet-settings-feedback role="status"></div></form></section>
  <section class="admin-card"><h2>排船資料匯出</h2><a class="button subtle" href="/api/admin/dispatch/export" download="rainbow-punch-dispatch.json">下載管理用 JSON</a></section>`;
}

function appDisplay() {
  const root = document.querySelector('[data-dispatch-root]');
  root.innerHTML = `<datalist id="dispatch-venues">${venues.map(venue => option(venue, venue)).join('')}</datalist>
  ${toolbar()}<div>${({ boats: boatsTab, import: importTab, settings: settingsTab })[dispatch.tab]()}</div>`;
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
  if (dispatch.saving) throw new Error('正在儲存草稿，請稍候。');
  stashDispatchImport(root);
  const year = dispatch.year;
  if (!/^(19\d\d|20\d\d|21\d\d|2200)$/.test(year)) throw new Error('請填寫有效的四位數年份。');
  const previews = [];
  const errors = [];
  for (const { cells, title } of matrices) {
    try { previews.push(...parseDispatchMatrix(cells, { year, title })); }
    catch (error) { errors.push((title ? title + '：' : '') + error.message); }
  }
  if (!previews.length && tryTsv) previews.push(...parseDispatchMatrix(tsvMatrix(tryTsv), { year }));
  if (!previews.length) throw new Error(errors.join('；') || '請先貼上排船表格。');
  if (example && dispatch.exampleBackup === null) dispatch.exampleBackup = dispatch.previews;
  if (!example) dispatch.exampleBackup = null;
  dispatch.previews = previews;
  renderImportPreviews(root);
  inlineStatus(feedback, errors.length && previews.length ? '部分表格需補充：' + errors.join('；') : '已辨識 ' + previews.length + ' 艘船，可往下核對。', errors.length ? 'warning' : 'success');
  root.querySelector('[data-import-preview] h2').scrollIntoView({ block:'nearest' });
}

function previewInput(root, feedback) {
  const pasted = root.querySelector('#dispatch-paste').value;
  if (!pasted.trim() && !dispatch.clipboard) throw new Error('請先在文字框長按貼上排船表格。');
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
  message(error.message || '暫時無法完成操作。', true, target);
}

async function saveImportedBoats(root, publish) {
  const feedback = root.querySelector('[data-save-feedback]');
  if (dispatch.exampleBackup !== null || dispatch.saving) return;
  stashDispatchImport(root);
  const pending = dispatch.previews.map((boat, index) => ({ boat, index })).filter(({ boat }) => !boat.saved && boat.selected);
  if (!pending.length) throw new Error('請先勾選要儲存的船次。');
  const payload = pending.map(({ boat }) => {
    const { warnings, sourceStats, last, saved, selected, editOpen, dateBasis, savedId, resultError, resultWarnings, ...draft } = boat;
    return draft;
  });
  dispatch.saving = true;
  inlineStatus(feedback, publish ? '正在儲存並公布…' : '正在儲存…');
  try {
    const { results } = await dispatchApi('import', { items:payload });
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
      if (publishErrors.length) throw new Error('已儲存草稿，但公布失敗：' + publishErrors.map(result => result.error).join('；'));
      await refreshDispatchData();
    }
    if (root.isConnected && dispatch.tab === 'import') {
      renderImportPreviews(root);
      inlineStatus(root.querySelector('[data-save-feedback]'), (publish ? '已公布 ' : '已儲存草稿 ') + saved + ' 艘船。' +
        (saved < pending.length ? ' 請在各船預覽修正未儲存的資料。' : ''),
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
  if (errors.length === results.length) throw new Error(errors.map(result => result.error).join('；'));
  dispatch.editor = null;
  dispatch.selection.clear();
  await refreshDispatchData();
  appDisplay();
  message('已更新 ' + (results.length - errors.length) + ' 艘船的公布狀態。' + errors.map(error => error.error).join('；'), Boolean(errors.length));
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
      case 'new-boat': openEditor(boatEditor()); break;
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
        if (dispatch.saving) throw new Error('正在儲存草稿，請稍候。');
        const key = root.querySelector('[name="importSource"]').value;
        inlineStatus(feedback,'正在讀取試算表…');
        const { matrices } = await dispatchApi('sheet/read', { key });
        if (feedback.isConnected) updateImportPreviews(root, matrices, feedback);
        break;
      }
      case 'sheet-test': {
        const form = button.form;
        if (!form.reportValidity()) break;
        inlineStatus(feedback,'正在測試讀取…');
        const result = await dispatchApi('sheet/test', payloadOf(form));
        inlineStatus(feedback,'讀取成功：' + result.sheets.join('、') + '，共 ' + result.rows + ' 列。','success');
        break;
      }
      case 'save-import': await saveImportedBoats(root, false); break;
      case 'publish-import':
        if (confirm('儲存並直接公布勾選的船次？同船隊員會看到名單與體重，並收到通知。')) await saveImportedBoats(root, true);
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
      case 'publish-dialog': openEditor(publishForm([boat.id])); break;
      case 'batch-publish': {
        const checked = [...dispatch.selection].filter(value => dispatch.data.boats.some(b => b.id === value));
        if (!checked.length) throw new Error('請先勾選要公布的船次。');
        openEditor(publishForm(checked));
        break;
      }
      case 'unpublish':
        if (confirm('取消公布「' + boat.name + '」？同船隊員將看不到這艘船，並收到通知。歷史快照會保留。')) await submitPublication([publishInput(boat, { unpublish: true })]);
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
    if (!feedback || feedback.isConnected || error.status === 401) await showDispatchError(error, feedback);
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
  const feedback = form.querySelector('[data-sheet-settings-feedback]') ?? statusIn(form);
  inlineStatus(feedback);
  try {
    switch (action) {
      case 'practice': await dispatchApi('practice', { ...values, id, version }); break;
      case 'boat': {
        const data = boatDataFrom(form);
        const result = await dispatchApi('boat', { ...data, id, version, practiceId: values.practiceId, practice: practiceDataFrom(form) });
        status = '草稿已儲存。公布前隊員看不到這次的內容。';
        warnings = result.warnings;
        break;
      }
      case 'publish':
        {
          const ids = new FormData(form).getAll('publishBoat');
          if (!ids.length) throw new Error('請勾選要公布的船次。');
          await submitPublication(dispatch.data.boats.filter(boat => ids.includes(boat.id)).map(boat => publishInput(boat, { notify: Boolean(values.notify) })));
        }
        return;
      case 'sheet': {
        const saved = await dispatchApi('sheet', { ...values, key:form.dataset.key });
        dispatch.settingsKey = saved.key;
        await refreshDispatchData();
        if (form.isConnected) {
          appDisplay();
          inlineStatus(document.querySelector('[data-sheet-settings-feedback]'), '來源已儲存。可測試讀取，或回匯入排船。', 'success');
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
  if (card && element.name === 'date') {
    const boat = dispatch.previews[Number(card.dataset.index)];
    boat.dateBasis = undefined;
    const { date, venue, starts, ends } = practiceDataFrom(card);
    card.querySelector('.import-summary').textContent = [date || '日期待補', venue || '地點待補', starts && ends ? starts + '–' + ends : '時間待補'].join(' · ');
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
  root.querySelector('#dispatch-paste-hint').textContent = dispatch.clipboard ? '已保留表格欄位與格式。' : '已貼上純文字。';
  inlineStatus(root.querySelector('[data-paste-feedback]'), '已貼上。確認使用年份後，按「辨識並預覽」。');
}

function dispatchInput(event) {
  if (boardFilterChange(event)) return;
  if (event.target.id !== 'dispatch-paste') return;
  dispatch.clipboard = null;
  dispatch.pasted = event.target.value;
  event.currentTarget.querySelector('#dispatch-paste-hint').textContent = '可貼上試算表表格或以 Tab 分隔的文字。';
}

async function showDispatch() {
  const panel = document.querySelector('#panel');
  panel.innerHTML = '<section data-dispatch-root aria-label="智慧交通局排船管理"><p>正在讀取排船資料…</p></section>';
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
  } catch (error) {
    if (!root.isConnected) return;
    root.textContent = '無法載入智慧交通局。';
    await showDispatchError(error);
  }
}
