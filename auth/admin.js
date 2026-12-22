function roleSelect(role) {
  return `<label>權限<select name="role"><option value="admin">一般管理員</option><option value="super" ${role === 'super' ? 'selected' : ''}>超級管理員</option>${role === 'member' ? '<option value="member" selected>隊員</option>' : ''}</select></label>`;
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
  const row = a => `<li>
<strong>${esc(a.position)}</strong><p>${esc(a.username)} · ${roleName(a.role)} · ${a.active ? '啟用' : '停用'}${a.mustChange && a.active ? ' · 待修改密碼' : ''}</p>
<p>隊員主檔：${a.member ? '#' + formatSerial(a.member.serial_no) + ' ' + esc(a.member.nickname) : '尚未連結'}</p>${a.line ? lineIdentityRow(a.line, 'LINE 已綁定') : ''}
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-account" data-id="${a.id}">編輯</button>
${a.id === session.account.id ? '' : `<button type="button" class="subtle" data-action="reset" data-id="${a.id}">重設密碼</button>`}
${a.member ? a.role === 'member' ? '' : `<button type="button" class="subtle" data-action="account-member-unlink" data-id="${a.id}">取消主檔連結</button>`
    : `<button type="button" class="subtle" data-action="account-member" data-id="${a.id}">連結隊員主檔</button>`}
${a.line ? `<button type="button" class="subtle" data-action="account-line-unlink" data-id="${a.id}">解除 LINE 綁定</button>` : ''}</div></li>`;
  const members = accounts.filter(a => a.role === 'member');
  panel.innerHTML = `<section class="admin-card" id="editor"><h2>建立職位帳號</h2>${accountForm()}</section>
<section class="admin-card"><h2>職位帳號</h2><ul class="admin-list">${accounts.filter(a => a.role !== 'member').map(row).join('')}</ul></section>
<section class="admin-card"><h2>隊員帳號</h2>${members.length ? `<details class="member-optional"><summary>共 ${members.length} 個，展開查看</summary><ul class="admin-list">${members.map(row).join('')}</ul></details>` : '<p>還沒有隊員註冊。</p>'}</section>`;
}

// 只列出尚未被任何帳號連結的隊員。
async function editAccountMember(account) {
  const { members } = await api('/admin/member-profiles');
  const editor = document.querySelector('#editor');
  if (!editor) return;
  const free = members.filter(m => !m.account_username).sort((a, b) => a.serial_no - b.serial_no);
  editor.innerHTML = `<h2>連結隊員主檔</h2><form data-form="account-member" data-id="${esc(account.id)}" data-version="${account.version}" class="admin-form">
<p>${esc(account.position)}（${esc(account.username)}）。連結後可在「我的資料」維護本人資料；帳號、角色、密碼與 LINE 綁定都不變。</p>
<label>隊員<select name="member_id" required><option value="">請選擇</option>${free.map(m => `<option value="${esc(m.member_id)}">#${formatSerial(m.serial_no)} ${esc(raceMemberName(m))}${m.active ? '' : '（停用）'}</option>`).join('')}</select></label>
<div class="admin-actions"><button>連結</button><button type="button" class="subtle" data-action="clear-account">取消</button></div></form>`;
  editor.querySelector('select').focus();
}

function editAccount(account, reset = false) {
  const editor = document.querySelector('#editor');
  const resetForm = reset ? `<form data-form="reset" data-id="${esc(account.id)}" class="admin-form"><p>${esc(account.position)}（${esc(account.username)}）</p>
${passwordInput('password', '重設密碼（至少 4 字元）')}<p>儲存後，這個帳號須用重設的密碼重新登入並修改密碼；原有的 LINE 登入綁定會一併解除。</p>
<div class="admin-actions"><button>重設密碼</button><button type="button" class="subtle" data-action="clear-account">取消</button></div></form>` : '';
  editor.innerHTML = `<h2>${reset ? '重設密碼' : account ? '編輯職位帳號' : '建立職位帳號'}</h2>${reset ? resetForm : accountForm(account)}`;
  editor.querySelector('input').focus();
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
