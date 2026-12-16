'use strict';

const app = document.querySelector('#app');
const flash = document.querySelector('#flash');
const labels = ['練習通知', '隊務公告', '聚餐活動', '新生招募', '其他'];
const events = {
  'account.bootstrap': '初始化超級管理員', 'account.created': '新增職位帳號',
  'account.position_changed': '修改職位名稱', 'account.role_changed': '修改權限',
  'account.enabled': '啟用帳號', 'account.disabled': '停用帳號',
  'account.password_reset': '重設密碼', 'account.password_changed': '修改密碼',
  'notice.created': '新增公告', 'notice.updated': '修改公告', 'notice.deleted': '刪除公告',
  'dispatch.member': '儲存隊員', 'dispatch.practice': '儲存練習場次', 'dispatch.boat': '儲存船次',
  'dispatch.import': '匯入船次', 'dispatch.publish': '發布排船', 'dispatch.unpublish': '取消公告排船',
  'dispatch.privacy': '修改排船公開設定', 'dispatch.sheet': '設定試算表來源', 'dispatch.delete': '刪除排船草稿資料',
  'notice.published': '開啟公告發布', 'notice.hidden': '隱藏公告',
};
const session = { account: null, tab: new URLSearchParams(location.search).has('dispatch') ? 'dispatch' : 'notices', notices: [], accounts: [] };
const roleName = role => role === 'super' ? '超級管理員' : '一般管理員';
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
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

function message(text = '', error = false) {
  flash.textContent = text;
  flash.classList.toggle('error', error);
}

function passwordInput(name, label, type = 'new-password') {
  return `<label>${label}<input name="${name}" type="password" autocomplete="${type}" maxlength="128" ${type === 'new-password' ? 'minlength="4"' : ''} required></label>`;
}

function usernameInput(autocomplete = 'off') {
  return `<label>職位帳號<input name="username" autocomplete="${autocomplete}" autocapitalize="none" maxlength="32" required></label>`;
}

