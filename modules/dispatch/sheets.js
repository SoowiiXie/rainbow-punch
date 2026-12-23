function validatedSheetSource(body) {
  const value = requiredText(body.source, 300, msg('dispatch.google_sheets_address_id'));
  let id = value;
  if (value.startsWith('https://')) {
    let url;
    try { url = new URL(value); } catch { throw new RequestError(400, msg('dispatch.invalid_google_sheets_address')); }
    id = url.hostname === 'docs.google.com' && url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
  }
  requireValue(id && /^[\w-]{12,120}$/.test(id), 400, msg('dispatch.enter_private_google_sheets_address_valid'));
  const separated = body.sheetName !== undefined || body.cells !== undefined;
  const sheetName = separated ? requiredText(body.sheetName, 90, msg('dispatch.sheet_name')) : '';
  const cells = separated ? requiredText(body.cells, 30, msg('dispatch.range_read')).replace(/\s+/g, '').toUpperCase() : '';
  requireValue(!separated || /^[A-Z]{1,3}[1-9]\d*:[A-Z]{1,3}[1-9]\d*$/.test(cells), 400, msg('dispatch.enter_first_last_cell_e_g'));
  const range = separated ? "'" + sheetName.replace(/'/g, "''") + "'!" + cells : requiredText(body.range, 150, msg('dispatch.sheet_range'));
  const bounds = range.match(/^(?:(?:'(?:[^']|'')+'|[^!']+)!)?([A-Z]{1,3})([1-9]\d*):([A-Z]{1,3})([1-9]\d*)$/i);
  const column = text => [...text.toUpperCase()].reduce((number, c) => number * 26 + c.charCodeAt(0) - 64, 0);
  requireValue(bounds && Number(bounds[4]) >= Number(bounds[2]) && Number(bounds[4]) - Number(bounds[2]) < 300 &&
    column(bounds[3]) >= column(bounds[1]) && column(bounds[3]) - column(bounds[1]) < 120, 400,
  msg('dispatch.use_limited_a1_range_such_as'));
  const label = shortText(body.label, msg('common.source_name'), 60);
  return { id, range, ...(label ? { label } : {}) };
}

const googleTokenUrl = 'https://oauth2.googleapis.com/token';
const readOnlyScope = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

function googleServiceAccount(secret) {
  let credentials;
  try {
    const cleaned = secret.trim().replace(/^\uFEFF/, '').replace(/^\x60{3}(?:json)?\s*([\s\S]*?)\s*\x60{3}$/i, '$1');
    credentials = JSON.parse(cleaned);
    if (typeof credentials === 'string') credentials = JSON.parse(credentials);
  } catch {
    throw new RequestError(424, msg('dispatch.google_sheets_secret_in_cloudflare_isnt'));
  }
  requireValue(credentials?.type === 'service_account' &&
    typeof credentials.client_email === 'string' && credentials.client_email.endsWith('.gserviceaccount.com') &&
    typeof credentials.private_key === 'string', 424,
    msg('dispatch.google_sheets_secret_missing_account_type'));
  return credentials;
}

async function sheetToken(secret) {
  const credentials = googleServiceAccount(secret);
  const pem = credentials.private_key.replace(/\\n/g, '\n').trim();
  requireValue(pem.startsWith('-----BEGIN PRIVATE KEY-----') && pem.endsWith('-----END PRIVATE KEY-----'), 424,
    msg('dispatch.private_key_in_google_sheets_secret'));
  let key;
  try {
    const encoded = pem.replace(/-----[^-]+-----|\s/g, '');
    const keyBytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    throw new RequestError(424, msg('dispatch.private_key_in_google_sheets_secret_2'));
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: credentials.private_key_id };
  const claim = { iss: credentials.client_email, scope: readOnlyScope, aud: googleTokenUrl, iat: now, exp: now + 600 };
  const assertion = [header, claim].map(value => base64url(encoder.encode(JSON.stringify(value)))).join('.');
  let signature;
  try {
    signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(assertion));
  } catch {
    throw new RequestError(424, msg('dispatch.cloudflare_couldnt_sign_with_current_google'));
  }
  const payload = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: assertion + '.' + base64url(new Uint8Array(signature)),
  });
  const response = await googleFetch(googleTokenUrl, { method: 'POST', body: payload });
  if (!response.ok) throw new RequestError(424, msg('dispatch.google_sheets_authorization_failed_check_service'));
  const token = (await response.json().catch(() => ({}))).access_token;
  requireValue(typeof token === 'string', 424, msg('dispatch.google_sheets_authorization_failed_no_access'));
  return token;
}

