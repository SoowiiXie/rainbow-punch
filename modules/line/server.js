// LINE Bot：Webhook 入口。與網站共用同一個 Worker、D1 及 R2，不另建業務資料。
// 憑證由 Cloudflare Secrets 提供：LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN。
// 未設定 Secret 時此路由回 404，不影響其他網站功能。
const lineWebhookPath = '/line/webhook';
const lineReplyApi = 'https://api.line.me/v2/bot/message/reply';

async function lineSignatureValid(secret, raw, signature) {
  if (!signature) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expected = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign('HMAC', key, raw))));
  if (expected.length !== signature.length) return false;
  let mismatch = 0;
  for (let i = 0; i < expected.length; i++) mismatch |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return mismatch === 0;
}

// ---- 身分 ----
// 正式身分只有一種：私人聊天的 LINE user ID（webhook 已驗簽）→ account_line_logins → accounts → 隊員主檔。
// 每次指令都重新查詢，停用、解除 LINE 或改綁後立即失效。舊 Bot 綁定已移除。
// 群組與多人聊天一律視為訪客，不查詢發話者身分；唯一例外是超管啟用的群組點名（attendance.js），只用來驗權。
const linePrivate = event => event.source?.type === 'user' && Boolean(event.source.userId);
async function lineAccount(env, event) {
  if (!linePrivate(event)) return null;
  return sql(env.DB, 'SELECT ' + accountAccessFields + ' FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE l.line_sub=?', event.source.userId).first();
}

const lineText = text => [{ type: 'text', text }];
// openExternalBrowser 是 LINE 的參數：跳出 LINE 內建瀏覽器，改用手機的瀏覽器開，沿用平常的登入。
const lineSite = path => publicSiteOrigin + path + (path.includes('?') ? '&' : '?') + 'openExternalBrowser=1';

// LINE 身分只在網站建立或管理；已有帳號不要重複註冊。
const lineLinkGuide = '已有網站帳號的人，請用原帳號密碼登入後，到「我的資料」綁定 LINE；幹部也可在「密碼與 LINE 登入」綁定。還沒有帳號的人，請使用隊上提供的註冊或認領連結，依流程以 LINE 註冊。完成後歐噴槳直接認得你的網站身分，不需要另外綁定。隊員首頁：' + lineSite('/home');

// 帳號不能使用個人功能的原因；可用時回傳 null。
function lineAccountProblem(account) {
  if (!account) return '還不認得你。' + lineLinkGuide;
  if (!account.active) return '你的網站帳號已停用，無法使用個人功能，請聯絡超級管理員。';
  if (account.must_change) return '請先登入網站修改初始密碼，再使用個人功能：' + lineSite('/home');
  if (!account.member_id) return '你的網站帳號還沒有連結隊員資料，請聯絡超級管理員到「帳號與權限」連結。';
  return null;
}

// ---- 公告 ----
// 可見範圍由 visibleNotices() 依帳號判斷，與網站相同；群組沒有帳號，只會拿到公開公告。
const lineNoticeLimit = 4;

async function lineNotices(env, event) {
  const found = await lineAccount(env, event);
  const account = found?.active ? found : null;
  const notices = await visibleNotices(env.DB, account);
  if (!notices.length) return [{ type: 'text', text: '目前沒有有效公告。' }];
  const shown = notices.slice(0, lineNoticeLimit).map(n => {
    const text = '【' + ({ member: '隊內・', staff: '幹部・' }[n.viewer_scope] ?? '') + n.category + '】' + n.title + '\n' + n.publish_date + (n.pinned ? '（置頂）' : '') + '\n' + n.body +
      (n.link_url ? '\n' + (n.link_label || '相關連結') + '：' + n.link_url : '');
    return { type: 'text', text: text.length > 4500 ? text.slice(0, 4490) + '…（全文請見網站）' : text };
  });
  const more = notices.length - shown.length;
  shown.push({ type: 'text', text: (more > 0 ? '另有 ' + more + ' 則公告，' : '') + '完整公告：' + lineSite('/notices') });
  return shown;
}

// 天氣與河道：地點與攝影機沿用 river.js（cameraList、riverWeatherLocations），氣象來源同網站使用的 Open-Meteo。
async function lineForecasts(places) {
  try {
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = new URLSearchParams({
      latitude: places.map(place => place[0]).join(','), longitude: places.map(place => place[1]).join(','),
      current: 'weather_code,temperature_2m,apparent_temperature,wind_speed_10m,wind_gusts_10m,is_day',
      hourly: 'precipitation_probability', timezone: 'Asia/Taipei', past_hours: '1', forecast_hours: '2',
      temperature_unit: 'celsius', wind_speed_unit: 'kmh',
    });
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!response.ok) return [];
    const data = await response.json();
    return Array.isArray(data) ? data : [data];
  } catch { return []; }
}

