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
  'fee.settings_updated': '切換公開繳費登記', 'fee.payment_submitted': '隊員登記繳費', 'fee.payment_updated': '隊員更新繳費', 'fee.payment_manual': '幹部登記繳費', 'fee.payment_corrected': '幹部更正繳費', 'fee.payment_revoked': '撤銷繳費登記',
  'fee.created': '新增收費項目', 'fee.updated': '修改收費項目',
  'fee_method.created': '新增繳款方式', 'fee_method.updated': '修改繳款方式',
  'fee_entry.added': '加入應繳名單', 'fee_entry.updated': '修改個別應繳金額', 'fee_entry.removed': '移出應繳名單',
  'race.created': '新增賽事', 'race.updated': '修改賽事草稿',
  'race_field.created': '新增賽事欄位', 'race_field.updated': '修改賽事欄位', 'race_field.deleted': '刪除賽事欄位',
  'race_entry.created': '加入報名名單', 'race_entry.updated': '修改報名名單', 'race_entry.removed': '移出報名名單', 'race_entry.group_updated': '更新參賽組別', 'race_entry.processed': '修改報名處理狀態', 'race_field_value.updated': '更新補件值',
  'member_profile.updated': '更新隊員賽務資料', 'line_binding.removed': '解除隊員 LINE 綁定',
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
  return ['dispatch','river','notices','races','fees','members','member-list','accounts','audit','export','theme','password'].includes(tab) ? tab : 'notices';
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
    ['fees', '繳費管理', 'M4 6h16v12H4zM4 10h16M8 14h4'],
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


