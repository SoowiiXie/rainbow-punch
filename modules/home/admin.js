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