function lineWeatherBubble(camera, forecast) {
  const current = forecast?.current;
  const num = (value, unit) => Number.isFinite(value) ? value + unit : '—';
  const row = (label, value) => ({ type: 'box', layout: 'horizontal', contents: [
    { type: 'text', text: label, size: 'sm', color: '#667788', flex: 3 },
    { type: 'text', text: value, size: 'sm', align: 'end', flex: 4 }] });
  const watch = /^https:\/\//.test(camera.watch_url ?? '') ? camera.watch_url : null;
  const body = [{ type: 'text', text: camera.name, weight: 'bold', size: 'lg', wrap: true }];
  if (typeof current?.time === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(current.time)) {
    const [icon, description] = riverWeatherConditions[current.weather_code] ?? ['', '—'];
    const start = Date.parse(current.time.slice(0, 13) + ':00Z');
    const end = new Date(start + 3600000).toISOString().slice(0, 16);
    const index = forecast.hourly?.time?.indexOf(end) ?? -1;
    const rain = index < 0 ? undefined : forecast.hourly.precipitation_probability?.[index];
    body.push({ type: 'text', text: (current.is_day === 0 && [0, 1].includes(current.weather_code) ? '🌙' : icon) + ' ' + description + '  ' + num(current.temperature_2m, ' °C'), size: 'xl', margin: 'md', wrap: true },
      row('體感', num(current.apparent_temperature, ' °C')),
      row('降雨機率 ' + current.time.slice(11, 13) + ':00–' + end.slice(11, 16), num(rain, '%')),
      row('風速', num(current.wind_speed_10m, ' km/h')), row('陣風', num(current.wind_gusts_10m, ' km/h')),
      { type: 'text', text: '模型資料時間 ' + current.time.replace('T', ' ') + '（台灣時間）', size: 'xs', color: '#99a5b0', margin: 'md', wrap: true });
  } else body.push({ type: 'text', text: '氣象資訊暫時無法取得', margin: 'md', color: '#667788' });
  body.push({ type: 'text', text: '氣象為模型估計，實際下水以現場及隊伍判斷為準。資料：Open-Meteo', size: 'xs', color: '#99a5b0', wrap: true });
  const bubble = { type: 'bubble', size: 'kilo', body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: body } };
  if (watch) {
    bubble.action = { type: 'uri', label: '河道監控', uri: watch };
    bubble.footer = { type: 'box', layout: 'vertical', contents: [{ type: 'button', style: 'primary', height: 'sm', action: { type: 'uri', label: '河道監控', uri: watch } }] };
  }
  return bubble;
}

async function lineWeather(env) {
  const cameras = (await cameraList(env, true)).filter(camera => Object.hasOwn(riverWeatherLocations, camera.id)).slice(0, 12);
  if (!cameras.length) return [{ type: 'text', text: '目前沒有可顯示天氣的練習地點。' }];
  const forecasts = await lineForecasts(cameras.map(camera => riverWeatherLocations[camera.id]));
  const usable = forecasts.length === cameras.length;
  return [{ type: 'flex', altText: '練習地點天氣與河道監控', contents: { type: 'carousel',
    contents: cameras.map((camera, index) => lineWeatherBubble(camera, usable ? forecasts[index] : undefined)) } },
  ...lineText('河道監控：' + lineSite('/river'))];
}

const lineMemberLabel = member => '#' + formatSerial(member.serial_no) + ' ' + (member.nickname || '隊員#' + formatSerial(member.serial_no));