const feeState = {items:[],methods:[],current:null,selected:new Set(),candidates:[],query:'',filter:'all',methodFilter:'all',sort:'serial'};
const feeMemberLabel = m => '#'+String(m.serial_no ?? '').padStart(3,'0')+' '+[m.nickname,m.name].filter(Boolean).join('／');
const feeKindLabel = kind=>kind==='voluntary'?'自願報名':'應繳款項';
function feeShareLink(id,serial){const url=new URL('/fees',location.origin);url.searchParams.set('fee',id);if(serial)url.searchParams.set('member',serial);return url.href;}
const feeMoney = n => 'NT$ '+Number(n).toLocaleString('zh-TW');
function feeItemForm(f={}) {
  return `<form class="admin-form" data-form="fee-item" data-id="${esc(f.id)}" data-version="${esc(f.version)}">
<label>收費項目<input name="name" maxlength="120" required value="${esc(f.name)}"></label>
<label>收費類型<select name="fee_kind"><option value="required" ${f.fee_kind!=='voluntary'?'selected':''}>應繳款項（未繳需提醒）</option><option value="voluntary" ${f.fee_kind==='voluntary'?'selected':''}>自願報名（有繳才算報名）</option></select></label>
<label>預設應繳金額（元）<input type="number" name="default_amount" min="0" step="1" required value="${esc(f.default_amount ?? '')}"></label>
<label class="check"><input type="checkbox" name="active" ${f.active !== false ? 'checked' : ''}>啟用</label>
<div class="admin-actions"><button>${f.id ? '儲存變更' : '新增收費項目'}</button>${f.id ? '<button type="button" class="subtle" data-action="fee-clear">取消編輯</button>' : ''}</div></form>`;
}
function feeMethodForm(m={}) {
  return `<form class="admin-form" data-form="fee-method" data-id="${esc(m.id)}" data-version="${esc(m.version)}">
<label>繳款方式<input name="name" maxlength="80" required value="${esc(m.name)}"></label>
<label>收款資訊<textarea name="instructions" maxlength="1200" rows="3">${esc(m.instructions)}</textarea></label>
<label class="check"><input type="checkbox" name="active" ${m.active !== false ? 'checked' : ''}>啟用</label>
<div class="admin-actions"><button>${m.id ? '儲存變更' : '新增方式'}</button>${m.id ? '<button type="button" class="subtle" data-action="fee-method-clear">取消編輯</button>' : ''}</div></form>`;
}
function editFee(f={}) {
  const target = document.querySelector('#fee-editor');
  if (target) target.innerHTML = '<h2>'+(f.id ? '編輯收費項目' : '新增收費項目')+'</h2>'+feeItemForm(f);
  target?.scrollIntoView({block:'nearest'});
}
function editFeeMethod(m={}) {
  const target = document.querySelector('#fee-method-editor');
  if (target) target.innerHTML = '<h2>'+(m.id ? '編輯繳款方式' : '新增繳款方式')+'</h2>'+feeMethodForm(m);
  target?.scrollIntoView({block:'nearest'});
}
async function showFees() {
  const panel = document.querySelector('#panel');
  const [{items,registration_enabled},{methods}] = await Promise.all([api('/admin/fees'),api('/admin/fees/methods')]);
  if (!panel.isConnected || session.tab !== 'fees') return;
  Object.assign(feeState,{items,methods,current:null,candidates:[],selected:new Set(),query:'',filter:'all',methodFilter:'all',sort:'serial'});
  panel.innerHTML = `<section class="admin-card"><h2>公開繳費登記</h2><p>${registration_enabled?'已開放繳費登記':'尚未開放（僅查詢預覽）'}</p><button class="subtle" data-action="fee-registration" data-id="${registration_enabled?'0':'1'}">${registration_enabled?'關閉繳費登記':'開放繳費登記'}</button></section>
<section class="admin-card" id="fee-editor"><h2>新增收費項目</h2>${feeItemForm()}</section>
<section class="admin-card"><h2>收費項目</h2>${items.length ? items.map(f=>`<div class="admin-list"><strong>${esc(f.name)}</strong><p>${f.active ? '啟用' : '停用'}｜${feeKindLabel(f.fee_kind)}｜預設 ${feeMoney(f.default_amount)}｜${f.fee_kind==='voluntary'?'可報名 '+f.member_count+' 人':f.member_count+' 人｜應收 '+feeMoney(f.total_amount)}｜${f.fee_kind==='voluntary'?'已報名':'已繳費'} ${f.paid_count} 人｜已登記 ${feeMoney(f.paid_total)}${f.mismatch_count?'｜金額不符 '+f.mismatch_count+' 人':''}</p><div class="admin-actions"><button class="subtle" data-action="fee-edit" data-id="${esc(f.id)}">編輯</button><button data-action="fee-roster" data-id="${esc(f.id)}">應繳名單</button><button class="subtle" data-action="fee-share" data-id="${esc(f.id)}">複製收費連結</button></div></div>`).join('') : '<p>尚未新增收費項目。</p>'}</section>
<section class="admin-card"><h2>繳款方式</h2>${methods.map(m=>`<div class="admin-list"><strong>${esc(m.name)}｜${m.active ? '啟用' : '停用'}</strong><p style="white-space:pre-wrap">${esc(m.instructions || '尚未填寫收款資訊')}</p><button class="subtle" data-action="fee-method-edit" data-id="${esc(m.id)}">編輯</button></div>`).join('')}</section>
<section class="admin-card" id="fee-method-editor"><h2>新增繳款方式</h2>${feeMethodForm()}</section>`;
}
function feeCandidateRows(query='') {
  const q=query.trim().toLowerCase().replace(/^#/,'');
  const matches=feeState.candidates.filter(m=>!q||feeMemberLabel(m).toLowerCase().includes(q));
  return matches.length ? matches.map(m=>`<label class="check"><input type="checkbox" name="fee_member_ids" value="${esc(m.id)}" ${feeState.selected.has(m.id)?'checked':''}>${esc(feeMemberLabel(m))}</label>`).join('') : '<p>沒有符合的候選隊員。</p>';
}
function syncFeeSelection() {
  for(const input of document.querySelectorAll('input[name="fee_member_ids"]')) {
    if(input.checked) feeState.selected.add(input.value); else feeState.selected.delete(input.value);
  }
}

function feePaymentPath(id,memberId){return '/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(memberId)+'/payment';}
function feePaymentForm(e,methods){
  const choices=methods.filter(m=>m.active||m.id===e.payment_method_id);
  const transfer=e.payment_method_id==='bank_transfer', other=e.payment_method_id==='other';
  return `<form class="admin-form" data-form="fee-finance" data-id="${esc(e.member_id)}" enctype="multipart/form-data">
<input type="hidden" name="version" value="${esc(e.version)}">
<label>實際登記金額（元）<input type="number" name="paid_amount" min="0" step="1" value="${esc(e.paid_amount??e.amount)}" required></label>
<label>繳款方式<select name="method_id" required><option value="">請選擇</option>${choices.map(m=>`<option value="${esc(m.id)}"${m.id===e.payment_method_id?' selected':''}>${esc(m.name)}${m.active?'':'（停用）'}</option>`).join('')}</select></label>
<div data-fee-bank ${transfer?'':'hidden'}><label>轉帳帳號末五碼<input name="bank_last5" type="text" inputmode="numeric" pattern="[0-9]{5}" maxlength="5" value="${esc(e.bank_last5)}" ${transfer?'required':'disabled'}></label></div>
<div data-fee-other ${other?'':'hidden'}><label>其他方式說明<input name="note" maxlength="200" value="${esc(e.payment_note)}" ${other?'':'disabled'}></label></div>
<label>${e.has_proof?'更換證明（不選即保留原檔）':'繳款證明（必傳）'}<input type="file" name="file" accept="image/jpeg,image/png,application/pdf" ${e.has_proof?'':'required'}></label><small>JPG、PNG、PDF，5MB 以內。</small>
<div class="admin-actions"><button>${e.paid_at?'儲存更正':'登記已繳費'}</button>${e.paid_at?`<button type="button" class="danger" data-action="fee-payment-revoke" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">撤銷繳費</button>`:''}</div></form>`;
}
function feeEntryRow(e,id,kind,methods){
  const paid=Boolean(e.paid_at), mismatch=paid&&e.paid_amount!==e.amount;
  const proof='/api/admin/fees/'+encodeURIComponent(id)+'/entries/'+encodeURIComponent(e.member_id)+'/proof';
  return `<article class="admin-card" data-fee-entry data-name="${esc(feeMemberLabel(e).toLowerCase())}" data-status="${paid?'paid':'unpaid'}" data-mismatch="${mismatch?'1':'0'}" data-method="${esc(e.payment_method_id)}" data-last5="${esc(e.bank_last5)}" data-serial="${esc(e.serial_no)}" data-amount="${esc(e.amount)}" data-paid-amount="${paid?esc(e.paid_amount):''}">
<strong>${esc(feeMemberLabel(e))}${e.active?'':'（停用）'}｜${paid?(kind==='voluntary'?'已報名':'已繳費'):(kind==='voluntary'?'未報名':'未繳費')}</strong>
<p>應繳 ${feeMoney(e.amount)}${paid?'｜已登記 '+feeMoney(e.paid_amount):''}${mismatch?'｜金額不符（'+(e.paid_amount<e.amount?'少 '+feeMoney(e.amount-e.paid_amount):'多 '+feeMoney(e.paid_amount-e.amount))+'）':''}</p>
${paid?`<p>${esc(e.payment_method_name)}${e.bank_last5?'｜末五碼 '+esc(e.bank_last5):''}${e.payment_note?'｜'+esc(e.payment_note):''}｜更新 ${esc(e.payment_updated_at?new Date(e.payment_updated_at).toLocaleString('zh-TW',{timeZone:'Asia/Taipei'}):'')}${e.has_proof?`｜<a href="${esc(proof)}" target="_blank" rel="noopener">查看證明</a>`:''}</p>`:''}
<div class="admin-actions"><button type="button" class="subtle" data-action="fee-share" data-id="${esc(id)}" data-serial="${esc(e.serial_no)}">複製個人繳費連結</button></div>
<details><summary>${paid?'更正繳費資料':'手動登記繳費'}</summary>${feePaymentForm(e,methods)}</details>
<details><summary>調整應繳金額${paid?'':'／移出名單'}</summary><form class="admin-form" data-form="fee-amount" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">
<label>個別金額（元，留空沿用預設）<input type="number" min="0" step="1" name="amount_override" value="${esc(e.amount_override)}"></label>
<div class="admin-actions"><button class="subtle">儲存金額</button>${paid?'':`<button type="button" class="subtle" data-action="fee-member-remove" data-id="${esc(e.member_id)}" data-version="${esc(e.version)}">移出名單</button>`}</div></form></details>
</article>`;
}
function feeFilterResult(rows,state){
  const q=state.query.trim().toLowerCase().replace(/^#/,'');
  const visible=rows.filter(row=>{
    const d=row.dataset;
    return (!q||d.name.includes(q)||Boolean(d.last5&&d.last5.includes(q))) &&
      (state.filter==='all'||state.filter===d.status||(state.filter==='mismatch'&&d.mismatch==='1')) &&
      (state.methodFilter==='all'||d.method===state.methodFilter);
  });
  const bySerial=(a,b)=>Number(a.dataset.serial)-Number(b.dataset.serial);
  const mode=state.sort;
  visible.sort((a,b)=>{
    if(mode==='serial') return bySerial(a,b);
    const paid=mode.startsWith('paid_'), key=paid?'paidAmount':'amount';
    if(paid && (a.dataset[key]===''||b.dataset[key]==='')){
      if(a.dataset[key]===b.dataset[key])return bySerial(a,b);
      return a.dataset[key]===''?1:-1;
    }
    const delta=Number(a.dataset[key])-Number(b.dataset[key]);
    return (mode.endsWith('_desc')?-delta:delta)||bySerial(a,b);
  });
  return {visible,paidCount:visible.filter(row=>row.dataset.status==='paid').length,
    total:visible.reduce((sum,row)=>sum+(row.dataset.status==='paid'?Number(row.dataset.paidAmount):0),0)};
}
function filterFeeEntries(){
  const list=document.querySelector('#fee-entry-list');
  if(!list)return;
  const rows=Array.from(list.querySelectorAll('[data-fee-entry]'));
  const {visible,paidCount,total}=feeFilterResult(rows,feeState);
  const matches=new Set(visible);
  for(const row of rows)row.hidden=!matches.has(row);
  for(const row of visible)list.append(row);
  const result=document.querySelector('#fee-filter-count');
  if(result)result.textContent=visible.length?'篩選後 '+visible.length+' 人（已登記 '+paidCount+' 人）｜金額合計 '+feeMoney(total):'沒有符合的隊員｜金額合計 '+feeMoney(0);
}
async function showFeeEntries(id=feeState.current){
  const panel=document.querySelector('#panel');
  const [{item,entries,candidates},{methods}]=await Promise.all([api('/admin/fees/'+encodeURIComponent(id)+'/entries'),api('/admin/fees/methods')]);
  if(!panel.isConnected||session.tab!=='fees') return;
  if(feeState.current!==id){feeState.query='';feeState.filter='all';feeState.methodFilter='all';feeState.sort='serial';}
  if(feeState.methodFilter!=='all'&&!methods.some(m=>m.id===feeState.methodFilter&&(m.active||entries.some(e=>e.payment_method_id===m.id)))) feeState.methodFilter='all';
  Object.assign(feeState,{current:id,candidates,methods,selected:new Set()});
  const voluntary=item.fee_kind==='voluntary', paid=entries.filter(e=>e.paid_at), unpaid=entries.filter(e=>!e.paid_at), mismatched=paid.filter(e=>e.paid_amount!==e.amount);
  const total=paid.reduce((sum,e)=>sum+e.paid_amount,0);
  panel.innerHTML=`<section class="admin-card"><button class="subtle" data-action="fee-back">返回收費項目</button><h2>${esc(item.name)}｜財務對帳</h2><div class="admin-actions"><button class="subtle" data-action="fee-share" data-id="${esc(id)}">複製收費連結</button><a class="button subtle" href="/api/admin/fees/${esc(id)}/export" download>匯出完整名單 CSV</a></div>
<p>預設 ${feeMoney(item.default_amount)}｜${feeKindLabel(item.fee_kind)}｜名單 ${entries.length} 人</p>
<p>${voluntary?'已報名':'已繳費'} ${paid.length} 人｜${voluntary?'未報名':'未繳費'} ${unpaid.length} 人｜已登記 ${feeMoney(total)}｜金額不符 ${mismatched.length} 人</p>
${voluntary?'':`<p>應收合計 ${feeMoney(entries.reduce((sum,e)=>sum+e.amount,0))}｜未繳應收 ${feeMoney(unpaid.reduce((sum,e)=>sum+e.amount,0))}</p>`}
<div class="admin-form"><div class="form-grid"><label>搜尋名單<input id="fee-entry-query" type="search" placeholder="編號、綽號、姓名或末五碼" value="${esc(feeState.query)}"></label><label>篩選<select id="fee-entry-filter">${[['all','全部'],['paid',voluntary?'已報名':'已繳費'],['unpaid',voluntary?'未報名':'未繳費'],['mismatch','金額不符']].map(([key,label])=>`<option value="${key}" ${feeState.filter===key?'selected':''}>${label}</option>`).join('')}</select></label>
<label>繳款方式<select id="fee-method-filter"><option value="all">全部方式</option>${methods.filter(m=>m.active||entries.some(e=>e.payment_method_id===m.id)).map(m=>`<option value="${esc(m.id)}" ${feeState.methodFilter===m.id?'selected':''}>${esc(m.name)}${m.active?'':'（停用）'}</option>`).join('')}</select></label>
<label>排序<select id="fee-sort">${[['serial','流水號'],['paid_desc','登記金額（高到低）'],['paid_asc','登記金額（低到高）'],['amount_desc','應繳金額（高到低）'],['amount_asc','應繳金額（低到高）']].map(([key,label])=>`<option value="${key}" ${feeState.sort===key?'selected':''}>${label}</option>`).join('')}</select></label></div></div>
<p id="fee-filter-count" role="status"></p>
</section><div id="fee-entry-list">${entries.map(e=>feeEntryRow(e,id,item.fee_kind,methods)).join('')}</div>
<section class="admin-card"><h2>加入隊員</h2><form class="admin-form" data-form="fee-add"><label>搜尋隊員<input id="fee-member-query" type="search" placeholder="編號、綽號或姓名"></label><div class="admin-actions"><button class="subtle" type="button" data-action="fee-select-all">勾選所有候選</button><button class="subtle" type="button" data-action="fee-select-none">取消全部勾選</button></div><div id="fee-member-picker">${feeCandidateRows()}</div><div class="admin-actions"><button>加入應繳名單</button></div></form></section>`;
  filterFeeEntries();
}
const raceDeadlines = [
  ['interest_deadline', '隊內報名截止'],
  ['supplement_deadline', '隊內補件截止'],
  ['official_deadline', '官方送件截止'],
];

function raceForm(race = {}) {
  return `<form class="admin-form" data-form="race" data-id="${esc(race.id)}" data-version="${esc(race.version)}">
<label>賽事名稱<input name="name" maxlength="120" required value="${esc(race.name)}"></label>
<label>船別／組別（每行一個，可隨時新增）<textarea name="groups" rows="4" maxlength="4000" placeholder="男子組一船&#10;男子組二船">${esc((race.groups ?? ['公開組','混合組','女子組']).join('\n'))}</textarea></label>
<small>建好後到報名名單搜尋選人，看誰缺資料。</small>
<div class="admin-actions"><button>${race.id ? '儲存變更' : '新增賽事'}</button>
${race.id ? '<button class="subtle" type="button" data-action="clear-race">取消編輯</button>' : ''}</div></form>`;
}

function raceOfficerForm(race) {
  const assigned = new Set((race.officers ?? []).map(officer => officer.account_id));
  return `<form class="admin-form" data-form="race-officers" data-id="${esc(race.id)}">
<p>指派賽務（一般管理員）：被指派者只能處理這場賽事的報名名單、補件連結與匯出。</p>
${session.raceAccounts.length ? session.raceAccounts.map(account =>
  `<label class="check"><input type="checkbox" name="account_ids" value="${esc(account.id)}" ${assigned.has(account.id) ? 'checked' : ''}>${esc(account.position)}（${esc(account.username)}）</label>`).join('')
  : '<p>還沒有啟用中的一般管理員帳號，請先到職位帳號建立。</p>'}
<div class="admin-actions"><button class="subtle">儲存賽務指派</button></div></form>`;
}

async function showRaces() {
  const panel = document.querySelector('#panel');
  const { races, accounts } = await api('/admin/races');
  if (!panel.isConnected || session.tab !== 'races') return;
  session.races = races;
  session.raceAccounts = accounts ?? [];
  const isSuper = session.account?.role === 'super';
  panel.innerHTML = `${isSuper ? `<section class="admin-card" id="race-editor"><h2>新增賽事</h2>${raceForm()}</section>
<section class="admin-card"><h2>實測用測試資料</h2>
<p>一鍵建立「範例賽事（測試）」與停用的「測試隊員」（合成資料，已勾入報名名單，缺件只剩參賽組別），可直接實測報名名單與補件連結。重複按不會重複建立；測試隊員已停用並標記測試，不參與排船。賽事目前沒有刪除功能，測試後可把隊員移出名單。</p>
<div class="admin-actions"><button class="subtle" type="button" data-action="seed-race-demo">建立測試賽事與隊員</button></div></section>` : ''}
<section class="admin-card"><h2>${isSuper ? '賽事列表' : '我被指派的賽事'}</h2>${races.length ? `<ul class="admin-list">${races.map(race => `<li>
<strong>${esc(race.name)}</strong>
<p>賽務：${race.officers?.length ? race.officers.map(officer => esc(officer.position) + '（' + esc(officer.username) + '）').join('、') : '尚未指派'}</p>
<div class="admin-actions">${isSuper ? `<button class="subtle" type="button" data-action="edit-race" data-id="${esc(race.id)}">編輯</button>
` : ''}
<button class="subtle" type="button" data-action="race-entries" data-id="${esc(race.id)}">報名名單</button>
<a class="button subtle" href="/api/admin/races/${esc(race.id)}/export" download>匯出名單 CSV</a></div>
${isSuper ? raceOfficerForm(race) : ''}</li>`).join('')}</ul>` : `<p>${isSuper ? '還沒有賽事。' : '還沒有被指派的賽事，請聯絡超級管理員指派。'}</p>`}</section>`;
}

function editRace(race = {}) {
  const editor = document.querySelector('#race-editor');
  editor.innerHTML = `<h2>${race.id ? '編輯賽事草稿' : '新增賽事'}</h2>${raceForm(race)}`;
  editor.querySelector('input').focus();
}

const staleWarning = (...times) => {
  const latest = times.filter(Boolean).sort().at(-1);
  if (!latest) return '⚠ 賽務資料尚未登錄';
  const months = (Date.now() - Date.parse(latest)) / 2629800000;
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

function raceGroupInput(entry, groups) {
  const options = [...new Set([...groups, ...(entry.group_name ? [entry.group_name] : [])])];
  return '<select name="group_name"><option value="">尚未選船別</option>' + options.map(option =>
    '<option value="' + esc(option) + '"' + (option === entry.group_name ? ' selected' : '') + '>' +
    esc(option) + '</option>').join('') + '</select>';
}

async function showRaceEntries(raceId = session.raceEntryRaceId) {
  const panel = document.querySelector('#panel');
  const race = session.races.find(item => item.id === raceId);
  const [{ entries, members, groups }, { links }] = await Promise.all([
    api('/admin/races/' + raceId + '/entries'), api('/admin/races/' + raceId + '/links')]);
  if (!panel.isConnected || session.tab !== 'races') return;
  session.raceEntryRaceId = raceId;
  session.raceEntries = entries;
  session.raceMembers = members;
  session.raceLinks = links;
  panel.innerHTML = `<section class="admin-card" id="race-entry-editor"><h2>${esc(race?.name ?? '賽事')}｜報名名單</h2>${raceEntryForm()}
<p>名單共 ${entries.length} 人（含備取），CSV 匯出全部名單，缺件欄位留白。</p>
<a class="button subtle" href="/api/admin/races/${esc(raceId)}/export" download>匯出名單 CSV</a>
<div class="admin-actions"><button class="subtle" type="button" data-action="back-races">回賽事列表</button></div></section>
<section class="admin-card"><h2>報名隊員與缺件</h2>${entries.length ? `<ul class="admin-list">${entries.map(entry => `<li>
<strong>${esc(raceMemberName({ name: entry.member_name, nickname: entry.member_nickname }))}</strong>
<p>${entry.missing.length ? '⚠ 資料不全，尚缺：' + esc(entry.missing.join('、')) : '必填欄位已齊全'}${entry.attachments?.length ? '' : ' · ⚠ 缺參賽個人照片'}${staleWarning(entry.profile.updated_at, entry.attachments?.[0]?.created_at) ? ' · ' + staleWarning(entry.profile.updated_at, entry.attachments?.[0]?.created_at) : ''}</p>
<p>永久資料：聯絡電話${entry.profile.contact ? '已填' : '未填'} · 緊急聯絡人${entry.profile.emergency_contact_name ? '已填' : '未填'} · 緊急聯絡人電話${entry.profile.emergency_contact_phone ? '已填' : '未填'} · 生日${entry.profile.birthday ? '已填' : '未填'}</p>
${entry.fields.filter(field => field.profile_source).map(field => `<p>${esc(field.label)}：${esc(field.value ?? '尚未填寫')}</p>`).join('')}
<form class="admin-form" data-form="race-entry-group" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}"><label>參賽組別（幹部選）${raceGroupInput(entry, groups ?? [])}</label></form>
<p>參賽個人照片：${entry.attachments?.length ? '' : '尚無'}</p>
${entry.attachments?.length ? `<ul class="admin-list">${entry.attachments.map(item => `<li><strong>${esc(item.filename)}</strong>
<p>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · 上傳：${esc(item.uploaded_by)}</small></p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}?inline=1" alt="${esc(item.filename)} 預覽" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/races/${esc(raceId)}/attachments/${esc(item.id)}" download>下載參賽個人照片</a>
<button class="danger" type="button" data-action="delete-race-attachment" data-id="${esc(item.id)}" data-entry-id="${esc(entry.id)}">刪除參賽個人照片</button></div></li>`).join('')}</ul>` : ''}
<div class="admin-actions"><button class="danger" type="button" data-action="remove-race-entry" data-id="${esc(entry.id)}" data-version="${esc(entry.version)}">移出名單</button></div></li>`).join('')}</ul>` : '<p>還沒有報名隊員，請在上方勾選。</p>'}</section>
<section class="admin-card"><h2>隊員補件限時連結</h2>
<p>請在隊員清單的賽務資料編輯頁產生個人補件連結。</p>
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
<button class="subtle" type="button" data-action="clear-member-profile">取消編輯</button><span id="member-race-link-slot"></span>
</div></form>`;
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
${editing ? `<div class="member-line">${member.line_picture ? `<img class="member-thumb" src="${esc(member.line_picture)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="member-line-name">${member.line_bound ? esc(member.line_name || '已綁定') : '未綁定'}</span>
${member.line_bound ? `<button class="subtle" type="button" data-action="member-line-unbind" data-id="${esc(member.member_id)}">解除綁定</button>` : ''}</div>` : ''}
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
${member.latest_image_attachment_id ? `<a class="member-thumb-link" href="/api/admin/member-profiles/${encodeURIComponent(member.member_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" target="_blank" rel="noopener"><img class="member-thumb" src="/api/admin/member-profiles/${encodeURIComponent(member.member_id)}/attachments/${esc(member.latest_image_attachment_id)}?inline=1" alt="${esc(raceMemberName(member))} 參賽個人照片預覽" loading="lazy"></a>` : ''}</li>`).join('')}</ul>` : '<p>沒有符合條件的隊員。</p>'}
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
  return `<ul class="admin-list">${attachments.map(item => `<li><h3>參賽個人照片</h3><p><small>${esc(item.filename)}<br>${esc(item.content_type)} · ${Math.max(1, Math.round(item.size / 1024))} KB · 上傳：${esc(item.uploaded_by)}</p>
${item.content_type.startsWith('image/') ? `<a href="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}?inline=1" target="_blank" rel="noopener"><img class="attachment-thumb" src="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}?inline=1" alt="${esc(item.filename)} 預覽" loading="lazy"></a>` : ''}
<div class="admin-actions"><a class="button subtle" href="/api/admin/member-profiles/${encodeURIComponent(session.profileAttachmentMemberId)}/attachments/${esc(item.id)}" download>下載參賽個人照片</a>
<button class="danger" type="button" data-action="delete-member-attachment" data-id="${esc(item.id)}" data-member-id="${esc(session.profileAttachmentMemberId)}">刪除參賽個人照片</button></div></li>`).join('')}</ul>`;
}

async function loadMemberAttachments(memberId) {
  const target = document.querySelector('#member-attachments');
  if (!target) return;
  try {
    const { attachments } = await api('/admin/member-profiles/' + encodeURIComponent(memberId) + '/attachments');
    if (!target.isConnected || session.profileAttachmentMemberId !== memberId) return;
    target.innerHTML = memberAttachmentList(attachments) +
'<div data-inline-status data-member-attachment-status role="status" aria-live="polite"></div>';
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
    target.innerHTML = races.length ? '<h3>歷史賽事</h3>' + races.map(race => {
      return `<p>${esc(race.race_name)}｜${esc(race.group_name ?? '尚未選船別')}</p>`; }).join('') : '';
    const slot = document.querySelector('#member-race-link-slot');
    if (slot && races.length) slot.innerHTML = races.map(race =>
      '<button class="subtle" type="button" data-action="member-race-link" data-race-id="' + esc(race.race_id) +
      '" data-member-id="' + esc(memberId) + '">產生補件連結' + (races.length > 1 ? '（' + esc(race.race_name) + '）' : '') + '</button>').join('');
  } catch (error) {
    if (target.isConnected) target.innerHTML = '<p>補件連結載入失敗。</p>';
  }
}

function editMemberProfile(member) {
  const editor = document.querySelector('#member-profile-editor');
  session.profileAttachmentMemberId = member.member_id;
  editor.innerHTML = `<h2>${esc(raceMemberName(member))}｜賽務資料</h2>${memberProfileForm(member)}
<div id="member-race-link-result"></div>
<div id="member-attachments"><p>參賽個人照片載入中…</p></div>
<div id="member-races"></div>`;
  editor.querySelector('input').focus();
  loadMemberAttachments(member.member_id);
  loadMemberRaces(member.member_id);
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
    theme: showThemes, accounts: showAccounts, audit: showAudit, races: showRaces, fees: showFees, members: showMembers, 'member-list': showMemberList,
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
      case 'fee-item':
      case 'fee-method': {
        const isMethod = form.dataset.form === 'fee-method';
        const payload = {name:data.name,active:form.elements.active.checked};
        if(isMethod) payload.instructions=data.instructions;
        else {payload.default_amount=Number(data.default_amount);payload.fee_kind=data.fee_kind;}
        if(id) payload.version=Number(form.dataset.version);
        await api('/admin/fees'+(isMethod?'/methods':'')+(id?'/'+encodeURIComponent(id):''),id?'PATCH':'POST',payload);
        await showFees(); message('已儲存。'); break;
      }
      case 'fee-add':
        syncFeeSelection();
        if(!feeState.selected.size) {message('請先勾選隊員。',true,feedback);break;}
        await api('/admin/fees/'+feeState.current+'/entries','POST',{member_ids:[...feeState.selected]});
        await showFeeEntries(); message('應繳名單已新增。'); break;
      case 'fee-finance': {
        const formData=new FormData(form);
        await apiForm(feePaymentPath(feeState.current,id),formData);
        await showFeeEntries();message('繳費資料已儲存。');break;
      }
      case 'fee-amount':
        await api('/admin/fees/'+feeState.current+'/entries/'+encodeURIComponent(id),'PATCH',{amount_override:data.amount_override.trim()===''?null:Number(data.amount_override),version:Number(form.dataset.version)});
        await showFeeEntries(); message('個別金額已儲存。'); break;
      case 'race':
        if (id) data.version = Number(form.dataset.version);
        await api('/admin/races' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        if (session.tab === 'races') {
          await showRaces();
          message(id ? '賽事草稿已更新。' : '賽事草稿已新增。');
        }
        break;
      case 'race-entry':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries', 'POST',
          { member_ids: new FormData(form).getAll('member_ids') });
        await showRaceEntries();
        message('報名名單已儲存。');
        break;
      case 'race-entry-group':
        await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'PATCH',
          { group_name: data.group_name, version: Number(form.dataset.version) });
        await showRaceEntries();
        message('參賽組別已儲存。');
        break;
      case 'race-officers':
        await api('/admin/races/' + id + '/officers', 'PUT',
          { account_ids: new FormData(form).getAll('account_ids') });
        await showRaces();
        message('賽務指派已儲存。');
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
  if (event.target.id === 'fee-entry-query') {feeState.query=event.target.value;filterFeeEntries();}
  if (event.target.id === 'fee-member-query') {
    syncFeeSelection();
    document.querySelector('#fee-member-picker').innerHTML=feeCandidateRows(event.target.value);
  }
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
  if(event.target.id==='fee-entry-filter'){feeState.filter=event.target.value;filterFeeEntries();return;}
  if(event.target.id==='fee-method-filter'){feeState.methodFilter=event.target.value;filterFeeEntries();return;}
  if(event.target.id==='fee-sort'){feeState.sort=event.target.value;filterFeeEntries();return;}
  const finance=event.target.closest?.('form[data-form="fee-finance"]');
  if(finance && event.target.name==='method_id'){
    const bank=event.target.value==='bank_transfer',other=event.target.value==='other';
    finance.querySelector('[data-fee-bank]').hidden=!bank;finance.elements.bank_last5.required=bank;finance.elements.bank_last5.disabled=!bank;
    finance.querySelector('[data-fee-other]').hidden=!other;finance.elements.note.disabled=!other;return;
  }
  if (event.target.id === 'member-list-status') {
    session.memberListStatus = event.target.value;
    session.memberListPage = 1;
    renderMemberListResults();
    return;
  }
  const form = event.target.closest?.('form[data-form]');
  if (!form || form.dataset.busy) return;
  if (form.dataset.form === 'race-entry-group') { form.requestSubmit(); return; }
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
      case 'fee-registration':
        if(id==='1'&&!confirm('確認已可正式收集繳款證明？'))break;
        await api('/admin/fees/settings','PATCH',{registration_enabled:id==='1'});
        await showFees();message('公開繳費登記設定已更新。');break;
      case 'fee-share': {
        const link=feeShareLink(id,button.dataset.serial);
        try{await navigator.clipboard.writeText(link);message('已複製繳費連結。');}catch{prompt('複製繳費連結',link);}
        break;
      }
      case 'fee-edit': editFee(feeState.items.find(f=>f.id===id)); break;
      case 'fee-clear': editFee(); break;
      case 'fee-method-edit': editFeeMethod(feeState.methods.find(m=>m.id===id)); break;
      case 'fee-method-clear': editFeeMethod(); break;
      case 'fee-roster': await showFeeEntries(id); break;
      case 'fee-back': await showFees(); break;
      case 'fee-select-all':
      case 'fee-select-none':
        feeState.selected=new Set(action==='fee-select-all'?feeState.candidates.map(m=>m.id):[]);
        document.querySelector('#fee-member-picker').innerHTML=feeCandidateRows(document.querySelector('#fee-member-query').value); break;
      case 'fee-payment-revoke':
        if(confirm('確定撤銷這筆繳費登記？目前證明也會刪除，隊員可重新登記。')){
          await api(feePaymentPath(feeState.current,id),'DELETE',{version:Number(button.dataset.version)});
          await showFeeEntries();message('已撤銷繳費登記。');
        }
        break;
      case 'fee-member-remove':
        if(confirm('確定移出這名隊員？')) {
          await api('/admin/fees/'+feeState.current+'/entries/'+encodeURIComponent(id),'DELETE',{version:Number(button.dataset.version)});
          await showFeeEntries(); message('已移出名單。');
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
      case 'member-race-link': {
        const created = await api('/admin/races/' + button.dataset.raceId + '/links', 'POST',
          { member_id: button.dataset.memberId, days: 7 });
        const slot = document.querySelector('#member-race-link-result');
        if (slot) slot.innerHTML = '<label>補件連結（只顯示這一次，請立即複製傳給隊員）' +
          '<input readonly value="' + esc(created.url) + '"></label>';
        message('補件連結已產生，只顯示這一次，請立即複製。');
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
        if (confirm('確定要把這位隊員移出報名名單？隊員賽務資料及照片仍保留。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/entries/' + id, 'DELETE',
            { version: Number(button.dataset.version) });
          await showRaceEntries();
          message('已移出報名名單。');
        }
        break;
      case 'delete-race-attachment':
        if (confirm('確定要刪除這張共用參賽個人照片？所有賽事都會失去這張照片。')) {
          await api('/admin/races/' + session.raceEntryRaceId + '/attachments/' + id, 'DELETE');
          await showRaceEntries();
          setRaceEntryStatus(button.dataset.entryId, 'attachment', '參賽個人照片已刪除。');
        }
        break;
      case 'delete-member-attachment':
        if (confirm('確定要刪除這張共用參賽個人照片？所有賽事都會失去這張照片。')) {
          await api('/admin/member-profiles/' + encodeURIComponent(button.dataset.memberId) + '/attachments/' + id, 'DELETE');
          await loadMemberAttachments(button.dataset.memberId);
          const status = document.querySelector('[data-member-attachment-status]');
          if (status) inlineStatus(status, '參賽個人照片已刪除。', 'success');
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
      case 'member-line-unbind': {
        const member = session.memberProfiles.find(item => item.member_id === id);
        if (!member || !confirm('確定解除 #' + formatSerial(member.serial_no) + ' ' + raceMemberName(member) + ' 的 LINE 綁定？對方之後可以重新綁定。')) break;
        await api('/admin/member-profiles/' + encodeURIComponent(id) + '/line-binding', 'DELETE');
        session.memberProfiles = (await api('/admin/member-profiles')).members;
        document.querySelector('#member-list-results').innerHTML = memberListResults();
        editMember(session.memberProfiles.find(item => item.member_id === id));
        message('已解除 LINE 綁定。');
        break;
      }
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

