function central(theme) {
  return `<main id="main" class="section wrap admin-page"><p class="kicker">幹部管理後台</p><h1>${theme === 'campaign' ? '中央黨部' : '隊務管理'}</h1>
<div id="flash" role="status" aria-live="polite"></div><div id="app">${siteLoading('正在載入管理介面…')}</div>
<noscript>請啟用 JavaScript 使用管理後台。</noscript></main>`;
}

async function page(url, env, request) {
  const db = env.DB;
  const path = url.pathname;
  const [images, assetName] = path === '/team-logo.png' ? [campaignAssets, 'rainbow-punch-logo.png'] :
    path.startsWith('/campaign/') ? [campaignAssets, path.slice('/campaign/'.length)] :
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
  const assets = { '/site.css': styles, '/admin.js': adminScript, '/dispatch.js': dispatchScript, '/dispatch-table.js': tableScript,
    '/river.js': riverScript, '/navigation.js': navigationScript, '/notifications.js': notificationScript, '/sw.js': serviceWorkerScript, '/fees.js': feeScript, '/training.js': trainingScript, '/activities.js': activityScript, '/calendar.js': calendarScript, '/boats.js': boatScript, '/attendance.js': attendanceScript, '/home.js': homeScript, '/members.js': memberScript };
  if (Object.hasOwn(assets, path)) {
    const css = path === '/site.css';
    return new Response(assets[path], { headers: { ...privateHeaders, 'Content-Type': css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } });
  }
  const [settings, cameras] = path === '/river' && url.searchParams.get('view') === 'full'
    ? await Promise.all([readThemes(db), cameraList(env, true)])
    : [await readThemes(db), null];
  if (path === '/campaign' && !settings.campaign_enabled) {
    return new Response(null, { status:302, headers:{ ...privateHeaders, Location:'/official' } });
  }
  const theme = settings.campaign_enabled && (path === '/campaign' ||
    (path === '/' ? settings.default_home_theme === 'campaign' : path !== '/official' && url.searchParams.get('theme') === 'campaign'))
    ? 'campaign' : 'official';
  const campaign = theme === 'campaign';
  // LINE 導回等跨站導覽不帶登入 Cookie，這時先以訪客呈現，再由前端更新。
  const account = await getSession(db, request);
  const viewer = viewerOf(account);
  let content;
  let title;
  let script;
  let status = 200;
  // 較舊的 Safari 不把 'self' 視為包含 wss:，須明確列出本站的 WebSocket。
  let connect = "'self' " + url.origin.replace(/^http/, 'ws');
  let csp = "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'";
  if (['/', '/official', '/campaign'].includes(path)) {
    const notices = await visibleNotices(db, theme, account);
    content = campaign ? campaignHome(notices, viewer) : officialHome(notices, viewer);
    title = campaign ? '槳晚安競選總部｜彩虹重擊 Rainbow Punch' : '彩虹重擊 Rainbow Punch';
  } else if (path === '/central') {
    content = central(theme);
    title = campaign ? '中央黨部' : '隊務管理';
    csp += "; img-src 'self' https://*.line-scdn.net";
    script = '<script src="/dispatch-table.js" defer></script><script src="/dispatch.js" defer></script><script src="/admin.js" defer></script>';
  } else if (path === '/river') {
    content = riverPage(cameras, url.origin, theme);
    title = campaign ? '智慧河道監控中心' : '河道監控';
    connect += ' https://api.open-meteo.com';
    script = '<script src="/river.js" defer></script>';
    csp += "; img-src 'self' https:; frame-src https://www.youtube.com https://www.youtube-nocookie.com";
  } else if (Object.hasOwn(memberViews, path)) {
    requireValue(request.method === 'GET', 405, '此操作不適用。');
    content = memberPage(path);
    title = memberViews[path][1];
    // 首頁另外載入摘要畫面與船次、月曆、出席率元件；members.js 放最後，執行時其他都已就緒。
    if (path === '/home') connect += ' https://api.open-meteo.com';
    script = (path === '/home' ? ['home', 'boats', 'calendar', 'attendance'] : []).map(name => `<script src="/${name}.js" defer></script>`).join('') + '<script src="/members.js" defer></script>';
    csp += "; img-src 'self' https://*.line-scdn.net";
  } else if (path === '/fees') {
    csp += "; img-src 'self' blob:";
    title = '隊員繳費';
    content = feePage();
    script = '<script src="/fees.js" defer></script>';
  } else if (path === '/activities') {
    title = '活動';
    content = activitiesPage();
    script = '<script src="/activities.js" defer></script>';
  } else if (path === '/attendance') {
    title = '我的出席';
    content = attendancePage();
    script = '<script src="/attendance.js" defer></script>';
  } else if (path === '/calendar') {
    title = '行事曆';
    content = calendarPage();
    script = '<script src="/calendar.js" defer></script>';
  } else if (path === '/training') {
    title = '練習意願';
    content = trainingPage();
    script = '<script src="/training.js" defer></script>';
  } else if (path === '/dispatch') {
    content = dispatchPage(theme, viewer);
    script = '<script src="/boats.js" defer></script>';
    title = campaign ? '智慧交通局｜龍舟排船系統' : '排船系統';
  } else {
    status = 404;
    title = '找不到頁面';
    content = '<main id="main" class="section wrap placeholder-page"><h1>找不到頁面</h1><a class="button dark" href="/official">回首頁</a></main>';
  }
  return new Response(shell(title.includes('彩虹重擊') ? title : title + '｜彩虹重擊 Rainbow Punch', content, path, theme, script, viewer), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': csp + '; connect-src ' + connect,
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  } });
}

