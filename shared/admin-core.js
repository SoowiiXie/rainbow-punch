'use strict';

const app = document.querySelector('#app');
const flash = document.querySelector('#flash');
const campaignAdmin = document.body.dataset.theme === 'campaign';
const audienceOptions = [['shared','共用公告'],['official','僅正式版'],['campaign','僅競選版']];
const events = {
  'account.bootstrap': '初始化超級管理員', 'account.created': '新增帳號',
  'account.username_changed': '修改登入帳號', 'account.position_changed': '修改職稱', 'account.role_changed': '修改帳號等級', 'account.permissions_changed': '修改功能權限',
  'account.enabled': '啟用帳號', 'account.disabled': '停用帳號',
  'account.password_reset': '重設密碼', 'account.password_changed': '修改密碼', 'account.password_reset_line': '以 LINE 驗證設定新密碼',
  'account.member_linked': '帳號連結隊員主檔', 'account.member_unlinked': '取消帳號與主檔連結',
  'member.registered': '隊員註冊', 'member.claimed': '隊員認領主檔', 'member.self_updated': '隊員更新本人資料',
  'member_claim.created': '產生認領連結', 'member_claim.revoked': '撤銷認領連結',
  'account.line_linked': '綁定 LINE 登入', 'account.line_unlinked': '解除 LINE 登入綁定',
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
  'dispatch.import': '匯入船次', 'dispatch.publish': '公布船次', 'dispatch.unpublish': '取消公布船次',
  'dispatch.privacy': '修改排船公開設定', 'dispatch.sheet': '設定試算表來源', 'dispatch.delete': '刪除排船草稿資料',
  'activity.created': '新增活動', 'activity.updated': '修改活動', 'activity.published': '發布活動', 'activity.cancelled': '取消活動', 'activity.restored': '恢復活動', 'activity.deleted': '刪除活動草稿',
  'activity.race_linked': '賽事連結活動', 'activity.cover_updated': '更新活動封面', 'activity.registration_updated': '活動報名異動',
  'activity_category.created': '新增活動分類', 'activity_category.updated': '修改活動分類', 'notice_category.created': '新增公告分類', 'notice_category.updated': '修改公告分類',
  'training.season_created': '新增賽季', 'training.season_updated': '修改賽季設定', 'training.season_opened': '啟用賽季', 'training.season_closed': '結束賽季', 'training.season_deleted': '刪除賽季',
  'training.days_added': '新增練習日', 'training.days_updated': '修改練習日', 'training.day_deleted': '刪除練習日',
  'training.intention_updated': '隊員更新練習意願', 'training.intention_proxied': '幹部代填練習意願', 'training.exception_granted': '個別開放填寫意願', 'training.exception_revoked': '撤銷個別開放',
  'training.attendance_marked': '登記出席', 'training.attendance_finalized': '完成當日出席紀錄', 'training.attendance_corrected': '更正出席紀錄',
  'line.attendance_enabled': '啟用 LINE 群組點名', 'line.attendance_disabled': '停用 LINE 群組點名',
  'river.seeded': '初始化攝影機來源', 'river.created': '新增攝影機', 'river.updated': '修改攝影機',
  'notice.published': '開啟公告發布', 'notice.hidden': '隱藏公告', 'theme.updated': '更新首頁主題', 'schedule.updated': '修改自動通知設定',
};
function initialAdminTab() {
  const params = new URLSearchParams(location.search);
  if (params.has('river')) return 'river';
  if (params.has('export')) return 'export';
  if (params.get('tab') === 'members') return 'members';
  if (params.has('dispatch') || params.has('import')) return 'dispatch';
  const tab = params.get('admin');
  return ['home','training','activities','dispatch','river','notices','races','fees','members','member-list','accounts','audit','export','theme','schedule','password'].includes(tab) ? tab : 'home';
}

