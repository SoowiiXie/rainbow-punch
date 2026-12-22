// 訓練管理：賽季 → 練習日 → 當日意願。只有 dispatch 權限時唯讀。
const trainingState = { season: null, plan: null, day: null, filter: 'all', query: '', editing: null, picked: new Set(), attendance: null, stats: false };
const resetTrainingView = () => Object.assign(trainingState, { season: null, plan: null, day: null, filter: 'all', query: '', editing: null, picked: new Set(), attendance: null, stats: false });
const trainingLabels = { yes: '參加', no: '不參加', maybe: '尚未確定', none: '未填寫' };
const trainingStates = { open: '開放填寫中', not_open: '尚未開放', expired: '已截止', closed: '已關閉填寫', cancelled: '已取消', season_closed: '賽季未開放' };
const trainingSeasonStates = { draft: '草稿', active: '進行中', closed: '已結束' };
const trainingSkips = { past: '已過去', cancelled: '已取消', expired: '已截止', unchanged: '沒有變更' };
const trainingChip = (response, text = trainingLabels[response]) => `<span class="training-chip" data-response="${response}">${text}</span>`;
const trainingRuleText = rule => (rule.mode === 'weekly' ? '練習日前最近的星期' + weekdayNames[rule.weekday] : rule.days ? '練習日前 ' + rule.days + ' 天' : '練習當天') + ' ' + rule.time;
const trainingNotifyBox = '<label class="check"><input type="checkbox" name="notify" checked>通知隊員（站內通知與已啟用的推播；測試時請取消勾選）</label><p><small>建立、啟用、恢復，或修改開放與截止時間時，這個勾選也決定之後的自動通知（到達開放時間、截止前 24 小時）。</small></p>';

function trainingSeasonForm(season = {}) {
  const rule = season.deadline_rule ?? { mode: 'weekly', weekday: 3, time: '23:59' };
  const weekly = rule.mode === 'weekly';
  return `<form class="admin-form" data-form="training-season" data-id="${esc(season.id)}" data-version="${esc(season.version)}">
<label>賽季名稱<input name="name" maxlength="60" required value="${esc(season.name)}" placeholder="例如：2027 春季"></label>
<div class="form-grid"><label>開始日期<input type="date" name="start_date" required value="${esc(season.start_date)}"></label>
<label>結束日期<input type="date" name="end_date" required value="${esc(season.end_date)}"></label></div>
<label>開放填寫時間（選填，留空＝賽季啟用後立即開放）<input type="datetime-local" name="default_open_at" value="${localInput(season.default_open_at)}"></label>
<div class="form-grid"><label>截止規則<select name="mode"><option value="weekly">練習日前最近的星期幾</option><option value="days_before" ${weekly ? '' : 'selected'}>練習日前 N 天</option></select></label>
<label data-training-rule="weekly" ${weekly ? '' : 'hidden'}>星期<select name="weekday">${[1, 2, 3, 4, 5, 6, 0].map(day => `<option value="${day}" ${(weekly ? rule.weekday : 3) === day ? 'selected' : ''}>星期${weekdayNames[day]}</option>`).join('')}</select></label>
<label data-training-rule="days_before" ${weekly ? 'hidden' : ''}>天數<input type="number" name="days" min="0" max="60" value="${weekly ? 3 : rule.days}"></label>
<label>截止時間<input type="time" name="time" required value="${esc(rule.time)}"></label></div>
<label>備註（只有幹部看得到）<textarea name="notes" maxlength="1000" rows="2">${esc(season.notes)}</textarea></label>
${season.id ? '<p><small>修改規則不會改動已建立的練習日；需要時請到下方選取日期，再「套用賽季截止規則」。</small></p>' : ''}
<div class="admin-actions"><button>${season.id ? '儲存設定' : '建立賽季'}</button></div></form>`;
}

