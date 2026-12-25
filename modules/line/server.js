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
// 每次指令都重新查詢，停用、解除 LINE 或改綁後立即失效。舊的 line_bindings 只留紀錄，不讀取、不授權。
// 群組與多人聊天一律視為訪客，不查詢發話者身分；唯一例外是超管啟用的群組點名（attendance.js），只用來驗權。
const linePrivate = event => event.source?.type === 'user' && Boolean(event.source.userId);
async function lineAccount(env, event) {
  if (!linePrivate(event)) return null;
  return sql(env.DB, 'SELECT ' + accountAccessFields + ' FROM account_line_logins l JOIN accounts a ON a.id=l.account_id WHERE l.line_sub=?', event.source.userId).first();
}

const lineText = text => [{ type: 'text', text }];
const lineSite = path => publicSiteOrigin + path;

// 帳號不能使用個人功能的原因；可用時回傳 null。
function lineAccountProblem(account) {
  if (!account) return '還不認得你。請先到隊員首頁用 LINE 登入或註冊，完成後就能直接使用，不用再向我綁定：' + lineSite('/home') + '\n已有帳號密碼的人，登入後到「我的資料」綁定 LINE。';
  if (!account.active) return '你的網站帳號已停用，無法使用個人功能，請聯絡超級管理員。';
  if (account.must_change) return '請先登入網站修改初始密碼，再使用個人功能：' + lineSite('/home');
  if (!account.member_id) return '你的網站帳號還沒有連結隊員資料，請聯絡超級管理員到「帳號與權限」連結。';
  return null;
}

// 個人功能的共同入口：限私人聊天、限本人。run 收到已確認可用的帳號。
async function lineSelf(env, event, label, path, run) {
  if (!linePrivate(event)) return lineText('「' + label + '」只能在私人聊天使用，請點我的頭像另開聊天室，或到網站查看：' + lineSite(path));
  const account = await lineAccount(env, event);
  const problem = lineAccountProblem(account);
  return problem ? lineText(problem) : run(account);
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

// ---- 我的船次 ----
// 沿用網站的 memberPublications()：只有本人所在、目前已公布的船。只列時段、地點、船名與自己的位置；同船名單與體重請到網站看。
const lineBoatLimit = 10;

function lineParseDate(text) {
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  const shift = days => new Date(Date.parse(today) + days * 86400000).toISOString().slice(0, 10);
  if (text === '今天') return today;
  if (text === '明天') return shift(1);
  if (text === '後天') return shift(2);
  const match = /^(?:(\d{4})[-/.年])?(\d{1,2})[-/.月](\d{1,2})日?$/.exec(text);
  if (!match) return null;
  const pad = value => String(value).padStart(2, '0');
  let year = Number(match[1] || today.slice(0, 4));
  let date = year + '-' + pad(match[2]) + '-' + pad(match[3]);
  if (!match[1] && Date.parse(date) < Date.parse(today) - 180 * 86400000) date = (++year) + date.slice(4);
  return dateOk(date) ? date : '';
}

const lineRoleLabel = role => role === 'coach' ? '教練' : role === 'helm' ? '舵手' : (role[0] === 'L' ? '左槳第 ' : '右槳第 ') + role.slice(1) + ' 排';
const lineBoats = (env, event, argument) => lineSelf(env, event, '我的船次', '/dispatch', async account => {
  const date = lineParseDate(argument);
  if (date === '') return lineText('日期格式看不懂，請輸入例如：排船 12/25 或 排船 2026-12-25。');
  if (argument && argument !== '自己' && !date) return lineText('只能查詢自己的船次。可傳「我的船次」或「排船 12/25」。');
  const today = taipeiToday(timestamp());
  const boats = await memberPublications(env.DB, account.member_id, date ?? today, date ?? dateAdd(today, boatRangeLimit));
  const site = '同船名單與配重：' + lineSite('/dispatch' + (date ? '?date=' + date : ''));
  if (!boats.length) return lineText((date ? dateLabel(date) + ' 沒有你的已公布船次。' : '目前沒有你的已公布船次。') + '\n' + site);
  return lineText(['我的船次（' + boats.length + ' 艘）', ...boats.slice(0, lineBoatLimit).map(item => '・' + publicationLabel(item) + '\n　' + (item.cancelled ? '練習已取消' : boatRoles(item, account.member_id).map(lineRoleLabel).join('、'))),
    ...(boats.length > lineBoatLimit ? ['其餘請到網站查看。'] : []), site].join('\n'));
});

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
  if (linePrivate(event) && !lineAccountProblem(await lineAccount(env, event))) return lineText('你已經用 LINE 連結網站帳號，不需要再綁定。傳「我的綁定」可查看狀態。');
  return lineText('「綁定 編號 暱稱」已停用，改用網站的 LINE 登入，只要註冊一次：' + lineSite('/home') + '\n已有帳號密碼的人，登入後到「我的資料」綁定 LINE。');
}

