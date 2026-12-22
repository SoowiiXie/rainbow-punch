function businessSettings(rows) {
  const { default_home_theme, campaign_enabled, version, updated_at } = defaultThemeSettings;
  const settings = { default_home_theme, campaign_enabled, theme_version: version, theme_updated_at: updated_at };
  for (const { key, value } of rows) {
    if (key === themeKey) {
      const { default_home_theme, campaign_enabled, version, updated_at } = JSON.parse(value);
      Object.assign(settings, { default_home_theme, campaign_enabled, theme_version: version, theme_updated_at: updated_at });
    }
    if (key === 'dispatch.namesPublic') settings[key] = value === '1';
    if (key === sheetDefaultKey || key.startsWith(sheetAlternatePrefix)) {
      const { id, range, label } = JSON.parse(value);
      settings[key] = { id, range, ...(label ? { label } : {}) };
    }
  }
  return settings;
}

async function collectBusiness(env, account) {
  requireValue(account.role === 'super', 403, '僅超級管理員可以下載完整業務資料。');
  const db = env.DB;
  await seedRiver(db, env.RIVER_INITIAL_CAMERAS);
  const [notices, cameras, accounts, auditLog, settings, ...dispatch] = (await db.batch([
    sql(db, 'SELECT ' + noticeFields + ' FROM notices ORDER BY id'),
    sql(db, 'SELECT id,' + cameraFields + ',version FROM river_cameras ORDER BY sort_order, id'),
    sql(db, 'SELECT id,username,position,role,active,version,created_at,updated_at FROM accounts ORDER BY username'),
    sql(db, 'SELECT id,actor,occurred_at,action,target,detail FROM audit_log ORDER BY id'),
    sql(db, "SELECT key,value FROM site_settings WHERE " + businessSettingFilter),
    ...dispatchQueries(db),
    publicationQuery(db),
    sql(db, 'SELECT id,line_contact_id,instagram_account FROM dispatch_members'),
  ])).map(result => result.results);
  const { practices, boats, publications, ...rows } = dispatchExportRows(...dispatch);
  const contacts = new Map(dispatch.at(-1).map(row => [row.id, row]));
  const members = rows.members.map(member => ({ ...member, ...contacts.get(member.id) }));
  return {
    schemaVersion: 5, exportVersion: 1, exportedAt: timestamp(), timeZone: 'Asia/Taipei',
    notices, cameras, members, practices, boats, publications,
    accounts: accounts.map(row => ({ ...row, active: Boolean(row.active) })),
    auditLog, settings: businessSettings(settings),
  };
}

function businessFilename() {
  return 'rainbow-punch-business-' + localDate() + '.json';
}

async function exportBusiness(env, account) {
  return json(await collectBusiness(env, account), 200, { 'Content-Disposition': 'attachment; filename="' + businessFilename() + '"' });
}
