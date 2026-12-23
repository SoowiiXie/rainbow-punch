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

// 個人選單：暱稱、點外面或按 Esc 收合、登出。
(() => {
  const menu = document.querySelector('[data-account-menu]');
  if (!menu) return;
  document.addEventListener('rp:account', ({ detail: name }) => {
    menu.querySelector('[data-account-name]').textContent = name;
    menu.querySelector('[data-account-initial]').textContent = [...name][0] ?? '';
    menu.querySelector('summary').setAttribute('aria-label', t('common.names_menu', { name }));
  });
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

// 語言選單：點外面或按 Esc 收合；切換後回到目前的頁面與查詢參數。
(() => {
  const menu = document.querySelector('.language-menu');
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[data-language]');
    if (link) link.href = '/language?' + new URLSearchParams({ to: new URL(link.href).searchParams.get('to'), next: location.pathname + location.search });
    if (menu?.open && !event.composedPath().includes(menu)) menu.open = false;
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && menu?.open) { menu.open = false; menu.querySelector('summary').focus(); } });
})();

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