const session = { account: null, tab: initialAdminTab(), notices: [], noticeCategories: [], accounts: [], accountQuery: '', accountPage: 1, cameras: [], races: [], raceFields: [], raceFieldRaceId: null, raceEntries: [], raceMembers: [], raceEntryRaceId: null, raceLinks: [], raceLinkOnce: null, raceAccounts: [], memberProfiles: [], memberListQuery: '', memberListStatus: 'all', memberListPage: 1 };
const roleName = role => role === 'super' ? '超級管理員' : role === 'member' ? '隊員' : '一般幹部';
// 與 auth/access.js 的 permissionNames 對應；前端只決定顯示，實際驗權在伺服器。
const permissionLabels = { dispatch: '排船管理', training: '訓練管理', race: '賽務管理', activity: '活動管理', finance: '財務管理', administration: '行政管理', member_management: '隊員管理' };
const can = (...codes) => session.account?.role === 'super' || codes.some(code => session.account?.permissions?.includes(code));
const accountTitle = account => account.position || account.username;
const accountLabel = account => account.position ? account.position + '（' + account.username + '）' : account.username;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
// 台灣日期與時間顯示；localInput 供 datetime-local 欄位使用。
const weekdayNames = '日一二三四五六';
const dateText = date => Number(date.slice(5, 7)) + '/' + Number(date.slice(8)) + '（' + weekdayNames[new Date(date).getUTCDay()] + '）';
const localInput = iso => iso ? new Date(Date.parse(iso) + 8 * 3600000).toISOString().slice(0, 16) : '';
const momentText = iso => { const local = localInput(iso); return dateText(local.slice(0, 10)) + ' ' + local.slice(11); };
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
  // 登入狀態改變時，讓共用頁首的通知鈴鐺重新確認。
  if (method === 'POST' && ['/session', '/logout', '/password'].includes(path)) document.dispatchEvent(new CustomEvent('rp:session', { detail: path }));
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
  return `<label>登入帳號<input name="username" value="${esc(value)}" autocomplete="${autocomplete}" autocapitalize="none" maxlength="32" required></label>`;
}

function showLogin() {
  document.body.classList.remove('admin-signed-in');
  session.account = null;
  session.tab = initialAdminTab();
  session.cameras = [];
  session.accounts = [];
  session.accountQuery = '';
  session.accountPage = 1;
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
  resetTrainingView();
  resetActivityView();
  const setup = new URLSearchParams(location.search).has('setup');
  // LINE 按鈕一律顯示；未設定時按下後提示改用帳密。
  app.innerHTML = `<section class="admin-card auth-card login-card"><h2>${setup ? '首次設定' : '幹部登入'}</h2>
${setup ? '' : `<div class="login-line">${lineLoginLink('login', '使用 LINE 登入')}<p class="line-divider">或用帳號密碼</p></div>`}
<form data-form="${setup ? 'setup' : 'login'}" class="admin-form">
${setup ? '<label>一次性設定碼<input name="code" type="password" autocomplete="off" maxlength="128" required></label>' : ''}
${usernameInput(setup ? 'off' : 'username')}
${passwordInput('password', setup ? '初始密碼（至少 4 字元）' : '密碼', setup ? 'new-password' : 'current-password')}
<button>${setup ? '建立超級管理員' : '登入'}</button></form>
${setup ? '' : '<p><a href="/reset-password">忘記密碼？</a></p><p>一般隊員請到<a href="/home">隊員首頁</a>登入或註冊。</p>'}</section>`;
}

function showPassword() {
  const mandatory = session.account.mustChange;
  document.querySelector('#panel').innerHTML = `<section class="admin-card auth-card"><h2>修改密碼</h2>
${mandatory ? '<p>請先修改初始或重設密碼，再重新登入。</p>' : ''}
<form data-form="password" class="admin-form">${passwordInput('current', '目前密碼', 'current-password')}
${passwordInput('password', '新密碼（至少 4 字元）')}${passwordInput('confirm', '再次輸入新密碼')}
<div><button>更新密碼</button></div></form><p><a href="/reset-password">忘記目前密碼？用 LINE 驗證設定新密碼</a></p></section>${mandatory ? '' : '<section class="admin-card auth-card" data-line-settings><h2>LINE 登入</h2></section>'}`;
  if (!mandatory) showLineSettings();
}

