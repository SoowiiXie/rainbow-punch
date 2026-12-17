'use strict';

(() => {
  const loader = document.querySelector('#site-navigation-loading');
  if (!loader) return;
  const pages = new Set(['/', '/official', '/campaign', '/river', '/dispatch', '/central']);
  let showTimer;
  let hideTimer;

  function reset() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    loader.hidden = true;
  }

  function showSoon() {
    reset();
    showTimer = setTimeout(() => { loader.hidden = false; }, 160);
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
    if (!link.closest('.top-inner nav')) showSoon();
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (event.defaultPrevented || form.method !== 'get' || (form.target && form.target !== '_self')) return;
    if (isSitePage(new URL(form.action))) showSoon();
  });

  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', reset);
})();
