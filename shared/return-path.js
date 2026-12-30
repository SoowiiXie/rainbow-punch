// 登入後返回的站內路徑；伺服器與前端共用。只接受列出的頁面，其他（含外部網址）一律回傳 null。
const returnPaths = ['/home', '/members', '/fees', '/race-entry', '/training', '/attendance', '/activities', '/calendar', '/central', '/dispatch', '/river', '/official', '/breakfast', '/friendly-shops', '/routes', '/synastry', '/notices', '/feedback', '/connect'];
function safeReturnPath(value) {
  if (typeof value !== 'string' || value.length > 300 || !value.startsWith('/')) return null;
  let url;
  try { url = new URL(value, 'https://return.invalid'); } catch { return null; }
  return url.origin === 'https://return.invalid' && returnPaths.includes(url.pathname) ? url.pathname + url.search : null;
}
