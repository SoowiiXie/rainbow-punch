'use strict';

// 登入或登出後切換各入口的顯示；規則同 shared/page-shell.js 的 viewerAttribute()。只影響顯示，不是權限控制。
document.addEventListener('rp:viewer', ({ detail }) => {
  const levels = ['guest', 'member', 'staff'];
  for (const element of document.querySelectorAll('[data-viewer]')) {
    const [, only, minimum] = element.dataset.viewer.match(/^(only-)?(.+)$/);
    element.hidden = only ? detail !== minimum : levels.indexOf(detail) < levels.indexOf(minimum);
  }
  document.querySelector('.top').dataset.level = detail;
});

// 從 LINE 等外部連結進來時，第一次請求不帶登入 Cookie（SameSite=Strict），伺服器會給「請先登入」。
// 確認其實已登入後重新載入一次；只試一次，仍不行就留在登入連結。
(() => {
  const key = 'rp-login-retry';
  const store = action => { try { return action(sessionStorage); } catch { return true; } }; // 不能用時當作試過
  if (!document.querySelector('[data-login-needed]')) return store(storage => storage.removeItem(key));
  document.addEventListener('rp:viewer', ({ detail }) => {
    if (detail === 'guest' || store(storage => { const tried = storage.getItem(key); storage.setItem(key, '1'); return tried; })) return;
    location.replace(location.href);
  });
})();

// App 用 LINE 登入，可能是在瀏覽器完成後才切回來：畫面還停在登入表單，但其實已登入，重新載入一次。
// 只在離開過再回來時處理，不影響在同一頁用帳號密碼登入。
(() => {
  let returned = false;
  document.addEventListener('visibilitychange', () => { if (!document.hidden) returned = true; });
  document.addEventListener('rp:viewer', ({ detail }) => { if (returned && detail !== 'guest' && document.querySelector('.login-line')) location.replace(location.href); });
})();

// 頁首快取只接回伺服器確認的同一次登入；代號不是登入憑證。
globalThis.rpHeader = (() => {
  const key = 'rp-header', thumbKey = 'rp-avatar';
  let session = document.querySelector('.top')?.dataset.headerSession ?? '';
  let state = null;
  const read = () => { try { return JSON.parse(sessionStorage.getItem(key)); } catch { return null; } };
  function erase() { try { sessionStorage.removeItem(key); sessionStorage.removeItem(thumbKey); } catch { /* 儲存不可用 */ } }
  function clear() { session = ''; state = null; erase(); }
  const saved = read();
  if (session && saved?.session === session) state = saved;
  else erase();
  function patch(changes) {
    if (!state || Object.entries(changes).every(([key, value]) => state[key] === value)) return;
    state = { ...state, ...changes };
    try { sessionStorage.setItem(key, JSON.stringify(state)); } catch { /* 儲存不可用 */ }
  }
  function update(status) {
    if (!status.session) return clear();
    if (session !== status.session) { clear(); session = status.session; }
    state ??= { session };
    patch({ name: status.name, picture: status.picture ?? null, unread: status.unread });
  }
  document.addEventListener('rp:viewer', ({ detail }) => { if (detail === 'guest') clear(); });
  document.addEventListener('rp:session', ({ detail }) => { if (detail === '/logout') clear(); });
  return { current: () => state, update, patch, clear, changed: () => Boolean(session && read()?.session !== session) };
})();

