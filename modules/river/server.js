const cameraModes = ['embed', 'image', 'link', 'pending'];
const cameraFields = 'location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active';
const riverSeedKey = 'river.seed.v1';

function httpsCameraUrl(value, label) {
  const text = shortText(value, label, 1000);
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { throw new RequestError(400, label + '格式無效。'); }
  requireValue(url.protocol === 'https:' && !url.username && !url.password, 400, label + '須為不含登入資訊的 HTTPS 網址。');
  return url.href;
}

function cameraValues(body) {
  const location = requiredText(body.location, 100, '練習地點');
  const name = requiredText(body.name, 100, '攝影機名稱');
  const mode = body.mode;
  requireValue(cameraModes.includes(mode), 400, '請選擇呈現方式。');
  const sort = Number(body.sort_order);
  requireValue(Number.isInteger(sort) && sort >= 0 && sort <= 9999, 400, '排序須為 0–9999 的整數。');
  requireValue(typeof body.active === 'boolean', 400, '請指定啟用狀態。');
  let image = httpsCameraUrl(body.image_url, '影像網址');
  const watch = httpsCameraUrl(body.watch_url, '外部觀看網址');
  const backup = httpsCameraUrl(body.backup_url, '備援觀看網址');
  if (mode === 'embed') {
    const embed = image ? new URL(image) : null;
    requireValue(embed && ['www.youtube.com', 'www.youtube-nocookie.com'].includes(embed.host) &&
      /^\/embed\/[A-Za-z0-9_-]{11}$/.test(embed.pathname), 400, '直播請使用 YouTube 的 /embed/ 影片網址。');
    // Keep optional query parameters from forcing playback or changing the player behavior.
    embed.search = '';
    embed.hash = '';
    image = embed.href;
  }
  requireValue(mode !== 'image' || image, 400, '請填寫靜態影像網址。');
  requireValue(mode === 'pending' || watch || backup, 400, '請至少填寫一個外部觀看網址。');
  return Object.values(cameraObject(body, { location, name, mode, sort, image, watch, backup }));
}

function cameraObject(body, values) {
  return { location: values.location, name: values.name, source_name: shortText(body.source_name, '來源名稱'),
    source_code: shortText(body.source_code, '攝影機識別碼'), provider: shortText(body.provider, '影像機關'),
    image_url: values.image, watch_url: values.watch, backup_url: values.backup, description: shortText(body.description, '說明', 600),
    mode: values.mode, sort_order: values.sort, active: Number(body.active) };
}

async function seedRiver(db, configured) {
  if (!configured) return;
  const installed = await setting(db, riverSeedKey);
  if (installed === '2') return;
  const config = JSON.parse(configured);
  const seed = Array.isArray(config) ? config : config.rows;
  const fallbackId = config.fallbackId;
  if (installed && !fallbackId) return;
  requireValue(Array.isArray(seed) && seed.length > 0 && seed.length <= 12, 500, '河道來源初始設定格式有誤。');
  if (installed) {
    const candidate = seed.find(row => row.id === fallbackId && row.mode === 'link');
    requireValue(candidate && (candidate.watch_url || candidate.backup_url), 500, '河道備援來源初始設定有誤。');
    await db.batch([
      sql(db, `UPDATE river_cameras SET mode='link', version=version+1
        WHERE id=? AND version=1 AND mode IN ('image','embed') AND (watch_url<>'' OR backup_url<>'')
        AND EXISTS (SELECT 1 FROM site_settings WHERE key=? AND value='1')`, fallbackId, riverSeedKey),
      sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT 'system',?,'river.updated',? WHERE changes()=1", timestamp(), fallbackId),
      sql(db, "UPDATE site_settings SET value='2' WHERE key=? AND value='1'", riverSeedKey),
    ]);
    return;
  }
  const writes = seed.map(row => {
    requireValue(typeof row.id === 'string' && /^[a-z0-9-]{2,60}$/.test(row.id), 500, '河道來源初始識別格式有誤。');
    return sql(db, 'INSERT OR IGNORE INTO river_cameras (id,' + cameraFields + ') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM site_settings WHERE key=?)',
      row.id, ...cameraValues(row), riverSeedKey);
  });
  await db.batch([...writes,
    sql(db, 'INSERT OR IGNORE INTO site_settings(key,value) VALUES (?,?)', riverSeedKey, fallbackId ? '2' : '1'),
    sql(db, "INSERT INTO audit_log(actor,occurred_at,action,target) SELECT 'system',?,'river.seeded',? WHERE changes()=1", timestamp(), riverSeedKey),
  ]);
}

