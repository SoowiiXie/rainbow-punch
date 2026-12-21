// LINE Bot：Webhook 入口。與網站共用同一個 Worker、D1 及 R2，不另建業務資料。
// 憑證由 Cloudflare Secrets 提供：LINE_CHANNEL_SECRET、LINE_CHANNEL_ACCESS_TOKEN。
// 未設定 Secret 時此路由回 404，不影響其他網站功能。
const lineWebhookPath = '/line/webhook';
const lineReplyApi = 'https://api.line.me/v2/bot/message/reply';
const lineProfileApi = 'https://api.line.me/v2/bot/profile/';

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

// 指令分派：只在被明確呼叫時回覆。後續功能（排船、天氣、隊員）在此新增。
// 回傳 LINE 訊息物件陣列；回傳 null 代表不回覆（群組一般聊天不插話）。
const lineNoticeLimit = 4;

async function lineNotices(env) {
  const notices = await publicNotices(env.DB, 'official');
  if (!notices.length) return [{ type: 'text', text: '目前沒有有效公告。' }];
  const shown = notices.slice(0, lineNoticeLimit).map(n => {
    const text = '【' + n.category + '】' + n.title + '\n' + n.publish_date + (n.pinned ? '（置頂）' : '') + '\n' + n.body +
      (n.link_url ? '\n' + (n.link_label || '相關連結') + '：' + n.link_url : '');
    return { type: 'text', text: text.length > 4500 ? text.slice(0, 4490) + '…（全文請見網站）' : text };
  });
  const more = notices.length - shown.length;
  shown.push({ type: 'text', text: (more > 0 ? '另有 ' + more + ' 則公告，' : '') + '完整公告：' + publicSiteOrigin + '/#notices' });
  return shown;
}

// 天氣與河道：地點與攝影機沿用 river.js（cameraList、riverWeatherLocations），氣象來源同網站使用的 Open-Meteo。
const lineWeatherConditions = {
  0: ['☀️', '晴朗'], 1: ['🌤️', '大致晴朗'], 2: ['⛅', '局部多雲'], 3: ['☁️', '陰天'], 45: ['🌫️', '霧'], 48: ['🌫️', '霧淞'],
  51: ['🌦️', '小毛毛雨'], 53: ['🌦️', '中等毛毛雨'], 55: ['🌧️', '濃密毛毛雨'], 56: ['🌧️', '小凍毛毛雨'], 57: ['🌧️', '濃密凍毛毛雨'],
  61: ['🌧️', '小雨'], 63: ['🌧️', '中雨'], 65: ['🌧️', '大雨'], 66: ['🌧️', '小凍雨'], 67: ['🌧️', '大凍雨'],
  71: ['🌨️', '小雪'], 73: ['🌨️', '中雪'], 75: ['🌨️', '大雪'], 77: ['🌨️', '雪粒'],
  80: ['🌦️', '小陣雨'], 81: ['🌧️', '中等陣雨'], 82: ['🌧️', '強陣雨'], 85: ['🌨️', '小陣雪'], 86: ['🌨️', '大陣雪'],
  95: ['⛈️', '雷雨'], 96: ['⛈️', '雷雨伴小冰雹'], 99: ['⛈️', '雷雨伴大冰雹'],
};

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
    const [icon, description] = lineWeatherConditions[current.weather_code] ?? ['', '—'];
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
    contents: cameras.map((camera, index) => lineWeatherBubble(camera, usable ? forecasts[index] : undefined)) } }];
}

// 排船查詢：沿用 publicDispatch()，只使用網站公開的資料；名單未公開時不顯示座位。
const lineBoatPageSize = 5;
const lineWeekdays = '日一二三四五六';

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

function lineSeatCell(seat, highlight) {
  if (!seat) return { type: 'text', text: '空位', size: 'xs', color: '#aab4be', flex: 5, gravity: 'center' };
  const weight = validDisplayWeight(seat.weight) ? Number(seat.weight) + ' kg' : '—';
  const preference = paddleLabels[seat.preference] && paddleLabels[seat.preference] !== '未設定' ? paddleLabels[seat.preference] : '—';
  return { type: 'box', layout: 'vertical', flex: 5, paddingAll: '3px', cornerRadius: 'sm', ...(highlight ? { backgroundColor: '#fff0a8' } : {}),
    contents: [{ type: 'text', text: seat.name, size: 'sm', weight: 'bold', maxLines: 1, color: seat.other ? '#c2570c' : '#12304d' },
      { type: 'text', text: weight + '・' + preference + (seat.other ? '・他船' : ''), size: 'xxs', color: '#667788' }] };
}