// 個人選單：暱稱、點外面或按 Esc 收合、登出。
(() => {
  const menu = document.querySelector('[data-account-menu]');
  if (!menu) return;
  // 照片（auth/avatar.js）：先顯示暱稱第一個字，載入成功才換上。沒有照片、網址失效、連不到或太慢，都維持第一個字。
  const avatar = menu.querySelector('[data-account-initial]');
  const thumbKey = 'rp-avatar';
  const thumb = { // 選手證照片原檔可達 5 MB：這個分頁只留一張縮圖，照片換掉、刪除、改選或登出就丟掉
    get(url) { try { const saved = JSON.parse(sessionStorage.getItem(thumbKey)); if (saved?.url === url) return saved.data; sessionStorage.removeItem(thumbKey); } catch { /* 不能用時每次重新載入 */ } return null; },
    save(url, image) {
      try {
        const canvas = Object.assign(document.createElement('canvas'), { width: 108, height: 108 });
        const side = Math.min(image.naturalWidth, image.naturalHeight);
        // 直式照片偏上裁切，避免切到頭；比例與 site.css 的 object-position 相同，換頁時位置才不會跳
        canvas.getContext('2d').drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) * 0.2, side, side, 0, 0, 108, 108);
        sessionStorage.setItem(thumbKey, JSON.stringify({ url, data: canvas.toDataURL('image/jpeg', 0.85) }));
      } catch { /* 同上 */ }
    },
  };
  let initial = '';
  let wanted = null;
  let shown = false;
  // 「我的資料」裡的預覽跟著右上角一起換。
  const mirror = () => { for (const preview of document.querySelectorAll('[data-avatar-preview]')) preview.replaceChildren(...[...avatar.childNodes].map(node => node.cloneNode(true))); };
  function setPicture(url) {
    rpHeader.patch({ picture: url ?? null });
    if (url === wanted) return mirror(); // 每次查未讀都會收到；同一張不重新下載，失敗的也不一直重試
    wanted = url;
    shown = false;
    avatar.textContent = initial;
    mirror();
    const own = Boolean(url?.startsWith('/'));
    const small = thumb.get(own ? url : null);
    if (!url) return;
    const image = new Image();
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.onload = () => {
      if (wanted !== url) return;
      if (own && !small) thumb.save(url, image);
      shown = true;
      avatar.replaceChildren(image);
      mirror();
    };
    image.src = small ?? url;
  }
  document.addEventListener('rp:picture', ({ detail: url }) => setPicture(url));
  document.addEventListener('rp:viewer', ({ detail }) => { if (detail === 'guest') { setPicture(null); setName(''); } });
  function setName(name) {
    rpHeader.patch({ name });
    menu.querySelector('[data-account-name]').textContent = name;
    initial = [...name][0] ?? '';
    if (!shown) avatar.textContent = initial;
    mirror();
    menu.querySelector('summary').setAttribute('aria-label', t('common.names_menu', { name }));
  }
  document.addEventListener('rp:account', ({ detail: name }) => setName(name));
  const cached = rpHeader.current();
  if (cached) {
    // 頁首先行繪製的照片直接接手，不清空或重新下載同一張。
    const image = avatar.querySelector('[data-header-preview]');
    if (image && cached.picture) {
      const url = cached.picture;
      wanted = url;
      shown = true;
      const complete = () => {
        if (wanted === url && url.startsWith('/') && !thumb.get(url)) thumb.save(url, image);
      };
      const failed = () => {
        if (wanted !== url) return;
        shown = false;
        avatar.textContent = initial;
        mirror();
      };
      if (image.complete) {
        if (image.naturalWidth) complete(); else failed();
      } else {
        image.addEventListener('load', complete, { once: true });
        image.addEventListener('error', failed, { once: true });
      }
    }
    setName(cached.name ?? '');
    setPicture(cached.picture ?? null);
  }
  document.addEventListener('click', event => { if (menu.open && !event.composedPath().includes(menu)) menu.open = false; });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); } });
  menu.querySelector('[data-account-logout]').addEventListener('click', async ({ currentTarget: button }) => {
    const status = menu.querySelector('[data-account-status]');
    button.disabled = true;
    try {
      const response = await fetch('/api/logout', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      if (!response.ok && response.status !== 401) throw new Error();
      // 先讓通知與本機推播訂閱收尾，再回到登入頁。
      document.dispatchEvent(new CustomEvent('rp:session', { detail: '/logout' }));
      setTimeout(() => location.assign('/home'), 300);
    } catch { status.textContent = t('common.couldnt_log_out_try_again_later'); button.disabled = false; }
  });
})();

// 其他畫面的 LINE 頭像（帳號、隊員資料）：對方換過照片後舊網址會失效，直接隱藏，不留破圖。error 不會冒泡，所以用 capture。
document.addEventListener('error', ({ target }) => {
  if (target.matches?.('img.member-thumb') && target.src.includes('.line-scdn.net/')) target.hidden = true;
}, true);