function adminTabs(account) {
  // 隊員帳號沒有後台功能。
  if (account.role === 'member') return [];
  // 每個入口對應一項功能權限；allowed() 不帶權限為超級管理員限定。
  const allowed = (...codes) => account.role === 'super' || codes.some(code => account.permissions?.includes(code));
  const tabs = [
    [true, ['home', '幹部首頁', 'M4 11l8-7 8 7v9h-5v-6H9v6H4z']],
    [allowed('administration'), ['notices', '公告管理', 'M3 9v4h4l9 4V5L7 9H3Zm4 4 2 6h3l-2-5m9-5 2-2m-2 6 2 2']],
    [allowed('training', 'dispatch'), ['training', '訓練管理', 'M4 5h16v16H4zM4 10h16M8 3v4m8-4v4m-7 8.5 2.2 2.2L15.5 13']],
    [allowed('dispatch'), ['dispatch', '排船管理', 'M3 14h18l-4 5H7l-4-5Zm9 0V4l6 7h-6M4 22c2-1 3-1 5 0 2-1 4-1 6 0 2-1 3-1 5 0']],
    [allowed('administration'), ['river', '攝影機管理', 'M3 6h12v12H3zM15 10l6-3v10l-6-3']],
    [allowed('activity', 'race') || account.raceOfficer, ['activities', '活動管理', 'M4 9V6h16v3a3 3 0 0 0 0 6v3H4v-3a3 3 0 0 0 0-6Zm10-3v2m0 3v2m0 3v2']],
    [allowed('race') || account.raceOfficer, ['races', '賽事管理', 'M4 5h16v16H4zM4 9h16M8 3v4m8-4v4M8 14h8m-8 3h5']],
    [allowed('finance'), ['fees', '繳費管理', 'M4 6h16v12H4zM4 10h16M8 14h4']],
    [allowed('member_management'), ['members', '隊員資料', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8a7 7 0 0 1 14 0']],
    [allowed('member_management', 'race', 'dispatch'), ['member-list', '隊員清單', 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01']],
    [allowed('administration'), ['theme', '首頁主題', 'M3 11l9-8 9 8M6 10v10h12V10m-8 10v-5h4v5']],
    [allowed(), ['accounts', '帳號與權限', 'M4 19v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2M13 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm5 6a4 4 0 0 1 3 4v2']],
    [allowed(), ['schedule', '自動通知', 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 4v4.5l3 2M4 3 2 5m18-2 2 2']],
    [allowed(), ['audit', '操作紀錄', 'M7 4H4v16h16V4h-3M8 3h8v4H8zm0 9h8m-8 4h8']],
    [allowed(), ['export', '完整資料匯出', 'M4 15v5h16v-5M12 3v12m-5-5 5 5 5-5']],
  ];
  return tabs.filter(([show]) => show).map(([, tab]) => tab);
}

function adminLocation(tab) {
  const url = new URL(location.href);
  for (const key of ['river','export','dispatch','import','admin','tab']) url.searchParams.delete(key);
  if (tab === 'dispatch') {
    url.searchParams.set('dispatch','1');
    if (dispatch.tab !== 'boats') url.searchParams.set('tab',dispatch.tab);
  } else if (['river','export'].includes(tab)) url.searchParams.set(tab,'1');
  else if (tab !== 'home') url.searchParams.set('admin',tab);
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
    <div class="admin-navigation-heading"><strong>${account.mustChange ? '修改初始密碼' : tab === 'password' ? '密碼與 LINE 登入' : '管理功能'}</strong>
    <details class="admin-account"><summary><span>${esc(accountTitle(account))}</span><span class="sr-only">帳號選單</span></summary>
    <div class="admin-account-menu"><p>${roleName(account.role)}</p>
    ${account.mustChange ? '' : `<a data-admin-tab="password" href="${adminHref('password')}"${tab === 'password' ? ' aria-current="page"' : ''}>密碼與 LINE 登入</a>`}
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