async function cameraList(env, publicOnly) {
  const db = env.DB;
  await seedRiver(db, env.RIVER_INITIAL_CAMERAS);
  const query = publicOnly
    ? `SELECT id,location,name,source_name,source_code,provider,
       CASE WHEN mode IN ('image','embed') THEN image_url ELSE '' END AS image_url,
       watch_url,backup_url,description,mode FROM river_cameras WHERE active=1`
    : 'SELECT id,' + cameraFields + ',version FROM river_cameras';
  return (await sql(db, query + ' ORDER BY sort_order, location, name, id').all()).results;
}

async function manageRiver(request, env, account) {
  requirePermission(account, 'administration');
  if (request.method === 'GET') return json({ cameras: await cameraList(env, false) });
  requireValue(request.method === 'POST', 405, '此操作不適用。');
  return writeRiver(env, await bodyOf(request), account);
}

async function writeRiver(env, body, account) {
  const db = env.DB;
  const fields = cameraValues(body);
  const id = body.id || crypto.randomUUID();
  requireValue(typeof id === 'string' && id.length <= 60, 400, '攝影機識別格式無效。');
  const actor = actorBindings(account);
  await seedRiver(db, env.RIVER_INITIAL_CAMERAS);
  const statement = body.id
    ? sql(db, 'UPDATE river_cameras SET ' + cameraFields.split(',').map(key => key + '=?').join(',') +
      ', version=version+1 WHERE id=? AND version=? AND ' + actorGuard, ...fields, id, body.version ?? 0, ...actor)
    : sql(db, 'INSERT INTO river_cameras (id,' + cameraFields + ') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ' + actorGuard,
      id, ...fields, ...actor);
  await commitChange(db, statement, account, [body.id ? 'river.updated' : 'river.created'], id);
  return json({ id }, body.id ? 200 : 201);
}

const riverWeatherLocations = {
  pb113: [25.0810, 121.5180],
  pb048: [25.0915, 121.5110],
  dajia: [25.0743, 121.5303],
};

// 練習地點對應的氣象座標：以啟用中監控地點的名稱比對（例如「百齡碼頭」對應「百齡」）。沒有或同時符合多個地點時回傳 null，不猜測。
async function riverForecastPlace(env, venue) {
  const key = normalizeName(venue ?? '');
  if (!key) return null;
  const found = (await cameraList(env, true)).filter(camera => Object.hasOwn(riverWeatherLocations, camera.id) && [camera.location, camera.name].some(name => key.includes(normalizeName(name))));
  if (new Set(found.map(camera => camera.location)).size !== 1) return null;
  const [latitude, longitude] = riverWeatherLocations[found[0].id];
  return { name: found[0].location, latitude, longitude };
}

function riverWeather(cameraId, name) {
  if (!Object.hasOwn(riverWeatherLocations, cameraId)) return '';
  const [latitude, longitude] = riverWeatherLocations[cameraId];
  return `<section class="river-weather" aria-label="${escapeHtml(name)}氣象資訊" data-weather-lat="${latitude}" data-weather-lon="${longitude}">
  <div class="river-weather-now"><span data-weather-icon aria-hidden="true"></span>
  <strong data-weather-temp>—</strong><span data-weather-description>—</span></div>
  <dl class="river-weather-details">
    <div><dt>體感</dt><dd data-weather-feels>—</dd></div>
    <div><dt data-weather-rain-label>降雨機率</dt><dd data-weather-rain>—</dd></div>
    <div><dt>風速</dt><dd data-weather-wind>—</dd></div>
    <div><dt>陣風</dt><dd data-weather-gust>—</dd></div>
  </dl>
  <p class="river-weather-status" data-weather-status role="status">正在載入氣象資訊…</p></section>`;
}