function lineBoatBubble(boat, namesPublic, matches) {
  const seats = new Map((boat.seats ?? []).map(seat => [seat.side + seat.row, seat]));
  const hit = seat => Boolean(matches && seat && matches(seat.name));
  const text = (value, extra = {}) => ({ type: 'text', text: value, wrap: true, ...extra });
  const body = [text([boat.kind, boat.training, boat.rows + ' 排'].filter(Boolean).join('・'), { size: 'xs', color: '#667788' })];
  if (namesPublic) {
    body.push(text('教練 ' + (boat.coach || '—') + '　熱身 ' + (boat.warmup || '—'), { size: 'xs', color: '#667788' }),
      { type: 'box', layout: 'horizontal', margin: 'md', contents: [
        text('左槳', { size: 'xs', color: '#667788', flex: 5, align: 'center' }), text('排', { size: 'xs', color: '#667788', flex: 1, align: 'center' }),
        text('右槳', { size: 'xs', color: '#667788', flex: 5, align: 'center' })] });
    for (let row = 1; row <= boat.rows; row++) {
      const left = seats.get('L' + row);
      const right = seats.get('R' + row);
      body.push({ type: 'box', layout: 'horizontal', margin: 'xs', contents: [lineSeatCell(left, hit(left)),
        text(String(row), { size: 'xs', color: '#99a5b0', flex: 1, align: 'center', gravity: 'center' }), lineSeatCell(right, hit(right))] });
    }
    const helmInfo = (validDisplayWeight(boat.helmWeight) ? Number(boat.helmWeight) + ' kg' : '—') + '・' +
      (paddleLabels[boat.helmPreference] && paddleLabels[boat.helmPreference] !== '未設定' ? paddleLabels[boat.helmPreference] : '—');
    body.push(text('舵手 ' + (boat.helm || '—') + '（' + helmInfo + '）', { size: 'sm', margin: 'md' }));
    const w = boat.weights;
    if (w) body.push(text('左重 ' + w.left + '　右重 ' + w.right + '　左右差 ' + (w.difference > 0 ? '+' : '') + w.difference + '　' +
      (w.missing || w.helmMissing ? '已知小計 ' : '總重 ') + w.total + ' kg' + (w.missing ? '（有 ' + w.missing + ' 筆體重未知）' : ''), { size: 'xxs', color: '#667788', margin: 'sm' }));
  } else body.push(text('隊伍尚未開放名單及座位，請見網站。', { size: 'sm', margin: 'md', color: '#667788' }));
  const site = publicSiteOrigin + '/dispatch?date=' + boat.date;
  return { type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'vertical', backgroundColor: '#e8f2fb', contents: [
      text(boat.date + '（星期' + lineWeekdays[new Date(boat.date).getUTCDay()] + '）' + boat.starts + '–' + boat.ends, { size: 'xs', color: '#0b6fb8' }),
      text(boat.venue, { size: 'sm', weight: 'bold' }), text(boat.name, { size: 'lg', weight: 'bold', color: '#12304d' })] },
    body: { type: 'box', layout: 'vertical', spacing: 'none', contents: body },
    footer: { type: 'box', layout: 'vertical', contents: [{ type: 'button', height: 'sm', action: { type: 'uri', label: '完整排船網站', uri: site } }] } };
}

