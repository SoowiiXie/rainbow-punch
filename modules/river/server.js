const cameraModes = ['embed', 'image', 'link', 'pending'];
const cameraFields = 'location,name,source_name,source_code,provider,image_url,watch_url,backup_url,description,mode,sort_order,active';
const riverSeedKey = 'river.seed.v1';

function httpsCameraUrl(value, label) {
  const text = shortText(value, label, 1000);
  if (!text) return '';
  let url;
  try { url = new URL(text); } catch { throw new RequestError(400, msg('river.invalid_format_label', { label })); }
  requireValue(url.protocol === 'https:' && !url.username && !url.password, 400, msg('river.label_must_https_address_without_login', { label }));
  return url.href;
}

function cameraValues(body) {
  const location = requiredText(body.location, 100, msg('common.practice_location'));
  const name = requiredText(body.name, 100, msg('river.camera_name'));
  const mode = body.mode;
  requireValue(cameraModes.includes(mode), 400, msg('river.choose_how_display'));
  const sort = Number(body.sort_order);
  requireValue(Number.isInteger(sort) && sort >= 0 && sort <= 9999, 400, msg('common.order_must_whole_number_from_0'));
  requireValue(typeof body.active === 'boolean', 400, msg('common.specify_whether_active_2'));
  let image = httpsCameraUrl(body.image_url, msg('river.image_url'));
  const watch = httpsCameraUrl(body.watch_url, msg('river.external_viewing_url'));
  const backup = httpsCameraUrl(body.backup_url, msg('river.backup_viewing_url'));
  if (mode === 'embed') {
    const embed = image ? new URL(image) : null;
    requireValue(embed && ['www.youtube.com', 'www.youtube-nocookie.com'].includes(embed.host) &&
      /^\/embed\/[A-Za-z0-9_-]{11}$/.test(embed.pathname), 400, msg('river.for_live_video_use_youtube_embed'));
    // Keep optional query parameters from forcing playback or changing the player behavior.
    embed.search = '';
    embed.hash = '';
    image = embed.href;
  }
  requireValue(mode !== 'image' || image, 400, msg('river.enter_still_image_url'));
  requireValue(mode === 'pending' || watch || backup, 400, msg('river.enter_at_least_one_external_viewing'));
  return Object.values(cameraObject(body, { location, name, mode, sort, image, watch, backup }));
}

