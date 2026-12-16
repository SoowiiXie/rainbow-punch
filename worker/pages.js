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

const teamMark = '<img class="brand-mark" src="/campaign/rainbow-punch-logo.png" width="171" height="168" alt="">';

function shell(title, body, path, script = '') {
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="description" content="彩虹重擊 Rainbow Punch 龍舟隊。查看最新公告、活動與隊務入口。">
<meta name="theme-color" content="${path === '/central' ? '#171743' : '#0879C9'}"><link rel="icon" type="image/png" href="/campaign/rainbow-punch-logo.png"><title>${title}</title><link rel="stylesheet" href="/site.css">
${script}</head><body${path === '/central' ? ' class="central-page"' : ''}><a class="skip" href="#main">跳至主要內容</a>
<header class="top"><div class="wrap top-inner">
<a class="brand" href="/" aria-label="彩虹重擊首頁">${teamMark}<span>彩虹重擊 <small>RAINBOW PUNCH</small></span></a>
<nav aria-label="網站導覽"><a href="/"${path === '/' ? ' aria-current="page"' : ''}>競選總部</a>
${routes.map(([url, name, label]) => `<a href="${url}"${path === url ? ' aria-current="page"' : ''}>${url === '/central' ? name : label}</a>`).join('')}
<a href="${instagram}" target="_blank" rel="noopener noreferrer">Instagram</a></nav></div></header>
${body}<footer><div class="wrap footer-inner">
<div class="footer-identity">
<div class="brand">${teamMark}<span>© 2026 彩虹重擊 Rainbow Punch</span></div>
<div class="footer-links">
<a href="${instagram}" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none"/></svg>Instagram</a>
<a href="https://github.com/SoowiiXie/rainbow-punch" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" focusable="false"><path d="M12 .75a11.25 11.25 0 0 0-3.56 21.92c.56.1.77-.24.77-.54v-2.1c-3.13.68-3.79-1.33-3.79-1.33-.51-1.3-1.25-1.65-1.25-1.65-1.02-.7.08-.69.08-.69 1.13.08 1.72 1.16 1.72 1.16 1.01 1.74 2.64 1.24 3.27.94.1-.73.39-1.23.71-1.51-2.5-.29-5.12-1.25-5.12-5.56 0-1.23.44-2.23 1.16-3.02-.12-.29-.5-1.43.11-2.98 0 0 .95-.3 3.09 1.15a10.7 10.7 0 0 1 5.62 0c2.14-1.45 3.08-1.15 3.08-1.15.62 1.55.23 2.69.12 2.98.72.79 1.16 1.79 1.16 3.02 0 4.32-2.63 5.27-5.14 5.55.4.35.76 1.03.76 2.08v3.11c0 .3.2.65.78.54A11.25 11.25 0 0 0 12 .75Z"/></svg>GitHub</a>
</div></div>
<p>彩虹重擊 Rainbow Punch 龍舟隊的虛構競選主題網站。競選政績及政見均為幽默創作，與真實政治選舉及政府機關無關。</p>
</div></footer></body></html>`;
}

function recruitLink(notices) {
  for (const notice of notices) {
    if (notice.category !== '新生招募' || !notice.link_url) continue;
    let url;
    try { url = new URL(notice.link_url); } catch { continue; }
    if (['https:', 'http:'].includes(url.protocol) && !url.username && !url.password) {
      return { url: url.href, label: notice.link_label?.trim() || '開啟報名表單' };
    }
  }
  return null;
}

function home(notices) {
  const achievements = [
    ['輝達', 'nvidia-policy.webp', '積極爭取輝達進駐彩虹重擊，全面提升龍舟運算效能。至於進駐哪一艘船，將由智慧交通局進一步安排。'],
    ['牛奶', 'milk-policy.webp', '推動「槳槳喝鮮奶」，讓每一位隊員划得更遠、肌肉更強。全脂或低脂，由隊員自主決定。'],
    ['大巨蛋', 'dome-policy.webp', '大巨蛋能辦演唱會，龍舟也要有大場面。雨天練習備案已正式列入議程，場地仍在評估，熱身已經開始。'],
  ];
  const team = [
    {
      name: '起步槳', job: '競選發言人', image: 'campaign-spokesperson-start-paddle.webp?v=2', width: 800, height: 1200,
      copy: '負責對外發言、精神喊話及全隊起步氣勢。無論記者提出什麼問題，都會積極向大家說明彩虹重擊的三大政績。',
    },
    {
      name: '中長槳', job: '競選總幹事', image: 'campaign-manager-middle-paddle.webp', width: 800, height: 1200,
      copy: '負責統籌競選行程、隊務規劃及全船節奏。起步可以很快，但一場選戰，還是要靠穩定的中長槳。',
    },
    {
      name: '力量槳', job: '競選組織部主任', image: 'campaign-organizer-power-paddle.webp', width: 523, height: 817,
      copy: '負責組織動員、體能訓練及隊伍戰力。堅持每一分支持都要化為實際的推進力。',
    },
  ];
  const signup = recruitLink(notices);
  return `<main id="main">
<section class="hero" aria-labelledby="campaign-title"><div class="wrap hero-grid">
<div class="hero-copy">
<p class="candidate-label"><span>5</span>號練習生</p>
<h1 id="campaign-title"><span class="hero-intro">我的隊長，</span><span class="hero-name">槳晚安。</span></h1>
<p class="candidate-aside">（唯一姓槳的候選人）</p>
<picture class="campaign-logo">
<source srcset="/campaign/rainbow-encore-logo.svg" type="image/svg+xml">
<img src="/campaign/rainbow-encore-logo.png" width="1840" height="780" alt="彩虹安可 Rainbow Encore">
</picture>
</div>
<div class="hero-portrait"><img src="/campaign/jiang-wan-an.webp?v=2" width="800" height="1200" alt="槳晚安，胸前佩戴彩虹拳隊徽" fetchpriority="high"></div>
<div class="actions hero-actions"><a class="button primary" href="#notices">看最新公告</a><a class="button outline" href="#team-links">隊務入口</a></div>
</div></section>
<section id="notices" class="notices section"><div class="wrap"><h2>最新公告</h2>
${notices.length ? `<div class="notice-list">${notices.map(n => `<article><div class="notice-meta"><span>${escapeHtml(n.category)}</span><time datetime="${escapeHtml(n.publish_date)}">${escapeHtml(n.publish_date)}</time>${n.pinned ? '<span>置頂</span>' : ''}</div><h3>${escapeHtml(n.title)}</h3><p class="notice-body">${escapeHtml(n.body)}</p>${n.link_url ? `<a class="button dark" href="${escapeHtml(n.link_url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(n.link_label)}</a>` : ''}</article>`).join('')}</div>` : '<p class="empty">目前沒有已發布的公告。</p>'}</div></section>
<section id="team-links" class="wrap section"><h2>智慧隊務服務</h2><div class="three-grid">
${routes.map(([url, label, title, copy]) => `<a class="portal-card" href="${url}"><span class="kicker">${label}</span><h3>${title}</h3><p>${copy}</p></a>`).join('')}</div></section>
<section class="achievements section"><div class="wrap">
<div class="about"><div><p class="kicker">候選人介紹</p><h2>全隊上船，<br>一起喊安可。</h2></div>
<p>槳晚安是一支銀白色頭髮的擬人化龍舟槳，也是彩虹重擊的 5 號練習生。舞台在河道上，出道條件是大家划在同一拍。</p></div>
<h2>三大政績</h2><p>關於彩虹重擊的未來，我們始終有三個答案。</p>
<div class="three-grid">${achievements.map(([name, image, copy]) => `<article class="achievement">
<img src="/campaign/${image}" width="640" height="640" alt="" loading="lazy">
<div class="achievement-copy"><h3>${name}</h3><p>${copy}</p></div></article>`).join('')}</div>
<p class="campaign-note">競選政績為虛構迷因，與實際合作、福利或場地使用承諾無關。</p></div></section>

<section class="future-policy section" aria-labelledby="airport-title"><div class="wrap">
<p class="kicker">重大未來政見</p><h2 id="airport-title">松山機場遷建，改蓋龍舟基地。</h2>
<p class="policy-slogan">讓飛機起飛，讓龍舟起航！</p>
<img class="campaign-wide-image" src="/campaign/airport-dragon-boat-base.webp" width="1440" height="810" alt="松山機場改建龍舟基地的競選海報" loading="lazy">
<p class="policy-copy">全面釋放松山機場的龍舟運動潛力，規劃將跑道轉型為國際級競速水道、航廈轉型為龍舟船庫，打造集訓練、賽事與隊員交流於一體的國際龍舟基地。</p>
<p><strong>讓世界看見台北，讓台北看見彩虹重擊。</strong></p>
<p class="campaign-note">此為虛構政見，與實際都市建設計畫無關。</p>
</div></section>

<section class="wrap section" aria-labelledby="crew-title"><div class="section-head"><h2 id="crew-title">競選團隊</h2><a href="${stickers}" target="_blank" rel="noopener noreferrer">LINE 貼圖「龍舟三槳」</a></div>
<div class="crew-grid">${team.map(({ name, job, image, width, height, copy }) => `<article class="crew">
<div class="crew-art"><img src="/campaign/${image}" width="${width}" height="${height}" alt="" loading="lazy"></div>
<div class="crew-copy"><p class="crew-job">${job}</p><h3>${name}</h3><p>${copy}</p></div></article>`).join('')}</div>
<figure class="campaign-team"><a href="${stickers}" target="_blank" rel="noopener noreferrer" aria-label="前往龍舟三槳 LINE 貼圖商店（另開新分頁）"><img class="campaign-wide-image" src="/campaign/campaign-team.webp" width="1440" height="960" alt="槳晚安、起步槳、中長槳與力量槳的競選團隊合照" loading="lazy"></a></figure></section>

<section class="recruit section" id="recruit"><div class="wrap recruit-inner"><div>
<p class="kicker">彩虹重擊龍舟隊</p><h2>練習生招募暨入黨申請</h2>
<p>不論你是第一次拿槳，還是已經在河道上征戰多年，都歡迎加入彩虹重擊。</p>
<p>一起訓練、一起比賽、一起喊安可。</p>
${signup ? '' : '<p class="campaign-note">報名表單籌備中。正式招募資訊將刊登於最新公告。</p>'}</div>
<div class="actions recruit-actions">
${signup ? `<a class="button dark" href="${escapeHtml(signup.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(signup.label)}</a>` : ''}
<a class="button ${signup ? 'subtle' : 'dark'}" href="${instagram}" target="_blank" rel="noopener noreferrer">追蹤官方 Instagram</a>
</div></div></section>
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
  const assetName = path.startsWith('/campaign/') ? path.slice('/campaign/'.length) : '';
  if (Object.hasOwn(campaignAssets, assetName)) {
    const { type, base64 } = campaignAssets[assetName];
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < bytes.length; index++) bytes[index] = binary.charCodeAt(index);
    return new Response(bytes, {
      headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' },
    });
  }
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