// LINE Login 使用：頭像只收 LINE 官方圖床網址，頁面 CSP 也只開放該網域。
function lineAvatarUrl(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /^[a-z0-9-]+\.line-scdn\.net$/.test(url.hostname) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

// ---- 綁定狀態 ----
// 舊的「綁定 編號 暱稱」只核對公開資訊，已停用；保留指令只為了引導到網站。
async function lineBind(env, event) {
  const account = await lineAccount(env, event);
  if (account) {
    const problem = lineAccountProblem(account);
    return lineText('你已經用 LINE 連結網站帳號，不需要再綁定。傳「我的綁定」可查看狀態。' + (problem ? '\n' + problem : ''));
  }
  return lineText('舊版歐噴槳綁定指令已停用。' + lineLinkGuide);
}

function lineUnbind() {
  return lineText('LINE 綁定統一在網站管理。需要解除或更換 LINE 時，請聯絡超級管理員協助；幹部也可登入網站，在「密碼與 LINE 登入」自行解除。隊員首頁：' + lineSite('/home'));
}

async function lineBindingStatus(env, event) {
  if (!linePrivate(event)) return lineText('「我的綁定」只能在私人聊天使用，請點我的頭像另開聊天室，或到網站查看：' + lineSite('/members'));
  const account = await lineAccount(env, event);
  if (!account) return lineText('LINE 綁定：尚未完成\nLINE 點名操作：無權限\n群組點名設定：無權限\n' + lineAccountProblem(account));
  const member = account.member_id && await currentMember(env.DB, account);
  const problem = lineAccountProblem(account);
  const role = { super:'超級管理員', admin:'幹部', member:'隊員' }[account.role] ?? '未知';
  return lineText(['LINE 綁定：已完成', '網站帳號：' + account.username, '隊員資料：' + (member ? lineMemberLabel(member) + (member.active ? '' : '（目前停用）') : '尚未連結'),
    '網站身分：' + role + (account.position && account.position !== role ? '（' + account.position + '）' : '') + (account.active ? '' : '（停用）'),
    'LINE 點名操作：' + (linePointAccess(account) ? '有權限（已啟用的群組）' : '無權限'),
    '群組點名設定：' + (linePointAdmin(account) ? '有權限' : '無權限'),
    problem ?? '隊員首頁：' + lineSite('/home')].join('\n'));
}

// ---- 已改到網站的查詢與修改 ----
// 個人資料、練習、船次、繳費、賽事等只在網站查看與修改（阿水 2026/12/27）。私訊傳舊指令只回頁面連結，不查資料；群組不回應。
const lineMoved = [
  ['/training', /^(?:我的)?練習$/], ['/activities', /^(?:我的)?活動$/], ['/attendance', /^(?:(?:我的)?出席|出席率)$/], ['/calendar', /^(?:我的)?行事曆$/],
  ['/dispatch', /^(?:我的排船|我的船次|排船)/], ['/fees', /^(?:(?:我的)?繳費|繳費狀態)$/], ['/race-entry', /^(?:我的)?(?:賽事|補件|缺件)$/], ['/home', /^(?:我的提醒|提醒|待辦)$/],
  ['/members', /^(?:我的資料|個人資料|改體重|改槳側|改暱稱|查隊員|隊員)/],
];

// 抽早餐：名單與網頁相同（breakfastList），抽籤在 modules/breakfast/places.js，不記錄。「再抽一次」等於再傳一次指令，所以可能抽到同一間。
const lineBreakfastCommand = '抽早餐';
// 開 LINE 的分享畫面，選好友或群組。文字與網頁版的繁體中文相同（i18n/breakfast.json），測試會比對；LINE 按鈕網址上限 1,000 字元。
const lineBreakfastShare = place => 'https://line.me/R/share?text=' + encodeURIComponent(`🥢 今天練完吃：${place.name}\n📍 ${place.address} ${place.map}\n彩虹重擊抽早餐`);
async function lineBreakfast(db) {
  const place = drawBreakfast(breakfastDate(), null, await breakfastList(db));
  if (!place) return lineText('名單上的早餐店今天都公休，明天再來抽。');
  return [{ type: 'flex', altText: '抽早餐：' + place.name, contents: { type: 'bubble', size: 'kilo',
    body: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [
      { type: 'text', text: place.name, weight: 'bold', size: 'xl', color: '#171743', wrap: true },
      { type: 'text', text: place.address, size: 'sm', color: '#625b71', wrap: true },
      ...(place.opensAt ? [{ type: 'text', text: place.opensAt + ' 後才開', size: 'sm', weight: 'bold', color: '#a8342e', wrap: true }] : []),
      { type: 'text', text: '出發前看一下地圖的營業時間', size: 'xs', color: '#667788', margin: 'md', wrap: true }] },
    footer: { type: 'box', layout: 'vertical', spacing: 'sm', contents: [
      { type: 'button', style: 'primary', height: 'sm', action: { type: 'uri', label: '開啟地圖', uri: place.map } },
      { type: 'box', layout: 'horizontal', spacing: 'sm', contents: [{ type: 'uri', label: '傳給朋友', uri: lineBreakfastShare(place) }, { type: 'message', label: '再抽一次', text: lineBreakfastCommand }]
        .map(action => ({ type: 'button', style: 'secondary', height: 'sm', flex: 1, adjustMode: 'shrink-to-fit', action })) }] } } }];
}