function cameraObject(body, values) {
  return { location: values.location, name: values.name, source_name: shortText(body.source_name, msg('common.source_name')),
    source_code: shortText(body.source_code, msg('river.camera_id')), provider: shortText(body.provider, msg('river.image_agency')),
    image_url: values.image, watch_url: values.watch, backup_url: values.backup, description: shortText(body.description, msg('common.description'), 600),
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
  requireValue(Array.isArray(seed) && seed.length > 0 && seed.length <= 12, 500, msg('river.invalid_initial_river_camera_settings'));
  if (installed) {
    const candidate = seed.find(row => row.id === fallbackId && row.mode === 'link');
    requireValue(candidate && (candidate.watch_url || candidate.backup_url), 500, msg('river.invalid_initial_backup_camera_settings'));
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
    requireValue(typeof row.id === 'string' && /^[a-z0-9-]{2,60}$/.test(row.id), 500, msg('river.invalid_initial_camera_id'));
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
  requireValue(request.method === 'POST', 405, msg('common.action_isnt_available_here'));
  return writeRiver(env, await bodyOf(request), account);
}

async function writeRiver(env, body, account) {
  const db = env.DB;
  const fields = cameraValues(body);
  const id = body.id || crypto.randomUUID();
  requireValue(typeof id === 'string' && id.length <= 60, 400, msg('river.invalid_camera_id'));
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

// 三個下水碼頭的位置（阿水 2026/12/28 提供），不是攝影機的位置。
const riverWeatherLocations = {
  pb113: [25.0809, 121.5173],
  pb048: [25.0874, 121.5130],
  dajia: [25.0757, 121.5444],
};

// 練習地點屬於哪個監控地點：以啟用中攝影機的地點或名稱比對（例如「百齡碼頭」對應「百齡」）。沒有或同時符合多個地點時回傳 null，不猜測。
function riverCameraAt(cameras, venue) {
  const key = normalizeName(venue ?? '');
  const found = key ? cameras.filter(camera => [camera.location, camera.name].some(name => key.includes(normalizeName(name)))) : [];
  return new Set(found.map(camera => camera.location)).size === 1 ? found[0] : null;
}
// place：河道頁要打開的地點分頁，涵蓋所有啟用中的地點；forecast：氣象座標，只有 riverWeatherLocations 列出的地點才有。
async function riverPlaces(env, venue) {
  if (!normalizeName(venue ?? '')) return { place: null, forecast: null };
  const cameras = await cameraList(env, true);
  const near = riverCameraAt(cameras.filter(camera => Object.hasOwn(riverWeatherLocations, camera.id)), venue);
  const [latitude, longitude] = near ? riverWeatherLocations[near.id] : [];
  return { place: riverCameraAt(cameras, venue)?.location ?? null, forecast: near && { name: near.location, latitude, longitude } };
}
const riverForecastPlace = async (env, venue) => (await riverPlaces(env, venue)).forecast;

function riverWeather(cameraId, name, t) {
  if (!Object.hasOwn(riverWeatherLocations, cameraId)) return '';
  const [latitude, longitude] = riverWeatherLocations[cameraId];
  return `<section class="river-weather" aria-label="${t('river.weather_at_name', { name: escapeHtml(name) })}" data-weather-lat="${latitude}" data-weather-lon="${longitude}">
  <div class="river-weather-now"><span data-weather-icon aria-hidden="true"></span>
  <strong data-weather-temp>—</strong><span data-weather-description>—</span></div>
  <dl class="river-weather-details">
    <div><dt>${t('river.feels_like')}</dt><dd data-weather-feels>—</dd></div>
    <div><dt data-weather-rain-label>${t('river.chance_rain')}</dt><dd data-weather-rain>—</dd></div>
    <div><dt>${t('river.wind')}</dt><dd data-weather-wind>—</dd></div>
    <div><dt>${t('river.gusts')}</dt><dd data-weather-gust>—</dd></div>
  </dl>
  <p class="river-weather-status" data-weather-status role="status">${t('river.loading_weather')}</p></section>`;
}

const riverCardId = camera => 'camera-' + encodeURIComponent(camera.id);
// 依地點分頁，名稱與順序都來自攝影機資料。分頁由 public.js 啟用；沒有 JavaScript 時分頁列不出現，所有地點全部列出。
function riverCameraContent(cameras, origin, t) {
  const groups = new Map();
  const weatherCredit = cameras.some(camera => Object.hasOwn(riverWeatherLocations, camera.id))
    ? '<aside class="river-weather-credit"><p>' + t('river.weather_data_linkopen_meteo_cc_by', { link: '<a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">' }) + '</p><p>' + t('river.weather_data_model_estimates_for_area') + '</p></aside>'
    : '';
  for (const camera of cameras) {
    if (!groups.has(camera.location)) groups.set(camera.location, []);
    groups.get(camera.location).push(camera);
  }
  const places = [...groups];
  const tabs = places.length < 2 ? '' : `<div class="river-tabs" role="tablist" aria-label="${t('common.location')}" hidden>${places.map(([location], index) =>
    `<a role="tab" id="river-tab-${index}" href="/river?place=${encodeURIComponent(location)}" aria-controls="river-place-${index}">${escapeHtml(location)}</a>`).join('')}</div>`;
  return (tabs + places.map(([location, sources], index) => `<section class="river-location" id="river-place-${index}" data-place="${escapeHtml(location)}">
  <h2>${escapeHtml(location)}</h2>${sources.map(camera => riverCard(camera, origin, t, sources.length === 1)).join('')}</section>`).join('') ||
  '<p class="empty">' + t('river.there_no_active_cameras') + '</p>') + weatherCredit;
}

function riverPage(cameras, origin, viewer, t) {
  return `<main id="main" class="section wrap member-page river-page"><p class="page-back"${viewerAttribute(viewer, 'member')}><a href="/home">${t('common.back_member_home')}</a></p>
  ${pageHead('river', t('common.river_cams'))}<p>${t('river.river_images_for_reference_only_dont')}</p>
  <div class="river-list"${cameras ? '' : ' data-river-loading aria-busy="true"'}>
  ${cameras ? riverCameraContent(cameras, origin, t) :
    siteLoading(t('river.loading_river_cameras')) + '<p class="river-list-fallback"><a href="/river?view=full">' + t('river.open_camera_list_directly') + '</a></p>'}
  </div></main>`;
}

// alone：這個地點只有一支；同名時標題重複，才把卡片名稱收起來。
function riverCard(camera, origin, t, alone) {
  const { name, source_name, source_code, provider, description, mode, image_url, watch_url, backup_url } = camera;
  const unavailable = '<div class="river-media"><div class="river-media-placeholder">' + t('river.no_image_available') + '</div></div>';
  let media = unavailable + '<p class="river-status">' + t('river.source_isnt_available_right_now') + '</p>';
  if (mode === 'image') media = `<div class="river-media" data-river-image="${escapeHtml(image_url)}">
  <canvas hidden role="img" aria-label="${t('river.live_image_name', { name: escapeHtml(name) })}"></canvas><div class="river-media-placeholder">${t('river.no_live_image_right_now')}</div>
  <p class="river-status" aria-live="polite">${t('river.loading_image_can_also_use_external')}</p></div>`;
  if (mode === 'embed') {
    const player = new URL(image_url);
    player.searchParams.set('enablejsapi', '1');
    player.searchParams.set('origin', origin);
    media = `<div class="river-media"><iframe title="${t('river.name_live', { name: escapeHtml(name) })}" src="${escapeHtml(player.href)}" referrerpolicy="strict-origin-when-cross-origin"
  data-river-video loading="lazy" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe><div class="river-media-placeholder">${t('river.no_live_video_right_now')}</div></div>
  <p class="river-status" data-river-video-status aria-live="polite">${t('river.if_player_doesnt_show_use_external')}</p>`;
  }
  if (mode === 'link') media = '<p class="river-status">' + t('river.only_viewable_externally') + '</p>'; // 不會有畫面，不留空白框
  return `<article class="admin-card river-card" id="${riverCardId(camera)}" tabindex="-1"><h3${alone && name === camera.location ? ' class="sr-only"' : ''}>${escapeHtml(name)}</h3>
  <p class="notice-meta">${[source_name, source_code, provider].filter(Boolean).map(item => '<span>' + escapeHtml(item) + '</span>').join('')}</p>
  ${description ? '<p>' + escapeHtml(description) + '</p>' : ''}
  ${riverWeather(camera.id, name, t)}
  ${media}<div class="admin-actions">
  ${watch_url ? '<a class="button dark" href="' + escapeHtml(watch_url) + '" target="_blank" rel="noopener noreferrer">' + t('river.view_externally') + '</a>' : backup_url ? '' : '<button type="button" disabled>' + t('river.view_externally_not_set') + '</button>'}
  ${backup_url ? '<a class="button subtle" href="' + escapeHtml(backup_url) + '" target="_blank" rel="noopener noreferrer">' + t('river.backup_view') + '</a>' : ''}</div></article>`;
}
