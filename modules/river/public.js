'use strict';

function startRiverStill(media) {
  const canvas = media.querySelector('canvas');
  const status = media.querySelector('.river-status');
  const source = media.dataset.riverImage;
  const context = canvas.getContext('2d');
  let attempted = false;
  let refreshing = false;
  let failed = false;
  let visible = false;

  function refresh() {
    if (!visible || document.hidden || refreshing || failed) return;
    refreshing = true;
    attempted = true;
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
      if (!attempted) refresh();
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
      // 清單是後來才載入的：網址帶著某一支時（例如別人傳來的連結），載入後再跳一次。
      if (location.hash.startsWith('#camera-')) document.getElementById(location.hash.slice(1))?.scrollIntoView();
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
  list.querySelectorAll('[data-river-image]').forEach(startRiverStill);
  list.querySelectorAll('[data-river-video]').forEach(watchRiverPlayer);
  startRiverWeather(list);
}