// 說明：Flex 輪播四張卡片（一般功能／帳號與 LINE 登入／個人隊務功能／幹部群組點名），每項「指令範例＋簡短用途」。
// 只列主要操作；別名、空格規則等細節不放。指令本身以 lineCommand() 為準，改指令時請同步更新這裡。
const lineHelpRainbow = ['#e5484d', '#f5a524', '#f2d43d', '#3da66a', '#3b82f6', '#8b5cf6'];
const lineHelpItem = (command, purpose) => ({ type: 'box', layout: 'vertical', spacing: 'xs', margin: 'lg', contents: [
  { type: 'text', text: command, weight: 'bold', size: 'md', color: '#171743', wrap: true },
  { type: 'text', text: purpose, size: 'xs', color: '#625b71', wrap: true }] });
const lineHelpNote = text => ({ type: 'text', text, size: 'xs', color: '#625b71', wrap: true, margin: 'xl' });
const lineInstagramUrl = 'https://www.instagram.com/rainbowpunch.tw/';
const lineHelpLinks = links => ({ type: 'box', layout: 'horizontal', spacing: 'md', contents: links.map(([label, uri]) =>
  ({ type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label, uri } })) });
const lineHelpBubble = (step, title, accent, contents, footer) => ({ type: 'bubble', size: 'mega',
  header: { type: 'box', layout: 'vertical', paddingAll: 'lg', backgroundColor: '#fff9f3', contents: [
    { type: 'box', layout: 'horizontal', height: '4px', contents: lineHelpRainbow.map(color => ({ type: 'box', layout: 'vertical', flex: 1, backgroundColor: color, contents: [{ type: 'filler' }] })) },
    { type: 'text', text: '彩虹重擊 Bot 說明　' + step + '／4', size: 'xs', color: '#625b71', margin: 'lg' },
    { type: 'text', text: title, weight: 'bold', size: 'xl', color: accent, margin: 'sm' }] },
  body: { type: 'box', layout: 'vertical', paddingAll: 'lg', contents },
  ...(footer ? { footer } : {}) });

const lineHelpMessage = () => [{ type: 'flex', altText: '歐噴槳說明：一般功能、帳號與 LINE 登入、個人隊務功能、幹部群組點名', contents: { type: 'carousel', contents: [
  lineHelpBubble(1, '一般功能', '#e8590c', [
    lineHelpItem('公告', '最新公告；私訊我時，也會列出你看得到的隊內公告'),
    lineHelpItem('天氣', '練習地點天氣與河道監控'),
    lineHelpItem(lineBreakfastCommand, '練完船吃什麼，抽一間附地圖'),
    lineHelpNote('群組公告只顯示公開資訊；已啟用點名的群組可由授權幹部點名。一般聊天不插話。')], lineHelpLinks([['彩重官網', lineSite('/')], ['Instagram', lineInstagramUrl]])),
  lineHelpBubble(2, '帳號與 LINE 登入', '#2b8a3e', [
    lineHelpItem('已有網站帳號', '用原帳號密碼登入，在「我的資料」綁定 LINE；幹部也可在「密碼與 LINE 登入」綁定。'),
    lineHelpItem('還沒有網站帳號', '使用隊上提供的註冊或認領連結，依流程以 LINE 註冊。'),
    lineHelpItem('我的綁定', '私訊查看網站身分、LINE 綁定及本人點名權限'),
    lineHelpNote('網站完成 LINE 綁定後，歐噴槳直接認得你，不需要另外綁定。解除或更換 LINE 請聯絡超級管理員；幹部也可在網站自行解除。')], lineHelpLinks([['隊員首頁', lineSite('/home')]])),
  lineHelpBubble(3, '個人隊務功能', '#1971c2', [
    lineHelpItem('隊員首頁', '提醒、練習、船次、活動與行事曆'),
    lineHelpItem('我的資料', '更新暱稱、體重、槳側與賽務資料'),
    lineHelpItem('我的繳費', '應繳項目與登記'),
    lineHelpNote('個人隊務統一在網站查看與操作，使用已綁定的 LINE 或原帳號密碼登入即可。')], lineHelpLinks([['我的資料', lineSite('/members')], ['我的繳費', lineSite('/fees')]])),
  lineHelpBubble(4, '幹部群組點名', '#8b5cf6', [
    lineHelpItem('啟用點名／停用點名', '超級管理員在要設定的群組內傳送；私訊可傳「停用全部點名」。'),
    lineHelpItem('點名說明', '具有訓練管理權限的幹部（含超管）可查看用法；有效網站帳號已綁定 LINE 即可直接操作。'),
    lineHelpItem('點名狀態', '授權幹部在群組查全隊今日出席總數；超管私訊可查已知群組及啟用狀態。'),
    lineHelpItem('阿水、小海未到', '只登記例外；可換行混合阿水請假、小海已到、阿水遞補。誤加臨時出席可用阿水取消遞補。'),
    lineHelpNote('被點名的隊員不必綁定 LINE 或加入該群組。收到「已登記」、「已更正」、「已撤銷」或「已確認」即確認該狀態。沒收到回覆請先到網站核對；當日名單與完成出席紀錄請到網站。')], lineHelpLinks([['訓練管理', lineSite('/central?admin=training')]])),
] } }];

