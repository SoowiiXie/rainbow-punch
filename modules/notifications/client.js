// 共用頁首的通知鈴鐺。未登入時不顯示；登入或登出時由頁面發出 'rp:session' 重新確認。
(() => {
  const root = document.querySelector('[data-notifications]');
  if (!root) return;
  const button = root.querySelector('button');
  const badge = root.querySelector('[data-unread]');
  const panel = root.querySelector('[data-notification-panel]');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const when = value => new Intl.DateTimeFormat('zh-TW', { timeZone: 'Asia/Taipei', dateStyle: 'short', timeStyle: 'short' }).format(new Date(value));
  const localPath = value => /^\/(?![/\\])/.test(value ?? '') ? value : null;
  let items = [];
  let next = null;
  let unread = 0;
  let checkedAt = 0;
  let request = 0;
  let pushStatus = '';
  // 從系統通知點進來時直接展開清單；尚未登入則等登入後展開。
  let openRequested = false;
  const address = new URL(location.href);
  if (address.searchParams.has('notifications')) {
    openRequested = true;
    address.searchParams.delete('notifications');
    history.replaceState(null, '', address);
  }

  async function api(path, body) {
    const response = await fetch('/api/notifications' + path, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    if (!response.ok) throw Object.assign(new Error('notifications'), { status: response.status });
    return response.json();
  }

  function showUnread(count) {
    unread = count;
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : count;
    button.setAttribute('aria-label', count ? '通知，' + count + ' 則未讀' : '通知');
  }

  // 導覽與入口的顯示由 shared/navigation.js 切換。
  const announce = viewer => document.dispatchEvent(new CustomEvent('rp:viewer', { detail: viewer }));

  function signedOut() {
    announce('guest');
    siteRealtime.stop();
    root.hidden = true;
    close();
    items = [];
    next = null;
    panel.innerHTML = '';
    showUnread(0);
  }

  async function refresh() {
    const current = ++request;
    checkedAt = Date.now();
    try {
      const status = await api('/count');
      if (current !== request) return;
      if (!status.signed_in) { signedOut(); return; }
      root.hidden = false;
      announce(status.viewer);
      document.dispatchEvent(new CustomEvent('rp:account', { detail: status.name }));
      showUnread(status.unread);
      if (status.realtime) siteRealtime.start();
      devicePush.sync(status.session).catch(() => {});
      if (openRequested) { openRequested = false; await open(); }
      else if (!panel.hidden) await load();
    } catch { /* 暫時連不上：保留現有畫面，下次再查 */ }
  }

  const row = item => {
    const url = localPath(item.target_url);
    const content = `<strong>${esc(item.title)}</strong>${item.body ? `<span>${esc(item.body)}</span>` : ''}<small>${when(item.created_at)}${item.read_at ? '' : ' · 未讀'}</small>`;
    return `<li${item.read_at ? '' : ' class="unread"'}>${url ? `<a href="${esc(url)}" data-open="${item.id}">${content}</a>` : `<div>${content}</div>`}
${item.read_at ? '' : `<button type="button" class="subtle" data-read="${item.id}">標為已讀</button>`}</li>`;
  };

  function render(status = '') {
    panel.innerHTML = `<div class="notification-head"><strong>通知</strong>${unread && items.length ? '<button type="button" class="subtle" data-read-all>全部標為已讀</button>' : ''}</div>
${status ? `<p role="status">${esc(status)}</p>` : ''}${items.length ? `<ul>${items.map(row).join('')}</ul>` : status ? '' : '<p>目前沒有通知。</p>'}
${next ? '<button type="button" class="subtle" data-older>載入較舊通知</button>' : ''}${pushStatus ? `<p role="status">${esc(pushStatus)}</p>` : ''}${devicePush.view()}`;
  }

  // 重新讀取最新一頁；已載入的較舊通知收合，需要時再載入。
  async function load() {
    const data = await api('');
    items = data.items;
    next = data.next;
    showUnread(data.unread);
    render();
  }

  function close() {
    panel.hidden = true;
    button.setAttribute('aria-expanded', 'false');
  }

  async function open() {
    panel.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    if (!items.length) render('正在載入…');
    pushStatus = '';
    try { await load(); } catch (error) { failed(error); return; }
    await showPush();
  }

  // 推播設定另外載入，失敗不影響通知清單。
  async function showPush() {
    try { await devicePush.load(); } catch { return; }
    if (!panel.hidden) render();
  }

  function failed(error) {
    if (error.status === 401) refresh();
    else render('暫時無法連線，請稍後再試。');
  }

  async function markRead(body) {
    const result = await api('/read', body);
    const now = new Date().toISOString();
    items = items.map(item => !item.read_at && (item.id === body.id || item.id <= body.through) ? { ...item, read_at: now } : item);
    showUnread(result.unread);
    render();
  }

  button.addEventListener('click', () => panel.hidden ? open() : close());
  panel.addEventListener('click', async event => {
    const link = event.target.closest('[data-open]');
    if (link) {
      // 不擋住換頁；keepalive 讓請求在離開頁面後仍會送出。
      const id = Number(link.dataset.open);
      if (items.some(item => item.id === id && !item.read_at)) api('/read', { id }).catch(() => {});
      return;
    }
    const target = event.target.closest('button');
    if (!target) return;
    target.disabled = true;
    if (target.dataset.push) {
      pushStatus = '';
      try { await devicePush.run(target.dataset.push); } catch (error) { pushStatus = error.message || '推播設定失敗，站內通知不受影響。'; }
      await showPush();
      return;
    }
    try {
      if (target.dataset.read) await markRead({ id: Number(target.dataset.read) });
      else if (target.hasAttribute('data-read-all')) await markRead({ through: items[0].id });
      else if (target.hasAttribute('data-older')) {
        const older = await api('?before=' + next);
        items = [...items, ...older.items];
        next = older.next;
        render();
      }
    } catch (error) { failed(error); }
  });
  document.addEventListener('click', event => { if (!panel.hidden && !event.composedPath().includes(root)) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { close(); button.focus(); } });
  document.addEventListener('rp:session', ({ detail }) => {
    if (detail === '/logout') devicePush.forget().catch(() => {});
    refresh();
  });
  navigator.serviceWorker?.addEventListener('message', ({ data }) => {
    if (data?.type !== 'notifications.open') return;
    openRequested = true;
    if (root.hidden) location.assign('/home?notifications=1');
    else refresh();
  });
  document.addEventListener('rp:realtime', ({ detail }) => { if (['notifications.changed', 'realtime.open', 'realtime.failed', 'realtime.revoked'].includes(detail.type)) refresh(); });
  // 沒有即時連線時的補查：回到畫面且距上次超過 1 分鐘才查，不定時輪詢。
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - checkedAt > 60000) refresh(); });
  refresh();
})();
