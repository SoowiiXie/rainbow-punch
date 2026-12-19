'use strict';

const app = document.querySelector('#app');
const flash = document.querySelector('#flash');
const campaignAdmin = document.body.dataset.theme === 'campaign';
const audienceOptions = [['shared','共用公告'],['official','僅正式版'],['campaign','僅競選版']];
const labels = ['練習通知', '隊務公告', '聚餐活動', '新生招募', '其他'];
const events = {
  'account.bootstrap': '初始化超級管理員', 'account.created': '新增職位帳號',
  'account.username_changed': '修改職位登入帳號', 'account.position_changed': '修改職位名稱', 'account.role_changed': '修改權限',
  'account.enabled': '啟用帳號', 'account.disabled': '停用帳號',
  'account.password_reset': '重設密碼', 'account.password_changed': '修改密碼',
  'race.created': '新增賽事草稿', 'race.updated': '修改賽事草稿',
  'race_field.created': '新增賽事欄位', 'race_field.updated': '修改賽事欄位', 'race_field.deleted': '刪除賽事欄位',
  'race_entry.created': '加入報名名單', 'race_entry.updated': '修改報名名單', 'race_entry.removed': '移出報名名單', 'race_entry.processed': '修改報名處理狀態', 'race_field_value.updated': '更新補件值',
  'member_profile.updated': '更新隊員賽務資料',
  'race_link.created': '產生隊員限時連結', 'race_link.revoked': '撤銷隊員限時連結',
  'race_demo.seeded': '建立測試賽事與隊員', 'race_officers.updated': '指派賽務',
  'race_export.created': '匯出賽事名單', 'race_attachment.uploaded': '上傳參賽個人照片', 'race_attachment.deleted': '刪除參賽個人照片', 'race_supplements.purged': '清除賽事補件資料', 'member_race_data.purged': '清除隊員賽務資料', 'race.submitted': '標記賽事已送件', 'race.submission_cleared': '取消賽事送件標記',
  'notice.created': '新增公告', 'notice.updated': '修改公告', 'notice.deleted': '刪除公告',
  'dispatch.member': '儲存隊員', 'dispatch.practice': '儲存練習場次', 'dispatch.boat': '儲存船次',
  'dispatch.import': '匯入船次', 'dispatch.publish': '發布排船', 'dispatch.unpublish': '取消公告排船',
  'dispatch.privacy': '修改排船公開設定', 'dispatch.sheet': '設定試算表來源', 'dispatch.delete': '刪除排船草稿資料',
  'river.seeded': '初始化攝影機來源', 'river.created': '新增攝影機', 'river.updated': '修改攝影機',
  'notice.published': '開啟公告發布', 'notice.hidden': '隱藏公告', 'theme.updated': '更新首頁主題',
};
function initialAdminTab() {
  const params = new URLSearchParams(location.search);
  if (params.has('river')) return 'river';
  if (params.has('export')) return 'export';
  if (params.get('tab') === 'members') return 'members';
  if (params.has('dispatch') || params.has('import')) return 'dispatch';
  const tab = params.get('admin');
  return ['dispatch','river','notices','races','members','member-list','accounts','audit','export','theme','password'].includes(tab) ? tab : 'notices';
}

const session = { account: null, tab: initialAdminTab(), notices: [], accounts: [], cameras: [], races: [], raceFields: [], raceFieldRaceId: null, raceEntries: [], raceMembers: [], raceEntryRaceId: null, raceLinks: [], raceLinkOnce: null, raceAccounts: [], memberProfiles: [], memberListQuery: '', memberListStatus: 'all', memberListPage: 1 };
const roleName = role => role === 'super' ? '超級管理員' : '一般管理員';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function apiForm(path, formData) {
  const response = await fetch('/api' + path, { method: 'POST', credentials: 'same-origin',
    cache: 'no-store', body: formData });
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error ?? '操作失敗。');
  return body;
}

async function api(path, method = 'GET', payload) {
  const config = { method, credentials: 'same-origin', cache: 'no-store' };
  if (method !== 'GET') {
    config.headers = { 'Content-Type': 'application/json' };
    config.body = JSON.stringify(payload ?? {});
  }
  const response = await fetch('/api' + path, config);
  const body = await response.json();
  if (!response.ok) throw new ApiError(response.status, body.error ?? '操作失敗。');
  return body;
}

function inlineStatus(target, text = '', kind = 'neutral') {
  if (!target) return;
  target.textContent = text;
  target.dataset.tone = kind;
}

function statusIn(container) {
  if (!container) return flash;
  let target = container.querySelector(':scope > [data-inline-status]');
  if (!target) {
    target = document.createElement('div');
    target.dataset.inlineStatus = '';
    target.setAttribute('role', 'status');
    container.prepend(target);
  }
  return target;
}

function setRaceEntryStatus(entryId, kind, text, tone = 'success') {
  const target = [...document.querySelectorAll('[data-race-entry-status]')]
    .find(element => element.dataset.raceEntryStatus === kind + ':' + entryId);
  if (target) inlineStatus(target, text, tone);
}

function message(text = '', error = false, target) {
  if (!text) {
    inlineStatus(flash);
    if (target) inlineStatus(target);
    return;
  }
  const panel = document.querySelector('#panel');
  inlineStatus(target?.isConnected ? target : statusIn(panel?.querySelector('.admin-card') ?? panel), text, error ? 'error' : 'success');
}

function passwordInput(name, label, type = 'new-password') {
  return `<label>${label}<input name="${name}" type="password" autocomplete="${type}" maxlength="128" ${type === 'new-password' ? 'minlength="4"' : ''} required></label>`;
}

function usernameInput(autocomplete = 'off', value = '') {
  return `<label>職位帳號<input name="username" value="${esc(value)}" autocomplete="${autocomplete}" autocapitalize="none" maxlength="32" required></label>`;
}

function showLogin() {
  document.body.classList.remove('admin-signed-in');
  session.account = null;
  session.tab = initialAdminTab();
  session.cameras = [];
  session.races = [];
  session.raceFields = [];
  session.raceFieldRaceId = null;
  session.raceEntries = [];
  session.raceMembers = [];
  session.raceEntryRaceId = null;
  session.raceLinks = [];
  session.raceLinkOnce = null;
  session.raceAccounts = [];
  session.memberProfiles = [];
  session.memberListQuery = '';
  session.memberListStatus = 'all';
  session.memberListPage = 1;
  resetDispatchView();
  const setup = new URLSearchParams(location.search).has('setup');
  app.innerHTML = `<section class="admin-card auth-card"><h2>${setup ? '首次設定' : '職位帳號登入'}</h2>
<form data-form="${setup ? 'setup' : 'login'}" class="admin-form">
${setup ? '<label>一次性設定碼<input name="code" type="password" autocomplete="off" maxlength="128" required></label>' : ''}
${usernameInput(setup ? 'off' : 'username')}
${passwordInput('password', setup ? '初始密碼（至少 4 字元）' : '密碼', setup ? 'new-password' : 'current-password')}
<div><button>${setup ? '建立超級管理員' : '登入'}</button></div></form></section>`;
}

function showPassword() {
  const mandatory = session.account.mustChange;
  document.querySelector('#panel').innerHTML = `<section class="admin-card auth-card"><h2>修改密碼</h2>
${mandatory ? '<p>請先修改初始或重設密碼，再重新登入。</p>' : ''}
<form data-form="password" class="admin-form">${passwordInput('current', '目前密碼', 'current-password')}
${passwordInput('password', '新密碼（至少 4 字元）')}${passwordInput('confirm', '再次輸入新密碼')}
<div><button>更新密碼</button></div></form></section>`;
}