async function googleFetch(url, options) {
  try {
    return await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12000) });
  } catch {
    throw new RequestError(502, msg('dispatch.couldnt_connect_google_sheets_try_again'));
  }
}

function sheetMatrices(response) {
  return (response.sheets ?? []).flatMap(sheet => (sheet.data ?? []).map(grid => {
    const row = grid.startRow ?? 0;
    const col = grid.startColumn ?? 0;
    const merged = new Map((sheet.merges ?? []).map(m => [(m.startRowIndex - row) + ':' + (m.startColumnIndex - col), m]));
    return { title: sheet.properties.title, cells: (grid.rowData ?? []).map((record, y) => (record.values ?? []).map((cell, x) => {
      const style = cell.userEnteredFormat?.backgroundColorStyle?.rgbColor ?? cell.userEnteredFormat?.backgroundColor ??
        cell.effectiveFormat?.backgroundColorStyle?.rgbColor ?? cell.effectiveFormat?.backgroundColor;
      const merge = merged.get(y + ':' + x);
      return { text: cell.formattedValue ?? '', color: style ? Object.keys(style).length ? [style.red ?? 0, style.green ?? 0, style.blue ?? 0].map(v => Math.round(v * 255)) : null : null,
        colspan: merge ? merge.endColumnIndex - merge.startColumnIndex : 1, rowspan: merge ? merge.endRowIndex - merge.startRowIndex : 1 };
    })) };
  }));
}

const sheetDefaultKey = 'dispatch.sheet';
const sheetAlternatePrefix = 'dispatch.sheet.alt.';
const businessSettingFilter = "key='dispatch.sheet' OR key GLOB 'dispatch.sheet.alt.*'";

async function sheetSources(db) {
  const rows = (await sql(db, "SELECT key,value FROM site_settings WHERE key='dispatch.sheet' OR key GLOB 'dispatch.sheet.alt.*' ORDER BY length(key),key").all()).results;
  return rows.map(({ key, value }) => ({ key, ...JSON.parse(value) }));
}

async function sheetStorageKey(db, key, source) {
  if (key === 'new') {
    const sources = await sheetSources(db);
    requireValue(sources.filter(item => item.key !== sheetDefaultKey).length < 8, 400, msg('dispatch.can_add_up_8_other_sources'));
    requireValue(source.label, 400, msg('dispatch.enter_display_name_for_other_source'));
    return sheetAlternatePrefix + crypto.randomUUID();
  }
  if (!key || key === sheetDefaultKey) return sheetDefaultKey;
  requireValue(typeof key === 'string' && key.startsWith(sheetAlternatePrefix) && await setting(db, key), 404, msg('dispatch.spreadsheet_source_not_found'));
  requireValue(source.label, 400, msg('dispatch.enter_display_name_for_other_source'));
  return key;
}

async function readDispatchSheet(db, env, key, unsaved) {
  let source = unsaved;
  if (!source) {
    const sources = await sheetSources(db);
    source = key ? sources.find(item => item.key === key) : sources[0];
    requireValue(!key || source, 404, msg('dispatch.selected_spreadsheet_source_wasnt_found_choose'));
  }
  requireValue(source && env.GOOGLE_SHEETS_SERVICE_ACCOUNT, 424, msg('dispatch.google_sheets_isnt_connected_yet_can'));
  return fetchDispatchSheet(env, source);
}

async function fetchDispatchSheet(env, { id, range }) {
  const bearer = await sheetToken(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
  const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + id);
  url.searchParams.set('ranges', range);
  url.searchParams.set('fields', 'sheets(properties(title),merges,data(startRow,startColumn,rowData(values(formattedValue,userEnteredFormat(backgroundColor,backgroundColorStyle),effectiveFormat(backgroundColor,backgroundColorStyle)))))');
  const response = await googleFetch(url, { headers: { Authorization: 'Bearer ' + bearer } });
  if ([401, 403].includes(response.status)) throw new RequestError(424, msg('dispatch.no_permission_read_google_sheets_check'));
  if (response.status === 404) throw new RequestError(424, msg('dispatch.spreadsheet_wasnt_found_account_cant_read'));
  if (response.status === 400) throw new RequestError(424, msg('dispatch.google_sheets_couldnt_read_range_check'));
  requireValue(response.ok, 502, msg('dispatch.google_sheets_cant_read_right_now'));
  const data = await response.json().catch(() => ({}));
  const matrices = sheetMatrices(data);
  requireValue(matrices.some(matrix => matrix.cells.length), 422, msg('dispatch.range_returned_by_google_sheets_has'));
  return { matrices };
}