async function showTraining() {
  if (trainingState.attendance && can('training')) return showAttendance(trainingState.attendance);
  if (trainingState.stats && can('training')) return showAttendanceStats();
  if (trainingState.day) return showTrainingDay(trainingState.day.day.id);
  if (trainingState.season) return showTrainingSeason(trainingState.season.season.id);
  const panel = document.querySelector('#panel');
  const { seasons } = await api('/admin/training/seasons');
  if (!panel.isConnected || session.tab !== 'training') return;
  panel.innerHTML = `<section class="admin-card"><h2>賽季與練習日</h2>${can('training') ? '<div class="admin-actions"><button type="button" class="subtle" data-action="attendance-stats-open">出席統計</button></div>' : ''}${seasons.length ? `<ul class="admin-list">${seasons.map(season => `<li><strong>${esc(season.name)}</strong> <span class="admin-tag">${trainingSeasonStates[season.status]}</span>
<p>${season.start_date} – ${season.end_date} · ${season.day_count} 個練習日 · 截止：${trainingRuleText(season.deadline_rule)}</p><div class="admin-actions"><button type="button" data-action="training-open" data-id="${season.id}">查看練習日與意願</button></div></li>`).join('')}</ul>` : '<p>目前沒有賽季。</p>'}</section>
${can('training') ? `<section class="admin-card"><h2>新增賽季</h2><p>先建立草稿、加入練習日，確認後再啟用；啟用前隊員看不到。</p>${trainingSeasonForm()}</section>` : ''}`;
}

const trainingCounts = counts => ['yes', 'maybe', 'no', 'none'].map(key => trainingChip(key, trainingLabels[key] + ' ' + counts[key])).join(' ');

function trainingPlanCard({ days, unchecked_years: years }) {
  const usable = days.filter(day => !day.used_by && !day.invalid);
  return `<form class="admin-form training-next" data-form="training-create"><h3>預覽：${days.length} 日</h3>
${years.length ? `<p class="dispatch-warning">${years.join('、')} 年的補班日尚未核對，請自行確認並取消勾選補班的週六日。</p>` : '<p><small>期間內的補班日已依政府行政機關辦公日曆表核對（115、116 年沒有補班日）。</small></p>'}
<fieldset><legend>取消勾選不練習的日期</legend>${days.map(day => `<label class="check"><input type="checkbox" name="dates" value="${day.date}" ${day.used_by || day.invalid ? 'disabled' : 'checked'}><span>${day.date}（${weekdayNames[new Date(day.date).getUTCDay()]}）：${day.used_by ? '已在「' + esc(day.used_by) + '」' : momentText(day.closes_at) + ' 截止' + (day.invalid ? '，早於開放時間，請調整賽季設定' : day.expired ? '（已過截止時間）' : '')}</span></label>`).join('') || '<p>沒有符合的日期。</p>'}</fieldset>
<label>地點（選填，建立後可修改）<input name="venue" maxlength="100" list="training-venues"><small>會顯示給隊員，也會帶到隊員的手機行事曆，請勿填寫電話或私人聯絡資訊。</small></label>
${trainingState.season.season.status === 'active' ? trainingNotifyBox : ''}
<div class="admin-actions"><button ${usable.length ? '' : 'disabled'}>建立勾選的日期</button></div></form>`;
}

const trainingChanges = { rule: '套用賽季截止規則', deadline: '指定截止時間', 'opens-now': '立即開放', opens: '指定開放時間', close: '關閉填寫', auto: '取消關閉，恢復依時間開放', cancel: '取消練習', restore: '恢復練習', venue: '修改地點', notes: '修改備註（隊員看得到）', 'remind-on': '開啟自動通知', 'remind-off': '關閉自動通知' };

async function showTrainingSeason(id) {
  const panel = document.querySelector('#panel');
  const detail = await api('/admin/training/seasons/' + id);
  if (!panel.isConnected || session.tab !== 'training') return;
  Object.assign(trainingState, { season: detail, day: null, editing: null });
  renderTrainingSeason();
}

