// 幹部共用首頁：所有幹部登入後都能進入；只列出自己有權限的功能。「今天要處理」只有件數，由伺服器依權限決定給哪些。
const staffTodayItems = {
  attendance: ['training', ({ count }) => t('home.today_attendance', { count }), ({ date }) => t('home.today_from_date', { date: dateText(date) })],
  boats: ['dispatch', ({ count }) => t('home.today_boats', { count }), ({ date }) => t('home.today_next_date', { date: dateText(date) })],
  fees: ['fees', ({ count }) => t('home.today_fees', { count }), () => t('home.today_fees_note')],
};
function staffTodayList(items) {
  const waiting = items.filter(item => item.count);
  return waiting.length ? waiting.map(item => { const [tab, title, note] = staffTodayItems[item.key]; return `<a class="home-todo" data-admin-tab="${tab}" href="${adminHref(tab)}"><strong>${title(item)}</strong><small>${note(item)}</small></a>`; }).join('') : '<p>' + t('home.today_nothing') + '</p>';
}
async function loadStaffToday() {
  const target = document.querySelector('[data-staff-today]');
  if (!target) return;
  let html;
  try { html = staffTodayList((await api('/admin/today')).items); }
  catch (error) { if (error.status === 401) throw error; html = '<p>' + t('home.unavailable_right_now') + '</p>'; }
  if (target.isConnected) target.innerHTML = html;
}
async function showStaffHome() {
  const { account } = session;
  const tabs = adminTabs(account).filter(([key]) => key !== 'home');
  const permissions = account.role === 'super' ? t('home.all_management_features') : account.permissions.map(code => permissionLabels[code]).join(punct.list) || t('common.not_assigned');
  const tracked = account.role === 'super' || ['training', 'dispatch', 'finance'].some(code => account.permissions.includes(code));
  document.querySelector('#panel').innerHTML = `${tracked ? `<section class="admin-card staff-today"><h2>${t('home.today_title')}</h2><div data-staff-today role="status"><p>${t('common.loading')}</p></div></section>` : ''}<section class="admin-card"><h2>${t('common.staff_home')}</h2>
<p><strong>${esc(accountTitle(account))}</strong>${punct.open}${roleName(account.role)}${punct.close}</p><p>${t('home.permissions_permissions', { permissions: esc(permissions) })}${account.raceOfficer ? punct.semicolon + t('home.also_assigned_race') : ''}</p>
${account.role === 'super' || account.permissions.length || account.raceOfficer ? '' : '<p>' + t('home.can_use_staff_console_but_no') + '</p>'}
<div class="admin-actions staff-tabs">${tabs.map(([key, title]) => `<a class="button subtle" data-admin-tab="${key}" href="${adminHref(key)}">${title}</a>`).join('')}</div></section>
<section class="admin-card"><h2>${t('home.quick_links')}</h2><div class="admin-actions"><a class="button subtle" href="/official">${t('common.public_home_page')}</a><a class="button subtle" href="/dispatch">${t('common.my_boats')}</a><a class="button subtle" href="/river">${t('common.river_cams')}</a><a class="button subtle" href="/home">${t('home.my_member_home')}</a></div></section>`;
  await loadStaffToday();
}
