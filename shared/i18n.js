// 伺服器端翻譯。翻譯內容在 i18n/*.json，建置時依程式用到的 key 產生 i18nServerTexts 與前端檔案。
// 頁面用 t = translator(語言)；API 訊息用 msg()，預設仍是繁體中文，只有介面語言不同時才換成該語言。
const defaultLanguage = i18nLanguages[0];
const languageCookie = 'rp_lang';
const languageOf = code => i18nLanguages.find(language => language.code === code) ?? defaultLanguage;

// 每個語言在第一次用到時才解析一次，之後同一個執行環境重複使用。
const i18nReady = {};
function serverTexts(code) {
  const language = languageOf(code);
  return i18nReady[language.code] ??= { language, texts: JSON.parse(i18nServerTexts[language.code]), dates: i18nDates(language), punct: i18nPunctuation(language.wide) };
}

// API 訊息。轉成字串或 JSON 時一律是繁體中文，LINE、MCP、紀錄與既有呼叫端看到的內容不變。
let messageSeen = false; // translatable() 用來得知這次輸出是否含有訊息
class Message {
  constructor(key, params) { this.key = key; this.params = params; }
  in(code) {
    const { texts, dates, punct } = serverTexts(code);
    if (this.key === '@date') return dates.date(this.params);
    if (this.key === '@moment') return code === defaultLanguage.code ? momentLabel(this.params) : dates.moment(this.params);
    const show = value => value instanceof Message ? value.in(code) : Array.isArray(value) ? value.map(show).join(punct.list) : String(value);
    return i18nFill(texts[this.key], this.params, show);
  }
  toString() { return this.in(defaultLanguage.code); }
  toJSON() { messageSeen = true; return this.toString(); }
}
const msg = (key, params = {}) => new Message(key, params);
// 訊息裡的日期與時間，依顯示的語言書寫。
const msgDate = date => new Message('@date', date);
const msgMoment = iso => new Message('@moment', iso);

function translator(code) {
  const { language } = serverTexts(code);
  return Object.assign((key, params) => (key instanceof Message ? key : msg(key, params)).in(language.code), { language });
}

// 介面語言。選過就用記在一般 Cookie（不含個資）的語言；沒選過或值不支援時跟隨系統，依 Accept-Language 的優先順序取第一個有支援的。
// 所有中文都用繁體中文；都不支援、只有 * 或沒有這個標頭時也是。網站各處（頁面、API 訊息、推播文字、個資告知）都用這裡，不要另外判斷。
const chosenLanguage = request => {
  const code = (request.headers.get('Cookie') ?? '').match(/(?:^|;\s*)rp_lang=([A-Za-z-]{2,10})(?:;|$)/)?.[1];
  return i18nLanguages.find(language => language.code === code)?.code ?? null;
};
function systemLanguage(request) {
  const wanted = (request.headers.get('Accept-Language') ?? '').split(',').map(item => {
    const [tag, ...parameters] = item.trim().toLowerCase().split(/\s*;\s*/);
    const weight = parameters.find(parameter => parameter.startsWith('q='));
    return { base: tag.split('-')[0], weight: weight ? Number(weight.slice(2)) : 1 };
  }).filter(({ weight }) => weight > 0).sort((a, b) => b.weight - a.weight);
  for (const { base } of wanted) {
    const found = i18nLanguages.find(({ code }) => code.split('-')[0] === base);
    if (found) return found.code;
  }
  return defaultLanguage.code;
}
// LINE Bot 與 AI 工具的回覆固定繁體中文，不看對方帶來的語言標頭。
const chinesePaths = /^\/(?:mcp|line\/webhook|oauth|\.well-known)(?:\/|$)/;
const requestLanguage = request => chinesePaths.test(new URL(request.url).pathname) ? defaultLanguage.code : chosenLanguage(request) ?? systemLanguage(request);
// 網頁用的翻譯；followsSystem 讓語言選單標出目前是跟隨系統，還是自己選的。
const pageTranslator = request => Object.assign(translator(requestLanguage(request)), { followsSystem: !chosenLanguage(request) });

const languagePages = ['/', '/official', '/claim', '/register', '/reset-password'];
function switchLanguage(request, url) {
  requireValue(request.method === 'GET', 405, msg('common.action_isnt_available_here'));
  const wanted = url.searchParams.get('next');
  const to = url.searchParams.get('to'); // auto：清掉選擇，恢復跟隨系統
  const next = languagePages.includes(wanted) || /^\/join\/[a-f0-9]{40}$/.test(wanted) ? wanted : safeReturnPath(wanted) ?? '/official';
  return new Response(null, { status: 303, headers: { ...privateHeaders, Location: next,
    'Set-Cookie': languageCookie + '=' + (to === 'auto' ? '; Path=/; Max-Age=0' : languageOf(to).code + '; Path=/; Max-Age=34560000') + '; Secure; SameSite=Lax' } });
}

// 含有訊息的 JSON 回應先記下原始資料，介面不是繁體中文時才重新輸出成該語言。
const translatableData = new WeakMap();
function translatable(data, respond) {
  messageSeen = false;
  const response = respond();
  if (messageSeen) translatableData.set(response, data);
  return response;
}
function localized(response, code) {
  const data = code !== defaultLanguage.code && translatableData.get(response);
  if (!data) return response;
  return new Response(JSON.stringify(data, function (key, value) { return this[key] instanceof Message ? this[key].in(code) : value; }), response);
}

// 錯誤：error 維持繁體中文；code 是穩定的代碼（翻譯 key），供程式判斷；message 只在介面為其他語言時附上。
function errorResponse(text, status, request) {
  const code = requestLanguage(request);
  const known = text instanceof Message;
  return json({ error: String(text), ...(known ? { code: text.key } : {}), ...(known && code !== defaultLanguage.code ? { message: text.in(code) } : {}) }, status);
}

// 前端翻譯檔：只載入目前語言，網址帶內容雜湊，可長期快取。
const i18nScripts = (code, admin) => ['front', ...(admin ? ['admin'] : [])].map(group => `<script src="/i18n/${code}/${group}.js?v=${i18nAssets[code][group].hash}" defer></script>`).join('');
function i18nAsset(path) {
  const [, code, group] = path.match(/^\/i18n\/([A-Za-z-]+)\/(front|admin)\.js$/) ?? [];
  requireValue(code && Object.hasOwn(i18nAssets, code), 404, msg('common.feature_wasnt_found'));
  return new Response(i18nAssets[code][group].source, { headers: { ...privateHeaders, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Type': 'text/javascript; charset=utf-8' } });
}
