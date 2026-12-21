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
        status.textContent = '站內影像暫時無法取得，請使用外部觀看入口。';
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
        status.textContent = '即時影像 · 約每 60 秒更新';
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
    status.textContent = '直播暫時無法取得，請使用外部或備援觀看入口。';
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
    } catch {
      const status = list.querySelector('.site-loading');
      status.classList.add('site-loading-failed');
      status.querySelector('span').textContent = '暫時無法載入河道資訊。';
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