// 指令分派：只在被明確呼叫時回覆。回傳 LINE 訊息陣列；null 代表不回覆（群組一般聊天不插話）。
async function lineCommand(raw, event, env) {
  const text = raw.normalize('NFKC').trim();
  const command = text.toLowerCase();
  if (command === '測試' || command === 'ping') return [{ type: 'text', text: '彩虹重擊 Bot 運作中 🌈' }];
  if (['說明', 'help', '幫助', '指令', '?'].includes(command)) return lineHelpMessage();
  if (['公告', '最新公告', '公告查詢'].includes(command)) return lineNotices(env, event);
  if (['天氣', '練習天氣', '河道', '河道天氣'].includes(command)) return lineWeather(env);
  if ([lineBreakfastCommand, '早餐吃什麼'].includes(command)) return lineBreakfast(env.DB);
  const moved = linePrivate(event) && lineMoved.find(([, words]) => words.test(text));
  if (moved) return lineText('請到網站查看：' + lineSite(moved[0]));
  const attendance = await lineAttendanceCommand(env, event, text);
  if (attendance !== undefined) return attendance;
  if (command === '解除綁定') return lineUnbind();
  if (['我的綁定', '綁定狀態'].includes(command)) return lineBindingStatus(env, event);
  if (/^綁定(?:$|\s|#?\d+\s*\S)/.test(text)) return lineBind(env, event);
  // 私人聊天中，看不懂時給提示；群組一律不插話。
  return linePrivate(event) ? [{ type: 'text', text: '不太懂這句話。傳「說明」可以看所有指令。' }] : null;
}

async function lineReply(env, replyToken, messages) {
  // 回覆失敗不代表資料沒寫入，也不重送業務操作；其他事件仍可正常處理。
  try {
    const response = await fetch(lineReplyApi, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN },
      body: JSON.stringify({ replyToken, messages: messages.slice(0, 5) }),
    });
    if (!response.ok) console.error('LINE reply failed', response.status);
  } catch (error) {
    console.error('LINE reply failed', error.name);
  }
}

async function lineWebhook(request, env) {
  if (!env.LINE_CHANNEL_SECRET || !env.LINE_CHANNEL_ACCESS_TOKEN) {
    return Response.json({ error: '尚未設定 LINE Bot。' }, { status: 404 });
  }
  if (request.method !== 'POST') return Response.json({ error: '此操作不適用。' }, { status: 405 });
  const raw = await request.arrayBuffer();
  if (raw.byteLength > 1_000_000 ||
      !await lineSignatureValid(env.LINE_CHANNEL_SECRET, raw, request.headers.get('x-line-signature'))) {
    return Response.json({ error: '簽章無效。' }, { status: 401 });
  }
  let body;
  try { body = JSON.parse(new TextDecoder().decode(raw)); } catch { return Response.json({ error: '格式無效。' }, { status: 400 }); }
  for (const event of Array.isArray(body.events) ? body.events : []) {
    // LINE 驗證請求使用假 replyToken，且可能無 events，皆直接回 200。
    try {
      if (event.type === 'leave') { await lineAttendanceLeave(env.DB, event); continue; }
      // 群組發現失敗只記錄，不影響原本的指令回覆。
      try { await lineGroupObserve(env, event); } catch (error) { console.error('LINE group observation failed', error.name); }
      if (event.type !== 'message' || event.message?.type !== 'text' || !event.replyToken) continue;
      const messages = await lineCommand(event.message.text, event, env);
      if (messages) await lineReply(env, event.replyToken, messages);
    } catch (error) {
      if (error instanceof RequestError && event.replyToken) { await lineReply(env, event.replyToken, [{ type: 'text', text: error.message }]); continue; }
      console.error('LINE event failed', error.name, error.message);
    }
  }
  return Response.json({ ok: true });
}