function lineUnbind() {
  return lineText('Bot 不再處理解除綁定。需要解除或更換 LINE 時，請聯絡超級管理員協助；幹部也可登入網站，在「密碼與 LINE 登入」自行解除。');
}

async function lineBindingStatus(env, event) {
  if (!linePrivate(event)) return lineSelf(env, event, '我的綁定', '/members');
  const account = await lineAccount(env, event);
  if (!account) return lineText('LINE 綁定：尚未完成\n' + lineAccountProblem(account));
  const member = account.member_id && await currentMember(env.DB, account);
  const problem = lineAccountProblem(account);
  return lineText(['LINE 綁定：已完成', '網站帳號：' + account.username, '隊員資料：' + (member ? lineMemberLabel(member) + (member.active ? '' : '（目前停用）') : '尚未連結'),
    problem ?? '隊員首頁：' + lineSite('/home')].join('\n'));
}

// ---- 我的資料 ----
// 只顯示編號、暱稱、體重、槳側；證號、聯絡方式、緊急聯絡人與照片一律到網站處理。
const lineInactiveNote = '（你的隊員狀態目前是停用，如需參加練習或賽事請聯絡幹部）';
const lineMemberSummary = member => [lineMemberLabel(member), '體重：' + (member.weight == null ? '未填' : member.weight + ' kg'),
  '槳側：' + (publicPreferenceLabels[member.preference] ?? member.preference), ...(member.active ? [] : [lineInactiveNote])].join('\n');

const lineOwnMember = (env, event) => lineSelf(env, event, '我的資料', '/members', async account =>
  lineText('我的資料\n' + lineMemberSummary((await selfView(env.DB, account)).member) + '\n\n修改可傳：改體重 65、改槳側 左、改暱稱 新暱稱\n完整資料：' + lineSite('/members') + '\n隊員首頁：' + lineSite('/home')));

// 修改與網站共用 writeSelf()：相同的欄位規則、帳號狀態與版本檢查，稽核記在本人帳號並標示來源為 line。
const lineEditLabels = { weight: '體重', preference: '槳側', nickname: '暱稱' };
const lineEditMember = (env, event, field, raw) => lineSelf(env, event, '修改資料', '/members', async account => {
  if (!raw) return lineText('請在指令後面加上新的內容，例如：改體重 65、改槳側 左、改暱稱 新暱稱。');
  await rateLimit(env.DB, [['line-member:' + account.id, 30]]);
  let value = raw;
  if (field === 'weight') value = raw.replace(/\s*(?:公斤|kg)$/i, '');
  if (field === 'preference') {
    value = paddlePreference(raw === '尚未確定' ? '' : raw);
    if (value === null) return lineText('槳側請輸入：左、右、均可、左>右、左<右，或「未設定」。');
  }
  const { member } = await selfView(env.DB, account);
  try {
    const updated = await writeSelf(env.DB, account, { [field]: value, member_version: member.member_version, profile_version: member.profile_version }, 'line');
    return lineText('已更新' + lineEditLabels[field] + '。\n' + lineMemberSummary(updated.member));
  } catch (error) {
    if (error instanceof RequestError && error.status === 409) return lineText('資料剛被更新，請再傳一次指令。');
    throw error;
  }
});

