const themeKey = 'home_theme';
const defaultThemeSettings = Object.freeze({
  default_home_theme: 'official', campaign_enabled: false, version: 1, updated_at: null,
});
const publicSiteOrigin = 'https://rainbow-punch.shapedfrond3.chatgpt.site';

async function readThemes(db) {
  const row = await sql(db, 'SELECT value FROM site_settings WHERE key=?', themeKey).first();
  return row ? JSON.parse(row.value) : defaultThemeSettings;
}

function themeView(settings, autoSwitched = false) {
  return {
    ...settings,
    official_url: publicSiteOrigin + '/official',
    campaign_url: publicSiteOrigin + '/campaign',
    auto_switched: autoSwitched,
  };
}

async function writeThemes(db, input, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可更新首頁主題。');
  const current = await readThemes(db);
  requireValue(Number.isSafeInteger(input.version), 400, '請先查詢首頁主題版本。');
  requireValue(input.version === current.version, 409, '設定已更新，請重新查詢。');
  requireValue(input.default_home_theme !== undefined || input.campaign_enabled !== undefined, 400, '請指定要更新的主題設定。');
  requireValue(input.default_home_theme === undefined || ['official','campaign'].includes(input.default_home_theme), 400, '預設首頁選項無效。');
  requireValue(input.campaign_enabled === undefined || typeof input.campaign_enabled === 'boolean', 400, '競選頁開關須為布林值。');

  const campaignEnabled = input.campaign_enabled ?? current.campaign_enabled;
  const requestedTheme = input.default_home_theme ?? current.default_home_theme;
  const autoSwitched = !campaignEnabled && input.campaign_enabled === false && current.default_home_theme === 'campaign';
  requireValue(campaignEnabled || requestedTheme === 'official' || autoSwitched, 400, '請先開放競選首頁再設為預設。');
  const next = {
    default_home_theme: campaignEnabled ? requestedTheme : 'official', campaign_enabled: campaignEnabled,
    version: current.version + 1, updated_at: timestamp(),
  };
  if (next.default_home_theme === current.default_home_theme && next.campaign_enabled === current.campaign_enabled) return themeView(current);
  await commitChange(db, sql(db, `INSERT INTO site_settings(key,value)
    SELECT ?,? WHERE ${actorGuard}
    ON CONFLICT(key) DO UPDATE SET value=excluded.value
    WHERE json_extract(site_settings.value,'$.version')=?`,
    themeKey, JSON.stringify(next), ...actorBindings(account), current.version), account, ['theme.updated'], themeKey);
  return themeView(next, autoSwitched);
}
