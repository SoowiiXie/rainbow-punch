function accountForm(account) {
  const editing = Boolean(account);
  const role = account?.role ?? 'admin';
  const levels = [['admin', t('common.staff')], ['super', t('common.super_admin')], ...(editing ? [['member', t('auth.member')]] : [])];
  return `<form data-form="${editing ? 'edit-account' : 'account'}" data-id="${esc(account?.id)}" data-version="${esc(account?.version)}" class="admin-form">
${usernameInput('off', account?.username)}
<label>${t('auth.title_optional_display_only')}<input name="position" maxlength="60" value="${esc(account?.position)}"></label>
<label>${t('auth.account_level')}<select name="role">${levels.map(([value, label]) => `<option value="${value}" ${role === value ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
<fieldset data-permissions ${role === 'admin' ? '' : 'hidden'}><legend>${t('auth.permissions_choose_any_number_none')}</legend>${Object.entries(permissionLabels).map(([code, label]) =>
  `<label class="check"><input type="checkbox" name="permissions" value="${code}" ${account?.role === 'admin' && account.permissions.includes(code) ? 'checked' : ''}>${label}</label>`).join('')}
<label class="check"><input type="checkbox" checked disabled>${t('auth.shared_permission')}</label></fieldset>
<small>${t('auth.super_admins_always_have_every_permission')}</small>
${editing ? `<label class="check"><input type="checkbox" name="active" ${account.active ? 'checked' : ''}>${t('common.activate_account')}</label>` : passwordInput('password', t('common.initial_password_at_least_4_characters'))}
<div class="admin-actions"><button>${editing ? t('common.save_changes') : t('auth.create_account')}</button>
${editing ? '<button type="button" class="subtle" data-action="clear-account">' + t('common.cancel_editing') + '</button>' : ''}</div></form>`;
}

// 主檔可能來自尚未註冊的隊員或舊資料；缺一項時只顯示另一項。
function accountMemberName(member) {
  const nickname = (member?.nickname ?? '').trim();
  const name = (member?.name ?? '').trim();
  return nickname && name && nickname !== name ? raceMemberName({ nickname, name }) : nickname || name;
}

function accountRow(a) {
  const memberName = accountMemberName(a.member);
  const position = a.role === 'member' ? '' : a.position;
  const title = position || memberName || a.username;
  const meta = [!a.active && t('common.inactive_2'),
    a.mustChange && a.active && t('auth.must_change_password'), !a.member && t('auth.not_linked')].filter(Boolean);
  const access = a.role === 'super' ? t('auth.all_permissions') : a.role === 'member' ? '' : a.permissions.map(code => permissionLabels[code]).join(punct.list) || t('auth.no_permissions_assigned');
  return `<li><details class="admin-fold-row" ${adminFoldAttrs('account:' + a.id)}><summary><strong>${esc(title)}</strong>${position && memberName ? ' · ' + esc(memberName) : ''}${meta.length ? `<span class="admin-fold-meta">${meta.map(esc).join(' · ')}</span>` : ''}</summary><div class="admin-fold-body"><p>${t('common.username')}${punct.colon}${esc(a.username)}</p><p>${t('auth.account_level')}${punct.colon}${esc(roleName(a.role))}</p>${access ? `<p>${t('auth.permissions_access', { access: esc(access) })}</p>` : ''}
<p>${t('auth.member_record')}${a.member ? '#' + formatSerial(a.member.serial_no) + ' ' + esc(memberName) : t('auth.not_linked')}</p>${a.line ? lineIdentityRow(a.line, t('common.line_linked')) : ''}
<div class="admin-actions"><button type="button" class="subtle" data-action="edit-account" data-id="${a.id}">${t('auth.edit_permissions')}</button>
${a.id === session.account.id ? '' : `<button type="button" class="subtle" data-action="reset" data-id="${a.id}">${t('common.reset_password')}</button>`}
${a.member ? a.role === 'member' ? '' : `<button type="button" class="subtle" data-action="account-member-unlink" data-id="${a.id}">${t('auth.unlink_member_record')}</button>`
    : `<button type="button" class="subtle" data-action="account-member" data-id="${a.id}">${t('auth.link_member_record')}</button>`}
${a.line ? `<button type="button" class="subtle" data-action="account-line-unlink" data-id="${a.id}">${t('auth.unlink_line')}</button>` : ''}</div></div></details></li>`;
}

function filterAccounts(accounts, query) {
  const keyword = String(query ?? '').trim().toLowerCase();
  const serial = keyword.replace(/^#/, '');
  return accounts.filter(a => !keyword || [a.username, a.position, a.member?.nickname, a.member?.name, a.line?.name].some(value => (value ?? '').toLowerCase().includes(keyword)) ||
    (/^\d+$/.test(serial) && Number(serial) === a.member?.serial_no));
}

// 幹部全部列出；一般隊員及停用帳號各自分頁。搜尋時展開符合的分類。
function accountResults() {
  const found = filterAccounts(session.accounts, session.accountQuery);
  const staff = found.filter(a => a.active && a.role !== 'member');
  const members = found.filter(a => a.active && a.role === 'member');
  const inactive = found.filter(a => !a.active);
  const searching = Boolean(session.accountQuery.trim());
  const list = rows => '<ul class="admin-list admin-fold-list">' + rows.map(accountRow).join('') + '</ul>';
  const paged = (rows, key, label, pageField) => {
    const { items, page, pages } = paginateMembers(rows, session[pageField] ?? 1);
    session[pageField] = page;
    return rows.length ? adminFoldGroup('accounts:' + key, label, list(items) + (pages > 1 ? `<div class="admin-actions"><button class="subtle" type="button" data-action="account-page" data-group="${key}" data-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>${t('common.previous')}</button><span>${t('common.page_page_pages', { page, pages })}</span><button class="subtle" type="button" data-action="account-page" data-group="${key}" data-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>${t('common.next')}</button></div>` : ''), false, searching) : '';
  };
  return (staff.length ? adminFoldGroup('accounts:staff', t('auth.staff_count', { count: staff.length }), list(staff), true, searching) : '') +
    paged(members, 'members', t('auth.members_total', { total: members.length }), 'accountPage') +
    paged(inactive, 'inactive', t('auth.inactive_accounts_count', { count: inactive.length }), 'accountInactivePage') ||
    '<p>' + t('auth.no_matching_staff_accounts') + '</p><p>' + t('auth.no_matching_member_accounts') + '</p>';
}

function renderAccounts() {
  const target = document.querySelector('#account-results');
  if (target) target.innerHTML = accountResults();
}

// 全隊註冊連結：只在產生當下看得到完整網址，之後只能換新。
function registrationLinkCard(link, url) {
  return `<details class="member-optional" ${adminFoldAttrs('accounts:registration', false, Boolean(url))}><summary>${t('auth.registration_link_title')}</summary><p>${t('auth.registration_link_text')}</p>
${url ? `<div class="admin-form"><label>${t('auth.registration_link_url')}<input id="registration-link-url" readonly value="${esc(url)}"></label></div><p><small>${t('auth.registration_link_once')}</small></p>
<div class="admin-actions"><button type="button" data-action="registration-link-copy">${t('auth.registration_link_copy')}</button></div>` : ''}
<p>${link ? t('auth.registration_link_until', { time: esc(momentText(link.expires_at)) }) : t('auth.registration_link_none')}</p>
<form data-form="registration-link" data-current="${link ? 1 : ''}" class="admin-form"><label>${t('auth.registration_link_days')}<input name="days" type="number" min="1" max="30" value="30" required></label>
<div class="admin-actions"><button${url ? ' class="subtle"' : ''}>${link ? t('auth.registration_link_renew') : t('auth.registration_link_create')}</button>${link ? `<button type="button" class="subtle" data-action="registration-link-revoke">${t('auth.registration_link_revoke')}</button>` : ''}</div></form></details>`;
}

async function copyRegistrationLink() {
  const field = document.querySelector('#registration-link-url');
  try { await navigator.clipboard.writeText(field.value); message(t('auth.registration_link_copied')); }
  catch { field.focus(); field.select(); message(t('auth.registration_link_copy_yourself'), true); }
}

async function showAccounts() {
  const panel = document.querySelector('#panel');
  const [{ accounts }, { link }] = await Promise.all([api('/admin/accounts'), api('/admin/registration-link')]);
  if (!panel.isConnected) return;
  session.accounts = accounts;
  panel.innerHTML = `<section class="admin-card" id="editor">${adminAdd(t('auth.add_staff_account'), '<p>' + t('auth.if_member_has_already_registered_dont') + '</p>' + accountForm())}</section>
<section class="admin-card"><h2>${t('common.accounts_permissions')}</h2><div class="admin-form"><label>${t('auth.search_accounts')}<input id="account-query" type="search" value="${esc(session.accountQuery)}" placeholder="${t('auth.username_title_nickname_number_line_name')}"></label></div>
<div id="account-results">${accountResults()}</div></section>
<section class="admin-card" id="registration-link">${registrationLinkCard(link)}</section>`;
  // 從「有人註冊了」的通知點進來：直接打開那個帳號，只開一次。
  const opened = accounts.find(account => account.id === session.accountOpen);
  session.accountOpen = null;
  if (opened) editAccount(opened);
}

// 只列出尚未被任何帳號連結的隊員。
async function editAccountMember(account) {
  const { members } = await api('/admin/member-profiles');
  const editor = document.querySelector('#editor');
  if (!editor) return;
  const free = members.filter(m => !m.account_username).sort((a, b) => a.serial_no - b.serial_no);
  editor.innerHTML = `<h2>${t('auth.link_member_record')}</h2><form data-form="account-member" data-id="${esc(account.id)}" data-version="${account.version}" class="admin-form">
<p>${t('auth.account_label_once_linked_they_can_keep', { account_label: esc(accountLabel(account)) })}</p>
<label>${t('common.member')}<select name="member_id" required><option value="">${t('common.select')}</option>${free.map(m => `<option value="${esc(m.member_id)}">#${formatSerial(m.serial_no)} ${esc(raceMemberName(m))}${m.active ? '' : t('common.inactive_3')}</option>`).join('')}</select></label>
<div class="admin-actions"><button>${t('auth.link')}</button><button type="button" class="subtle" data-action="clear-account">${t('common.cancel')}</button></div></form>`;
  editor.querySelector('select').focus();
}

function editAccount(account, reset = false) {
  const editor = document.querySelector('#editor');
  if (!account) {
    editor.innerHTML = adminAdd(t('auth.add_staff_account'), '<p>' + t('auth.if_member_has_already_registered_dont') + '</p>' + accountForm());
    editor.querySelector('summary').focus();
    return;
  }
  const resetForm = reset ? `<form data-form="reset" data-id="${esc(account.id)}" class="admin-form"><p>${esc(accountLabel(account))}</p>
${passwordInput('password', t('auth.reset_password_at_least_4_characters'))}<p>${t('auth.after_saving_account_must_log_in')}</p>
<div class="admin-actions"><button>${t('common.reset_password')}</button><button type="button" class="subtle" data-action="clear-account">${t('common.cancel')}</button></div></form>` : '';
  editor.innerHTML = `<h2>${reset ? t('common.reset_password') : account ? t('auth.edit_account_permissions') : t('auth.add_staff_account')}</h2>${reset ? resetForm : accountForm(account)}`;
  editor.scrollIntoView({ block: 'start' });
  editor.querySelector('input').focus({ preventScroll: true });
}


// LINE Login：登入按鈕與綁定設定；結果訊息在 line-messages.js。用一般連結導向，手機才能順利喚起 LINE。
function lineIdentityRow(line, label) {
  return `<div class="member-line">${line.picture ? `<img class="member-thumb" src="${esc(line.picture)}" alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer">` : '<span class="member-thumb-placeholder line-thumb-placeholder" role="img" aria-label="' + t('common.no_line_picture_yet') + '">' + t('common.no_picture') + '</span>'}<span class="member-line-name">${label}${line.name ? punct.colon + esc(line.name) : ''}</span></div>`;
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
    ? `<h2>${t('common.line_login')}</h2>${lineIdentityRow(state.linked, t('common.linked'))}<p>${t('auth.change_line_unlink_current_one_first')}</p>
<div class="admin-actions"><button type="button" class="subtle" data-action="line-unlink">${t('auth.unlink_line')}</button></div>`
    : `<h2>${t('common.line_login')}</h2><p>${t('auth.once_link_own_line_can_log')}</p>
<div class="admin-actions">${lineLoginLink('link', t('common.link_line'))}</div>`;
}