// ---- 我的繳費 ----
// 只讀，項目與待繳判斷沿用網站的 memberFees()、feeOwed()；不顯示實繳金額、繳款方式、末五碼、備註或證明。
// 登記與上傳證明仍在網站完成。
const lineFeeLimit = 10;
const lineFees = (env, event) => lineSelf(env, event, '我的繳費', '/fees', async account => {
  const me = await currentMember(env.DB, account);
  // 只列前幾項，待繳的排前面，避免被已繳項目擠掉。
  const items = (await memberFees(env.DB, me.id)).sort((a, b) => Number(feeOwed(b)) - Number(feeOwed(a)));
  if (!items.length) return lineText(lineMemberLabel(me) + ' 目前沒有繳費項目。\n' + lineSite('/fees'));
  const open = Boolean(me.active) && await feeRegistrationEnabled(env.DB);
  const { count: owed, total } = feeTotals(items);
  const summary = owed ? owed + ' 項待繳，共 NT$' + total : '沒有待繳款項';
  const row = item => {
    const register = !item.paid && open;
    const [status, color] = item.paid && feeOwed(item) ? ['補差額', '#a8342e'] : item.paid ? ['✓ 已繳', '#276d4c'] : feeOwed(item) ? ['未繳', '#a8342e'] : [item.fee_kind === 'voluntary' ? '未登記' : '免繳', '#666666'];
    return { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', ...(register ? { action: { type: 'uri', label: '登記繳費', uri: lineSite('/fees?fee=' + encodeURIComponent(item.id)) } } : {}),
      contents: [
        { type: 'box', layout: 'horizontal', contents: [
          { type: 'text', text: item.name, wrap: true, flex: 4, size: 'sm', weight: 'bold' },
          { type: 'text', text: status, flex: 1, size: 'sm', align: 'end', weight: 'bold', color }] },
        { type: 'text', size: 'xs', color: '#666666', text: (item.fee_kind === 'voluntary' ? '自願・報名　' : '必繳　') + '應繳 NT$' + item.amount + (item.paid && feeOwed(item) ? '　尚差 NT$' + item.due + '，請聯絡財務' : '') + (register ? '　點此登記 ›' : '') }] };
  };
  const notes = [];
  if (items.length > lineFeeLimit) notes.push('另有項目未列出，請至網頁查看。');
  if (!me.active) notes.push(lineInactiveNote);
  else if (!open) notes.push('目前尚未開放繳費登記。');
  return [{ type: 'flex', altText: '我的繳費：' + summary, contents: { type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'vertical', contents: [
      { type: 'text', text: '我的繳費', weight: 'bold', size: 'lg' },
      { type: 'text', text: lineMemberLabel(me) + '　' + summary, size: 'xs', color: '#666666' }] },
    body: { type: 'box', layout: 'vertical', contents: [...items.slice(0, lineFeeLimit).map(row),
      ...notes.map(text => ({ type: 'text', text, size: 'xs', color: '#666666', wrap: true, margin: 'lg' }))] },
    footer: { type: 'box', layout: 'vertical', contents: [{ type: 'button', style: 'primary', height: 'sm', action: { type: 'uri', label: '開啟繳費網頁', uri: lineSite('/fees') } }] } } }];
});

// ---- 我的賽事與提醒 ----
// 沿用網站的 ownRaces()、selfReminders()：只有缺件名稱，沒有內容；尚未開放收集的項目（raceCollects）不列出。
const lineRaceLimit = 10;
const lineRaces = (env, event) => lineSelf(env, event, '我的賽事', '/race-entry', async account => {
  const races = await ownRaces(env.DB, account.member_id);
  if (!races.length) return lineText('你目前沒有被選入的賽事。\n我的賽事與補件：' + lineSite('/race-entry'));
  return lineText(['我的賽事（' + races.length + ' 場）', ...races.slice(0, lineRaceLimit).map(race => '・' + race.race_name + (race.group_name ? '（' + race.group_name + '）' : '') + '\n　' +
    (race.submitted ? '✓ 已送件' : race.missing.length ? '尚缺：' + race.missing.join('、') : '✓ 資料已齊全')), ...(races.length > lineRaceLimit ? ['其餘請到網站查看。'] : []), '我的賽事與補件：' + lineSite('/race-entry')].join('\n'));
});

const lineReminders = (env, event) => lineSelf(env, event, '我的提醒', '/home', async account => {
  const { reminders, incomplete } = await selfReminders(env.DB, account);
  return lineText([...reminders.map(({ title, items, action }) => title + '\n' + items.map(item => '・' + item).join('\n') + '\n' + action.label + '：' + lineSite(action.url)),
    ...(incomplete ? ['部分提醒暫時無法取得，請稍後再試。'] : reminders.length ? [] : ['目前沒有待辦事項。']), '隊員首頁：' + lineSite('/home')].join('\n\n'));
});