async function lineDispatch(env, argument, event) {
  const pageMatch = /\s*第\s*(\d+)\s*頁$/.exec(argument);
  const page = pageMatch ? Math.max(1, Number(pageMatch[1])) : 1;
  const query = pageMatch ? argument.slice(0, pageMatch.index).trim() : argument;
  const date = lineParseDate(query);
  if (date === '') return [{ type: 'text', text: '日期格式看不懂，請輸入例如：排船 12/25 或 排船 2026-12-25。' }];
  let keyword = date ? '' : query;
  let matches = keyword ? name => normalizeName(name).includes(normalizeName(keyword)) : null;
  if (keyword === '自己') {
    const me = await lineBindingOf(env, event.source?.userId);
    if (!me) return [{ type: 'text', text: '你還沒綁定隊員身分。請在私人聊天傳「綁定 編號 暱稱」，例如：綁定 12 阿水。' }];
    const aliases = [me.nickname, me.name].filter(Boolean).map(normalizeName);
    matches = name => aliases.includes(normalizeName(name));
    keyword = '自己';
  }
  const url = new URL('https://line.invalid/' + (date ? '?date=' + date : ''));
  const { namesPublic, boats: all } = await publicDispatch(env.DB, url);
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
  let boats = date ? all : all.filter(boat => boat.date >= today);
  if (keyword) {
    if (!namesPublic) return [{ type: 'text', text: '隊伍尚未開放排船名單，無法依姓名查詢。完整排船：' + publicSiteOrigin + '/dispatch' }];
    boats = boats.filter(boat => boat.seats?.some(seat => matches(seat.name)));
  }
  const label = date ? date + ' ' : keyword === '自己' ? '你的' : keyword ? '「' + keyword + '」' : '';
  if (!boats.length) return [{ type: 'text', text: (date ? '找不到 ' + date + ' 已發布的排船。' : keyword ? '今天起沒有符合「' + keyword + '」的已發布排船。' : '今天起沒有已發布的排船。') + '\n完整排船：' + publicSiteOrigin + '/dispatch' }];
  const pages = Math.ceil(boats.length / lineBoatPageSize);
  if (page > pages) return [{ type: 'text', text: '只有 ' + pages + ' 頁。' }];
  const shown = boats.slice((page - 1) * lineBoatPageSize, page * lineBoatPageSize);
  const base = '排船' + (query ? ' ' + query : '');
  const summary = { type: 'text', text: label + '共 ' + boats.length + ' 艘船（第 ' + page + '/' + pages + ' 頁）\n完整排船：' + publicSiteOrigin + '/dispatch' + (date ? '?date=' + date : '') };
  if (page < pages) summary.quickReply = { items: [{ type: 'action', action: { type: 'message', label: '下一頁', text: base + ' 第' + (page + 1) + '頁' } }] };
  return [{ type: 'flex', altText: label + '排船第 ' + page + ' 頁', contents: { type: 'carousel', contents: shown.map(boat => lineBoatBubble(boat, namesPublic, matches)) } }, summary];
}

// 隊員綁定：僅限私人聊天；編號與暱稱皆須符合啟用中的隊員主檔；一個 LINE 帳號對一名隊員，一名隊員只能綁一個 LINE 帳號。
// 綁定只用於辨識（編號與暱稱為公開資訊），不授予任何額外權限。
async function lineBindingOf(env, userId) {
  if (!userId) return null;
  return sql(env.DB, 'SELECT m.id,m.serial_no,m.nickname,m.name,m.active FROM line_bindings b JOIN dispatch_members m ON m.id=b.member_id WHERE b.line_user_id=?', userId).first();
}

