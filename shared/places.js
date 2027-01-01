// 幹部在「隊員專區」和「幹部後台」之間切換時，兩邊各自回到原本的頁面與捲動位置（阿水 2026/12/28）。
// 只有按頁首那兩顆切換鈕才接回；直接打開的網址與通知連結照網址走。按的是目前這一邊，就回這一邊的首頁。
// 只存在這個分頁（sessionStorage），登出、變成訪客或關掉分頁就清掉。後台的子畫面與換帳號檢查見 shared/admin-place.js。
window.rpPlaces = (() => {
  const key = 'rp-places';
  const memberPages = ['/home', '/members', '/calendar', '/training', '/attendance', '/activities', '/fees', '/race-entry', '/dispatch', '/notices', '/feedback', '/river', '/breakfast', '/friendly-shops', '/routes', '/synastry'];
  const sideOf = path => path === '/central' ? 'staff' : memberPages.includes(path) ? 'member' : null;
  const read = () => { try { return JSON.parse(sessionStorage.getItem(key)) ?? {}; } catch { return {}; } };
  const write = places => { try { sessionStorage.setItem(key, JSON.stringify(places)); return true; } catch { return false; } };
  const address = () => location.pathname + location.search + location.hash;
  const here = sideOf(location.pathname);
  const staff = () => document.querySelector('.top')?.dataset.level === 'staff';
  let ended = false;
  // describe：後台用來附上目前打開的是哪一場、哪一份名單。leaving：正由站內連結離開，排船板據此決定要不要跳離開提醒。
  const places = { describe: null, leaving: false, clear, restored: null, scroll };

  function clear() {
    ended = true;
    try { for (const name of [key, 'rp-lineup']) sessionStorage.removeItem(name); } catch { /* 不能用時本來就沒有存 */ }
  }
  // 內容多半是後來才載入的：等頁面夠長再捲過去；使用者自己動了就不再搶。
  function scroll(y) {
    if (!(y > 0)) return;
    let steady = 0, tries = 0;
    const stop = () => { clearInterval(timer); for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) removeEventListener(type, stop); };
    const timer = setInterval(() => {
      const room = document.documentElement.scrollHeight - innerHeight;
      if (Math.abs(scrollY - y) < 2) steady++;
      else { steady = 0; if (room >= y || tries > 30) scrollTo({ top: y, behavior: 'instant' }); }
      if (steady > 3 || ++tries > 50) stop();
    }, 100);
    for (const type of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(type, stop, { passive: true });
  }

  // 頁首不會跟著捲動，要按切換鈕得先捲回最上面，所以離開當下的位置幾乎都是 0。
  // 改記上去之前停留的地方：停超過一秒、或在那裡點過東西；在最上面待了十秒，才算真的在看最上面。
  const top = 200;
  let rest = 0, idle = 0;
  const settle = () => { rest = scrollY; };
  window.addEventListener('scroll', () => { clearTimeout(idle); idle = setTimeout(settle, scrollY < top ? 10000 : 1000); }, { passive: true });
  const resting = () => scrollY < top ? rest : scrollY;

  const saved = read();
  if (saved.restore) {
    if (saved.restore === here && saved[here]?.url === address()) places.restored = saved[here];
    delete saved.restore;
    write(saved);
  }
  if (places.restored) rest = places.restored.y;
  if (here === 'member' && places.restored) scroll(rest);

  document.addEventListener('rp:session', ({ detail }) => { if (detail === '/logout') clear(); });
  document.addEventListener('rp:viewer', ({ detail }) => { if (detail === 'guest') clear(); else ended = false; });
  window.addEventListener('pageshow', event => { if (event.persisted) places.leaving = false; });
  window.addEventListener('pagehide', () => {
    if (ended || !here || !staff()) return;
    write({ ...read(), [here]: { url: address(), y: Math.round(resting()), ...places.describe?.() } });
  });
  document.addEventListener('click', event => {
    if (!event.target.closest?.('.top')) setTimeout(() => { clearTimeout(idle); settle(); }, 700); // 等畫面換好再記
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.target && link.target !== '_self' || new URL(link.href).origin !== location.origin) return;
    if (link.closest('.top-inner nav') && staff()) {
      const home = link.dataset.place ??= new URL(link.href).pathname;
      const side = sideOf(home);
      const place = side !== here && ['/home', '/central'].includes(home) ? read()[side] : null;
      const known = place?.url && sideOf(new URL(place.url, location.origin).pathname) === side;
      link.href = known ? place.url : home;
      if (known) write({ ...read(), restore: side });
    }
    places.leaving = true;
    setTimeout(() => { places.leaving = false; }, 3000); // 連結被別的程式攔下、沒有真的離開時恢復
  }, true);
  // 手機手勢與頁首切換共用原有的位置恢復；只在已列入切換範圍的頁面啟用。
  // 新增有自己橫向手勢的元件時，可在容器標上 data-no-area-swipe。
  if (here) {
    let swipe = null;
    const excluded = 'input,textarea,select,[contenteditable],[draggable="true"],iframe,dialog,[role="dialog"],[data-calendar],.home-news,.boat-tabs,[data-board],[data-map],.routes-map,.leaflet-container,[data-no-area-swipe]';
    const blocked = () => !staff() || places.leaving || document.querySelector('dialog[open],[data-account-menu][open],[data-notification-panel]:not([hidden])');
    function ignores(target) {
      if (!target.closest || target.closest(excluded)) return true;
      for (let el = target; el && el !== document.body; el = el.parentElement) {
        if (el.scrollWidth > el.clientWidth + 2 && /^(auto|scroll)$/.test(getComputedStyle(el).overflowX)) return true;
      }
      return false;
    }
    document.addEventListener('touchstart', event => {
      swipe = null;
      if (event.touches.length !== 1 || blocked() || ignores(event.target) || window.getSelection?.()?.isCollapsed === false) return;
      const touch = event.touches[0];
      if (touch.clientX <= 24 || touch.clientX >= innerWidth - 24) return; // 保留系統的返回手勢
      swipe = { id: touch.identifier, x: touch.clientX, y: touch.clientY, time: event.timeStamp };
    }, { passive: true });
    document.addEventListener('touchmove', event => {
      if (!swipe) return;
      const touch = event.touches[0];
      if (event.touches.length !== 1 || touch.identifier !== swipe.id ||
          (Math.abs(touch.clientY - swipe.y) > 14 && Math.abs(touch.clientY - swipe.y) > Math.abs(touch.clientX - swipe.x))) swipe = null;
    }, { passive: true });
    document.addEventListener('touchcancel', () => { swipe = null; }, { passive: true });
    document.addEventListener('touchend', event => {
      const start = swipe;
      swipe = null;
      if (!start || event.touches.length || blocked() || window.getSelection?.()?.isCollapsed === false) return;
      const touch = Array.from(event.changedTouches).find(touch => touch.identifier === start.id);
      if (!touch || event.timeStamp - start.time > 800) return;
      const dx = touch.clientX - start.x, dy = Math.abs(touch.clientY - start.y);
      if (Math.abs(dx) < 80 || Math.abs(dx) < dy * 1.7 || (here === 'member' ? dx > 0 : dx < 0)) return;
      const home = here === 'member' ? '/central' : '/home';
      const link = document.querySelector(`.top-inner nav a[href="${home}"],.top-inner nav a[data-place="${home}"]`);
      if (link && !link.hidden) {
        // 一般連結、按鈕與收合標題可以開始滑動；判定成功後才阻止原本的點擊。
        if (event.cancelable) event.preventDefault();
        link.click();
      }
    }, { passive: false });
  }
  return places;
})();