// 抽早餐：名單與抽籤都在 modules/breakfast/places.js，不查資料庫、不記錄。「再抽一次」等於再傳一次指令，所以可能抽到同一間。
const lineBreakfastCommand = '抽早餐';
// 開 LINE 的分享畫面，選好友或群組。文字與網頁版的繁體中文相同（i18n/breakfast.json），測試會比對；LINE 按鈕網址上限 1,000 字元。
const lineBreakfastShare = place => 'https://line.me/R/share?text=' + encodeURIComponent(`🥢 今天練完吃：${place.name}\n📍 ${place.address} ${place.map}\n彩虹重擊抽早餐`);
function lineBreakfast() {
  const place = drawBreakfast(breakfastDate());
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

// 說明：Flex 輪播三張卡片（一般功能／用 LINE 註冊／隊員專屬功能），每項「指令範例＋簡短用途」。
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
    { type: 'text', text: '彩虹重擊 Bot 說明　' + step + '／3', size: 'xs', color: '#625b71', margin: 'lg' },
    { type: 'text', text: title, weight: 'bold', size: 'xl', color: accent, margin: 'sm' }] },
  body: { type: 'box', layout: 'vertical', paddingAll: 'lg', contents },
  ...(footer ? { footer } : {}) });

const lineHelpMessage = () => [{ type: 'flex', altText: '彩虹重擊 Bot 說明：一般功能、用 LINE 註冊、隊員專屬功能', contents: { type: 'carousel', contents: [
  lineHelpBubble(1, '一般功能', '#e8590c', [
    lineHelpItem('公告', '最新公告；私訊我時，也會列出你看得到的隊內公告'),
    lineHelpItem('天氣', '練習地點天氣與河道監控'),
    lineHelpItem(lineBreakfastCommand, '練完船吃什麼，抽一間附地圖'),
    lineHelpNote('在群組裡，只有傳指令我才會回覆，而且只回公開資訊。')], lineHelpLinks([['彩重官網', lineSite('/')], ['Instagram', lineInstagramUrl]])),
  lineHelpBubble(2, '用 LINE 註冊', '#2b8a3e', [
    lineHelpItem('① 開啟網站「隊員首頁」', lineSite('/home')),
    lineHelpItem('② 使用 LINE 登入或註冊', '第一次使用時設定帳號密碼並填基本資料'),
    lineHelpItem('我的綁定', '查看是否已完成'),
    lineHelpNote('只需要註冊一次，完成後 Bot 就認得你，不用再傳「綁定 編號 暱稱」。解除或更換 LINE 請聯絡超級管理員。')], lineHelpLinks([['隊員首頁', lineSite('/home')]])),
  lineHelpBubble(3, '隊員專屬功能', '#1971c2', [
    lineHelpItem('我的資料', '編號、暱稱、體重與槳側'),
    lineHelpItem('我的繳費', '應繳項目與繳費狀態'),
    lineHelpItem('我的練習', '下一次練習與填寫的意願'),
    lineHelpItem('我的排船', '已公布的船次與自己的座位（也可說「我的船次」）'),
    lineHelpItem('我的活動', '已報名與還沒回覆的活動'),
    lineHelpItem('我的行事曆', '未來兩週的練習、船次與活動'),
    lineHelpItem('我的出席', '本季出席率'),
    lineHelpItem('我的賽事', '參加的賽事與尚缺資料'),
    lineHelpItem('我的提醒', '練習意願、待繳款項與賽事缺件一次看'),
    lineHelpItem('改體重 65', '修改體重'),
    lineHelpItem('改槳側 左', '修改槳側（左、右、均可）'),
    lineHelpItem('改暱稱 新暱稱', '修改暱稱'),
    lineHelpNote('需先用 LINE 註冊網站帳號，並在私人聊天使用。訓練幹部的群組點名請傳「點名說明」。')], lineHelpLinks([['我的資料', lineSite('/members')], ['補件', lineSite('/race-entry')]])),
] } }];

// 指令與參數之間通常要空一格；沒空格時，只有參數形式明確（日期、數字等）才接受，避免群組閒聊被誤觸發。
function lineArgument(text, name, loose) {
  if (!text.startsWith(name)) return undefined;
  const rest = text.slice(name.length);
  if (!rest) return '';
  if (/^\s/.test(rest)) return rest.trim();
  return loose?.test(rest) ? rest.trim() : undefined;
}