const lineMemberLabel = member => '#' + formatSerial(member.serial_no) + ' ' + (member.nickname || '隊員#' + formatSerial(member.serial_no));
// 綁定時記錄 LINE 顯示名稱與頭像網址（僅後台超級管理員核對身分用，解除綁定時一併刪除）。
// 盡力而為：取不到不影響綁定；頭像只收 LINE 官方圖床網址，後台 CSP 也只開放該網域。
function lineAvatarUrl(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && /^[a-z0-9-]+\.line-scdn\.net$/.test(url.hostname) && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

async function lineRefreshProfile(env, userId) {
  try {
    const response = await fetch(lineProfileApi + encodeURIComponent(userId), {
      headers: { Authorization: 'Bearer ' + env.LINE_CHANNEL_ACCESS_TOKEN }, signal: AbortSignal.timeout(5000) });
    if (!response.ok) return;
    const profile = await response.json();
    const name = typeof profile.displayName === 'string' ? profile.displayName.trim().slice(0, 100) : '';
    const picture = lineAvatarUrl(profile.pictureUrl);
    await sql(env.DB, 'UPDATE line_bindings SET display_name=?,picture_url=? WHERE line_user_id=?', name || null, picture, userId).run();
  } catch (error) { console.error('LINE profile failed', error?.message); }
}

const lineText = text => [{ type: 'text', text }];

async function lineBind(env, event, argument) {
  if (event.source?.type !== 'user' || !event.source.userId) return lineText('綁定只能在私人聊天進行，請點我的頭像另開聊天室，再傳「綁定 編號 暱稱」。');
  const input = /^#?(\d+)\s*(.+)$/.exec(argument);
  if (!input) return lineText('請傳「綁定 編號 暱稱」，例如：綁定 12 阿水。編號與暱稱可在「隊員 暱稱」查到。');
  const current = await lineBindingOf(env, event.source.userId);
  if (current) return lineText('你已綁定 ' + lineMemberLabel(current) + '。要更換請先傳「解除綁定」。');
  const member = await sql(env.DB, 'SELECT id,serial_no,nickname FROM dispatch_members WHERE active=1 AND serial_no=?', Number(input[1])).first();
  if (!member || !member.nickname || normalizeName(member.nickname) !== normalizeName(input[2])) return lineText('編號與暱稱不符，請確認後重新輸入。');
  const taken = '此隊員已綁定其他 LINE 帳號。若是誤綁，請洽幹部協助解除。';
  if (await sql(env.DB, 'SELECT 1 AS x FROM line_bindings WHERE member_id=?', member.id).first()) return lineText(taken);
  try {
    await sql(env.DB, 'INSERT INTO line_bindings(line_user_id,member_id,bound_at) VALUES (?,?,?)', event.source.userId, member.id, timestamp()).run();
  } catch { return lineText(taken); }
  await lineRefreshProfile(env, event.source.userId);
  return lineText('綁定完成：' + lineMemberLabel(member) + '。現在可以傳「排船 自己」查看自己的排船。');
}

async function lineUnbind(env, event) {
  if (event.source?.type !== 'user' || !event.source.userId) return lineText('解除綁定只能在私人聊天進行。');
  const current = await lineBindingOf(env, event.source.userId);
  if (!current) return lineText('你目前沒有綁定隊員身分。');
  await sql(env.DB, 'DELETE FROM line_bindings WHERE line_user_id=?', event.source.userId).run();
  return lineText('已解除與 ' + lineMemberLabel(current) + ' 的綁定。');
}

// 我的繳費：只讀。沿用網站公開繳費 API 的查詢條件（fee_entries／fee_items），不新增資料表；
// 只顯示項目名稱、應繳金額與已繳／未繳，不顯示實繳金額、繳款方式、後五碼、備註或證明。
// 實際登記仍在網站完成：未繳項目帶入隊員編號與收費項目開啟 /fees。
const lineFeeLimit = 10;

async function lineFees(env, event) {
  if (event.source?.type !== 'user') return lineText('「我的繳費」只能在私人聊天使用，請點我的頭像另開聊天室。');
  const site = publicSiteOrigin + '/fees';
  const me = await lineBindingOf(env, event.source.userId);
  if (!me) return lineText('你尚未綁定隊員身分，無法直接查詢。請在私人聊天傳「綁定 編號 暱稱」（例如：綁定 12 阿水），或直接到繳費網頁：' + site);
  if (!me.active) return lineText('你的隊員資料目前已停用，請洽幹部確認。');
  const open = await feeRegistrationEnabled(env.DB);
  const rows = (await sql(env.DB, 'SELECT f.id,f.name,f.fee_kind,COALESCE(e.amount_override,f.default_amount) AS amount,(e.paid_at IS NOT NULL) AS paid, ' +
    'SUM(CASE WHEN e.paid_at IS NULL THEN 1 ELSE 0 END) OVER () AS unpaid_count ' +
    'FROM fee_entries e JOIN fee_items f ON f.id=e.fee_id WHERE e.member_id=? AND f.active=1 ORDER BY f.created_at DESC,f.id LIMIT ?', me.id, lineFeeLimit + 1).all()).results;
  if (!rows.length) return lineText(lineMemberLabel(me) + ' 目前沒有應繳項目。');
  const shown = rows.slice(0, lineFeeLimit);
  const link = fee => site + '?member=' + me.serial_no + (fee ? '&fee=' + encodeURIComponent(fee) : '');
  const row = item => {
    const unpaid = !item.paid && open;
    return { type: 'box', layout: 'vertical', spacing: 'xs', margin: 'md', ...(unpaid ? { action: { type: 'uri', label: '登記繳費', uri: link(item.id) } } : {}),
      contents: [
        { type: 'box', layout: 'horizontal', contents: [
          { type: 'text', text: item.name, wrap: true, flex: 4, size: 'sm', weight: 'bold' },
          { type: 'text', text: item.paid ? '✓ 已繳' : '未繳', flex: 1, size: 'sm', align: 'end', weight: 'bold', color: item.paid ? '#276d4c' : '#a8342e' }] },
        { type: 'text', size: 'xs', color: '#666666', text: (item.fee_kind === 'voluntary' ? '自願・報名　' : '必繳　') + '應繳 NT$' + item.amount + (unpaid ? '　點此登記 ›' : '') }] };
  };
  // 視窗函式在 LIMIT 前統計所有啟用項目，避免第 11 項之後的未繳項目被漏算。
  const unpaidCount = Number(rows[0].unpaid_count);
  const notes = [];
  if (rows.length > lineFeeLimit) notes.push('另有項目未列出，請至網頁查看。');
  if (!open) notes.push('目前尚未開放繳費登記。');
  const footer = open ? [{ type: 'button', style: 'primary', height: 'sm', action: { type: 'uri', label: '開啟繳費網頁', uri: link() } }] : [];
  return [{ type: 'flex', altText: '我的繳費：' + (unpaidCount ? unpaidCount + ' 項未繳' : '全部已繳'), contents: { type: 'bubble', size: 'mega',
    header: { type: 'box', layout: 'vertical', contents: [
      { type: 'text', text: '我的繳費', weight: 'bold', size: 'lg' },
      { type: 'text', text: lineMemberLabel(me) + '　' + (unpaidCount ? unpaidCount + ' 項未繳' : '全部已繳'), size: 'xs', color: '#666666' }] },
    body: { type: 'box', layout: 'vertical', contents: [...shown.map(row),
      ...notes.map(text => ({ type: 'text', text, size: 'xs', color: '#666666', wrap: true, margin: 'lg' }))] },
    ...(footer.length ? { footer: { type: 'box', layout: 'vertical', contents: footer } } : {}) } }];
}

async function lineBindingStatus(env, event) {
  const current = await lineBindingOf(env, event.source?.userId);
  if (current) await lineRefreshProfile(env, event.source.userId);
  return lineText(current ? '你已綁定 ' + lineMemberLabel(current) + '。' : '你尚未綁定隊員身分，未綁定也能使用一般查詢。要綁定請在私人聊天傳「綁定 編號 暱稱」。');
}

// 隊員自助修改：只限私人聊天、已綁定者、本人的一般資料（暱稱、體重、槳側）。
// 驗證與更新沿用網站公開編輯的 memberData() 及版本檢查，不碰賽務資料與幹部操作。
const lineEditLabels = { weight: '體重', preference: '槳側', nickname: '暱稱' };

async function lineEditMember(env, event, field, raw) {
  if (event.source?.type !== 'user' || !event.source.userId) return lineText('修改資料只能在私人聊天進行。');
  const bound = await lineBindingOf(env, event.source.userId);
  if (!bound) return lineText('請先綁定隊員身分：在私人聊天傳「綁定 編號 暱稱」。');
  if (!raw) return lineText('請在指令後面加上新的內容，例如：改體重 65、改槳側 左、改暱稱 新暱稱。');
  await rateLimit(env.DB, [['line-member:' + event.source.userId, 30]]);
  const prior = await sql(env.DB, 'SELECT id,name,nickname,weight,preference,version,active FROM dispatch_members WHERE id=?', bound.id).first();
  if (!prior?.active) return lineText('找不到你的隊員資料，請洽幹部。');
  const next = { name: prior.name, nickname: prior.nickname, weight: prior.weight ?? '', preference: prior.preference };
  if (field === 'weight') next.weight = /^(?:清除|未知|不填)$/.test(raw) ? '' : raw.replace(/\s*(?:公斤|kg)$/i, '');
  else if (field === 'nickname') next.nickname = raw;
  else {
    const preference = paddlePreference(raw === '未設定' ? '' : raw);
    if (preference === null) return lineText('槳側請輸入：左、右、均可、左>右、左<右，或「未設定」。');
    next.preference = preference;
  }
  const member = memberData(next);
  const results = await env.DB.batch([
    sql(env.DB, 'UPDATE dispatch_members SET nickname=?,weight=?,preference=?,updated_at=?,version=version+1 WHERE id=? AND version=? AND active=1',
      member.nickname, member.weight, member.preference, timestamp(), prior.id, prior.version),
    auditAfterWrite(env.DB, { username: 'line' }, ['dispatch.member'], prior.id),
  ]);
  if (results[0].meta.changes !== 1) return lineText('資料剛被更新，請再傳一次指令。');
  return lineText('已更新' + lineEditLabels[field] + '：' + lineMemberLabel({ serial_no: bound.serial_no, nickname: member.nickname }) + '・' +
    (member.weight == null ? '體重未知' : member.weight + ' kg') + '・' + (publicPreferenceLabels[member.preference] ?? member.preference));
}

const lineMemberLimit = 10;

// 隊員公開查詢：只用網站公開欄位（編號、暱稱、體重、槳側），沿用 publicMembers()。
async function lineMembers(env, keyword) {
  if (!keyword) return [{ type: 'text', text: '請輸入編號或暱稱，例如：隊員 12 或 隊員 阿水\n完整清單：' + publicSiteOrigin + '/members' }];
  const { rows, total } = await publicMembers(env.DB, keyword, 1);
  if (!rows.length) return [{ type: 'text', text: '找不到符合「' + keyword + '」的隊員。' }];
  const lines = rows.slice(0, lineMemberLimit).map(m => '#' + formatSerial(m.serial_no) + ' ' + (m.nickname || '隊員#' + formatSerial(m.serial_no)) +
    '・' + (m.weight == null ? '體重未知' : m.weight + ' kg') + '・' + (publicPreferenceLabels[m.preference] ?? m.preference));
  const more = total > lines.length ? '\n共 ' + total + ' 位，只列前 ' + lines.length + ' 位，請輸入更精確的關鍵字。' : '';
  return [{ type: 'text', text: lines.join('\n') + more + '\n' + publicSiteOrigin + '/members?q=' + encodeURIComponent(keyword) }];
}

// 說明：Flex 輪播三張卡片（一般功能／隊員身分綁定／隊員專屬功能），每項「指令範例＋簡短用途」。
// 只列主要操作；別名、空格規則等細節不放。指令本身以 lineCommand() 為準，改指令時請同步更新這裡。
const lineHelpRainbow = ['#e5484d', '#f5a524', '#f2d43d', '#3da66a', '#3b82f6', '#8b5cf6'];
const lineHelpItem = (command, purpose) => ({ type: 'box', layout: 'vertical', spacing: 'xs', margin: 'lg', contents: [
  { type: 'text', text: command, weight: 'bold', size: 'md', color: '#171743', wrap: true },
  { type: 'text', text: purpose, size: 'xs', color: '#625b71', wrap: true }] });
const lineHelpNote = text => ({ type: 'text', text, size: 'xs', color: '#625b71', wrap: true, margin: 'xl' });
const lineInstagramUrl = 'https://www.instagram.com/rainbowpunch.tw/';
const lineHelpLinks = { type: 'box', layout: 'horizontal', spacing: 'md', contents: [
  { type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: '彩重官網', uri: publicSiteOrigin + '/' } },
  { type: 'button', style: 'secondary', height: 'sm', action: { type: 'uri', label: 'Instagram', uri: lineInstagramUrl } }] };
