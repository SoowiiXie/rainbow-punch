'use strict';

(() => {
  const loader = document.querySelector('#site-navigation-loading');
  if (!loader) return;
  const pages = new Set(['/', '/official', '/campaign', '/river', '/dispatch', '/central']);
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
