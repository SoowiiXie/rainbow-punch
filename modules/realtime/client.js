'use strict';

// 全站共用的一條即時連線（每個分頁一條）。收到事件時在 document 發出 'rp:realtime'，detail 為 { type, ref? }；
// 連上或重新連上時發出 type 'realtime.open'，各功能應在此時重新讀取資料，補上斷線期間的變更。
// 其他以 realtime. 開頭的事件為連線狀態，一般功能不需要處理。
const siteRealtime = (() => {
  const maxDelay = 5 * 60 * 1000;
  let wanted = false;
  let socket = null;
  let openedAt = 0;
  let attempts = 0;
  let retryTimer = null;
  let pongTimer = null;
  const emit = detail => document.dispatchEvent(new CustomEvent('rp:realtime', { detail }));

  function drop() {
    clearTimeout(retryTimer);
    clearTimeout(pongTimer);
    retryTimer = pongTimer = null;
    const old = socket;
    socket = null;
    old?.close(1000);
  }

  function connect() {
    drop();
    if (!wanted) return;
    const current = socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
    openedAt = 0;
    current.addEventListener('open', () => {
      if (current !== socket) return;
      openedAt = Date.now();
      emit({ type: 'realtime.open' });
    });
    current.addEventListener('message', ({ data }) => {
      if (current !== socket) return;
      if (data === 'pong') { clearTimeout(pongTimer); pongTimer = null; return; }
      let event;
      try { event = JSON.parse(data); } catch { return; }
      if (event?.type === 'realtime.revoked') revoked();
      else if (typeof event?.type === 'string') emit(event);
    });
    current.addEventListener('close', ({ code }) => {
      if (current !== socket) return;
      if (code === 4401) { revoked(); return; }
      drop();
      if (openedAt && Date.now() - openedAt > 60000) attempts = 0;
      // 沒連上過：讓通知中心用 HTTP 補查，順便確認是否仍在登入狀態（失效時會呼叫 stop）。
      if (!openedAt) emit({ type: 'realtime.failed' });
      // 同帳號開太多分頁而被取代時，等使用者回到這個分頁再連。
      if (code !== 4429) retry();
    });
  }

  // 登入已失效：不再重連，由通知中心確認登入狀態。
  function revoked() {
    wanted = false;
    drop();
    emit({ type: 'realtime.revoked' });
  }

  // 退避重連：約 2 秒起加倍，最多 5 分鐘，並加入隨機避免大家同時重連。
  function retry() {
    const delay = Math.min(maxDelay, 2000 * 2 ** attempts++) * (0.5 + Math.random() / 2);
    retryTimer = setTimeout(() => { retryTimer = null; if (!document.hidden) connect(); }, delay);
  }

  // 沒有定時心跳；只在回到畫面或恢復網路時確認連線是否還活著。
  function verify() {
    if (!wanted || document.hidden) return;
    if (!socket) { connect(); return; }
    if (socket.readyState !== WebSocket.OPEN || pongTimer) return;
    socket.send('ping');
    pongTimer = setTimeout(connect, 5000);
  }

  document.addEventListener('visibilitychange', verify);
  window.addEventListener('online', verify);
  window.addEventListener('pagehide', drop);
  window.addEventListener('pageshow', event => { if (event.persisted) verify(); });

  return {
    start() {
      if (wanted || typeof WebSocket !== 'function') return;
      wanted = true;
      attempts = 0;
      connect();
    },
    stop() { wanted = false; drop(); },
  };
})();
