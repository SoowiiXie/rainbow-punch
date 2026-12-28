'use strict';

function startRiverStill(media) {
  const canvas = media.querySelector('canvas');
  const status = media.querySelector('.river-status');
  const source = media.dataset.riverImage;
  const context = canvas.getContext('2d');
  let attempted = false;
  let last = 0;
  let refreshing = false;
  let failed = false;
  let visible = false;

  function refresh() {
    if (!visible || document.hidden || refreshing || failed) return;
    refreshing = true;
    attempted = true;
    last = Date.now();
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    let interval;
    let timeout;
    function complete(ok) {
      clearInterval(interval);
      clearTimeout(timeout);
      image.onload = null;
      image.onerror = null;
      image.removeAttribute('src');
      refreshing = false;
      if (!ok) {
        failed = true;
        canvas.hidden = true;
        status.textContent = t('river.image_isnt_available_here_right_now');
      }
    }
    function draw() {
      if (!image.naturalWidth || !image.naturalHeight) return;
      try {
        const scale = Math.min(1, 1280 / image.naturalWidth);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        canvas.hidden = false;
        status.textContent = t('river.live_image_updates_about_every_60');
        complete(true);
      } catch {
        // Multipart streams can report dimensions before the first image becomes drawable.
      }
    }
    image.onload = draw;
    image.onerror = () => complete(false);
    interval = setInterval(draw, 250);
    timeout = setTimeout(() => complete(false), 10000);
    const url = new URL(source);
    url.searchParams.set('_rp', String(Date.now()));
    image.src = url.href;
  }

  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (!attempted || Date.now() - last > 60000) refresh(); // 切回看過的分頁時，不讓舊畫面等到下一次更新
    }, { rootMargin: '150px' }).observe(media);
  } else {
    visible = true;
    refresh();
  }
  setInterval(refresh, 60000);
  document.addEventListener('visibilitychange', () => { if (!attempted) refresh(); });
}

function watchRiverPlayer(frame) {
  const origin = new URL(frame.src).origin;
  const status = frame.closest('.river-card').querySelector('[data-river-video-status]');
  function subscribe() {
    const player = frame.contentWindow;
    player.postMessage(JSON.stringify({ event: 'listening' }), origin);
    player.postMessage(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'] }), origin);
  }
  function receive(event) {
    if (event.origin !== origin || event.source !== frame.contentWindow || typeof event.data !== 'string') return;
    let message;
    try { message = JSON.parse(event.data); } catch { return; }
    if (message?.event !== 'onError') return;
    frame.hidden = true;
    status.textContent = t('river.live_video_isnt_available_right_now');
    window.removeEventListener('message', receive);
  }
  window.addEventListener('message', receive);
  frame.addEventListener('load', subscribe, { once: true });
}

// 地點分頁：一次只看一個地點。網址 ?place=地點 決定開哪一頁；#camera-<id> 優先，先切到那一支所在的分頁再跳過去。沒有或對不到時開第一頁。
function startRiverPlaces(list) {
  const tablist = list.querySelector('.river-tabs');
  const tabs = tablist ? [...tablist.children] : [];
  const sections = [...list.querySelectorAll('.river-location')];
  const cardOf = hash => hash.startsWith('#camera-') ? sections.flatMap(section => [...section.querySelectorAll('.river-card')]).find(card => card.id === hash.slice(1)) : null;
  function show(index) {
    tabs.forEach((tab, item) => { tab.setAttribute('aria-selected', String(item === index)); tab.tabIndex = item === index ? 0 : -1; });
    if (tabs.length) sections.forEach((section, item) => {
      section.hidden = item !== index;
      // 直播藏起來後聲音還會繼續，先暫停。
      if (section.hidden) for (const frame of section.querySelectorAll('[data-river-video]')) frame.contentWindow?.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), new URL(frame.src).origin);
    });
    for (const card of list.querySelectorAll('.river-card[data-here]')) card.removeAttribute('data-here');
  }
  function remember(index, hash) {
    if (!tabs.length) return;
    const url = new URL(location.href);
    url.searchParams.set('place', sections[index].dataset.place);
    url.hash = hash;
    history.replaceState(history.state, '', url); // 不增加上一頁的紀錄，返回時直接回到來的那一頁
  }
  function openCard() {
    const card = cardOf(location.hash);
    if (!card) return false;
    const index = sections.findIndex(section => section.contains(card));
    show(index);
    remember(index, location.hash);
    card.setAttribute('data-here', '');
    card.scrollIntoView();
    card.focus({ preventScroll: true });
    return true;
  }
  function choose(index) {
    show(index);
    remember(index, '');
    if (list.getBoundingClientRect().top < 0) list.scrollIntoView(); // 捲到一半切換時，從新分頁的開頭看起
  }
  if (tabs.length) {
    tablist.hidden = false;
    list.setAttribute('data-tabs', '');
    sections.forEach((section, index) => { section.setAttribute('role', 'tabpanel'); section.setAttribute('aria-labelledby', tabs[index].id); });
    tablist.addEventListener('click', event => {
      const tab = event.target.closest('[role="tab"]');
      if (!tab || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; // 開新分頁照原本的連結
      event.preventDefault();
      choose(tabs.indexOf(tab));
    });
    tablist.addEventListener('keydown', event => {
      const now = tabs.indexOf(event.target);
      const next = { ArrowRight: (now + 1) % tabs.length, ArrowLeft: (now + tabs.length - 1) % tabs.length, Home: 0, End: tabs.length - 1, ' ': now }[event.key];
      if (now < 0 || next === undefined) return;
      event.preventDefault();
      choose(next);
      tabs[next].focus({ preventScroll: true });
    });
  }
  window.addEventListener('hashchange', openCard);
  if (openCard()) return;
  const place = new URLSearchParams(location.search).get('place')?.trim();
  show(Math.max(0, sections.findIndex(section => section.dataset.place === place)));
}

async function loadRiverPage() {
  const list = document.querySelector('.river-list');
  if (!list) return;
  if (list.hasAttribute('data-river-loading')) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('/api/river/cards', { signal: controller.signal });
      if (!response.ok) throw new Error('Camera list unavailable');
      const { html } = await response.json();
      if (typeof html !== 'string') throw new Error('Invalid camera list');
      list.innerHTML = html;
    } catch {
      const status = list.querySelector('.site-loading');
      status.classList.add('site-loading-failed');
      status.querySelector('span').textContent = t('river.couldnt_load_river_cameras');
      return;
    } finally {
      clearTimeout(timeout);
      list.removeAttribute('aria-busy');
    }
  }
  startRiverPlaces(list);
  list.querySelectorAll('[data-river-image]').forEach(startRiverStill);
  list.querySelectorAll('[data-river-video]').forEach(watchRiverPlayer);
  startRiverWeather(list);
}