function showLogin() {
  session.account = null;
  session.tab = new URLSearchParams(location.search).has('dispatch') ? 'dispatch' : 'notices';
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

function showShell() {
  const { account, tab } = session;
  const tabs = account.role === 'super'
    ? [['dispatch', '智慧交通局'], ['notices', '公告管理'], ['accounts', '職位帳號'], ['audit', '操作紀錄'], ['password', '修改密碼']]
    : [['dispatch', '智慧交通局'], ['notices', '公告管理'], ['password', '修改密碼']];
  app.innerHTML = `<p>${esc(account.position)}（${roleName(account.role)}）</p>
<div class="admin-toolbar">${account.mustChange ? '' : tabs.map(([key, title]) =>
    `<button type="button" data-action="tab" data-id="${key}" ${tab === key ? 'aria-current="page"' : 'class="subtle"'}>${title}</button>`).join('')}
<button type="button" class="subtle" data-action="logout">登出</button></div><div id="panel"></div>`;
}

function noticeForm(notice = {}) {
  return `<form data-form="notice" data-id="${esc(notice.id)}" class="admin-form">
<label>標題<input name="title" maxlength="120" required value="${esc(notice.title)}"></label>
<label>內文<textarea name="body" rows="5" maxlength="3000" required>${esc(notice.body)}</textarea></label>
<div class="form-grid"><label>類型<select name="category">${labels.map(label => `<option ${notice.category === label ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<label>發布日期<input name="publish_date" type="date" required value="${esc(notice.publish_date || today())}"></label></div>
<div class="form-grid"><label>外部連結<input name="link_url" type="url" maxlength="1500" placeholder="https://" value="${esc(notice.link_url)}"></label>
<label>連結按鈕文字<input name="link_label" maxlength="60" value="${esc(notice.link_label)}"></label></div>
<div class="form-grid"><label class="check"><input name="pinned" type="checkbox" ${notice.pinned ? 'checked' : ''}>置頂</label>
<label class="check"><input name="visible" type="checkbox" ${notice.visible ? 'checked' : ''}>顯示於首頁</label></div>
<small>顯示中的公告會於發布日期到達後登上首頁。</small>
<div class="admin-actions"><button>${notice.id ? '儲存變更' : '新增公告'}</button>
${notice.id ? '<button type="button" class="subtle" data-action="clear-notice">取消編輯</button>' : ''}</div></form>`;
}

async function showNotices() {
  session.notices = (await api('/admin/notices')).notices;
  document.querySelector('#panel').innerHTML = `<section class="admin-card" id="editor"><h2>新增公告</h2>${noticeForm()}</section>
<section class="admin-card"><h2>公告列表</h2>${session.notices.length ? `<ul class="admin-list">${session.notices.map(n => `<li>
<strong>${esc(n.title)}</strong><p>${esc(n.category)} · ${esc(n.publish_date)} · ${n.visible ? (n.publish_date <= today() ? '公開' : '預定發布') : '隱藏'}${n.pinned ? ' · 置頂' : ''}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-notice" data-id="${n.id}">編輯</button>
<button type="button" class="danger" data-action="delete-notice" data-id="${n.id}">刪除</button></div></li>`).join('')}</ul>` : '<p>還沒有公告。</p>'}</section>`;
}

function editNotice(notice) {
  const editor = document.querySelector('#editor');
  editor.innerHTML = `<h2>${notice.id ? '編輯公告' : '新增公告'}</h2>${noticeForm(notice)}`;
  editor.querySelector('input').focus();
}

function roleSelect(role) {
  return `<label>權限<select name="role"><option value="admin">一般管理員</option><option value="super" ${role === 'super' ? 'selected' : ''}>超級管理員</option></select></label>`;
}

function accountForm(account) {
  const editing = Boolean(account);
  return `<form data-form="${editing ? 'edit-account' : 'account'}" data-id="${esc(account?.id)}" class="admin-form">
${editing ? `<p>職位帳號 ${esc(account.username)}</p>` : usernameInput()}
<label>職位名稱<input name="position" maxlength="60" required value="${esc(account?.position)}"></label>
${roleSelect(account?.role)}${editing ? `<label class="check"><input type="checkbox" name="active" ${account.active ? 'checked' : ''}>啟用帳號</label>` : passwordInput('password', '初始密碼（至少 4 字元）')}
<div class="admin-actions"><button>${editing ? '儲存變更' : '建立帳號'}</button>
${editing ? '<button type="button" class="subtle" data-action="clear-account">取消編輯</button>' : ''}</div></form>`;
}

async function showAccounts() {
  session.accounts = (await api('/admin/accounts')).accounts;
  document.querySelector('#panel').innerHTML = `<section class="admin-card" id="editor"><h2>建立職位帳號</h2>${accountForm()}</section>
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
  const page = await api('/admin/audit' + (before ? '?before=' + encodeURIComponent(before) : ''));
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><h2>操作紀錄</h2>
${page.entries.length ? `<ul class="admin-list">${page.entries.map(log => `<li><strong>${esc(events[log.action] ?? log.action)}</strong>
<p>${esc(log.actor)} · ${esc(log.target)}</p><time class="audit-time" datetime="${esc(log.occurred_at)}">${esc(logDate.format(new Date(log.occurred_at)))}</time></li>`).join('')}</ul>` : '<p>目前沒有操作紀錄。</p>'}
<div class="admin-actions">${before ? '<button class="subtle" type="button" data-action="audit-page">回到最新</button>' : ''}
${page.next ? `<button type="button" data-action="audit-page" data-id="${page.next}">較早紀錄</button>` : ''}</div></section>`;
}

async function refresh() {
  showShell();
  if (session.account.mustChange || session.tab === 'password') return showPassword();
  if (session.tab === 'dispatch') return showDispatch();
  if (session.tab === 'accounts') return showAccounts();
  if (session.tab === 'audit') return showAudit();
  return showNotices();
}

async function handleError(error) {
  if (error.status === 401 && session.account) showLogin();
  message(error instanceof ApiError ? error.message : '無法連線。請稍後再試。', true);
}

app.addEventListener('submit', async event => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.closest('[data-dispatch-root]')) return;
  event.preventDefault();
  const button = event.submitter;
  if (button) button.disabled = true;
  message();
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
          message('兩次輸入的新密碼不同。', true);
          break;
        }
        await api('/password', 'POST', { current: data.current, password: data.password });
        showLogin();
        message('密碼已更新，請用新密碼登入。');
        break;
      case 'notice':
        data.pinned = Boolean(data.pinned);
        data.visible = Boolean(data.visible);
        await api('/admin/notices' + (id ? '/' + id : ''), id ? 'PATCH' : 'POST', data);
        await showNotices();
        message(id ? '公告已更新。' : '公告已新增。');
        break;
      case 'account':
        await api('/admin/accounts', 'POST', data);
        await showAccounts();
        message('職位帳號已建立。');
        break;
      case 'edit-account':
        data.active = Boolean(data.active);
        await api('/admin/accounts/' + id, 'PATCH', data);
        if (id === session.account.id && (!data.active || data.role !== session.account.role)) {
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
    await handleError(error);
  } finally {
    if (button) button.disabled = false;
  }
});

app.addEventListener('click', async event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  message();
  button.disabled = true;
  try {
    switch (action) {
      case 'tab':
        session.tab = id;
        await refresh();
        break;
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
