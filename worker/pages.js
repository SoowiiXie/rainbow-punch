const instagram = 'https://www.instagram.com/rainbowpunch.tw/';
const stickers = 'https://store.line.me/stickershop/product/30598133/zh-Hant';
const routes = [
  ['/river', '智慧河道監控中心', '河道攝影機', '在出發前查看河道情況。'],
  ['/dispatch', '智慧交通局', '龍舟排船系統', '查看近期練習、船次與歷史排船。'],
  ['/central', '中央黨部', '幹部管理後台', '幹部登入後可管理公告與報名連結。'],
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

async function publicNotices(db) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Taipei', dateStyle: 'short' }).format(new Date());
  const rows = await sql(db, 'SELECT id,title,body,category,publish_date,link_url,link_label,pinned FROM notices WHERE visible=1 AND publish_date<=? ORDER BY pinned DESC,publish_date DESC,created_at DESC', date).all();
  return rows.results;
}

function shell(title, body, path, script = '') {
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="彩虹重擊 Rainbow Punch 龍舟隊。查看最新公告、活動與隊務入口。">
<meta name="theme-color" content="#171743"><title>${title}</title><link rel="stylesheet" href="/site.css">
${script}</head><body${path === '/central' ? ' class="central-page"' : ''}><a class="skip" href="#main">跳至主要內容</a>
<header class="top"><div class="wrap top-inner">
<a class="brand" href="/" aria-label="彩虹重擊首頁"><span class="brand-mark" aria-hidden="true"></span><span>彩虹重擊 <small>RAINBOW PUNCH</small></span></a>
<nav aria-label="網站導覽"><a href="/"${path === '/' ? ' aria-current="page"' : ''}>競選總部</a>
${routes.map(([url, name, label]) => `<a href="${url}"${path === url ? ' aria-current="page"' : ''}>${url === '/central' ? name : label}</a>`).join('')}
<a href="${instagram}" target="_blank" rel="noopener noreferrer">Instagram</a></nav></div></header>
${body}<footer><div class="wrap footer-inner"><div class="brand"><span class="brand-mark" aria-hidden="true"></span><span>彩虹重擊 <small>RAINBOW PUNCH</small></span></div>
<p>彩虹重擊龍舟隊 · 槳晚安為虛構隊長候選人。</p>
<a href="${instagram}" target="_blank" rel="noopener noreferrer">官方 Instagram</a></div></footer></body></html>`;
}

function home(notices) {
  const achievements = [
    ['輝達', '成立槳頻工作小組，研究全船如何同時下槳。預計先從數到三開始。'],
    ['牛奶', '推動練完就喝政策。每一位隊員都有選擇全脂或低脂的權利。'],
    ['大巨蛋', '將雨天備案列入議程。場地還在評估，熱身已經開始。'],
  ];
  const team = [['起步槳', '競選發言人'], ['中長槳', '競選總幹事'], ['力量槳', '競選組織部主任']];
  return `<main id="main">
<section class="hero"><div class="wrap hero-grid"><div class="hero-copy">
<p class="candidate-label"><span>5</span> 號練習生</p><p class="hero-intro">我的隊長，</p>
<h1>槳晚安<span>。</span></h1><p class="slogan">彩虹安可</p>
<div class="actions"><a class="button primary" href="#notices">看最新公告</a><a class="button outline" href="#team-links">隊務入口</a></div></div>
<div class="poster" role="img" aria-label="候選人主視覺預留區"><div class="poster-inset"><strong aria-hidden="true">05</strong><span>候選人主視覺籌備中</span></div></div>
</div><div class="rainbow" aria-hidden="true"></div></section>
<section class="wrap section about"><div><p class="kicker">候選人介紹</p><h2>全隊上船，<br>一起喊安可。</h2></div>
<p>槳晚安是一支銀白色頭髮的擬人化龍舟槳，也是彩虹重擊的 5 號練習生。舞台在河道上，出道條件是大家划在同一拍。</p></section>
<section class="achievements section"><div class="wrap"><p class="kicker">槳晚安競選總部</p><h2>三大政績</h2><p>以下為虛構競選梗。</p>
<div class="three-grid">${achievements.map(([name, copy]) => `<article class="achievement"><h3>${name}</h3><p>${copy}</p></article>`).join('')}</div></div></section>
<section class="wrap section"><div class="section-head"><h2>競選團隊</h2><a href="${stickers}" target="_blank" rel="noopener noreferrer">LINE 貼圖「龍舟三槳」</a></div>
<div class="three-grid">${team.map(([name, job], index) => `<article class="crew"><div class="crew-art crew-${index}" aria-label="${name}插圖預留區"><span>角色插圖籌備中</span></div><div class="crew-copy"><h3>${name}</h3><p>${job}</p></div></article>`).join('')}</div></section>
<section id="notices" class="notices section"><div class="wrap"><h2>最新公告</h2>
${notices.length ? `<div class="notice-list">${notices.map(n => `<article><div class="notice-meta"><span>${escapeHtml(n.category)}</span><time datetime="${escapeHtml(n.publish_date)}">${escapeHtml(n.publish_date)}</time>${n.pinned ? '<span>置頂</span>' : ''}</div><h3>${escapeHtml(n.title)}</h3><p class="notice-body">${escapeHtml(n.body)}</p>${n.link_url ? `<a class="button dark" href="${escapeHtml(n.link_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.link_label)}</a>` : ''}</article>`).join('')}</div>` : '<p class="empty">目前沒有已發布的公告。</p>'}</div></section>
<section id="team-links" class="wrap section"><h2>隊務入口</h2><div class="three-grid">
${routes.map(([url, label, title, copy]) => `<a class="portal-card" href="${url}"><span class="kicker">${label}</span><h3>${title}</h3><p>${copy}</p></a>`).join('')}</div></section>
<section class="recruit section"><div class="wrap recruit-inner"><div><p class="kicker">彩虹重擊龍舟隊</p><h2>練習生招募<br>暨入黨申請</h2><p>報名表單籌備中。正式招募資訊將刊登於最新公告。</p></div><a class="button dark" href="${instagram}" target="_blank" rel="noopener noreferrer">追蹤官方 Instagram</a></div></section>
</main>`;
}

function landing(path) {
  const [, name, label, copy] = routes.find(route => route[0] === path);
  return `<main id="main" class="section wrap placeholder-page"><p class="kicker">${label}</p><h1>${name}</h1><p class="status">功能籌備中</p><p>${copy}</p><a class="button dark" href="/">回競選總部</a></main>`;
}

function central() {
  return `<main id="main" class="section wrap admin-page"><p class="kicker">幹部管理後台</p><h1>中央黨部</h1>
<div id="flash" role="status" aria-live="polite"></div><div id="app"><p>正在載入管理介面…</p></div>
<noscript>請啟用 JavaScript 使用管理後台。</noscript></main>`;
}

async function page(url, env) {
  const db = env.DB;
  const path = url.pathname;
  const assets = { '/site.css': styles, '/admin.js': adminScript, '/dispatch.js': dispatchScript, '/dispatch-table.js': tableScript, '/river.js': riverScript };
  if (Object.hasOwn(assets, path)) {
    const css = path === '/site.css';
    return new Response(assets[path], { headers: { ...privateHeaders, 'Content-Type': css ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8' } });
  }
  let content;
  let title;
  let script;
  let status = 200;
  let csp = "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'";
  if (path === '/') {
    content = home(await publicNotices(db));
    title = '槳晚安競選總部';
  } else if (path === '/central') {
    content = central();
    title = '中央黨部';
    script = '<script src="/dispatch-table.js" defer></script><script src="/dispatch.js" defer></script><script src="/admin.js" defer></script>';
  } else if (path === '/river') {
    content = riverPage(await cameraList(env, true), url.origin);
    title = '智慧河道監控中心';
    script = '<script src="/river.js" defer></script>';
    csp += "; img-src 'self' https:; frame-src https://www.youtube.com https://www.youtube-nocookie.com";
  } else if (path === '/dispatch') {
    content = dispatchPage(await publicDispatch(db, url), url.searchParams.get('date'));
    title = '智慧交通局｜龍舟排船系統';
  } else if (routes.some(route => route[0] === path)) {
    content = landing(path);
    title = routes.find(route => route[0] === path)[1];
  } else {
    status = 404;
    title = '找不到頁面';
    content = '<main id="main" class="section wrap placeholder-page"><h1>找不到頁面</h1><a class="button dark" href="/">回競選總部</a></main>';
  }
  return new Response(shell(title + '｜彩虹重擊 Rainbow Punch', content, path, script), { status, headers: {
    ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8',
    'Content-Security-Policy': csp,
    'Referrer-Policy': 'strict-origin-when-cross-origin',
  } });
}

function dispatchPage({ boats, namesPublic }, date) {
  const practices = new Map();
  for (const boat of boats) {
    const key = [boat.date, boat.venue, boat.starts, boat.ends].join('|');
    if (!practices.has(key)) practices.set(key, []);
    practices.get(key).push(boat);
  }
  const sections = [...practices.values()].map((group, index) => {
    const practice = group[0];
    return `<section class="practice-card"><header><time datetime="${practice.date}">${practice.date}</time>
      <h2>${dispatchText(practice.venue)}</h2><p>${practice.starts}–${practice.ends} · ${group.length} 艘船</p></header>
      ${group.map((boat, j) => `<details class="public-boat"${index === 0 && j === 0 ? ' open' : ''}><summary>
      <strong>${dispatchText(boat.name)}</strong><span>${[boat.kind, boat.training, boat.rows + ' 排'].filter(Boolean).map(dispatchText).join(' · ')}</span></summary>
      ${namesPublic ? '' : '<p class="boat-private">隊伍尚未開放名單及實際座位。圖示顯示船型排數。</p>'}
      ${dragonMarkup(boat)}</details>`).join('')}</section>`;
  }).join('');
  return `<main id="main" class="dispatch-page">
  <div class="dispatch-hero"><div class="wrap"><p class="kicker">智慧交通局</p><h1>龍舟排船系統</h1>
  <p>查看即將到來的練習，或依日期回看已公開的排船。</p></div></div>
  <div class="wrap dispatch-content"><div class="section-head"><form class="date-filter" method="get" action="/dispatch">
  <label>查詢日期 <input type="date" name="date" value="${dispatchText(date)}" required></label>
  <button>查看</button>${date ? '<a href="/dispatch">回近期場次</a>' : ''}</form>
  <a href="/central?dispatch=1">幹部排船管理</a></div>
  ${sections || '<p class="empty">目前沒有符合的公開排船。</p>'}</div></main>`;
}
