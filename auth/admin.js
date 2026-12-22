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
<strong>${esc(a.position)}</strong><p>${esc(a.username)} · ${roleName(a.role)} · ${a.active ? '啟用' : '停用'}${a.mustChange && a.active ? ' · 待修改密碼' : ''}</p>${a.line ? lineIdentityRow(a.line, 'LINE 已綁定') : ''}
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-account" data-id="${a.id}">編輯</button>
${a.id === session.account.id ? '' : `<button type="button" class="subtle" data-action="reset" data-id="${a.id}">重設密碼</button>`}</div></li>`).join('')}</ul></section>`;
}

function editAccount(account, reset = false) {
  const editor = document.querySelector('#editor');
  const resetForm = reset ? `<form data-form="reset" data-id="${esc(account.id)}" class="admin-form"><p>${esc(account.position)}（${esc(account.username)}）</p>
${passwordInput('password', '重設密碼（至少 4 字元）')}<p>儲存後，這個帳號須用重設的密碼重新登入並修改密碼；原有的 LINE 登入綁定會一併解除。</p>
<div class="admin-actions"><button>重設密碼</button><button type="button" class="subtle" data-action="clear-account">取消</button></div></form>` : '';
  editor.innerHTML = `<h2>${reset ? '重設密碼' : account ? '編輯職位帳號' : '建立職位帳號'}</h2>${reset ? resetForm : accountForm(account)}`;
  editor.querySelector('input').focus();
}


// LINE Login：登入按鈕、綁定設定及導回後的結果訊息。用一般連結導向，手機才能順利喚起 LINE。
const lineMessages = {
  linked: ['LINE 已綁定，之後可直接用 LINE 登入這個帳號。'],
  unlinked: ['這個 LINE 尚未綁定任何帳號。請先用帳號密碼登入，再到帳號選單的「密碼與 LINE 登入」綁定。', true],
  taken: ['綁定失敗：這個 LINE 已綁定其他帳號，或本帳號已綁定 LINE。請先到原帳號解除綁定。', true],
  inactive: ['此帳號已停用，無法登入。', true],
  cancelled: ['已取消 LINE 授權。', true],
  retry: ['LINE 登入未完成，請在同一個瀏覽器再按一次。', true],
  session: ['原登入已失效，請重新登入後再綁定。', true],
  failed: ['無法向 LINE 確認身分，請稍後再試。', true],
  unavailable: ['LINE 登入尚未設定。', true],
};

function lineIdentityRow(line, label) {
  return `<div class="member-line">${line.picture ? `<img class="member-thumb" src="${esc(line.picture)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="member-line-name">${label}${line.name ? '：' + esc(line.name) : ''}</span></div>`;
}

function takeLineResult() {
  const url = new URL(location.href);
  const code = url.searchParams.get('line');
  if (code !== null) {
    url.searchParams.delete('line');
    history.replaceState(null, '', url);
  }
  return Object.hasOwn(lineMessages, code) ? code : null;
}

let lineResultCode = null;

function lineLoginLink(mode, label) {
  const query = new URLSearchParams();
  if (mode === 'link') query.set('mode', 'link');
  if (lineResultCode === 'retry') query.set('retry', '1');
  const search = query.toString();
  return `<a class="button line-button" href="/line/login${search ? '?' + search : ''}">${label}</a>`;
}

async function lineLoginState() {
  try { return await api('/line-login'); } catch { return null; }
}

async function showLineLogin() {
  const box = document.querySelector('[data-line-login]');
  const state = await lineLoginState();
  if (!state?.enabled || !box?.isConnected) return;
  box.innerHTML = `<p class="line-divider">或</p>${lineLoginLink('login', '使用 LINE 登入')}`;
  box.hidden = false;
}

async function showLineSettings() {
  const card = document.querySelector('[data-line-settings]');
  const state = await lineLoginState();
  if (!state || !card?.isConnected || (!state.enabled && !state.linked)) return;
  card.innerHTML = state.linked
    ? `<h2>LINE 登入</h2>${lineIdentityRow(state.linked, '已綁定')}<p>要更換 LINE 請先解除綁定。</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="line-unlink">解除 LINE 綁定</button></div>`
    : `<h2>LINE 登入</h2><p>綁定自己的 LINE 後，可直接用 LINE 登入這個帳號，權限不變；帳號密碼仍可使用。</p>
<div class="admin-actions">${lineLoginLink('link', '綁定 LINE')}</div>`;
  card.hidden = false;
}
