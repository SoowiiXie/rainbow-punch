function accountForm(account) {
  const editing = Boolean(account);
  const role = account?.role ?? 'admin';
  const levels = [['admin', '一般幹部'], ['super', '超級管理員'], ...(editing ? [['member', '一般隊員']] : [])];
  return `<form data-form="${editing ? 'edit-account' : 'account'}" data-id="${esc(account?.id)}" data-version="${esc(account?.version)}" class="admin-form">
${usernameInput('off', account?.username)}
<label>職稱（選填，僅供顯示）<input name="position" maxlength="60" value="${esc(account?.position)}"></label>
<label>帳號等級<select name="role">${levels.map(([value, label]) => `<option value="${value}" ${role === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<fieldset data-permissions ${role === 'admin' ? '' : 'hidden'}><legend>功能權限（可複選，也可以都不選）</legend>${Object.entries(permissionLabels).map(([code, label]) =>
  `<label class="check"><input type="checkbox" name="permissions" value="${code}" ${account?.role === 'admin' && account.permissions.includes(code) ? 'checked' : ''}>${label}</label>`).join('')}</fieldset>
<small>超級管理員固定擁有全部權限。改變等級會收回原有的功能權限與賽事指派，之後再升任須重新勾選。</small>
${editing ? `<label class="check"><input type="checkbox" name="active" ${account.active ? 'checked' : ''}>啟用帳號</label>` : passwordInput('password', '初始密碼（至少 4 字元）')}
<div class="admin-actions"><button>${editing ? '儲存變更' : '建立帳號'}</button>
${editing ? '<button type="button" class="subtle" data-action="clear-account">取消編輯</button>' : ''}</div></form>`;
}

function accountRow(a) {
  const access = a.role === 'super' ? '全部權限' : a.role === 'member' ? '' : a.permissions.map(code => permissionLabels[code]).join('、') || '未指派功能權限';
  return `<li>
<strong>${esc(accountTitle(a))}</strong><p>${esc(a.username)} · ${roleName(a.role)} · ${a.active ? '啟用' : '停用'}${a.mustChange && a.active ? ' · 待修改密碼' : ''}</p>${access ? `<p>功能權限：${esc(access)}</p>` : ''}
<p>隊員主檔：${a.member ? '#' + formatSerial(a.member.serial_no) + ' ' + esc(a.member.nickname) : '尚未連結'}</p>${a.line ? lineIdentityRow(a.line, 'LINE 已綁定') : ''}
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-account" data-id="${a.id}">編輯與權限</button>
${a.id === session.account.id ? '' : `<button type="button" class="subtle" data-action="reset" data-id="${a.id}">重設密碼</button>`}
${a.member ? a.role === 'member' ? '' : `<button type="button" class="subtle" data-action="account-member-unlink" data-id="${a.id}">取消主檔連結</button>`
    : `<button type="button" class="subtle" data-action="account-member" data-id="${a.id}">連結隊員主檔</button>`}
${a.line ? `<button type="button" class="subtle" data-action="account-line-unlink" data-id="${a.id}">解除 LINE 綁定</button>` : ''}</div></li>`;
}

function filterAccounts(accounts, query) {
  const keyword = String(query ?? '').trim().toLowerCase();
  const serial = keyword.replace(/^#/, '');
  return accounts.filter(a => !keyword || [a.username, a.position, a.member?.nickname, a.line?.name].some(value => (value ?? '').toLowerCase().includes(keyword)) ||
    (/^\d+$/.test(serial) && Number(serial) === a.member?.serial_no));
}

// 幹部全部列出；隊員帳號較多，沿用隊員清單的分頁。
function accountResults() {
  const found = filterAccounts(session.accounts, session.accountQuery);
  const staff = found.filter(a => a.role !== 'member');
  const { items, page, pages, total } = paginateMembers(found.filter(a => a.role === 'member'), session.accountPage);
  session.accountPage = page;
  return `<h3>幹部（${staff.length}）</h3>${staff.length ? `<ul class="admin-list">${staff.map(accountRow).join('')}</ul>` : '<p>沒有符合的幹部帳號。</p>'}
<h3>一般隊員（${total}）</h3>${total ? `<ul class="admin-list">${items.map(accountRow).join('')}</ul>
<div class="admin-actions"><button class="subtle" type="button" data-action="account-page" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>上一頁</button><span>第 ${page} / ${pages} 頁</span>
<button class="subtle" type="button" data-action="account-page" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>下一頁</button></div>` : '<p>沒有符合的隊員帳號。</p>'}`;
}

function renderAccounts() {
  const target = document.querySelector('#account-results');
  if (target) target.innerHTML = accountResults();
}

async function showAccounts() {
  const panel = document.querySelector('#panel');
  const { accounts } = await api('/admin/accounts');
  if (!panel.isConnected) return;
  session.accounts = accounts;
  panel.innerHTML = `<section class="admin-card" id="editor"><h2>新增幹部帳號</h2><p>隊員已自行註冊時不用另建帳號，直接在下方找到他、改為一般幹部即可。</p>
<details class="member-optional"><summary>展開新增</summary>${accountForm()}</details></section>
<section class="admin-card"><h2>帳號與權限</h2><div class="admin-form"><label>搜尋帳號<input id="account-query" type="search" value="${esc(session.accountQuery)}" placeholder="登入帳號、職稱、暱稱、編號或 LINE 名稱"></label></div>
<div id="account-results">${accountResults()}</div></section>`;
}

// 只列出尚未被任何帳號連結的隊員。
async function editAccountMember(account) {
  const { members } = await api('/admin/member-profiles');
  const editor = document.querySelector('#editor');
  if (!editor) return;
  const free = members.filter(m => !m.account_username).sort((a, b) => a.serial_no - b.serial_no);
  editor.innerHTML = `<h2>連結隊員主檔</h2><form data-form="account-member" data-id="${esc(account.id)}" data-version="${account.version}" class="admin-form">
<p>${esc(accountLabel(account))}。連結後可在「我的資料」維護本人資料；帳號、角色、密碼與 LINE 綁定都不變。</p>
<label>隊員<select name="member_id" required><option value="">請選擇</option>${free.map(m => `<option value="${esc(m.member_id)}">#${formatSerial(m.serial_no)} ${esc(raceMemberName(m))}${m.active ? '' : '（停用）'}</option>`).join('')}</select></label>
<div class="admin-actions"><button>連結</button><button type="button" class="subtle" data-action="clear-account">取消</button></div></form>`;
  editor.querySelector('select').focus();
}

function editAccount(account, reset = false) {
  const editor = document.querySelector('#editor');
  const resetForm = reset ? `<form data-form="reset" data-id="${esc(account.id)}" class="admin-form"><p>${esc(accountLabel(account))}</p>
${passwordInput('password', '重設密碼（至少 4 字元）')}<p>儲存後，這個帳號須用重設的密碼重新登入並修改密碼；原有的 LINE 登入綁定會一併解除。</p>
<div class="admin-actions"><button>重設密碼</button><button type="button" class="subtle" data-action="clear-account">取消</button></div></form>` : '';
  editor.innerHTML = `<h2>${reset ? '重設密碼' : account ? '編輯帳號與權限' : '新增幹部帳號'}</h2>${reset ? resetForm : accountForm(account)}`;
  editor.scrollIntoView({ block: 'start' });
  editor.querySelector('input').focus({ preventScroll: true });
}


// LINE Login：登入按鈕與綁定設定；結果訊息在 line-messages.js。用一般連結導向，手機才能順利喚起 LINE。
function lineIdentityRow(line, label) {
  return `<div class="member-line">${line.picture ? `<img class="member-thumb" src="${esc(line.picture)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : '<span class="member-thumb-placeholder line-thumb-placeholder" role="img" aria-label="尚無 LINE 頭像">無頭像</span>'}<span class="member-line-name">${label}${line.name ? '：' + esc(line.name) : ''}</span></div>`;
}

let lineResultCode = null;

function lineLoginLink(mode, label) {
  const query = new URLSearchParams();
  if (mode === 'link') query.set('mode', 'link');
  if (lineResultCode === 'retry') query.set('retry', '1');
  const search = query.toString();
  return `<a class="button line-button" href="/line/login${search ? '?' + search : ''}">${label}</a>`;
}

// 按鈕與設定卡一律顯示：未設定憑證或讀取失敗時，按下後由訊息說明，不讓功能消失。
async function showLineSettings() {
  const card = document.querySelector('[data-line-settings]');
  let state = null;
  try { state = await api('/line-login'); } catch { /* 讀取失敗仍顯示綁定入口 */ }
  if (!card?.isConnected) return;
  card.innerHTML = state?.linked
    ? `<h2>LINE 登入</h2>${lineIdentityRow(state.linked, '已綁定')}<p>要更換 LINE 請先解除綁定。</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="line-unlink">解除 LINE 綁定</button></div>`
    : `<h2>LINE 登入</h2><p>綁定自己的 LINE 後，可直接用 LINE 登入這個帳號，權限不變；帳號密碼仍可使用。</p>
<div class="admin-actions">${lineLoginLink('link', '綁定 LINE')}</div>`;
}