const lineHelpBubble = (step, title, accent, contents, footer) => ({ type: 'bubble', size: 'mega',
  header: { type: 'box', layout: 'vertical', paddingAll: 'lg', backgroundColor: '#fff9f3', contents: [
    { type: 'box', layout: 'horizontal', height: '4px', contents: lineHelpRainbow.map(color => ({ type: 'box', layout: 'vertical', flex: 1, backgroundColor: color, contents: [{ type: 'filler' }] })) },
    { type: 'text', text: '彩虹重擊 Bot 說明　' + step + '／3', size: 'xs', color: '#625b71', margin: 'lg' },
    { type: 'text', text: title, weight: 'bold', size: 'xl', color: accent, margin: 'sm' }] },
  body: { type: 'box', layout: 'vertical', paddingAll: 'lg', contents },
  ...(footer ? { footer } : {}) });

const lineHelpMessage = () => [{ type: 'flex', altText: '彩虹重擊 Bot 說明：一般功能、隊員身分綁定、隊員專屬功能', contents: { type: 'carousel', contents: [
  lineHelpBubble(1, '一般功能', '#e8590c', [
    lineHelpItem('公告', '最新隊務公告'),
    lineHelpItem('排船', '今天起的排船座位圖'),
    lineHelpItem('排船 12/25', '指定日期的排船'),
    lineHelpItem('排船 阿水', '查某人的船（名字前要空一格）'),
    lineHelpItem('天氣', '練習地點天氣與河道監控'),
    lineHelpItem('隊員 阿水', '查隊員公開資料（也可用編號：隊員 12）'),
    lineHelpNote('在群組裡，只有傳指令我才會回覆，平常聊天不會打擾。')], lineHelpLinks),
  lineHelpBubble(2, '隊員身分綁定', '#2b8a3e', [
    lineHelpItem('① 點我的頭像，開啟私人聊天', '綁定只能在私人聊天進行'),
    lineHelpItem('② 傳「綁定 編號 暱稱」', '範例：綁定 12 阿水'),
    lineHelpNote('只需要綁定一次。編號與暱稱可傳「隊員 暱稱」查到。綁錯了，傳「解除綁定」就能重來。'),
    lineHelpNote('綁定只用來辨識你是誰，不會開放任何額外權限。')]),
  lineHelpBubble(3, '隊員專屬功能', '#1971c2', [
    lineHelpItem('排船 自己', '我的排船'),
    lineHelpItem('我的繳費', '應繳項目與繳費狀態'),
    lineHelpItem('改體重 65', '修改體重（清除：改體重 清除）'),
    lineHelpItem('改槳側 左', '修改槳側（左、右、均可）'),
    lineHelpItem('改暱稱 新暱稱', '修改暱稱'),
    lineHelpItem('我的綁定', '查看綁定狀態'),
    lineHelpItem('解除綁定', '解除綁定'),
    lineHelpNote('需先綁定；修改與繳費請在私人聊天使用。')]),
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
  dispatch: /^(?:\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}日?|\d{1,2}[-/.月]\d{1,2}日?|今天|明天|後天|自己)(?:\s*第\d+頁)?$|^第\d+頁$/,
  bind: /^#?\d+\s*\S/,
  weight: /^\d+(?:\.\d+)?\s*(?:kg|公斤)?$|^(?:清除|未知|不填)$/i,
  side: /^(?:左|右|均可|左>右|左<右|未設定|l|r|both|l>r|r>l)$/i,
  member: /^#?\d+$/,
};

async function lineCommand(raw, event, env) {
  const text = raw.normalize('NFKC').trim();
  const command = text.toLowerCase();
  if (command === '測試' || command === 'ping') return [{ type: 'text', text: '彩虹重擊 Bot 運作中 🌈' }];
  if (['說明', 'help', '幫助', '指令', '?'].includes(command)) return lineHelpMessage();
  if (['公告', '最新公告', '公告查詢'].includes(command)) return lineNotices(env);
  if (['天氣', '練習天氣', '河道', '河道天氣'].includes(command)) return lineWeather(env);
  const privateChat = event.source?.type === 'user';
  for (const [name, field, loose] of [['改體重', 'weight', lineLoose.weight], ['改槳側', 'preference', lineLoose.side],
    ['改暱稱', 'nickname', privateChat ? /^\S/ : null]]) {
    const argument = lineArgument(text, name, loose);
    if (argument !== undefined) return lineEditMember(env, event, field, argument);
  }
  if (command === '解除綁定') return lineUnbind(env, event);
  if (['我的綁定', '綁定狀態'].includes(command)) return lineBindingStatus(env, event);
  if (['我的繳費', '繳費狀態'].includes(command) || (command === '繳費' && privateChat)) return lineFees(env, event);
  const bind = lineArgument(text, '綁定', lineLoose.bind);
  if (bind !== undefined) return lineBind(env, event, bind);
  const dispatch = lineArgument(text, '排船', lineLoose.dispatch);
  if (dispatch !== undefined) return lineDispatch(env, dispatch, event);
  for (const name of ['查隊員', '隊員清單', '隊員']) {
    const member = lineArgument(text, name, lineLoose.member);
    if (member !== undefined) return lineMembers(env, member);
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