function adminTabs(account) {
  const tabs = [
    ['notices', '公告管理', 'M3 9v4h4l9 4V5L7 9H3Zm4 4 2 6h3l-2-5m9-5 2-2m-2 6 2 2'],
    ['dispatch', '排船管理', 'M3 14h18l-4 5H7l-4-5Zm9 0V4l6 7h-6M4 22c2-1 3-1 5 0 2-1 4-1 6 0 2-1 3-1 5 0'],
    ['river', '攝影機管理', 'M3 6h12v12H3zM15 10l6-3v10l-6-3'],
    ['races', '賽事管理', 'M4 5h16v16H4zM4 9h16M8 3v4m8-4v4M8 14h8m-8 3h5'],
  ];
  if (account.role === 'super') tabs.push(
    ['members', '隊員資料', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0'],
    ['member-list', '隊員清單', 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01'],
    ['accounts', '職位帳號', 'M4 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm5 6a4 4 0 0 1 3 4v2'],
    ['audit', '操作紀錄', 'M7 4H4v16h16V4h-3M8 3h8v4H8zm0 9h8m-8 4h8'],
    ['theme', '首頁主題', 'M3 11l9-8 9 8M6 10v10h12V10m-8 10v-5h4v5'],
    ['export', '完整資料匯出', 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5'],
  );
  return tabs;
}

function adminLocation(tab) {
  const url = new URL(location.href);
  for (const key of ['river','export','dispatch','import','admin','tab']) url.searchParams.delete(key);
  if (tab === 'dispatch') {
    url.searchParams.set('dispatch','1');
    if (dispatch.tab !== 'boats') url.searchParams.set('tab',dispatch.tab);
  } else if (['river','export'].includes(tab)) url.searchParams.set(tab,'1');
  else if (tab !== 'notices') url.searchParams.set('admin',tab);
  return url;
}

function rememberAdminLocation() {
  history.replaceState(null, '', adminLocation(session.tab));
}

function adminHref(tab) {
  const url = adminLocation(tab);
  return esc(url.pathname + url.search);
}

function showShell() {
  document.body.classList.add('admin-signed-in');
  const { account, tab } = session;
  const tabs = adminTabs(account);
  const toolbar = `<div class="admin-navigation">
    <div class="admin-navigation-heading"><strong>${account.mustChange ? '修改初始密碼' : tab === 'password' ? '修改密碼' : '管理功能'}</strong>
    <details class="admin-account"><summary><span>${esc(account.position)}</span><span class="sr-only">帳號選單</span></summary>
    <div class="admin-account-menu"><p>${roleName(account.role)}</p>
    ${account.mustChange ? '' : `<a data-admin-tab="password" href="${adminHref('password')}"${tab === 'password' ? ' aria-current="page"' : ''}>修改密碼</a>`}
    <button type="button" data-action="logout">登出</button></div></details></div>
    ${account.mustChange ? '' : `<nav class="admin-sections" aria-label="管理功能">${tabs.map(([key,title,icon]) => {
      return `<a data-admin-tab="${key}" href="${adminHref(key)}"${tab === key ? ' aria-current="page"' : ''}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon}"/></svg>
      <span>${title}</span></a>`;
    }).join('')}</nav>`}
    </div>`;
  app.innerHTML = toolbar + '<div id="panel"></div>';
}

async function changeAdminTab(next) {
  if (!session.account || session.account.mustChange || next === session.tab) return;
  if (next !== 'password' && !adminTabs(session.account).some(([key]) => key === next)) return;
  stashDispatchImport(document.querySelector('[data-dispatch-root]'));
  message();
  session.tab = next;
  history.pushState(null, '', adminLocation(next));
  const loading = refresh();
  document.querySelector(next === 'password' ? '.admin-account summary' : '.admin-sections [aria-current="page"]')?.focus({ preventScroll:true });
  await loading;
}

function noticeForm(notice = {}) {
  return `<form data-form="notice" data-id="${esc(notice.id)}" class="admin-form">
<label>標題<input name="title" maxlength="120" required value="${esc(notice.title)}"></label>
<label>內文<textarea name="body" rows="5" maxlength="3000" required>${esc(notice.body)}</textarea></label>
<div class="form-grid"><label>類型<select name="category">${labels.map(label => `<option ${notice.category === label ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>發布日期<input name="publish_date" type="date" required value="${esc(notice.publish_date || today())}"></label></div>
<label>適用主題<select name="audience">${audienceOptions.map(([value,label]) => `<option value="${value}"${notice.audience === value ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
<div class="form-grid"><label>外部連結<input name="link_url" type="url" maxlength="1500" placeholder="https://" value="${esc(notice.link_url)}"></label>
<label>連結按鈕文字<input name="link_label" maxlength="60" value="${esc(notice.link_label)}"></label></div>
<div class="form-grid"><label class="check"><input name="pinned" type="checkbox" ${notice.pinned ? 'checked' : ''}>置頂</label>
<label class="check"><input name="visible" type="checkbox" ${notice.visible ? 'checked' : ''}>顯示於首頁</label></div>
<small>顯示中的公告會於發布日期到達後登上首頁。</small>
<div class="admin-actions"><button>${notice.id ? '儲存變更' : '新增公告'}</button>
${notice.id ? '<button type="button" class="subtle" data-action="clear-notice">取消編輯</button>' : ''}</div></form>`;
}

async function showNotices() {
  const panel = document.querySelector('#panel');
  const { notices } = await api('/admin/notices');
  if (!panel.isConnected) return;
  session.notices = notices;
  panel.innerHTML = `<section class="admin-card" id="editor"><h2>新增公告</h2>${noticeForm()}</section>
<section class="admin-card"><h2>公告列表</h2>${session.notices.length ? `<ul class="admin-list">${session.notices.map(n => `<li>
<strong>${esc(n.title)}</strong><p>${esc(n.category)} · ${esc(audienceOptions.find(([value]) => value === n.audience)?.[1])} · ${esc(n.publish_date)} · ${n.visible ? (n.publish_date <= today() ? '公開' : '預定發布') : '隱藏'}${n.pinned ? ' · 置頂' : ''}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-notice" data-id="${n.id}">編輯</button>
<button type="button" class="danger" data-action="delete-notice" data-id="${n.id}">刪除</button></div></li>`).join('')}</ul>` : '<p>還沒有公告。</p>'}</section>`;
}

function editNotice(notice) {
  const editor = document.querySelector('#editor');
  editor.innerHTML = `<h2>${notice.id ? '編輯公告' : '新增公告'}</h2>${noticeForm(notice)}`;
  editor.querySelector('input').focus();
}

const raceDeadlines = [
  ['interest_deadline', '隊內報名截止'],
  ['supplement_deadline', '隊內補件截止'],
  ['official_deadline', '官方送件截止'],
];

function raceForm(race = {}) {
  return `<form class="admin-form" data-form="race" data-id="${esc(race.id)}" data-version="${esc(race.version)}">
<label>賽事名稱<input name="name" maxlength="120" required value="${esc(race.name)}"></label>
<div class="form-grid">${raceDeadlines.map(([key,label]) =>
    `<label>${label}<input name="${key}" type="datetime-local" value="${esc(race[key])}"></label>`).join('')}</div>
<small>截止時間均為台灣時間；簡章尚未公布時可留白。草稿不會公開或接受報名。</small>
<div class="admin-actions"><button>${race.id ? '儲存變更' : '新增草稿'}</button>
${race.id ? '<button class="subtle" type="button" data-action="clear-race">取消編輯</button>' : ''}</div></form>`;
}

function raceOfficerForm(race) {
  const assigned = new Set((race.officers ?? []).map(officer => officer.account_id));
  return `<form class="admin-form" data-form="race-officers" data-id="${esc(race.id)}">
<p>指派賽務（一般管理員）：被指派者只能處理這場賽事的報名名單、補件、連結、匯出與送件。</p>
${session.raceAccounts.length ? session.raceAccounts.map(account =>
  `<label class="check"><input type="checkbox" name="account_ids" value="${esc(account.id)}" ${assigned.has(account.id) ? 'checked' : ''}>${esc(account.position)}（${esc(account.username)}）</label>`).join('')
  : '<p>還沒有啟用中的一般管理員帳號，請先到職位帳號建立。</p>'}
<div class="admin-actions"><button class="subtle">儲存賽務指派</button></div></form>`;
}

function raceSubmissionForm(race) {
  return `<form class="admin-form" data-form="race-submission" data-id="${esc(race.id)}" data-version="${esc(race.version)}">
<p>${race.submitted_at ? '已送件：' + esc(race.submitted_at.replace('T', ' ').slice(0, 16)) : '尚未標記送件'}</p>
<label>送件備註（證明連結或說明）<input name="submission_note" maxlength="1000" value="${esc(race.submission_note)}"></label>
<div class="admin-actions">${race.submitted_at
  ? '<button class="subtle" name="submitted" value="1">更新送件備註</button><button class="danger" name="submitted" value="0">取消送件標記</button>'
  : '<button class="subtle" name="submitted" value="1">標記已送件</button>'}</div></form>`;
}

async function showRaces() {
  const panel = document.querySelector('#panel');
  const { races, accounts } = await api('/admin/races');
  if (!panel.isConnected || session.tab !== 'races') return;
  session.races = races;
  session.raceAccounts = accounts ?? [];
  const isSuper = session.account?.role === 'super';
  panel.innerHTML = `${isSuper ? `<section class="admin-card" id="race-editor"><h2>新增賽事草稿</h2>${raceForm()}</section>
<section class="admin-card"><h2>實測用測試資料</h2>
<p>一鍵建立「範例賽事（測試）」、範例欄位與停用的「測試隊員」（合成資料，已勾入報名名單，缺件只剩參賽組別），可直接實測欄位設定、報名名單與補件連結。重複按不會重複建立；測試隊員已停用並標記測試，不參與排船。賽事目前沒有刪除功能，測試後可把隊員移出名單、刪除欄位。</p>
<div class="admin-actions"><button class="subtle" type="button" data-action="seed-race-demo">建立測試賽事與隊員</button></div></section>` : ''}
<section class="admin-card"><h2>${isSuper ? '賽事草稿列表' : '我被指派的賽事'}</h2>${races.length ? `<ul class="admin-list">${races.map(race => `<li>
<strong>${esc(race.name)}</strong><p>草稿${race.submitted_at ? ' · 已送件' : ''}</p>
${raceDeadlines.map(([key,label]) => `<p>${label}：${race[key] ? esc(race[key].replace('T', ' ')) : '尚未設定'}</p>`).join('')}
<p>賽務：${race.officers?.length ? race.officers.map(officer => esc(officer.position) + '（' + esc(officer.username) + '）').join('、') : '尚未指派'}</p>
<div class="admin-actions">${isSuper ? `<button class="subtle" type="button" data-action="edit-race" data-id="${esc(race.id)}">編輯</button>
` : ''}
<button class="subtle" type="button" data-action="race-entries" data-id="${esc(race.id)}">報名名單</button>
<a class="button subtle" href="/api/admin/races/${esc(race.id)}/export" download>匯出已核對 CSV</a>
<a class="button subtle" href="/api/admin/races/${esc(race.id)}/export?include_pending=1" download>含待確認匯出</a></div>
${isSuper ? raceOfficerForm(race) : ''}${raceSubmissionForm(race)}</li>`).join('')}</ul>` : `<p>${isSuper ? '還沒有賽事草稿。' : '還沒有被指派的賽事，請聯絡超級管理員指派。'}</p>`}</section>`;
}

function editRace(race = {}) {
  const editor = document.querySelector('#race-editor');
  editor.innerHTML = `<h2>${race.id ? '編輯賽事草稿' : '新增賽事草稿'}</h2>${raceForm(race)}`;
  editor.querySelector('input').focus();
}

const raceFieldTypes = [
  ['text', '單行文字'], ['textarea', '多行文字'], ['number', '數字'],
  ['date', '日期'], ['select', '下拉選單'], ['checkbox', '勾選'],
];
const raceFieldTypeName = type => raceFieldTypes.find(([value]) => value === type)?.[1] ?? type;

function raceFieldForm(field = {}) {
  const options = Array.isArray(field.options) ? field.options.join('\n') : '';
  return `<form class="admin-form" data-form="race-field" data-id="${esc(field.id)}" data-version="${esc(field.version)}">
<label>欄位名稱<input name="label" maxlength="80" required value="${esc(field.label)}"></label>
<div class="form-grid"><label>欄位類型<select name="field_type">${raceFieldTypes.map(([value, label]) =>
    `<option value="${value}" ${field.field_type === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>排序<input name="sort_order" type="number" min="0" max="9999" step="1" value="${esc(field.sort_order ?? '')}" placeholder="留白自動排最後"></label>
<label>永久資料帶入<select name="profile_source"><option value="">不帶入，隊員補件</option>${[['name','姓名'],['nickname','暱稱'],['contact','聯絡電話'],['emergency_name','緊急聯絡人'],['emergency_phone','緊急聯絡人電話'],['emergency_contact','緊急聯絡人＋電話（舊合併）'],['birthday','生日'],['weight','體重'],['preference','慣用槳側']].map(([value,label]) => `<option value="${value}" ${field.profile_source === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>
<label class="check"><input type="checkbox" name="required" ${field.required ? 'checked' : ''}>必填</label>
<label>下拉選項（每行一項，僅下拉選單需要）<textarea name="options" rows="4" maxlength="4000">${esc(options)}</textarea></label>
<small>這裡只設定欄位定義，不收集報名資料；正式欄位待核准的空白報名表確認。</small>
<div class="admin-actions"><button>${field.id ? '儲存變更' : '新增欄位'}</button>
${field.id ? '<button class="subtle" type="button" data-action="clear-race-field">取消編輯</button>' : ''}</div></form>`;
}

async function showRaceFields(raceId = session.raceFieldRaceId) {
  const panel = document.querySelector('#panel');
  const race = session.races.find(item => item.id === raceId);
  const { fields } = await api('/admin/races/' + raceId + '/fields');
  if (!panel.isConnected || session.tab !== 'races') return;
  session.raceFieldRaceId = raceId;
  session.raceFields = fields;
  panel.innerHTML = `<section class="admin-card" id="race-field-editor"><h2>${esc(race?.name ?? '賽事')}｜欄位設定</h2>${raceFieldForm()}
<div class="admin-actions"><button class="subtle" type="button" data-action="back-races">回賽事列表</button></div></section>
<section class="admin-card"><h2>欄位列表</h2>${fields.length ? `<ul class="admin-list">${fields.map((field, index) => `<li>
<strong>${esc(field.label)}</strong><p>${esc(raceFieldTypeName(field.field_type))}${field.required ? ' · 必填' : ' · 選填'} · 排序 ${esc(field.sort_order)}</p>
${field.profile_source ? `<p>由永久資料帶入：${esc(field.profile_source)}</p>` : ''}${field.options?.length ? `<p>選項：${field.options.map(esc).join('、')}</p>` : ''}
<div class="admin-actions"><button class="subtle" type="button" data-action="edit-race-field" data-id="${esc(field.id)}">編輯</button>
<button class="subtle" type="button" data-action="move-race-field" data-id="${esc(field.id)}" data-direction="-1" ${index === 0 ? 'disabled' : ''}>上移</button>
<button class="subtle" type="button" data-action="move-race-field" data-id="${esc(field.id)}" data-direction="1" ${index === fields.length - 1 ? 'disabled' : ''}>下移</button>
<button class="danger" type="button" data-action="delete-race-field" data-id="${esc(field.id)}">刪除</button></div></li>`).join('')}</ul>` : '<p>還沒有設定欄位。</p>'}</section>`;
}

function editRaceField(field = {}) {
  const editor = document.querySelector('#race-field-editor');
  const race = session.races.find(item => item.id === session.raceFieldRaceId);
  editor.innerHTML = `<h2>${esc(race?.name ?? '賽事')}｜${field.id ? '編輯欄位' : '欄位設定'}</h2>${raceFieldForm(field)}
<div class="admin-actions"><button class="subtle" type="button" data-action="back-races">回賽事列表</button></div>`;
  editor.querySelector('input').focus();
}

const raceProcessingStatuses = [['pending', '待處理'], ['confirmed', '已確認'], ['rejected', '不受理']];
const raceStatusName = (options, value) => options.find(([key]) => key === value)?.[1] ?? value;
const staleWarning = updatedAt => {
  if (!updatedAt) return '⚠ 賽務資料尚未登錄';
  const months = (Date.now() - Date.parse(updatedAt)) / 2629800000;
  if (months >= 36) return '⚠ 超過三年沒更新';
  if (months >= 24) return '⚠ 超過兩年沒更新';
  if (months >= 12) return '⚠ 超過一年沒更新';
  if (months >= 6) return '⚠ 超過半年沒更新';
  return '';
};
const raceMemberName = member => member.nickname ? member.nickname + '（' + member.name + '）' : member.name;

function raceEntryForm() {
  return `<form class="admin-form" data-form="race-entry">
<p>輸入編號、綽號或姓名搜尋，勾選要報名的隊員（含備取）。缺的資料再請隊員用限時連結補齊。</p>
<label>搜尋隊員<input id="race-member-query" type="search" placeholder="編號、綽號或姓名"></label>
<div id="race-member-picker">${raceMemberPicker()}</div>
<div class="admin-actions"><button>儲存報名名單</button></div></form>`;
}

function raceMemberPicker(query = '') {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  const matches = session.raceMembers.filter(member => member.enrolled || !q ||
    String(member.serial_no ?? '').includes(q) ||
    String(member.serial_no ?? '').padStart(3, '0').includes(q) ||
    (member.nickname ?? '').toLowerCase().includes(q) ||
    (member.name ?? '').toLowerCase().includes(q));
  if (!matches.length) return '<p>找不到符合的隊員。</p>';
  return matches.map(member => `<label class="check"><input type="checkbox" name="member_ids" value="${esc(member.id)}" ${member.enrolled ? 'checked' : ''}>#${esc(String(member.serial_no ?? '').padStart(3, '0'))} ${esc(raceMemberName(member))}${member.active ? '' : '（停用）'}</label>`).join('');
}

function raceValueInput(field) {
  const name = 'field_' + field.field_id;
  if (field.field_type === 'textarea') return `<textarea name="${name}" rows="3" maxlength="5000">${esc(field.value ?? '')}</textarea>`;
  if (field.field_type === 'select') return `<select name="${name}"><option value="">請選擇</option>${field.options.map(option => `<option value="${esc(option)}" ${option === field.value ? 'selected' : ''}>${esc(option)}</option>`).join('')}</select>`;
  if (field.field_type === 'checkbox') return `<input type="checkbox" name="${name}" value="1" ${field.value === '1' ? 'checked' : ''}>`;
  const type = field.field_type === 'number' ? 'number' : field.field_type === 'date' ? 'date' : 'text';
  return `<input type="${type}" name="${name}" maxlength="1000" value="${esc(field.value ?? '')}">`;
}

async function showRaceEntries(raceId = session.raceEntryRaceId) {
  const panel = document.querySelector('#panel');
  const race = session.races.find(item => item.id === raceId);
  const [{ entries, members }, { links }] = await Promise.all([
    api('/admin/races/' + raceId + '/entries'), api('/admin/races/' + raceId + '/links')]);
  if (!panel.isConnected || session.tab !== 'races') return;
  session.raceEntryRaceId = raceId;
  session.raceEntries = entries;
  session.raceMembers = members;
  session.raceLinks = links;
  const isSuper = session.account?.role === 'super';
  panel.innerHTML = `<section class="admin-card" id="race-entry-editor"><h2>${esc(race?.name ?? '賽事')}｜報名名單</h2>${raceEntryForm()}
${isSuper ? '<p>保留期限到期後，可清除本場全部補件值與參賽個人照片（名單、欄位與永久資料保留）。</p><div class="admin-actions"><button class="danger" type="button" data-action="purge-race-supplements">清除本場補件資料</button></div>' : ''}
<div class="admin-actions"><button class="subtle" type="button" data-action="back-races">回賽事列表</button></div></section>
<section class="admin-card"><h2>報名隊員與缺件</h2>${entries.length ? `<ul class="admin-list">${entries.map(entry => `<li>
<strong>${esc(raceMemberName({ name: entry.member_name, nickname: entry.member_nickname }))}</strong>
<p>處理：${esc(raceStatusName(raceProcessingStatuses, entry.processing_status))} · ${entry.missing.length ? '⚠ 資料不全，尚缺：' + esc(entry.missing.join('、')) : '必填欄位已齊全'}${entry.attachments?.length ? '' : ' · ⚠ 缺參賽個人照片'}${staleWarning(entry.profile.updated_at) ? ' · ' + staleWarning(entry.profile.updated_at) : ''}</p>
<p>永久資料：聯絡電話${entry.profile.contact ? '已填' : '未填'} · 緊急聯絡人${entry.profile.emergency_contact_name ? '已填' : '未填'} · 緊急聯絡人電話${entry.profile.emergency_contact_phone ? '已填' : '未填'} · 生日${entry.profile.birthday ? '已填' : '未填'}</p>
<form class="admin-form" data-form="race-entry-values" data-id="${esc(entry.id)}">
${entry.fields.map(field => `<label>${esc(field.label)}${field.required ? '（必填）' : '（選填）'}${field.missing ? ' · 缺件' : ''}${field.checked_at ? ' · 已核對' : ''}${raceValueInput(field)}</label>`).join('')}
<label class="check"><input type="checkbox" name="checked">標記已核對</label>
<div class="admin-actions"><button>儲存補件值（幹部代填）</button></div></form>
<p>參賽個人照片：${entry.attachments?.length ? '' : '尚無'}</p>
${entry.attachments?.length ? `<ul class="admin-list">${entry.attachments.map(item => `<li><strong>${esc(item.filename)}</strong>
<p>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · 上傳：${esc(item.uploaded_by)}</p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" alt="${esc(item.filename)} 預覽" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}" download>下載參賽個人照片</a>
<button class="danger" type="button" data-action="delete-race-attachment" data-id="${esc(item.id)}" data-entry-id="${esc(entry.id)}">刪除參賽個人照片</button></div></li>`).join('')}</ul>` : ''}
<form class="admin-form" data-form="race-attachment-upload" data-id="${esc(entry.id)}">
<label>${entry.attachments?.length ? '更換參賽個人照片（選新檔案取代目前照片）' : '上傳參賽個人照片'}（JPG、PNG 或 PDF，5MB 以內，選完自動上傳）<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" required></label>
</form>
<div data-inline-status data-race-entry-status="attachment:${esc(entry.id)}" role="status" aria-live="polite"></div>
<form class="admin-form" data-form="race-entry-process" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}" data-current-status="${esc(entry.processing_status)}">
<label>處理狀態（選完自動儲存）<select name="processing_status">${raceProcessingStatuses.map(([value, label]) =>
  `<option value="${value}" ${entry.processing_status === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<div data-inline-status data-race-entry-status="process:${esc(entry.id)}" role="status" aria-live="polite"></div>
<div class="admin-actions"><button class="danger" type="button" data-action="remove-race-entry" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}">移出名單</button></div></form></li>`).join('')}</ul>` : '<p>還沒有報名隊員，請在上方勾選。</p>'}</section>
<section class="admin-card"><h2>隊員補件限時連結</h2>
<p>一人一場專屬連結，隊員點開只填自己的缺件欄位，不需辦帳號；請用已確認的管道私下傳給隊員，不要公開張貼。重新產生會撤銷該隊員先前的連結。</p>
${session.raceLinkOnce ? `<form class="admin-form"><label>新連結（只顯示這一次，請立即複製傳給隊員）
<input id="race-link-once" readonly value="${esc(session.raceLinkOnce)}"></label>
<div class="admin-actions"><button type="button" data-action="copy-race-link">複製連結</button></div></form>` : ''}
<form class="admin-form" data-form="race-link">
<div class="form-grid"><label>隊員<select name="member_id" required>${members.map(member =>
    `<option value="${esc(member.id)}">${esc(raceMemberName(member))}${member.active ? '' : '（停用）'}</option>`).join('')}</select></label>
<label>有效天數<input name="days" type="number" min="1" max="30" value="7" required></label></div>
<div class="admin-actions"><button>產生補件連結</button></div></form>
${links.length ? `<ul class="admin-list">${links.map(link => `<li>
<strong>${esc(raceMemberName({ name: link.member_name, nickname: link.member_nickname }))}</strong>
<p>${{ active: '有效', expired: '已過期', revoked: '已撤銷' }[link.status] ?? esc(link.status)} · 到期：${esc(link.expires_at.replace('T', ' ').slice(0, 16))}${link.last_used_at ? ' · 最後使用：' + esc(link.last_used_at.replace('T', ' ').slice(0, 16)) : ''}</p>
${link.status === 'active' ? `<div class="admin-actions"><button class="danger" type="button" data-action="revoke-race-link" data-id="${esc(link.id)}">撤銷連結</button></div>` : ''}
</li>`).join('')}</ul>` : '<p>還沒有產生過連結。</p>'}</section>`;
}

function memberProfileForm(member = {}) {
  return `<form class="admin-form" data-form="member-profile" data-id="${esc(member.member_id)}" data-version="${esc(member.version ?? 0)}" data-member-version="${esc(member.member_version)}">
<div class="form-grid"><label>姓名<input name="name" maxlength="100" value="${esc(member.name)}" placeholder="賽務姓名"></label>
<label>聯絡電話<input name="contact" maxlength="200" value="${esc(member.contact)}" placeholder="手機號碼"></label>
<label>緊急聯絡人<input name="emergency_contact_name" maxlength="100" value="${esc(member.emergency_contact_name)}" placeholder="姓名"></label>
<label>緊急聯絡人電話<input name="emergency_contact_phone" maxlength="40" value="${esc(member.emergency_contact_phone)}" placeholder="電話"></label>
<label>生日<input name="birthday" type="date" value="${esc(member.birthday)}"></label></div>
<label>備註<textarea name="notes" rows="2" maxlength="1200" placeholder="選填，賽務備註">${esc(member.notes)}</textarea></label>
<small>姓名與下列賽務資料由幹部一次性登錄、永久保存，之後參賽可直接帶入；這不是隊員帳號，隊員不用辦帳號或記密碼。欄位都可留空逐步補齊，請勿填身分證、護照等高敏感資料。</small>
<p><small>賽務資料最後更新：${member.updated_at ? esc(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(member.updated_at))) : '尚未登錄'}</small></p>
<div class="admin-actions"><button>儲存賽務資料</button>
<button class="subtle" type="button" data-action="clear-member-profile">取消編輯</button>
${member.member_id ? `<button class="danger" type="button" data-action="purge-member-race-data" data-id="${esc(member.member_id)}">清除賽務資料（退隊）</button>` : ''}</div></form>`;
}

const memberPreferences = [['','未設定'],['L','左槳'],['R','右槳'],['both','均可'],['L>R','左>右'],['R>L','左<右']];
const memberPreferenceName = value => memberPreferences.find(([key]) => key === value)?.[1] ?? value;

function memberMasterForm(member = {}) {
  const editing = Boolean(member.member_id);
  return `<form class="admin-form" data-form="member-create" data-id="${esc(member.member_id)}" data-version="${esc(member.member_version)}" data-name="${esc(member.name)}">
<div class="form-grid">${editing ? '' : '<label>姓名<input name="name" maxlength="100" required placeholder="必填"></label>'}
<label>暱稱<input name="nickname" maxlength="100" value="${esc(member.nickname)}"></label>
<label>常用體重（公斤）<input name="weight" inputmode="decimal" value="${esc(member.weight ?? '')}" placeholder="選填"></label>
<label>槳側偏好<select name="preference">${memberPreferences.map(([v,l]) => `<option value="${esc(v)}" ${member.preference === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
<label>社群帳號類型<select name="social_type"><option value="" ${member.social_type ? '' : 'selected'}>未填</option><option value="line" ${member.social_type === 'line' ? 'selected' : ''}>Line</option><option value="instagram" ${member.social_type === 'instagram' ? 'selected' : ''}>Instagram</option></select></label>
<label>社群帳號<input name="social_account" maxlength="100" value="${esc(member.social_account)}" placeholder="不公開展示"></label></div>
<label class="check"><input type="checkbox" name="active" ${member.active === false ? '' : 'checked'}>啟用隊員</label>
<p><small>社群帳號是唯一不展示的一般資料，前台隊員清單不顯示。${editing ? '一般資料最後更新：' + (member.member_updated_at ? esc(new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' }).format(new Date(member.member_updated_at))) : '尚未更新') : ''}</small></p>
<small>${editing ? '姓名與備註請到賽務資料編輯。' : '新增後會出現在排船名冊，可直接排船，建立後可立即登錄賽務資料。'}</small>
<div class="admin-actions"><button>儲存隊員</button>
<button class="subtle" type="button" data-action="clear-member">取消</button></div></form>`;
}

function memberImportForm() {
  return `<form class="admin-form" data-form="member-import">
<p>每列為姓名、暱稱、常用體重、槳側偏好、賽務備註。欄位以 Tab 分隔。可省略表頭。</p>
<label>隊員資料<textarea name="list" required rows="6"></textarea></label>
<label class="check"><input type="checkbox" name="update">姓名或暱稱只有一筆相符時，允許更新該隊員</label>
<div class="admin-actions"><button>匯入隊員</button></div>
<div data-member-import-result></div></form>`;
}

async function showMembers() {
  const panel = document.querySelector('#panel');
  const { members } = await api('/admin/member-profiles');
  if (!panel.isConnected || session.tab !== 'members') return;
  session.memberProfiles = members;
  panel.innerHTML = `<section class="admin-card"><h2>隊員主檔</h2>
<p>幹部一次性登錄隊員的賽務資料，永久保存、不隨單場賽事刪除；隊員不需辦帳號。目前共 ${members.length} 位隊員，名冊與編輯請到隊員清單。</p>
<div class="admin-actions"><button type="button" data-action="new-member">新增隊員</button>
<a class="button subtle" data-admin-tab="member-list" href="/central?admin=member-list">前往隊員清單</a></div></section>
<div id="member-editor"></div>
<section class="admin-card"><h2>批次貼上隊員</h2>${memberImportForm()}</section>`;
}

// 百人規模先前端篩選分頁（API 一次回全部名冊）；未來千人規模再改後端分頁。
const memberListPageSize = 10;
const formatSerial = serial => serial == null ? '—' : String(serial).padStart(3, '0');
function filterMembers(members, query, status) {
  const keyword = String(query ?? '').trim().toLowerCase();
  const serialKeyword = keyword.replace(/^#/, '');
  return members.filter(member =>
    (status === 'all' || (status === 'active') === Boolean(member.active)) &&
    (!keyword || (member.name + ' ' + member.nickname).toLowerCase().includes(keyword) ||
      (/^\d+$/.test(serialKeyword) && Number(serialKeyword) === member.serial_no)));
}
function paginateMembers(members, page, pageSize = memberListPageSize) {
  const pages = Math.max(1, Math.ceil(members.length / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  return { items: members.slice((current - 1) * pageSize, current * pageSize), page: current, pages, total: members.length };
}

function memberListResults() {
  const filtered = filterMembers(session.memberProfiles, session.memberListQuery, session.memberListStatus);
  const { items, page, pages, total } = paginateMembers(filtered, session.memberListPage);
  session.memberListPage = page;
  return `<p>共 ${session.memberProfiles.length} 位隊員，符合條件 ${total} 位；第 ${page} / ${pages} 頁（每頁 ${memberListPageSize} 位）</p>
${items.length ? `<ul class="admin-list member-list">${items.map(member => `<li class="member-row member-row-admin">
<strong class="member-name">#${formatSerial(member.serial_no)} ${esc(raceMemberName(member))}</strong>
<span class="member-meta">${member.active ? '啟用' : '停用'}·${member.weight == null ? '體重未知' : esc(member.weight) + 'kg'}·${esc(memberPreferenceName(member.preference))}·${member.has_profile ? '賽務已登錄' : '賽務未登錄'}${member.contact ? '·聯絡✓' : ''}${member.emergency_contact_name && member.emergency_contact_phone ? '·緊急✓' : member.emergency_contact_name || member.emergency_contact_phone ? '·緊急△' : ''}${member.birthday ? '·生日✓' : ''}</span>
<span class="member-row-actions"><button class="subtle" type="button" data-action="edit-member" data-id="${esc(member.member_id)}">編輯一般資料</button>
<button class="subtle" type="button" data-action="edit-member-profile" data-id="${esc(member.member_id)}">${member.has_profile ? '編輯賽務資料' : '登錄賽務資料'}</button></span>
${member.latest_image_attachment_id ? `<a class="member-thumb-link" href="/api/admin/races/${esc(member.latest_image_race_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" target="_blank" rel="noopener"><img class="member-thumb" src="/api/admin/races/${esc(member.latest_image_race_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" alt="${esc(raceMemberName(member))} 參賽個人照片預覽" loading="lazy"></a>` : ''}</li>`).join('')}</ul>` : '<p>沒有符合條件的隊員。</p>'}
<div class="admin-actions"><button class="subtle" type="button" data-action="member-list-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一頁</button>
<span>第 ${page} / ${pages} 頁</span>
<button class="subtle" type="button" data-action="member-list-page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>下一頁</button></div>`;
}

function renderMemberListResults() {
  const target = document.querySelector('#member-list-results');
  if (target) target.innerHTML = memberListResults();
}

async function showMemberList() {
  const panel = document.querySelector('#panel');
  const { members } = await api('/admin/member-profiles');
  if (!panel.isConnected || session.tab !== 'member-list') return;
  session.memberProfiles = members;
  panel.innerHTML = `<section class="admin-card"><h2>隊員清單</h2>
<div class="form-grid"><label>搜尋姓名、暱稱或流水號<input id="member-list-query" type="search" value="${esc(session.memberListQuery)}" placeholder="輸入即時篩選"></label>
<label>啟用狀態<select id="member-list-status">${[['all','全部'],['active','啟用'],['inactive','停用']].map(([value,label]) =>
  `<option value="${value}" ${session.memberListStatus === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label></div>
<div id="member-list-results">${memberListResults()}</div></section>
<div id="member-editor"></div>
<section class="admin-card" id="member-profile-editor"><h2>隊員資料</h2>
<p>幹部一次性登錄隊員的賽務資料，永久保存、不隨單場賽事刪除；隊員不需辦帳號。新增隊員與批次匯入請到隊員資料頁。</p></section>`;
}

function editMember(member = {}) {
  const editor = document.querySelector('#member-editor');
  editor.innerHTML = `<section class="admin-card"><h2>${member.member_id ? '編輯一般資料' : '新增隊員'}</h2>${memberMasterForm(member)}</section>`;
  editor.querySelector('input').focus();
}

function memberAttachmentList(attachments) {
  if (!attachments.length) return '<p>這位隊員在各賽事還沒有參賽個人照片。</p>';
  return `<ul class="admin-list">${attachments.map(item => `<li><strong>${esc(item.filename)}</strong>
<p>賽事：${esc(item.race_name)}</p>
<p>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · 上傳：${esc(item.uploaded_by)}</p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/races/${esc(item.race_id)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/races/${esc(item.race_id)}/attachments/${esc(item.id)}?inline=1" alt="${esc(item.filename)} 預覽" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/races/${esc(item.race_id)}/attachments/${esc(item.id)}" download>下載參賽個人照片</a>
<button class="danger" type="button" data-action="delete-member-attachment" data-id="${esc(item.id)}" data-race-id="${esc(item.race_id)}" data-member-id="${esc(session.profileAttachmentMemberId)}">刪除參賽個人照片</button></div></li>`).join('')}</ul>`;
}

async function loadMemberAttachments(memberId) {
  const target = document.querySelector('#member-attachments');
  if (!target) return;
  try {
    const { attachments } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/attachments');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = `<h3>參賽個人照片</h3>${memberAttachmentList(attachments)}
<div data-inline-status data-member-attachment-status role="status" aria-live="polite"></div>`;
  } catch (error) {
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = `<h3>參賽個人照片</h3><p>${esc(error instanceof ApiError ? error.message : '參賽個人照片載入失敗。')}</p>`;
  }
}

async function loadMemberRaces(memberId) {
  const target = document.querySelector('#member-races');
  if (!target) return;
  try {
    const { races } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/races');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = '<h3>各賽事補件資料</h3>' + (races.length ? races.map(race => `
<section class="admin-card"><h4>${esc(race.race_name)}</h4>
<p>${race.missing.length ? '⚠ 資料不全，尚缺：' + esc(race.missing.join('、')) : '必填欄位已齊全'}${race.has_photo ? '' : ' · ⚠ 缺參賽個人照片'}${staleWarning(race.profile_updated_at) ? ' · ' + staleWarning(race.profile_updated_at) : ''}</p>
<form class="admin-form" data-form="member-race-values" data-id="${esc(race.entry_id)}" data-race-id="${esc(race.race_id)}" data-member-id="${esc(memberId)}">
${race.fields.map(field => `<label>${esc(field.label)}${field.required ? '（必填）' : '（選填）'}${field.missing ? ' · 缺件' : ''}${raceValueInput(field)}</label>`).join('')}
<div class="admin-actions"><button>儲存這場賽事資料</button></div></form></section>`).join('')
      : '<p>這位隊員目前沒有報名任何賽事。</p>');
  } catch (error) {
    if (target.isConnected) target.innerHTML = '<h3>各賽事補件資料</h3><p>載入失敗。</p>';
  }
}

function editMemberProfile(member) {
  const editor = document.querySelector('#member-profile-editor');
  session.profileAttachmentMemberId = member.member_id;
  editor.innerHTML = `<h2>${esc(raceMemberName(member))}｜賽務資料</h2>${memberProfileForm(member)}
<div id="member-attachments"><h3>參賽個人照片</h3><p>載入中…</p></div>`;
  editor.querySelector('input').focus();
  loadMemberAttachments(member.member_id);
}

function roleSelect(role) {
  return `<label>權限<select name="role"><option value="admin">一般管理員</option><option value="super" ${role === 'super' ? 'selected' : ''}>超級管理員</option></select></label>`;
}

function accountForm(account) {
  const editing = Boolean(account);
  return `<form data-form="${editing ? 'edit-account' : 'account'}" data-id="${esc(account?.id)}" data-version="${esc(account?.version)}" class="admin-form">
${usernameInput('off', account?.username)}
<label>職位名稱<input name="position" maxlength="60" required value="${esc(account?.position)}"></label>
${roleSelect(account?.role)}${editing ? `<label class="check"><input type="checkbox" name="active" ${account.active ? 'checked' : ''}>啟用帳號</label>` : passwordInput('password', '初始密碼（至少 4 字元）')}
<div class="admin-actions"><button>${editing ? '儲存變更' : '建立帳號'}</button>
${editing ? '<button type="button" class="subtle" data-action="clear-account">取消編輯</button>' : ''}</div></form>`;
}

async function showAccounts() {
  const panel = document.querySelector('#panel');
  const { accounts } = await api('/admin/accounts');
  if (!panel.isConnected) return;
  session.accounts = accounts;
  panel.innerHTML = `<section class="admin-card" id="editor"><h2>建立職位帳號</h2>${accountForm()}</section>
<section class="admin-card"><h2>職位帳號</h2><ul class="admin-list">${session.accounts.map(a => `<li>
<strong>${esc(a.position)}</strong><p>${esc(a.username)} · ${roleName(a.role)} · ${a.active ? '啟用' : '停用'}${a.mustChange && a.active ? ' · 待修改密碼' : ''}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-account" data-id="${a.id}">編輯</button>
${a.id === session.account.id ? '' : `<button type="button" class="subtle" data-action="reset" data-id="${a.id}">重設密碼</button>`}</div></li>`).join('')}</ul></section>`;
}

function editAccount(account, reset = false) {
  const editor = document.querySelector('#editor');
  const resetForm = reset ? `<form data-form="reset" data-id="${esc(account.id)}" class="admin-form"><p>${esc(account.position)}（${esc(account.username)}）</p>
${passwordInput('password', '重設密碼（至少 4 字元）')}<p>儲存後，這個帳號須用重設的密碼重新登入並修改密碼。</p>
<div class="admin-actions"><button>重設密碼</button><button type="button" class="subtle" data-action="clear-account">取消</button></div></form>` : '';
  editor.innerHTML = `<h2>${reset ? '重設密碼' : account ? '編輯職位帳號' : '建立職位帳號'}</h2>${reset ? resetForm : accountForm(account)}`;
  editor.querySelector('input').focus();
}

const logDate = new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'medium' });

async function showAudit(before) {
  const panel = document.querySelector('#panel');
  const page = await api('/admin/audit' + (before ? '?before=' + encodeURIComponent(before) : ''));
  if (!panel.isConnected) return;
  panel.innerHTML = `<section class="admin-card"><h2>操作紀錄</h2>
${page.entries.length ? `<ul class="admin-list">${page.entries.map(log => `<li><strong>${esc(events[log.action] ?? log.action)}</strong>
<p>${esc(log.actor)} · ${esc(log.target)}${log.detail ? ' · ' + esc(log.detail) : ''}</p><time class="audit-time" datetime="${esc(log.occurred_at)}">${esc(logDate.format(new Date(log.occurred_at)))}</time></li>`).join('')}</ul>` : '<p>目前沒有操作紀錄。</p>'}
<div class="admin-actions">${before ? '<button class="subtle" type="button" data-action="audit-page">回到最新</button>' : ''}
${page.next ? `<button type="button" data-action="audit-page" data-id="${page.next}">較早紀錄</button>` : ''}</div></section>`;
}

const cameraModeLabels = { embed: '直播嵌入', image: '靜態影像', link: '外部連結', pending: '待補' };

function cameraForm(camera = {}) {
  const mode = camera.mode ?? 'pending';
  const textbox = (key, label, type = 'text', required = false) =>
    `<label>${label}<input name="${key}" type="${type}" value="${esc(camera[key])}" maxlength="${type === 'url' ? 1000 : 100}" ${required ? 'required' : ''}></label>`;
  return `<h2>${camera.id ? '修改攝影機' : '新增攝影機'}</h2>
  <form class="admin-form" data-form="camera" data-id="${esc(camera.id)}" data-version="${esc(camera.version)}">
    <div class="form-grid">
      ${textbox('location', '練習地點', 'text', true)}${textbox('name', '攝影機名稱', 'text', true)}
      ${textbox('source_name', '來源名稱')}${textbox('source_code', '攝影機識別碼')}
      ${textbox('provider', '影像提供機關')}
      <label>呈現方式<select name="mode">${Object.entries(cameraModeLabels).map(([key, value]) =>
        `<option value="${key}" ${key === mode ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
      ${textbox('image_url', '影像或 YouTube 嵌入網址', 'url')}${textbox('watch_url', '外部觀看網址', 'url')}
      ${textbox('backup_url', '備援觀看網址', 'url')}
      <label>排序<input name="sort_order" type="number" min="0" max="9999" step="1" value="${camera.sort_order ?? 100}" required></label>
    </div>
    <label>公開說明<textarea name="description" maxlength="600" rows="3">${esc(camera.description)}</textarea></label>
    <label class="check"><input type="checkbox" name="active" ${camera.active ?? true ? 'checked' : ''}>啟用並顯示於河道監控頁面</label>
    <small>網址須使用 HTTPS。直播請填 YouTube 的 /embed/ 網址。排在前面的來源使用較小的排序數字。</small>
    <div class="admin-actions"><button>儲存攝影機</button>${camera.id ? '<button class="subtle" type="button" data-action="clear-camera">取消編輯</button>' : ''}</div>
  </form>`;
}

async function showCameras() {
  const panel = document.querySelector('#panel');
  const { cameras } = await api('/admin/river');
  if (!panel.isConnected) return;
  session.cameras = cameras;
  panel.innerHTML = `<section class="admin-card" id="camera-editor">${cameraForm()}</section>
  <section class="admin-card"><div class="section-head"><h2>現有攝影機</h2>
  <a href="/river${campaignAdmin ? '?theme=campaign' : ''}">查看公開河道頁面</a></div>
  ${session.cameras.length ? '<ul class="admin-list">' + session.cameras.map(camera =>
    `<li><strong>${esc(camera.location)} · ${esc(camera.name)}</strong>
    <p>${camera.active ? '啟用' : '停用'} · ${esc(cameraModeLabels[camera.mode])} · 排序 ${camera.sort_order}</p>
    <button class="subtle" type="button" data-action="edit-camera" data-id="${esc(camera.id)}">編輯</button></li>`).join('') + '</ul>' :
    '<p>還沒有攝影機。</p>'}</section>`;
}

function showExport() {
  const panel = document.querySelector('#panel');
  if (session.account.role !== 'super') {
    panel.innerHTML = '<p>僅超級管理員可以下載完整業務資料。</p>';
    return;
  }
  panel.innerHTML = `<section class="admin-card"><h2>完整業務資料匯出</h2>
  <p>下載 JSON，包含公告、攝影機、排船與歷史快照、職位帳號基本資料、操作紀錄及網站業務設定。</p>
  <a class="button dark" href="/api/admin/export" download>下載完整 JSON</a></section>`;
}

async function showThemes() {
  const panel = document.querySelector('#panel');
  const settings = await api('/admin/theme');
  if (!panel.isConnected) return;
  panel.innerHTML = `<section class="admin-card"><h2>首頁主題</h2>
  <form class="admin-form" data-form="theme" data-version="${settings.version}">
  <label>預設首頁<select name="default_home_theme"><option value="official">正式首頁</option><option value="campaign" ${settings.default_home_theme === 'campaign' ? 'selected' : ''}>競選首頁</option></select></label>
  <label class="check"><input type="checkbox" name="campaign_enabled" ${settings.campaign_enabled ? 'checked' : ''}>開放競選首頁</label>
  <p><a href="/official" target="_blank" rel="noopener">正式首頁</a> ·
  <a href="/campaign" target="_blank" rel="noopener">競選首頁</a>（${settings.campaign_enabled ? '開放' : '關閉'}）</p>
  <p>關閉預設中的競選首頁時，會自動改回正式首頁。</p>
  <div><button>儲存設定</button></div></form></section>`;
}

async function refresh() {
  if (session.tab !== 'password' && !adminTabs(session.account).some(([key]) => key === session.tab)) session.tab = 'notices';
  showShell();
  if (session.account.mustChange || session.tab === 'password') return showPassword();
  const panel = document.querySelector('#panel');
  const render = {
    notices: showNotices, dispatch: showDispatch, river: showCameras, export: showExport,
    theme: showThemes, accounts: showAccounts, audit: showAudit, races: showRaces, members: showMembers, 'member-list': showMemberList,
  }[session.tab];
  try { await render(); }
  catch (error) { if (panel.isConnected) throw error; }
}

async function handleError(error, target) {
  if (error.status === 401 && session.account) showLogin();
  message(error instanceof ApiError ? error.message : '無法連線。請稍後再試。', true, target);
}

app.addEventListener('submit', async event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.closest('[data-dispatch-root]')) return;
  event.preventDefault();
  const button = event.submitter;
  if (button) button.disabled = true;
  const feedback = statusIn(form);
  message('', false, feedback);
  const data = Object.fromEntries(new FormData(form));
  const id = form.dataset.id;
  try {
    switch (form.dataset.form) {
      case 'setup':
        await api('/setup', 'POST', data);
        history.replaceState(null, '', '/central');
        showLogin();
        message('超級管理員已建立，請登入並修改密碼。');
        break;
      case 'login':
        session.account = (await api('/session', 'POST', data)).account;
        await refresh();
        break;
      case 'password':
        if (data.password !== data.confirm) {
          message('兩次輸入的新密碼不同。', true, feedback);
          break;
        }
        await api('/password', 'POST', { current: data.current, password: data.password });
        showLogin();
        message('密碼已更新，請用新密碼登入。');
        break;
      case 'theme': {
        const result = await api('/admin/theme', 'PATCH', {
          default_home_theme: data.default_home_theme, campaign_enabled: Boolean(data.campaign_enabled),
          version: Number(form.dataset.version),
        });
        await showThemes();
        message(result.auto_switched ? '已關閉競選首頁並切回正式首頁。' : '首頁主題設定已儲存。');
        break;
      }
      case 'notice':
        data.pinned = Boolean(data.pinned);
        data.visible = Boolean(data.visible);
        await api('/admin/notices' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        await showNotices();
        message(id ? '公告已更新。' : '公告已新增。');
        break;
      case 'race':
        if (id) data.version = Number(form.dataset.version);
        await api('/admin/races' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        if (session.tab === 'races') {
          await showRaces();
          message(id ? '賽事草稿已更新。' : '賽事草稿已新增。');
        }
        break;
      case 'race-field':
        data.required = Boolean(data.required);
        if (data.field_type !== 'select') data.options = '';
        if (id) data.version = Number(form.dataset.version);
        await api('/admin/races/' + session.raceFieldRaceId + '/fields' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        await showRaceFields();
        message(id ? '賽事欄位已更新。' : '賽事欄位已新增。');
        break;
      case 'race-entry':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries', 'POST',
          { member_ids: new FormData(form).getAll('member_ids') });
        await showRaceEntries();
        message('報名名單已儲存。');
        break;
      case 'race-entry-values': {
        const values = {};
        for (const [key, value] of Object.entries(data)) {
          if (key.startsWith('field_')) values[key.slice(6)] = value;
        }
        await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id + '/values', 'PUT',
          { values, checked: Boolean(data.checked) });
        await showRaceEntries();
        message('補件值已儲存。');
        break;
      }
      case 'member-race-values': {
        const values = {};
        for (const [key, value] of Object.entries(data)) {
          if (key.startsWith('field_')) values[key.slice(6)] = value;
        }
        await api('/admin/races/' + form.dataset.raceId + '/entries/' + id + '/values', 'PUT',
          { values, checked: false });
        await loadMemberRaces(form.dataset.memberId);
        message('賽事資料已儲存。');
        break;
      }
      case 'race-link': {
        data.days = Number(data.days);
        const created = await api('/admin/races/' + session.raceEntryRaceId + '/links', 'POST', data);
        session.raceLinkOnce = created.url;
        await showRaceEntries();
        message('限時連結已產生，只顯示這一次，請立即複製。');
        break;
      }
      case 'race-officers':
        await api('/admin/races/' + id + '/officers', 'PUT',
          { account_ids: new FormData(form).getAll('account_ids') });
        await showRaces();
        message('賽務指派已儲存。');
        break;
      case 'race-submission':
        await api('/admin/races/' + id + '/submission', 'PUT',
          { submitted: event.submitter?.value === '1', submission_note: data.submission_note,
            version: Number(form.dataset.version) });
        await showRaces();
        message(event.submitter?.value === '1' ? '已標記送件。' : '已取消送件標記。');
        break;
      case 'member-create': {
        const created = await api('/admin/dispatch/member', 'POST',
          { ...data, name: id ? form.dataset.name : data.name, id: id || undefined,
            version: Number(form.dataset.version), active: Boolean(data.active) });
        if (!id) {
          session.tab = 'member-list';
          session.memberListQuery = '';
          session.memberListStatus = 'all';
          session.memberListPage = 1;
          history.pushState(null, '', adminLocation('member-list'));
          await refresh();
          const member = session.memberProfiles.find(m => m.member_id === created.id);
          if (member) editMemberProfile(member);
        } else if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        message(id ? '隊員一般資料已更新。' : '隊員已新增，已出現在排船名冊，可直接登錄賽務資料。');
        break;
      }
      case 'member-import': {
        const rows = tsvMatrix(data.list).map(line => line.map(cell => cell.text.trim()));
        const dataRows = rows[0]?.[0] === '姓名' ? rows.slice(1) : rows;
        const items = dataRows.filter(row => row[0] || row[1]).map(([name, nickname, weight, preference, notes]) => ({
          name, nickname, weight, preference: preference === undefined ? undefined : (paddlePreference(preference) ?? 'unrecognized'), notes, update: Boolean(data.update),
        }));
        const { results } = await api('/admin/dispatch/members/import', 'POST', { items });
        const successful = results.filter(result => result.id).length;
        const errors = results.filter(result => result.error).map(result => '第 ' + (result.index + 1) + ' 筆：' + result.error);
        await showMembers();
        const target = document.querySelector('[data-member-import-result]');
        if (target) target.innerHTML = errors.length ? '<ul class="dispatch-warning">' + errors.map(error => '<li>' + esc(error) + '</li>').join('') + '</ul>' : '';
        message('已更新或新增 ' + successful + ' 位隊員。' + (errors.length ? ' ' + errors.join('；') : ''), successful !== results.length);
        break;
      }
      case 'member-profile':
        data.version = Number(form.dataset.version);
        data.member_version = Number(form.dataset.memberVersion);
        await api('/admin/member-profiles/' + encodeURIComponent(id), 'PUT', data);
        if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        message('隊員賽務資料已儲存。');
        break;
      case 'camera':
        await api('/admin/river', 'POST', { ...data, id: id || undefined, version: Number(form.dataset.version), active: Boolean(data.active) });
        await showCameras();
        message('攝影機已儲存，公開頁面會讀取新設定。');
        break;
      case 'account':
        await api('/admin/accounts', 'POST', data);
        await showAccounts();
        message('職位帳號已建立。');
        break;
      case 'edit-account':
        data.active = Boolean(data.active);
        data.version = Number(form.dataset.version);
        await api('/admin/accounts/' + id, 'PATCH', data);
        if (id === session.account.id && (!data.active || data.role !== session.account.role || data.username.trim().toLowerCase() !== session.account.username)) {
          showLogin();
          message('自己的權限或啟用狀態已變更，原登入已失效。');
        } else {
          if (id === session.account.id) session.account.position = data.position;
          await refresh();
          message('職位帳號已更新。');
        }
        break;
      case 'reset':
        await api('/admin/accounts/' + id + '/reset', 'POST', data);
        await showAccounts();
        message('密碼已重設。');
        break;
    }
  } catch (error) {
    await handleError(error, feedback);
  } finally {
    if (button) button.disabled = false;
  }
});

app.addEventListener('input', event => {
  if (event.target.id === 'race-member-query') {
    for (const input of document.querySelectorAll('input[name="member_ids"]')) {
      const member = session.raceMembers.find(item => item.id === input.value);
      if (member) member.enrolled = input.checked;
    }
    const picker = document.querySelector('#race-member-picker');
    if (picker) picker.innerHTML = raceMemberPicker(event.target.value);
  }
  if (event.target.id === 'member-list-query') {
    session.memberListQuery = event.target.value;
    session.memberListPage = 1;
    renderMemberListResults();
  }
});

app.addEventListener('change', async event => {
  if (event.target.id === 'member-list-status') {
    session.memberListStatus = event.target.value;
    session.memberListPage = 1;
    renderMemberListResults();
    return;
  }
  const form = event.target.closest?.('form[data-form]');
  if (!form || form.dataset.busy) return;
  const entryId = form.dataset.id;
  if (form.dataset.form === 'race-attachment-upload' && event.target.name === 'file' &&
      event.target.files?.length) {
    form.dataset.busy = '1';
    const formData = new FormData(form);
    const controls = [...form.querySelectorAll('input, select')];
    controls.forEach(control => { control.disabled = true; });
    setRaceEntryStatus(entryId, 'attachment', '參賽個人照片上傳中…', 'neutral');
    try {
      await apiForm('/admin/races/' + session.raceEntryRaceId + '/entries/' + entryId + '/attachments',
        formData);
      await showRaceEntries();
      setRaceEntryStatus(entryId, 'attachment', '✓ 參賽個人照片已上傳。');
    } catch (error) {
      if (error.status === 401) showLogin();
      else {
        setRaceEntryStatus(entryId, 'attachment',
          error instanceof ApiError ? error.message : '參賽個人照片上傳失敗，請稍後再試。', 'error');
        event.target.value = '';
      }
    } finally {
      if (form.isConnected) {
        controls.forEach(control => { control.disabled = false; });
        delete form.dataset.busy;
      }
    }
    return;
  }
  if (form.dataset.form === 'race-entry-process' && event.target.name === 'processing_status') {
    form.dataset.busy = '1';
    const previous = form.dataset.currentStatus;
    const removeButton = form.querySelector('[data-action="remove-race-entry"]');
    event.target.disabled = true;
    if (removeButton) removeButton.disabled = true;
    setRaceEntryStatus(entryId, 'process', '處理狀態儲存中…', 'neutral');
    try {
      await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + entryId, 'PATCH',
        { processing_status: event.target.value, version: Number(form.dataset.version) });
      await showRaceEntries();
      setRaceEntryStatus(entryId, 'process', '✓ 處理狀態已儲存。');
    } catch (error) {
      if (error.status === 401) showLogin();
      else {
        event.target.value = previous;
        setRaceEntryStatus(entryId, 'process',
          error instanceof ApiError ? error.message : '處理狀態儲存失敗，請稍後再試。', 'error');
      }
    } finally {
      if (form.isConnected) {
        event.target.disabled = false;
        if (removeButton) removeButton.disabled = false;
        delete form.dataset.busy;
      }
    }
  }
});

window.addEventListener('popstate', async () => {
  if (!session.account) return;
  stashDispatchImport(document.querySelector('[data-dispatch-root]'));
  message();
  session.tab = initialAdminTab();
  if (session.tab === 'dispatch') dispatch.tab = initialDispatchView().tab;
  try { await refresh(); }
  catch (error) { await handleError(error); }
});

app.addEventListener('click', async event => {
  const link = event.target.closest('a[data-admin-tab]');
  if (link && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
    event.preventDefault();
    try { await changeAdminTab(link.dataset.adminTab); }
    catch (error) { await handleError(error); }
    return;
  }
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  message();
  button.disabled = true;
  try {
    switch (action) {
      case 'logout':
        await api('/logout', 'POST');
        showLogin();
        message('已登出。');
        break;
      case 'edit-notice':
        editNotice(session.notices.find(n => n.id === id));
        break;
      case 'clear-notice':
        editNotice({});
        break;
      case 'delete-notice':
        if (confirm('確定要刪除這則公告？')) {
          await api('/admin/notices/' + id, 'DELETE');
          await showNotices();
          message('公告已刪除。');
        }
        break;
      case 'edit-race':
        editRace(session.races.find(race => race.id === id));
        break;
      case 'clear-race':
        editRace();
        break;
      case 'seed-race-demo': {
        const seeded = await api('/admin/races/seed-demo', 'POST', {});
        await showRaces();
        message(seeded.changed ? '測試賽事與隊員已建立，可到「範例賽事（測試）」的報名名單實測。' : '測試資料已存在，沒有重複建立。');
        break;
      }
      case 'race-fields':
        await showRaceFields(id);
        break;
      case 'race-entries':
        await showRaceEntries(id);
        break;
      case 'back-races':
        session.raceFieldRaceId = null;
        session.raceFields = [];
        session.raceEntryRaceId = null;
        session.raceEntries = [];
        session.raceMembers = [];
        session.raceLinks = [];
        session.raceLinkOnce = null;
        await showRaces();
        break;
      case 'edit-race-field':
        editRaceField(session.raceFields.find(field => field.id === id));
        break;
      case 'clear-race-field':
        editRaceField();
        break;
      case 'delete-race-field': {
        const field = session.raceFields.find(item => item.id === id);
        if (confirm('確定要刪除欄位「' + field.label + '」？')) {
          await api('/admin/races/' + session.raceFieldRaceId + '/fields/' + id, 'DELETE', { version: field.version });
          await showRaceFields();
          message('賽事欄位已刪除。');
        }
        break;
      }
      case 'move-race-field': {
        const index = session.raceFields.findIndex(field => field.id === id);
        const other = session.raceFields[index + Number(button.dataset.direction)];
        const field = session.raceFields[index];
        if (field && other) {
          const orders = field.sort_order === other.sort_order
            ? [index * 10, (index + Number(button.dataset.direction)) * 10]
            : [other.sort_order, field.sort_order];
          await api('/admin/races/' + session.raceFieldRaceId + '/fields/' + field.id, 'PATCH',
            { sort_order: orders[0], version: field.version });
          await api('/admin/races/' + session.raceFieldRaceId + '/fields/' + other.id, 'PATCH',
            { sort_order: orders[1], version: other.version });
          await showRaceFields();
          message('欄位順序已更新。');
        }
        break;
      }
      case 'copy-race-link': {
        const input = document.querySelector('#race-link-once');
        input.select();
        try { await navigator.clipboard.writeText(input.value); message('連結已複製。'); }
        catch { message('請手動複製選取的連結。', true); }
        break;
      }
      case 'remove-race-entry':
        if (confirm('確定要把這位隊員移出報名名單？補件值會一併刪除。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'DELETE',
            { version: Number(button.dataset.version) });
          await showRaceEntries();
          message('已移出報名名單。');
        }
        break;
      case 'delete-race-attachment':
        if (confirm('確定要刪除這張參賽個人照片？檔案會一併移除。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/attachments/' + id, 'DELETE');
          await showRaceEntries();
          setRaceEntryStatus(button.dataset.entryId, 'attachment', '參賽個人照片已刪除。');
        }
        break;
      case 'delete-member-attachment':
        if (confirm('確定要刪除這張參賽個人照片？檔案會一併移除。')) {
          await api('/admin/races/' + button.dataset.raceId + '/attachments/' + id, 'DELETE');
          await loadMemberAttachments(button.dataset.memberId);
          const status = document.querySelector('[data-member-attachment-status]');
          if (status) inlineStatus(status, '參賽個人照片已刪除。', 'success');
        }
        break;
      case 'purge-race-supplements':
        if (confirm('確定要清除本場全部補件值與參賽個人照片？此操作無法復原。') &&
            confirm('再次確認：名單與永久資料保留，補件值與參賽個人照片全數清除。')) {
          const result = await api('/admin/races/' + session.raceEntryRaceId + '/purge-supplements',
            'POST', { confirm: true });
          await showRaceEntries();
          message('已清除補件值 ' + result.purged.values + ' 筆、參賽個人照片 ' + result.purged.attachments + ' 張。');
        }
        break;
      case 'purge-member-race-data':
        if (confirm('確定要清除這位隊員的賽務資料（永久資料、補件值、參賽個人照片與補件連結）？此操作無法復原。') &&
            confirm('再次確認：排船名冊保留，賽務資料全數清除。')) {
          const result = await api('/admin/member-profiles/' + encodeURIComponent(id) + '/purge',
            'POST', { confirm: true });
          if (session.tab === 'member-list') await showMemberList(); else await showMembers();
          message('已清除賽務資料：永久資料 ' + result.purged.profiles + ' 筆、補件值 ' +
            result.purged.values + ' 筆、參賽個人照片 ' + result.purged.attachments + ' 張、連結 ' +
            result.purged.links + ' 條。');
        }
        break;
      case 'revoke-race-link':
        if (confirm('確定要撤銷這條連結？隊員將無法再用它補件。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/links/' + id, 'DELETE');
          session.raceLinkOnce = null;
          await showRaceEntries();
          message('連結已撤銷。');
        }
        break;
      case 'new-member':
        editMember();
        break;
      case 'edit-member':
        editMember(session.memberProfiles.find(member => member.member_id === id));
        break;
      case 'clear-member':
        document.querySelector('#member-editor').innerHTML = '';
        break;
      case 'edit-member-profile':
        editMemberProfile(session.memberProfiles.find(member => member.member_id === id));
        break;
      case 'clear-member-profile':
        if (session.tab === 'member-list') await showMemberList();
        else await showMembers();
        break;
      case 'member-list-page':
        session.memberListPage = Number(button.dataset.page);
        renderMemberListResults();
        break;
      case 'edit-camera':
      case 'clear-camera': {
        const editor = document.querySelector('#camera-editor');
        editor.innerHTML = cameraForm(session.cameras.find(camera => camera.id === id));
        editor.querySelector('input').focus();
        break;
      }
      case 'edit-account':
      case 'reset':
        editAccount(session.accounts.find(a => a.id === id), action === 'reset');
        break;
      case 'clear-account':
        editAccount();
        break;
      case 'audit-page':
        await showAudit(id);
        break;
    }
  } catch (error) {
    await handleError(error);
  } finally {
    button.disabled = false;
  }
});

(async () => {
  try {
    session.account = (await api('/session')).account;
    await refresh();
  } catch (error) {
    showLogin();
    if (error.status !== 401) await handleError(error);
  }
})();
