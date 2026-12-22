// 幹部共用首頁：所有幹部登入後都能進入；只列出自己有權限的功能，不讀取任何業務資料。
function showStaffHome() {
  const { account } = session;
  const tabs = adminTabs(account).filter(([key]) => key !== 'home');
  const permissions = account.role === 'super' ? '全部管理功能' : account.permissions.map(code => permissionLabels[code]).join('、') || '尚未指派';
  document.querySelector('#panel').innerHTML = `<section class="admin-card"><h2>幹部首頁</h2>
<p><strong>${esc(accountTitle(account))}</strong>（${roleName(account.role)}）</p><p>功能權限：${esc(permissions)}${account.raceOfficer ? '；另有被指派的賽事' : ''}</p>
${tabs.length ? `<div class="admin-actions">${tabs.map(([key, title]) => `<a class="button subtle" data-admin-tab="${key}" href="${adminHref(key)}">${title}</a>`).join('')}</div>`
    : '<p>你可以使用幹部後台，目前沒有被指派管理功能。需要時請聯絡超級管理員。</p>'}</section>
<section class="admin-card"><h2>常用頁面</h2><div class="admin-actions"><a class="button subtle" href="/official">公告與首頁</a><a class="button subtle" href="/dispatch">排船場次</a>
<a class="button subtle" href="/river">河道監控</a><a class="button subtle" href="/members">我的資料</a><a class="button subtle" href="/fees">我的繳費</a></div></section>`;
}