function riverCameraContent(cameras, origin) {
  const groups = new Map();
  const weatherCredit = cameras.some(camera => Object.hasOwn(riverWeatherLocations, camera.id))
    ? '<aside class="river-weather-credit"><p>氣象資料來源：<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Open-Meteo（CC BY 4.0）</a></p><p>氣象資料為附近地區的模型估計，實際下水與訓練安排仍以現場狀況及隊伍判斷為準。</p></aside>'
    : '';
  for (const camera of cameras) {
    if (!groups.has(camera.location)) groups.set(camera.location, []);
    groups.get(camera.location).push(camera);
  }
  return ([...groups].map(([location, sources]) => `<section class="river-location">
  <h2>${escapeHtml(location)}</h2>${sources.map(camera => riverCard(camera, origin)).join('')}</section>`).join('') ||
  '<p class="empty">目前沒有啟用的攝影機來源。</p>') + weatherCredit;
}

function riverPage(cameras, origin, theme) {
  const full = themedUrl('/river', theme, 'view=full');
  return `<main id="main"><div class="dispatch-hero"><div class="wrap"><p class="kicker">彩虹重擊龍舟隊</p>
  <h1>${theme === 'campaign' ? '智慧河道監控中心' : '河道監控'}</h1><p>河道影像僅供環境參考，不代表練習安全判定。</p></div></div>
  <div class="wrap dispatch-content river-list"${cameras ? '' : ' data-river-loading aria-busy="true"'}>
  ${cameras ? riverCameraContent(cameras, origin) :
    siteLoading('正在載入河道資訊…') + `<p class="river-list-fallback"><a href="${escapeHtml(full)}">直接開啟攝影機清單</a></p>`}
  </div></main>`;
}

function riverCard(camera, origin) {
  const { name, source_name, source_code, provider, description, mode, image_url, watch_url, backup_url } = camera;
  const unavailable = '<div class="river-media"><div class="river-media-placeholder">影像尚未提供</div></div>';
  let media = unavailable + '<p class="river-status">來源暫時無法取得。</p>';
  if (mode === 'image') media = `<div class="river-media" data-river-image="${escapeHtml(image_url)}">
  <canvas hidden role="img" aria-label="${escapeHtml(name)}即時影像"></canvas><div class="river-media-placeholder">即時影像暫無畫面</div>
  <p class="river-status" aria-live="polite">正在載入影像。也可使用外部觀看入口。</p></div>`;
  if (mode === 'embed') {
    const player = new URL(image_url);
    player.searchParams.set('enablejsapi', '1');
    player.searchParams.set('origin', origin);
    media = `<div class="river-media"><iframe title="${escapeHtml(name)}直播" src="${escapeHtml(player.href)}" referrerpolicy="strict-origin-when-cross-origin"
  data-river-video loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe><div class="river-media-placeholder">直播暫無畫面</div></div>
  <p class="river-status" data-river-video-status aria-live="polite">若播放器無法顯示，請使用外部觀看入口。</p>`;
  }
  if (mode === 'link') media = unavailable + '<p class="river-status">站內影像暫時無法取得，請使用外部觀看入口。</p>';
  return `<article class="admin-card river-card"><h3>${escapeHtml(name)}</h3>
  <p class="notice-meta">${[source_name, source_code, provider].filter(Boolean).map(item => '<span>' + escapeHtml(item) + '</span>').join('')}</p>
  ${description ? '<p>' + escapeHtml(description) + '</p>' : ''}
  ${riverWeather(camera.id, name)}
  ${media}<div class="admin-actions">
  ${watch_url ? '<a class="button dark" href="' + escapeHtml(watch_url) + '" target="_blank" rel="noopener noreferrer">外部觀看</a>' : backup_url ? '' : '<button type="button" disabled>外部觀看（尚未設定）</button>'}
  ${backup_url ? '<a class="button subtle" href="' + escapeHtml(backup_url) + '" target="_blank" rel="noopener noreferrer">備援觀看</a>' : ''}
  </div></article>`;
}
