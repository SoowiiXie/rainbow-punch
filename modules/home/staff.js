// 幹部共用首頁：所有幹部登入後都能進入；只列出自己有權限的功能，不讀取任何業務資料。
function showStaffHome() {
  const { account } = session;
  const tabs = adminTabs(account).filter(([key]) => key !== 'home');
  const permissions = account.role === 'super' ? t('home.all_management_features') : account.permissions.map(code => permissionLabels[code]).join(punct.list) || t('common.not_assigned');
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><h2>${t('common.staff_home')}</h2>
<p><strong>${esc(accountTitle(account))}</strong>${punct.open}${roleName(account.role)}${punct.close}</p><p>${t('home.permissions_permissions', { permissions: esc(permissions) })}${account.raceOfficer ? punct.semicolon + t('home.also_assigned_race') : ''}</p>
${account.role === 'super' || account.permissions.length || account.raceOfficer ? '' : '<p>' + t('home.can_use_staff_console_but_no') + '</p>'}
<div class="admin-actions">${tabs.map(([key, title]) => `<a class="button subtle" data-admin-tab="${key}" href="${adminHref(key)}">${title}</a>`).join('')}</div></section>
<section class="admin-card"><h2>${t('home.quick_links')}</h2><div class="admin-actions"><a class="button subtle" href="/official">${t('home.notices_home')}</a><a class="button subtle" href="/dispatch">${t('common.my_boats')}</a><a class="button subtle" href="/river">${t('common.river_cams')}</a><a class="button subtle" href="/home">${t('home.my_member_home')}</a></div></section>`;
}