const lineLoose = {
  dispatch: /^(?:\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?|\d{1,2}[-/.月]\d{1,2}日?|今天|明天|後天|自己)$/,
  bind: /^#?\d+\s*\S/,
  weight: /^\d+(?:\.\d+)?\s*(?:kg|公斤)?$/i,
  side: /^(?:左|右|均可|左>右|左<右|未設定|尚未確定|l|r|both|l>r|r>l)$/i,
  member: /^#?\d+$/,
};

// 指令分派：只在被明確呼叫時回覆。回傳 LINE 訊息陣列；null 代表不回覆（群組一般聊天不插話）。
async function lineCommand(raw, event, env) {
  const text = raw.normalize('NFKC').trim();
  const command = text.toLowerCase();
  if (command === '測試' || command === 'ping') return [{ type: 'text', text: '彩虹重擊 Bot 運作中 🌈' }];
  if (['說明', 'help', '幫助', '指令', '?'].includes(command)) return lineHelpMessage();
  if (['公告', '最新公告', '公告查詢'].includes(command)) return lineNotices(env, event);
  if (['天氣', '練習天氣', '河道', '河道天氣'].includes(command)) return lineWeather(env);
  if ([lineBreakfastCommand, '早餐吃什麼'].includes(command)) return lineBreakfast();
  const privateChat = linePrivate(event);
  if (command === '我的練習' || (command === '練習' && privateChat)) return linePractices(env, event);
  if (command === '我的活動' || (command === '活動' && privateChat)) return lineActivities(env, event);
  if (command === '我的出席' || (['出席', '出席率'].includes(command) && privateChat)) return lineAttendanceSummary(env, event);
  if (command === '我的行事曆' || (command === '行事曆' && privateChat)) return lineCalendar(env, event);
  for (const [name, field, loose] of [['改體重', 'weight', lineLoose.weight], ['改槳側', 'preference', lineLoose.side],
    ['改暱稱', 'nickname', privateChat ? /^\S/ : null]]) {
    const argument = lineArgument(text, name, loose);
    if (argument !== undefined) return lineEditMember(env, event, field, argument);
  }
  const attendance = await lineAttendanceCommand(env, event, text);
  if (attendance !== undefined) return attendance;
  if (command === '解除綁定') return lineUnbind();
  if (['我的綁定', '綁定狀態'].includes(command)) return lineBindingStatus(env, event);
  if (['我的繳費', '繳費狀態'].includes(command) || (command === '繳費' && privateChat)) return lineFees(env, event);
  if (['我的賽事', '我的補件', '我的缺件'].includes(command) || (['賽事', '補件', '缺件'].includes(command) && privateChat)) return lineRaces(env, event);
  if (command === '我的提醒' || (['提醒', '待辦'].includes(command) && privateChat)) return lineReminders(env, event);
  if (['我的資料', '個人資料'].includes(command)) return lineOwnMember(env, event);
  if (['我的排船', '我的船次'].includes(command)) return lineBoats(env, event, '');
  const bind = lineArgument(text, '綁定', lineLoose.bind);
  if (bind !== undefined) return lineBind(env, event);
  const dispatch = lineArgument(text, '排船', lineLoose.dispatch);
  if (dispatch !== undefined) return lineBoats(env, event, dispatch);
  for (const name of ['查隊員', '隊員清單', '隊員']) {
    const member = lineArgument(text, name, lineLoose.member);
    if (member !== undefined) return lineOwnMember(env, event);
  }
  // 私人聊天中，看不懂時給提示；群組一律不插話。
  return privateChat ? [{ type: 'text', text: '不太懂這句話。傳「說明」可以看所有指令。' }] : null;
}

async function lineReply(env, replyToken, messages) {
  const response = await fetch(lineReplyApi, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN },
    body: JSON.stringify({ replyToken, messages: messages.slice(0, 5) }),
  });
  if (!response.ok) console.error('LINE reply failed', response.status);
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
    if (event.type !== 'message' || event.message?.type !== 'text' || !event.replyToken) continue;
    try {
      const messages = await lineCommand(event.message.text, event, env);
      if (messages) await lineReply(env, event.replyToken, messages);
    } catch (error) {
      if (error instanceof RequestError) { await lineReply(env, event.replyToken, [{ type: 'text', text: error.message }]); continue; }
      console.error('LINE event failed', error.name, error.message);
    }
  }
  return Response.json({ ok: true });
}
