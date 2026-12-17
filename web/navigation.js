'use strict';

(() => {
  const loader = document.querySelector('#site-navigation-loading');
  if (!loader) return;
  const pages = new Set(['/', '/official', '/campaign', '/river', '/dispatch', '/central']);
  const loadingImage = loader.querySelector('img');
  let showTimer;
  let hideTimer;
  let active;

  function reset() {
    clearTimeout(showTimer);
    clearTimeout(hideTimer);
    loader.hidden = true;
    if (active) {
      active.image.replaceWith(active.icon);
      active.link.removeAttribute('aria-busy');
      active = undefined;
    }
  }

  function showSoon(link) {
    reset();
    const icon = link?.closest('.top-inner nav') && link.querySelector('.nav-icon');
    if (icon && loadingImage) {
      const image = loadingImage.cloneNode();
      image.className = 'nav-icon nav-loading-icon';
      icon.replaceWith(image);
      link.setAttribute('aria-busy', 'true');
      active = { icon, image, link };
    } else {
      showTimer = setTimeout(() => { loader.hidden = false; }, 160);
    }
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
    showSoon(link);
  });

  document.addEventListener('submit', event => {
    const form = event.target;
    if (event.defaultPrevented || form.method !== 'get' || (form.target && form.target !== '_self')) return;
    if (isSitePage(new URL(form.action))) showSoon();
  });

  window.addEventListener('pagehide', reset);
  window.addEventListener('pageshow', reset);
})();
