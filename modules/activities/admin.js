// 活動管理：一般活動（activity）與賽事（race 或單場賽務）共用入口，伺服器依權限只回傳可管理的活動。
const activityState = { list: null, detail: null, query: '', filter: 'joined' };
const resetActivityView = () => Object.assign(activityState, { list: null, detail: null, query: '', filter: 'joined' });
const activityStatuses = { draft: '草稿', published: '已發布', cancelled: '已取消' };
const activityNotifyBox = '<label class="check"><input type="checkbox" name="notify" checked>通知隊員（站內通知與已啟用的推播；測試時請取消勾選）</label>';
const activityWhenText = item => !item.start_date ? '日期待公布' : dateText(item.start_date) + (item.start_time ? ' ' + item.start_time : '') + (item.end_date && item.end_date !== item.start_date ? ' – ' + dateText(item.end_date) : '') + (item.end_time ? '–' + item.end_time : '');

function activityForm(item, categories, races = []) {
  const field = (name, label, type, value, extra = '') => `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`;
  const kinds = [can('activity') && ['general', '一般活動'], can('race') && ['race', '賽事']].filter(Boolean);
  return `<form class="admin-form" data-form="activity" data-id="${esc(item?.id)}" data-version="${esc(item?.version)}">
${item ? '' : `<label>類型（建立後不能變更）<select name="kind">${kinds.map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
<label data-activity-race ${kinds[0]?.[0] === 'race' ? '' : 'hidden'}>連結既有賽事<select name="race_id"><option value="">不連結，建立新的賽事</option>${races.map(race => `<option value="${race.id}">${esc(race.name)}</option>`).join('')}</select><small>連結後，原名單會成為「已報名」並保留組別與照片；之後不能解除連結。</small></label>`}
<label>名稱<input name="title" maxlength="120" required value="${esc(item?.title)}"></label>
<label>顯示分類（選填）<select name="category_id"><option value="">不分類</option>${categoryOptions(categories, item?.category_id, 'id')}</select></label>
<div class="form-grid">${field('start_date', '開始日期（未定可留空）', 'date', item?.start_date)}${field('start_time', '開始時間', 'time', item?.start_time)}${field('end_date', '結束日期（同一天可留空）', 'date', item?.end_date)}${field('end_time', '結束時間', 'time', item?.end_time)}</div>
${field('venue', '地點（會帶到隊員的手機行事曆，請勿填寫電話或私人聯絡資訊）', 'text', item?.venue, 'maxlength="200"')}
<label>說明<textarea name="description" rows="5" maxlength="3000">${esc(item?.description)}</textarea></label>
${field('registration_opens_at', '報名開放時間（留空＝發布後立即開放）', 'datetime-local', localInput(item?.registration_opens_at))}
${field('registration_closes_at', '報名截止時間（發布前須填）', 'datetime-local', localInput(item?.registration_closes_at))}
${field('modification_closes_at', '取消與重新報名的期限（留空＝與報名截止相同）', 'datetime-local', localInput(item?.modification_closes_at))}
${item?.status === 'published' ? activityNotifyBox.replace('通知隊員', '日期、時間或地點改變時，通知已報名者') + `<label class="check"><input type="checkbox" name="auto_notify" ${item.auto_notify_from ? 'checked' : ''}>自動通知：到達報名開放時間，以及截止前 24 小時提醒還沒回覆的人</label>` : ''}
<div class="admin-actions"><button>${item ? '儲存變更' : '建立草稿'}</button></div></form>`;
}

async function showActivities() {
  if (activityState.detail) return showActivity(activityState.detail.activity.id);
  const panel = document.querySelector('#panel');
  const list = await api('/admin/activities');
  if (!panel.isConnected || session.tab !== 'activities') return;
  activityState.list = list;
  panel.innerHTML = `<section class="admin-card"><h2>活動</h2>${list.activities.length ? `<ul class="admin-list">${list.activities.map(item => `<li><strong>${esc(item.title)}</strong> <span class="admin-tag">${activityStatuses[item.status]}</span>${item.kind === 'race' ? ' <span class="admin-tag">賽事</span>' : ''}${item.category ? ` <span class="admin-tag">${esc(item.category)}</span>` : ''}
<p>${[activityWhenText(item), item.venue && esc(item.venue), item.registration_closes_at && momentText(item.registration_closes_at) + ' 截止', '已報名 ' + item.joined_count + ' 人'].filter(Boolean).join(' · ')}</p>
<div class="admin-actions"><button type="button" data-action="activity-open" data-id="${item.id}">管理</button></div></li>`).join('')}</ul>` : '<p>目前沒有可管理的活動。</p>'}</section>
${can('activity', 'race') ? `<section class="admin-card"><h2>新增活動</h2><p>先建立草稿，再加封面並發布；發布前隊員看不到。</p>${activityForm(null, list.categories, list.unlinked_races)}</section>` : ''}
${can('activity') ? categoryCard('activities', list.categories, '分類只供顯示，不影響活動類型。') : ''}`;
}

// 收費方案。金額只影響之後的報名；已報名但沒有計費的人要另外明確建立應收。
const activityMoney = amount => 'NT$ ' + amount.toLocaleString('en-US');
const activityFeeRow = (option = {}) => `<div class="form-grid" data-fee-option data-id="${esc(option.id)}"><label>方案名稱<input data-fee-name maxlength="60" value="${esc(option.name)}" placeholder="例如：四人房"></label><label>每人金額（元）<input data-fee-amount type="number" min="0" step="1" value="${esc(option.amount)}"></label><button type="button" class="subtle" data-action="activity-fee-remove">移除方案</button></div>`;
function activityFeeCard(item, members) {
  const fee = item.fee;
  const priced = fee?.mode === 'priced';
  const uncharged = priced ? members.filter(member => member.status === 'joined' && member.fee_amount === null) : [];
  const modes = { free: '免費', priced: '收費', pending: '費用待定（可先報名，不產生應收）' };
  return `<section class="admin-card"><h2>費用</h2>${item.status === 'cancelled' ? `<p>${fee ? modes[fee.mode] : '未設定'}</p>` : `<form class="admin-form" data-form="activity-fees" data-version="${fee?.version ?? 0}">
<label>收費方式<select name="mode" data-activity-fee-mode>${fee ? '' : '<option value="">尚未設定（不計費，隊員頁不顯示費用）</option>'}${Object.entries(modes).map(([key, label]) => `<option value="${key}" ${fee?.mode === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<div class="admin-form" data-activity-fee-options ${priced ? '' : 'hidden'}><p><small>只有一種費用就填一個方案。隊員報名時選一項，並記下當時的金額；之後改價或移除方案，不影響已報名的人。</small></p>
<div data-activity-fee-list>${(priced ? fee.options : [{ name: '報名費' }]).map(activityFeeRow).join('')}</div><div class="admin-actions"><button type="button" class="subtle" data-action="activity-fee-add">新增方案</button></div></div>
<div class="admin-actions"><button>儲存收費方式</button></div></form>`}
${uncharged.length && item.status !== 'cancelled' ? `<details class="member-optional"><summary>有 ${uncharged.length} 位已報名但還沒有計費</summary><form class="admin-form" data-form="activity-charges"><p>不會自動追溯收費。確認後才為勾選的人建立應收，之後可在他們的繳費頁看到。</p>
<label>收費方案<select name="fee_option_id">${fee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}｜${activityMoney(option.amount)}</option>`).join('')}</select></label>
<div>${uncharged.map(member => `<label class="check"><input type="checkbox" name="member_ids" value="${esc(member.member_id)}" checked>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</label>`).join('')}</div><div class="admin-actions"><button>建立應收</button></div></form></details>` : ''}
<p><small>這裡只設定價格，不顯示繳款情形；對帳由財務在「繳費管理」處理。</small></p></section>`;
}

async function showActivity(id, detail) {
  const panel = document.querySelector('#panel');
  const next = detail ?? await api('/admin/activities/' + id);
  if (!panel.isConnected || session.tab !== 'activities') return;
  activityState.detail = next;
  const { activity: item, categories, members } = next;
  panel.innerHTML = `<section class="admin-card"><p><button type="button" class="subtle" data-action="activity-back">← 全部活動</button></p>
<h2>${esc(item.title)} <span class="admin-tag">${activityStatuses[item.status]}</span></h2><p>${activityWhenText(item)}${item.venue ? ' · ' + esc(item.venue) : ''}</p>
<div class="admin-form">${activityNotifyBox}${item.status === 'published' ? `<p><small>自動通知（到達開放時間、截止前 24 小時）：${item.auto_notify_from ? '開啟' : '關閉'}，可在「編輯內容」修改。</small></p>` : '<p><small>不勾選時，之後到達報名開放時間與截止前 24 小時也不會自動通知。</small></p>'}</div><div class="admin-actions">${item.status === 'published' ? '<button type="button" class="danger" data-action="activity-status" data-id="cancelled">取消活動</button>' : `<button type="button" data-action="activity-status" data-id="published">${item.status === 'draft' ? '發布' : '恢復舉行'}</button>`}
${item.status === 'draft' ? '<button type="button" class="danger" data-action="activity-delete">刪除草稿</button>' : `<a class="button subtle" href="/activities?id=${item.id}">隊員看到的頁面</a>`}</div>
${item.race_id ? '<p><small>缺件、組別、照片與 CSV 請到「賽事管理」處理；兩邊的名單是同一份。</small></p>' : ''}</section>
<section class="admin-card"><h2>封面（選填）</h2>${item.cover_url ? `<img class="activity-cover" src="${esc(item.cover_url)}" alt="活動封面">` : '<p>未上傳時，隊員頁會顯示預設版面。</p>'}
<div class="admin-form"><label>${item.cover_url ? '更換' : '上傳'}封面（JPG 或 PNG，5MB 以內，建議橫式 16:9；請使用自有或已授權的圖片）<input type="file" data-activity-cover accept="image/jpeg,image/png"></label></div>
${item.cover_url ? '<div class="admin-actions"><button type="button" class="danger" data-action="activity-cover-delete">移除封面</button></div>' : ''}</section>
${item.status === 'cancelled' ? '' : `<section class="admin-card"><details class="member-optional" ${item.status === 'draft' ? 'open' : ''}><summary>編輯內容</summary>${activityForm(item, categories)}</details></section>`}
${activityFeeCard(item, members)}
<section class="admin-card"><h2>報名名單</h2><div class="admin-form">${item.status !== 'cancelled' && item.fee?.mode === 'priced' && item.fee.options.length > 1 ? `<label>代為報名時的收費方案<select id="activity-join-fee"><option value="">請選擇</option>${item.fee.options.map(option => `<option value="${esc(option.id)}">${esc(option.name)}｜${activityMoney(option.amount)}</option>`).join('')}</select></label>` : ''}<label>顯示<select id="activity-filter">${Object.entries({ joined: '已報名', declined: '不參加', none: '未回覆', all: '全部' }).map(([key, label]) => `<option value="${key}" ${activityState.filter === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>搜尋編號或暱稱<input id="activity-query" type="search" value="${esc(activityState.query)}"></label></div><div id="activity-members"></div></section>`;
  renderActivityMembers();
}

function renderActivityMembers() {
  const target = document.querySelector('#activity-members');
  if (!target) return;
  const { activity: item, members } = activityState.detail;
  const query = activityState.query.trim().toLowerCase();
  const shown = members.filter(member => (activityState.filter === 'all' || (member.status ?? 'none') === activityState.filter) &&
    (!query || (String(member.serial_no).padStart(3, '0') + ' ' + member.nickname + ' ' + member.name).toLowerCase().includes(query)));
  const chip = { joined: ['yes', '已報名'], declined: ['no', '不參加'] };
  target.innerHTML = `<p>${shown.length} 人</p><ul class="admin-list">${shown.map(member => { const [tone, text] = chip[member.status] ?? ['none', '未回覆']; return `<li><strong>#${String(member.serial_no).padStart(3, '0')} ${esc(member.nickname || member.name)}</strong> <span class="training-chip" data-response="${tone}">${text}</span>
${[!member.active && '停用', !member.registered && '未註冊', member.by_staff && '幹部登記', member.status === 'joined' && member.fee_amount !== null && esc(member.fee_option_name) + ' ' + activityMoney(member.fee_amount)].filter(Boolean).map(label => `<span class="admin-tag">${label}</span>`).join(' ')}${member.updated_at ? `<p>更新於 ${momentText(member.updated_at)}</p>` : ''}
${item.status === 'cancelled' ? '' : `<div class="admin-actions">${member.status !== 'joined' ? member.active ? `<button type="button" class="subtle" data-action="activity-join" data-id="${esc(member.member_id)}">代為報名</button>` : '' : `<button type="button" class="subtle" data-action="activity-decline" data-id="${esc(member.member_id)}">取消報名</button>`}</div>`}</li>`; }).join('')}</ul>`;
}

// 由 shared/admin-router.js 的共用 input／change 事件呼叫。
function activityAdminInput(target) {
  if (target.id === 'activity-query') { activityState.query = target.value; renderActivityMembers(); }
}
async function activityAdminChange(target) {
  if (target.id === 'activity-filter') { activityState.filter = target.value; renderActivityMembers(); }
  if (target.matches?.('[data-activity-fee-mode]')) target.form.querySelector('[data-activity-fee-options]').hidden = target.value !== 'priced';
  const form = target.closest?.('form[data-form="activity"]');
  if (form && target.name === 'kind') form.querySelector('[data-activity-race]').hidden = target.value !== 'race';
  if (form && target.name === 'race_id' && target.value && !form.elements.title.value) form.elements.title.value = activityState.list.unlinked_races.find(race => race.id === target.value).name;
  if (target.matches?.('[data-activity-cover]') && target.files.length) {
    const data = new FormData();
    data.append('file', target.files[0]);
    target.disabled = true;
    message('封面上傳中…');
    try { await showActivity(null, await apiForm('/admin/activities/' + activityState.detail.activity.id + '/cover', data)); message('封面已更新。'); }
    catch (error) { target.disabled = false; target.value = ''; await handleError(error); }
  }
}
