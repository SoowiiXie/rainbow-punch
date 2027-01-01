function central(t) {
  return `<main id="main" class="section wrap admin-page"><p class="kicker">${t('common.staff_console_2')}</p><h1>${t('common.team_management')}</h1>
<div id="flash" role="status" aria-live="polite"></div><div id="app">${siteLoading(t('common.loading_console'))}</div>
<noscript>${t('common.enable_javascript_use_staff_console')}</noscript></main>`;
}

async function page(url, env, request) {
  const db = env.DB;
  const path = url.pathname;
  // /campaign/ 是圖示的舊網址，正式站合成帳號的頭像仍在使用；合成資料清除後可移除這一段。
  const [images, assetName] = path === '/team-logo.png' ? [brandAssets, 'rainbow-punch-logo.png'] :
    /^\/(?:brand|campaign)\//.test(path) ? [brandAssets, path.split('/').slice(2).join('/')] :
    path.startsWith('/app/') ? [appAssets, path.slice('/app/'.length)] : [{}, ''];
  if (Object.hasOwn(images, assetName)) {
    const { type, base64 } = images[assetName];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < bytes.length; index++) bytes[index] = binary.charCodeAt(index);
    return new Response(bytes, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
    });
  }
  if (path === '/manifest.webmanifest') return new Response(JSON.stringify(webManifest), { headers: { ...privateHeaders, 'Content-Type': 'application/manifest+json; charset=utf-8' } });
  if (path.startsWith('/i18n/')) return i18nAsset(path);
  if (path !== '/dark/match.css' && Object.hasOwn(darkStyles, path)) return new Response(darkStyles[path], { headers: { ...privateHeaders, 'Content-Type': 'text/css; charset=utf-8' } });
  // Service Worker 沒有網頁可以取語言，由這裡依語言 Cookie 帶入推播文字。
  if (path === '/sw.js') return new Response('const pushTexts = ' + JSON.stringify(pushTexts(translator(requestLanguage(request)))) + ';\n' + serviceWorkerScript, { headers: { ...privateHeaders, 'Content-Type': 'text/javascript; charset=utf-8' } });
  const assets = { '/site.css': styles, '/synastry.css': synastryStyles, '/synastry.js': synastryScript, '/breakfast.css': breakfastStyles, '/breakfast.js': breakfastScript, '/friendly-shops.js': friendlyShopScript, '/join.js': joinScript, '/connect.js': connectScript, '/feedback.css': feedbackStyles, '/feedback.js': feedbackScript, '/routes.css': routeStyles, '/routes.js': routeScript, '/notices.css': noticeStyles, '/notices.js': noticeScript, '/admin.js': adminScript, '/dispatch.js': dispatchScript, '/dispatch-table.js': tableScript,
    '/river.js': riverScript, '/navigation.js': navigationScript, '/notifications.js': notificationScript, '/fees.js': feeScript, '/training.js': trainingScript, '/activities.js': activityScript, '/calendar.js': calendarScript, '/boats.js': boatScript, '/attendance.js': attendanceScript, '/home.js': homeScript, '/members.js': memberScript };
  if (Object.hasOwn(assets, path)) {
    const css = path.endsWith('.css');
    return new Response(assets[path], { headers: { ...privateHeaders, 'Content-Type': css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } });
  }
  const cameras = path === '/river' && url.searchParams.get('view') === 'full' ? await cameraList(env, true) : null;
  // LINE 導回等跨站導覽不帶登入 Cookie，這時先以訪客呈現，再由前端更新。
  const account = await getSession(db, request);
  const viewer = viewerOf(account);
  const t = pageTranslator(request);
  let content;
  let title;
  let script = '';
  let status = 200;
  // 較舊的 Safari 不把 'self' 視為包含 wss:，須明確列出本站的 WebSocket。
  let connect = "'self' " + url.origin.replace(/^http/, 'ws');
  let csp = "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'none'";
  let imageSources = "'self' data: https://*.line-scdn.net"; // 頁首的本人照片；data: 為選手證照片的縮圖
  if (['/', '/official'].includes(path)) {
    content = officialHome(viewer, t);
    title = '彩虹重擊 Rainbow Punch';
  } else if (path === '/central') {
    content = central(t);
    title = msg('common.team_management');
    script = '<script src="/dispatch-table.js" defer></script><script src="/dispatch.js" defer></script><script src="/admin.js" defer></script>';
  } else if (path === '/river') {
    content = riverPage(cameras, url.origin, viewer, t);
    title = msg('common.river_cams');
    connect += ' https://api.open-meteo.com';
    script = '<script src="/river.js" defer></script>';
    imageSources = "'self' data: https:";
    csp += "; frame-src https://www.youtube.com https://www.youtube-nocookie.com";
  } else if (Object.hasOwn(memberViews, path)) {
    requireValue(request.method === 'GET', 405, msg('common.action_isnt_available_here'));
    content = memberPage(path, t);
    title = memberViews[path][1];
    // 首頁另外載入摘要畫面與船次、月曆、出席率元件；members.js 放最後，執行時其他都已就緒。
    if (path === '/home') connect += ' https://api.open-meteo.com';
    script = (path === '/home' ? ['home', 'boats', 'calendar', 'attendance'] : []).map(name => `<script src="/${name}.js" defer></script>`).join('') + '<script src="/members.js" defer></script>';
  } else if (path === '/fees') {
    imageSources += ' blob:';
    title = msg('common.member_payments');
    content = feePage(t);
    script = '<script src="/fees.js" defer></script>';
  } else if (path === '/activities') {
    title = msg('common.activity');
    content = activitiesPage(t);
    script = '<script src="/activities.js" defer></script>';
  } else if (path === '/attendance') {
    title = msg('common.my_attendance');
    content = attendancePage(t);
    script = '<script src="/attendance.js" defer></script>';
  } else if (path === '/calendar') {
    title = msg('common.calendar');
    content = calendarPage(t);
    script = '<script src="/calendar.js" defer></script>';
  } else if (path === '/training') {
    title = msg('common.practice_availability');
    content = trainingPage(t);
    script = '<script src="/training.js" defer></script>';
  } else if (path === '/dispatch') {
    content = dispatchPage(viewer, t);
    script = '<script src="/boats.js" defer></script>';
    title = msg('common.boat_lineups');
  } else if (path === '/synastry') {
    title = msg('synastry.title');
    content = synastryPage(viewer, t);
    if (viewer !== 'guest') script = '<script src="/synastry.js" defer></script>';
  } else if (path === '/breakfast') {
    title = msg('breakfast.title');
    content = breakfastPage(viewer, t);
    if (viewer !== 'guest') script = '<script src="/breakfast.js" defer></script>';
  } else if (path === '/friendly-shops') {
    title = msg('friendlyshops.title');
    content = await friendlyShopsPage(viewer, t, db, account);
    if (viewer !== 'guest' && can(account, 'administration')) script = '<script src="/friendly-shops.js" defer></script>';
  } else if (path === '/notices') {
    title = msg('notices.all_notices');
    content = noticesPage(t);
    script = '<script src="/notices.js" defer></script>';
  } else if (path === '/connect') {
    title = msg('connect.title');
    content = connectPage(t);
    script = '<script src="/connect.js" defer></script>';
  } else if (path === '/feedback') {
    title = msg('feedback.title');
    content = feedbackPage(viewer, t);
    if (viewer !== 'guest') script = '<script src="/feedback.js" defer></script>';
  } else if (path === '/routes') {
    title = msg('routes.title');
    content = routesPage(viewer, t);
    imageSources += ' https://wmts.nlsc.gov.tw'; // 國土測繪中心圖磚，只有這一頁
    if (viewer !== 'guest') script = '<script src="/routes.js" defer></script>';
  } else if (['/match', '/match.js', '/match.css', '/dark/match.css'].includes(path) && await matchViewer(env, account)) {
    if (path !== '/match') return matchAsset(path, requestLanguage(request));
    title = msg('match.title');
    content = matchPage(t);
    script = '<script src="/match.js" defer></script>';
  } else {
    status = 404;
    title = msg('common.page_not_found');
    content = '<main id="main" class="section wrap placeholder-page"><h1>' + t('common.page_not_found') + '</h1><a class="button dark" href="/official">' + t('common.go_home_page') + '</a></main>';
  }
  return new Response(shell(title, content, path, script, viewer, t, requestTheme(request), viewer === 'guest' ? '' : account.token_hash?.slice(0, 16) ?? ''), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': csp + '; img-src ' + imageSources + '; connect-src ' + connect,
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  } });
}

