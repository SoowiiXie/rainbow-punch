const publicSiteOrigin = 'https://rainbow-punch.e64009117.workers.dev'; // 換網域時一併更新，見 docs/v2-architecture.md
const encoder = new TextEncoder();
const cookieName = '__Host-rp_session';
const sessionLifetime = 400 * 24 * 60 * 60 * 1000; // 瀏覽器允許的 Cookie 上限；有在用就由 renewedSession() 延長，等於不會過期
const hashRounds = 100000;
const privateHeaders = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
// 只有網址版本與當前內容雜湊一致，才允許瀏覽器長期快取。
const staticAssetHeaders = (hash, version) => version === hash
  ? { ...privateHeaders, 'Cache-Control': 'public, max-age=31536000, immutable' }
  : privateHeaders;


class RequestError extends Error {
  // text 可為固定字串或 msg()；message 一律是繁體中文，text 保留給需要依語系顯示的地方。
  constructor(status, text) {
    super(String(text));
    this.status = status;
    this.text = text;
  }
}

function requireValue(condition, status, message) {
  if (!condition) throw new RequestError(status, message);
}

function json(data, status = 200, headers = {}) {
  return translatable(data, () => Response.json(data, { status, headers: { ...privateHeaders, ...headers } }));
}

const hex = buffer => Array.from(new Uint8Array(buffer), byte => byte.toString(16).padStart(2, '0')).join('');
const random = bytes => hex(crypto.getRandomValues(new Uint8Array(bytes)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
const timestamp = () => new Date().toISOString();

function sql(db, statement, ...values) {
  const prepared = db.prepare(statement);
  return values.length ? prepared.bind(...values) : prepared;
}

