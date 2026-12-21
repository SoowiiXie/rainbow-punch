function validatedSheetSource(body) {
  const value = requiredText(body.source, 300, 'Google Sheets 網址或 ID');
  let id = value;
  if (value.startsWith('https://')) {
    let url;
    try { url = new URL(value); } catch { throw new RequestError(400, 'Google Sheets 網址無效。'); }
    id = url.hostname === 'docs.google.com' && url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
  }
  requireValue(id && /^[\w-]{12,120}$/.test(id), 400, '請輸入私人 Google Sheets 網址或有效 ID。');
  const separated = body.sheetName !== undefined || body.cells !== undefined;
  const sheetName = separated ? requiredText(body.sheetName, 90, '工作表名稱') : '';
  const cells = separated ? requiredText(body.cells, 30, '讀取範圍').replace(/\s+/g, '').toUpperCase() : '';
  requireValue(!separated || /^[A-Z]{1,3}[1-9]\d*:[A-Z]{1,3}[1-9]\d*$/.test(cells), 400, '請填寫起訖儲存格，例如 A1:AM120。');
  const range = separated ? "'" + sheetName.replace(/'/g, "''") + "'!" + cells : requiredText(body.range, 150, '工作表範圍');
  const bounds = range.match(/^(?:(?:'(?:[^']|'')+'|[^!']+)!)?([A-Z]{1,3})([1-9]\d*):([A-Z]{1,3})([1-9]\d*)$/i);
  const column = text => [...text.toUpperCase()].reduce((number, c) => number * 26 + c.charCodeAt(0) - 64, 0);
  requireValue(bounds && Number(bounds[4]) >= Number(bounds[2]) && Number(bounds[4]) - Number(bounds[2]) < 300 &&
    column(bounds[3]) >= column(bounds[1]) && column(bounds[3]) - column(bounds[1]) < 120, 400,
  '請使用有限 A1 範圍，例如 排船!A1:AM120，每次最多 300 列、120 欄。');
  const label = shortText(body.label, '來源名稱', 60);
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
    throw new RequestError(424, 'Cloudflare 的 Google Sheets 機密不是有效的服務帳戶 JSON。');
  }
  requireValue(credentials?.type === 'service_account' &&
    typeof credentials.client_email === 'string' && credentials.client_email.endsWith('.gserviceaccount.com') &&
    typeof credentials.private_key === 'string', 424,
    'Google Sheets 機密缺少服務帳戶類型、帳戶信箱或私鑰。');
  return credentials;
}

async function sheetToken(secret) {
  const credentials = googleServiceAccount(secret);
  const pem = credentials.private_key.replace(/\\n/g, '\n').trim();
  requireValue(pem.startsWith('-----BEGIN PRIVATE KEY-----') && pem.endsWith('-----END PRIVATE KEY-----'), 424,
    'Google Sheets 機密的私鑰欄位缺少完整的 PKCS#8 標記。');
  let key;
  try {
    const encoded = pem.replace(/-----[^-]+-----|\s/g, '');
    const keyBytes = Uint8Array.from(atob(encoded), char => char.charCodeAt(0));
    key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  } catch {
    throw new RequestError(424, 'Google Sheets 機密的私鑰無法載入。請確認 JSON 內容未被截斷。');
  }
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'RS256', typ: 'JWT', kid: credentials.private_key_id };
  const claim = { iss: credentials.client_email, scope: readOnlyScope, aud: googleTokenUrl, iat: now, exp: now + 600 };
  const assertion = [header, claim].map(value => base64url(encoder.encode(JSON.stringify(value)))).join('.');
  let signature;
  try {
    signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(assertion));
  } catch {
    throw new RequestError(424, 'Cloudflare 無法用目前的 Google Sheets 私鑰建立簽章。');
  }
  const payload = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion: assertion + '.' + base64url(new Uint8Array(signature)),
  });
  const response = await googleFetch(googleTokenUrl, { method: 'POST', body: payload });
  if (!response.ok) throw new RequestError(424, 'Google Sheets 授權失敗，請檢查服務帳戶金鑰。');
  const token = (await response.json().catch(() => ({}))).access_token;
  requireValue(typeof token === 'string', 424, 'Google Sheets 授權失敗，未取得讀取憑證。');
  return token;
}

async function googleFetch(url, options) {
  try {
    return await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(12000) });
  } catch {
    throw new RequestError(502, 'Google Sheets 連線失敗，可稍後再試或改用複製貼上。');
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
const businessSettingFilter = "key IN ('dispatch.namesPublic','dispatch.sheet','home_theme') OR key GLOB 'dispatch.sheet.alt.*'";

async function sheetSources(db) {
  const rows = (await sql(db, "SELECT key,value FROM site_settings WHERE key='dispatch.sheet' OR key GLOB 'dispatch.sheet.alt.*' ORDER BY length(key),key").all()).results;
  return rows.map(({ key, value }) => ({ key, ...JSON.parse(value) }));
}

async function sheetStorageKey(db, key, source) {
  if (key === 'new') {
    const sources = await sheetSources(db);
    requireValue(sources.filter(item => item.key !== sheetDefaultKey).length < 8, 400, '最多可加 8 個其他來源。');
    requireValue(source.label, 400, '請填寫其他來源的顯示名稱。');
    return sheetAlternatePrefix + crypto.randomUUID();
  }
  if (!key || key === sheetDefaultKey) return sheetDefaultKey;
  requireValue(typeof key === 'string' && key.startsWith(sheetAlternatePrefix) && await setting(db, key), 404, '找不到此試算表來源。');
  requireValue(source.label, 400, '請填寫其他來源的顯示名稱。');
  return key;
}

async function readDispatchSheet(db, env, key, unsaved) {
  let source = unsaved;
  if (!source) {
    const sources = await sheetSources(db);
    source = key ? sources.find(item => item.key === key) : sources[0];
    requireValue(!key || source, 404, '找不到選取的試算表來源，請重新選擇。');
  }
  requireValue(source && env.GOOGLE_SHEETS_SERVICE_ACCOUNT, 424, 'Google Sheets 連線尚未設定。可先使用複製貼上。');
  return fetchDispatchSheet(env, source);
}

async function fetchDispatchSheet(env, { id, range }) {
  const bearer = await sheetToken(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
  const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + id);
  url.searchParams.set('ranges', range);
  url.searchParams.set('fields', 'sheets(properties(title),merges,data(startRow,startColumn,rowData(values(formattedValue,userEnteredFormat(backgroundColor,backgroundColorStyle),effectiveFormat(backgroundColor,backgroundColorStyle)))))');
  const response = await googleFetch(url, { headers: { Authorization: 'Bearer ' + bearer } });
  if ([401, 403].includes(response.status)) throw new RequestError(424, 'Google Sheets 無讀取權限，請確認 Sheets API 已啟用且服務帳戶是該檔案的檢視者。');
  if (response.status === 404) throw new RequestError(424, '找不到試算表，或帳戶無讀取權限。請確認網址及檢視分享。');
  if (response.status === 400) throw new RequestError(424, 'Google Sheets 無法讀取指定範圍，請核對工作表分頁名稱與起訖儲存格。');
  requireValue(response.ok, 502, 'Google Sheets 暫時無法讀取，可稍後再試或改用貼上。');
  const data = await response.json().catch(() => ({}));
  const matrices = sheetMatrices(data);
  requireValue(matrices.some(matrix => matrix.cells.length), 422, 'Google Sheets 回傳的範圍沒有表格資料。');
  return { matrices };
}