// 語言與深色模式的選項、語言選單：點外面或按 Esc 收合；切換後回到目前的頁面與查詢參數。
(() => {
  const menu = document.querySelector('.language-menu');
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-language]');
    if (link) link.href = new URL(link.href).pathname + '?' + new URLSearchParams({ to: new URL(link.href).searchParams.get('to'), next: location.pathname + location.search });
    if (menu?.open && !event.composedPath().includes(menu)) menu.open = false;
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); } });
})();

// 深色模式直接調整既有樣式，不換頁；無 JavaScript 時仍走 /theme。
(() => {
  const choices = { auto: ['screen and (prefers-color-scheme:dark)', 'light dark'], dark: ['screen', 'dark'], light: ['not all', 'light'] };
  const links = () => document.querySelectorAll('a[data-language][href^="/theme?"]');
  const sheets = () => [...document.querySelectorAll('link[href^="/dark/"]')];
  function applyTheme(choice) {
    const [media, scheme] = choices[choice];
    for (const sheet of sheets()) sheet.media = media;
    document.querySelector('meta[name="color-scheme"]').content = scheme;
    document.cookie = 'rp_theme=' + (choice === 'auto' ? '; Path=/; Max-Age=0' : choice + '; Path=/; Max-Age=34560000') + '; Secure; SameSite=Lax';
    for (const link of links()) {
      const selected = new URL(link.href).searchParams.get('to') === choice;
      if (selected) {
        link.setAttribute('aria-current', 'true');
        const label = link.closest('.account-extras')?.querySelector('summary small');
        if (label) label.textContent = link.textContent.trim();
      } else link.removeAttribute('aria-current');
    }
  }
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-language][href^="/theme?"]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const choice = new URL(link.href).searchParams.get('to');
    if (!Object.hasOwn(choices, choice) || !sheets().length) return;
    event.preventDefault();
    applyTheme(choice);
  });
  document.querySelector('[data-dark-toggle]')?.addEventListener('click', async event => {
    const first = sheets()[0];
    if (!first) return;
    event.preventDefault();
    const choice = matchMedia(first.media).matches ? 'light' : 'dark';
    if (document.querySelector('.landing')) {
      const picture = Object.assign(new Image(), { src: choice === 'dark' ? '/brand/landing-night-2027.svg' : '/brand/landing-2027.svg' });
      await Promise.race([picture.decode().catch(() => {}), new Promise(resolve => setTimeout(resolve, 1500))]);
    }
    const apply = () => applyTheme(choice);
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(apply); else apply();
  });
})();

// 合盤草稿只在目前分頁；離開帳號時移除，即使當時不在論命頁。
const clearSynastryDraft = () => { try { sessionStorage.removeItem('rp-synastry-draft'); } catch { /* 不支援儲存 */ } };
document.addEventListener('rp:viewer', ({ detail }) => { if (detail === 'guest') clearSynastryDraft(); });
document.addEventListener('rp:session', clearSynastryDraft);

(() => {
  const loader = document.querySelector('#site-navigation-loading');
  if (!loader) return;
  const pages = new Set(['/', '/official', '/river', '/dispatch', '/central', '/home', '/members', '/fees', '/race-entry', '/training', '/attendance', '/activities', '/calendar']);
  let showTimer;
  let hideTimer;

  function clearPending() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    loader.hidden = true;
  }

  function reset() {
    clearPending();
    document.body.classList.remove('site-navigating');
  }

  function startNavigation(showStatus) {
    reset();
    document.body.classList.add('site-navigating');
    if (showStatus) showTimer = setTimeout(() => { loader.hidden = false; }, 160);
    hideTimer = setTimeout(reset, 10000);
  }

  function isSitePage(url) {
    return url.origin === location.origin && pages.has(url.pathname);
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href);
    if (!isSitePage(url) || (url.hash && url.pathname === location.pathname && url.search === location.search)) return;
    startNavigation(!link.closest('.top-inner nav'));
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (event.defaultPrevented || form.method !== 'get' || (form.target && form.target !== '_self')) return;
    if (isSitePage(new URL(form.action))) startNavigation(true);
  });

  window.addEventListener('pagehide', clearPending);
  window.addEventListener('pageshow', reset);
})();