function renderTrainingSeason() {
  const { season, days, unchecked_years: years } = trainingState.season;
  const edit = can('training');
  trainingState.picked = new Set([...trainingState.picked].filter(id => days.some(day => day.id === id)));
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="training-back">← 全部賽季</button></p>
<h2>${esc(season.name)} <span class="admin-tag">${trainingSeasonStates[season.status]}</span></h2><p>${season.start_date} – ${season.end_date} · 截止規則：${trainingRuleText(season.deadline_rule)}${season.default_open_at ? ' · ' + momentText(season.default_open_at) + ' 開放' : ''}</p>
${edit ? `${season.status === 'active' ? '' : '<div class="admin-form">' + trainingNotifyBox + '</div>'}<div class="admin-actions">${season.status === 'active' ? '<button type="button" class="subtle" data-action="training-status" data-id="closed">結束賽季</button>'
    : `<button type="button" data-action="training-status" data-id="active">${season.status === 'draft' ? '啟用並開放填寫' : '重新開啟賽季'}</button>`}
${days.length ? '' : '<button type="button" class="danger" data-action="training-season-delete">刪除賽季</button>'}</div>
<details class="member-optional"><summary>編輯賽季設定</summary>${trainingSeasonForm(season)}</details>` : '<p><small>你有排船權限，可以查看意願；修改需要「訓練管理」權限。</small></p>'}</section>
${edit && season.status !== 'closed' ? `<section class="admin-card"><details class="member-optional" ${days.length && !trainingState.plan ? '' : 'open'}><summary>加入練習日期</summary>
<form class="admin-form" data-form="training-plan"><fieldset><legend>每週練習</legend><div class="admin-actions">${[6, 0, 1, 2, 3, 4, 5].map(day => `<label class="check"><input type="checkbox" name="weekdays" value="${day}" ${[6, 0].includes(day) ? 'checked' : ''}>星期${weekdayNames[day]}</label>`).join('')}</div></fieldset>
<label>另外加開的日期（選填，每行一個）<textarea name="add" rows="2" placeholder="2027-03-01"></textarea></label>
<label>要排除的日期，例如補班日、過年（選填，每行一個）<textarea name="skip" rows="2" placeholder="2027-02-06"></textarea></label>
${years.length ? `<p class="dispatch-warning">${years.join('、')} 年的補班日尚未核對，請自行填入要排除的日期。</p>` : ''}<p><small>平日的國定假日不會自動加入。只要加開日期時，請取消上面的星期。</small></p>
<div class="admin-actions"><button>預覽日期</button></div></form>${trainingState.plan ? trainingPlanCard(trainingState.plan) : ''}</details></section>` : ''}
${edit ? attendanceDue(days) : ''}
<section class="admin-card"><h2>練習日（${days.length}）</h2>${days.length ? `${edit ? `<form class="admin-form" data-form="training-change"><div class="admin-actions"><button type="button" class="subtle" data-action="training-pick" data-id="future">選取未過去的</button><button type="button" class="subtle" data-action="training-pick" data-id="none">清除選取</button><span>已選 <strong data-training-picked>${trainingState.picked.size}</strong> 日</span></div>
<label>對選取的日期<select name="kind">${Object.entries(trainingChanges).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<label data-training-value="moment" hidden>時間<input type="datetime-local" name="moment"></label><label data-training-value="text" hidden>內容（留空即清除）<input name="text" maxlength="500" list="training-venues"></label>
${trainingNotifyBox}<div class="admin-actions"><button>預覽並套用</button></div></form>` : ''}
<ul class="admin-list">${days.map(day => `<li class="training-row">${edit ? `<label class="training-pick"><input type="checkbox" data-training-row="${day.id}" ${trainingState.picked.has(day.id) ? 'checked' : ''}><strong>${dateText(day.practice_date)}</strong></label>` : `<strong>${dateText(day.practice_date)}</strong>`} <span class="admin-tag">${trainingStates[day.state]}</span>${['open', 'finalized'].includes(day.attendance_state) ? ` <span class="admin-tag" data-tone="${day.attendance_state === 'open' ? 'warning' : 'success'}">${attendanceDayTags[day.attendance_state]}</span>` : ''}
<p>${[day.venue && esc(day.venue), day.state === 'not_open' && momentText(day.opens_at) + ' 開放', momentText(day.closes_at) + ' 截止', ['not_open', 'open'].includes(day.state) && !day.auto_notify_from && '不自動通知', day.exception_count && '個別開放 ' + day.exception_count + ' 人', day.notes && esc(day.notes)].filter(Boolean).join(' · ')}</p>
<p>${trainingCounts(day.counts)}</p><div class="admin-actions"><button type="button" class="subtle" data-action="training-day" data-id="${day.id}">查看當日意願</button>${edit && ['open', 'upcoming', 'finalized'].includes(day.attendance_state) ? `<button type="button" class="subtle" data-action="attendance-open" data-id="${day.id}">${{ open: '登記出席', upcoming: '預先登記出席', finalized: '查看出席紀錄' }[day.attendance_state]}</button>` : ''}</div></li>`).join('')}</ul>` : '<p>還沒有練習日。</p>'}</section>
<datalist id="training-venues"><option value="大佳"><option value="三腳渡"><option value="百齡碼頭"></datalist>`;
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
<h2>${dateText(day.practice_date)}意願 <span class="admin-tag">${trainingStates[day.state]}</span></h2><p>${[day.venue && esc(day.venue), momentText(day.closes_at) + ' 截止'].filter(Boolean).join(' · ')}</p>
<p>${trainingCounts(counts)}</p><p><small>這是意願，不是排船或出席紀錄；未填寫不代表參加或不參加。名單請勿轉傳給其他隊員。</small></p>
${edit && members.every(member => !member.response) ? '<div class="admin-actions"><button type="button" class="danger" data-action="training-day-delete">刪除這個練習日</button></div>' : ''}</section>
<section class="admin-card"><div class="admin-form"><label>顯示<select id="training-filter">${Object.entries({ all: '全部', ...trainingLabels }).map(([key, label]) => `<option value="${key}" ${trainingState.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>搜尋編號或暱稱<input id="training-query" type="search" value="${esc(trainingState.query)}"></label></div><div id="training-members"></div></section>`;
  renderTrainingMembers();
}

function trainingMemberEditor(member) {
  const { day } = trainingState.day;
  return `<form class="admin-form" data-form="training-intention" data-id="${esc(member.member_id)}"><label>代填意願<select name="response"><option value="">未填寫</option>${['yes', 'maybe', 'no'].map(key => `<option value="${key}" ${member.response === key ? 'selected' : ''}>${trainingLabels[key]}</option>`).join('')}</select></label>
<label>備註<input name="note" maxlength="200" value="${esc(member.note)}"></label><div class="admin-actions"><button>儲存代填</button></div></form>
${!member.registered ? '<p><small>尚未註冊，只能由幹部代填。</small></p>' : `<form class="admin-form training-next" data-form="training-exception" data-id="${esc(member.member_id)}"><label>限時開放本人填寫到<input type="datetime-local" name="expires_at" required value="${localInput(member.exception_expires_at)}" max="${day.practice_date}T23:59"></label>
<p><small>只有這位隊員會收到通知，其他人不會知道。</small></p><div class="admin-actions"><button>開放</button>${member.exception_expires_at ? `<button type="button" class="danger" data-action="training-exception-revoke" data-id="${esc(member.member_id)}">撤銷開放</button>` : ''}</div></form>`}`;
}

function renderTrainingMembers() {
  const target = document.querySelector('#training-members');
  if (!target) return;
  const query = trainingState.query.trim().toLowerCase();
  const members = trainingState.day.members.filter(member => (trainingState.filter === 'all' || (member.response ?? 'none') === trainingState.filter) &&
    (!query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query)));
  const sides = { L: '左槳', R: '右槳', both: '均可', 'L>R': '左>右', 'R>L': '左<右' };
  const now = new Date().toISOString();
  target.innerHTML = `<p>${members.length} 人</p><ul class="admin-list">${members.map(member => `<li><strong>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</strong> ${trainingChip(member.response ?? 'none')}
${[!member.active && '停用', !member.registered && '未註冊', member.by_staff && '幹部代填', member.exception_expires_at > now && '個別開放到 ' + momentText(member.exception_expires_at)].filter(Boolean).map(text => `<span class="admin-tag">${text}</span>`).join(' ')}
<p>${[sides[member.preference] ?? '槳側未設定', member.weight && member.weight + ' kg', member.updated_at && '更新於 ' + momentText(member.updated_at)].filter(Boolean).join(' · ')}</p>${member.note ? `<p>備註：${esc(member.note)}</p>` : ''}
${can('training') && member.active && trainingState.day.day.status === 'scheduled' ? trainingState.editing === member.member_id ? trainingMemberEditor(member) : `<div class="admin-actions"><button type="button" class="subtle" data-action="training-edit" data-id="${esc(member.member_id)}">代填或個別開放</button></div>` : ''}</li>`).join('')}</ul>`;
}

// 由 shared/admin-router.js 的共用 input／change 事件呼叫。
function trainingAdminInput(target) {
  if (target.id === 'training-query') { trainingState.query = target.value; renderTrainingMembers(); }
}
function trainingAdminChange(target) {
  if (target.id === 'training-filter') { trainingState.filter = target.value; renderTrainingMembers(); }
  if (target.dataset.trainingRow) {
    if (target.checked) trainingState.picked.add(target.dataset.trainingRow); else trainingState.picked.delete(target.dataset.trainingRow);
    document.querySelector('[data-training-picked]').textContent = trainingState.picked.size;
  }
  const form = target.closest?.('form[data-form]');
  if (form?.dataset.form === 'training-season' && target.name === 'mode') for (const field of form.querySelectorAll('[data-training-rule]')) field.hidden = field.dataset.trainingRule !== target.value;
  if (form?.dataset.form === 'training-change' && target.name === 'kind') {
    const kind = { deadline: 'moment', opens: 'moment', venue: 'text', notes: 'text' }[target.value];
    for (const field of form.querySelectorAll('[data-training-value]')) field.hidden = field.dataset.trainingValue !== kind;
  }
}
