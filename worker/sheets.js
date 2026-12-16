function validatedSheetSource(body) {
  const value = requiredText(body.source, 300, 'Google Sheets 網址或 ID');
  let id = value;
  if (value.startsWith('https://')) {
    let url;
    try { url = new URL(value); } catch { throw new RequestError(400, 'Google Sheets 網址無效。'); }
    id = url.hostname === 'docs.google.com' && url.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/)?.[1];
  }
  requireValue(id && /^[\w-]{12,120}$/.test(id), 400, '請輸入私人 Google Sheets 網址或有效 ID。');
  const range = requiredText(body.range, 150, '工作表範圍');
  const bounds = range.match(/^(?:[^!]+!)?([A-Z]{1,3})([1-9]\d*):([A-Z]{1,3})([1-9]\d*)$/i);
  const column = text => [...text.toUpperCase()].reduce((number, c) => number * 26 + c.charCodeAt(0) - 64, 0);
  requireValue(bounds && Number(bounds[4]) >= Number(bounds[2]) && Number(bounds[4]) - Number(bounds[2]) < 300 &&
    column(bounds[3]) >= column(bounds[1]) && column(bounds[3]) - column(bounds[1]) < 120, 400,
  '請使用有限 A1 範圍，例如 排船!A1:AM120，每次最多 300 列、120 欄。');
  return { id, range };
}

const googleTokenUrl = 'https://oauth2.googleapis.com/token';
const readOnlyScope = 'https://www.googleapis.com/auth/spreadsheets.readonly';
const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

async function sheetToken(secret) {
  let payload;
  try {
    const credentials = JSON.parse(secret);
    if (credentials.type !== 'service_account' || !credentials.client_email?.endsWith('.gserviceaccount.com')) throw new Error();
    const keyBytes = Uint8Array.from(atob(credentials.private_key.replace(/-----[^-]+-----|\s/g, '')), char => char.charCodeAt(0));
    const key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'RS256', typ: 'JWT', kid: credentials.private_key_id };
    const claim = { iss: credentials.client_email, scope: readOnlyScope, aud: googleTokenUrl, iat: now, exp: now + 600 };
    const assertion = [header, claim].map(value => base64url(encoder.encode(JSON.stringify(value)))).join('.');
    const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(assertion));
    payload = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: assertion + '.' + base64url(new Uint8Array(signature)) });
  } catch {
    throw new RequestError(424, 'Google Sheets 授權設定無效，請確認服務帳戶與 Sites 秘密。');
  }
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

async function readDispatchSheet(db, env) {
  const saved = await setting(db, 'dispatch.sheet');
  requireValue(saved && env.GOOGLE_SHEETS_SERVICE_ACCOUNT, 424, 'Google Sheets 尚未設定唯讀授權。可先使用複製貼上。');
  const { id, range } = JSON.parse(saved);
  const bearer = await sheetToken(env.GOOGLE_SHEETS_SERVICE_ACCOUNT);
  const url = new URL('https://sheets.googleapis.com/v4/spreadsheets/' + id);
  url.searchParams.set('ranges', range);
  url.searchParams.set('fields', 'sheets(properties(title),merges,data(startRow,startColumn,rowData(values(formattedValue,userEnteredFormat(backgroundColor,backgroundColorStyle),effectiveFormat(backgroundColor,backgroundColorStyle)))))');
  const response = await googleFetch(url, { headers: { Authorization: 'Bearer ' + bearer } });
  if ([401, 403].includes(response.status)) throw new RequestError(424, 'Google Sheets 無讀取權限，請確認 Sheets API 已啟用且服務帳戶是該檔案的檢視者。');
  requireValue(response.ok, 502, 'Google Sheets 讀取失敗，請確認網址、工作表名稱與範圍，或改用貼上。');
  const data = await response.json().catch(() => ({}));
  const matrices = sheetMatrices(data);
  requireValue(matrices.some(matrix => matrix.cells.length), 422, 'Google Sheets 回傳的範圍沒有表格資料。');
  return { matrices };
}
