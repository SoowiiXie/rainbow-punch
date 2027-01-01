// 共用頁首的通知鈴鐺。未登入時不顯示；登入或登出時由頁面發出 'rp:session' 重新確認。
(() => {
  const root = document.querySelector('[data-notifications]');
  if (!root) return;
  const button = root.querySelector('button');
  const badge = root.querySelector('[data-unread]');
  const panel = root.querySelector('[data-notification-panel]');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  const when = i18nDateTime;
  const localPath = value => /^\/(?![/\\])/.test(value ?? '') ? value : null;
  let items = [];
  let next = null;
  let unread = 0;
  // 每次打開先列最新幾則，避免把下方的推播設定擠掉；按「顯示更多」才展開其餘。
  const previewCount = 10;
  let expanded = false;
  let unreadOnly = false;
  let checkedAt = 0;
  let listStatus = '';
  let request = 0;
  let pushSession = null;
  let pushReady = Promise.resolve();
  let homeReminder = null;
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
    globalThis.rpHeader?.patch({ unread: count });
    badge.hidden = !count;
    badge.textContent = count > 99 ? '99+' : count;
    button.setAttribute('aria-label', count ? t('notifications.notifications_count_unread', { count }) : t('common.notifications'));
  }

  // 導覽與入口的顯示由 shared/navigation.js 切換。
  const announce = viewer => document.dispatchEvent(new CustomEvent('rp:viewer', { detail: viewer }));

  // 只給部分帳號的額外選單：登入狀態有標記才載入它自己的腳本，由它在個人選單補一行。名稱與網址不寫在公用檔案。
  let extra = false;
  function showExtra(name, on) {
    if (on === extra) return;
    extra = on;
    if (on) document.head.append(Object.assign(document.createElement('script'), { src: '/' + name + '.js' }));
    else document.querySelector('[data-extra-link]')?.remove();
  }

  function signedOut() {
    pushSession = null;
    devicePush.reset();
    redrawReminder();
    showExtra('match', false);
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
      const prior = globalThis.rpHeader?.current();
      if (prior && prior.session !== status.session) signedOut();
      globalThis.rpHeader?.update(status);
      root.hidden = false;
      announce(status.viewer);
      document.dispatchEvent(new CustomEvent('rp:account', { detail: status.name }));
      document.dispatchEvent(new CustomEvent('rp:picture', { detail: status.picture ?? null }));
      showExtra('match', status.match === true);
      showUnread(status.unread);
      if (status.realtime) siteRealtime.start();
      if (pushSession !== status.session) {
        if (pushSession !== null) devicePush.reset();
        pushSession = status.session;
        pushReady = devicePush.sync(status.session).catch(() => {});
        void refreshReminder();
      }
      if (openRequested) { openRequested = false; await open(); }
      else if (!panel.hidden) await load();
    } catch { /* 暫時連不上：保留現有畫面，下次再查 */ }
  }

  // 通知內容是事件發生時以繁體中文存下的文字，不回頭翻譯；介面為其他語言時，依事件類型另外標示這則通知是什麼。
  const kinds = {
    'practice.opening': t('notifications.kind_practice_open'), 'practice.signup_opened': t('notifications.kind_practice_open'), 'practice.signup_reopened': t('notifications.kind_practice_open'),
    'practice.closing': t('notifications.kind_practice_closing'), 'practice.deadline_changed': t('notifications.kind_practice_deadline'), 'practice.changed': t('notifications.kind_practice_changed'),
    'practice.cancelled': t('notifications.kind_practice_cancelled'), 'practice.restored': t('notifications.kind_practice_restored'),
    'activity.opening': t('notifications.kind_activity_open'), 'activity.published': t('notifications.kind_activity_open'), 'activity.closing': t('notifications.kind_activity_closing'),
    'activity.changed': t('notifications.kind_activity_changed'), 'activity.cancelled': t('notifications.kind_activity_cancelled'), 'activity.restored': t('notifications.kind_activity_restored'),
    'activity.registration_changed': t('notifications.kind_registration_changed'), 'race.enrolled': t('notifications.kind_race_list'), 'fee.registered': t('notifications.kind_payment'), 'push.test': t('notifications.kind_push_test'),
    'dispatch.published': t('notifications.kind_boat_published'), 'dispatch.changed': t('notifications.kind_boat_changed'), 'notice.published': t('common.team_notice'), 'feedback.received': t('notifications.kind_feedback'), 'member.registered': t('notifications.kind_registered'),
  };
  const kind = item => i18nLanguage() !== 'zh-TW' && kinds[item.type] ? `<span class="notification-kind">${kinds[item.type]}</span>` : '';

  const row = item => {
    const url = localPath(item.target_url);
    const content = `${kind(item)}<strong lang="zh-Hant-TW">${esc(item.title)}</strong>${item.body ? `<span lang="zh-Hant-TW">${esc(item.body)}</span>` : ''}<small>${when(item.created_at)}${item.read_at ? '' : ' ' + t('notifications.unread')}</small>`;
    return `<li${item.read_at ? '' : ' class="unread"'}>${url ? `<a href="${esc(url)}" data-open="${item.id}">${content}</a>` : `<div>${content}</div>`}
${item.read_at ? '' : `<button type="button" class="subtle" data-read="${item.id}">${t('notifications.mark_as_read')}</button>`}</li>`;
  };

  function render(status = '') {
    listStatus = status;
    const filtered = unreadOnly ? items.filter(item => !item.read_at) : items;
    const shown = expanded ? filtered : filtered.slice(0, previewCount);
    const collapsed = shown.length < filtered.length;
    // 未讀總數含尚未載入的較舊通知，這裡扣掉看得到的，讓鈴鐺數字和清單對得起來。
    const hiddenUnread = unread - shown.filter(item => !item.read_at).length;
    const more = collapsed ? '<button type="button" class="subtle" data-more>' + (hiddenUnread > 0 ? t('notifications.show_more_with_unread', { count: hiddenUnread }) : t('notifications.show_more')) + '</button>'
      : next && (!unreadOnly || hiddenUnread > 0) ? '<button type="button" class="subtle" data-older>' + (unreadOnly ? t('notifications.show_more_with_unread', { count: hiddenUnread }) : t('notifications.load_older_notifications')) + '</button>' : '';
    // 「全部已讀」包含沒列出與尚未載入的較舊通知。
    const readAll = unread && items.length ? '<button type="button" class="subtle" data-read-all>' + t('notifications.mark_all_as_read') + '</button>' : '';
    const empty = !unreadOnly ? t('notifications.no_notifications') : unread > 0 ? t('notifications.older_unread') : t('notifications.no_unread');
    const filters = `<div class="notification-actions notification-filters"><button type="button" class="subtle" data-notification-filter="all" aria-pressed="${!unreadOnly}">${t('common.all')}</button><button type="button" class="subtle" data-notification-filter="unread" aria-pressed="${unreadOnly}">${t('notifications.filter_unread', { count: unread })}</button></div>`;
    panel.innerHTML = `<div class="notification-head"><strong>${t('common.notifications')}</strong>${readAll}${devicePush.toggle()}</div>${devicePush.notice()}${filters}
${status ? `<p role="status">${esc(status)}</p>` : ''}${shown.length ? `<ul>${shown.map(row).join('')}</ul>` : status ? '' : '<p>' + empty + '</p>'}
${more ? `<div class="notification-actions">${more}</div>` : ''}${devicePush.view()}`;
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
    expanded = false;
    unreadOnly = false;
    panel.scrollTop = 0;
    if (!items.length) render(t('common.loading'));
    devicePush.clear();
    try { await load(); } catch (error) { failed(error); return; }
    await showPush();
  }

  // 推播設定另外載入，失敗不影響通知清單，只在推播區塊顯示。
  function redrawReminder() {
    if (!homeReminder?.isConnected) return;
    const content = pushSession ? devicePush.reminder() : '';
    if (homeReminder.innerHTML !== content) homeReminder.innerHTML = content;
    homeReminder.hidden = !content;
  }
  const redraw = () => { if (!panel.hidden) render(listStatus); redrawReminder(); };
  async function showPush() {
    const session = pushSession;
    await pushReady;
    if (!session || session !== pushSession) return;
    await devicePush.load();
    if (session === pushSession) redraw();
  }
  async function refreshReminder() {
    if (homeReminder?.isConnected) await showPush();
  }
  async function runPush(target) {
    const session = pushSession;
    if (!session) return;
    target.disabled = true;
    const before = devicePush.enabled();
    const switched = target.classList.contains('push-toggle');
    if (!await devicePush.run(target.dataset.push, redraw) || session !== pushSession) return;
    if (devicePush.enabled() !== before) showPushChange(!before);
    await showPush();
    if (switched && !panel.hidden) panel.querySelector('.push-toggle')?.focus({ preventScroll: true });
  }
  window.rpPushReminder = { mount(target) {
    if (!target || target === homeReminder) return;
    homeReminder = target;
    target.addEventListener('click', event => {
      const pressed = event.target.closest('button');
      if (!pressed || !pushSession) return;
      if (pressed.hasAttribute('data-push-dismiss')) {
        devicePush.dismissReminder();
        redrawReminder();
      } else if (pressed.dataset.push) void runPush(pressed);
    });
    void refreshReminder();
  } };

  // 開關推播後在畫面中央顯示結果，約 2 秒後自己消失，不擋操作。
  let hudTimer;
  function showPushChange(on) {
    document.querySelector('.push-hud')?.remove();
    const hud = document.createElement('div');
    hud.className = 'push-hud';
    hud.setAttribute('role', 'status');
    hud.innerHTML = `${devicePush.icon(on)}<strong>${on ? t('notifications.push_turned_on_now') : t('notifications.push_turned_off_now')}</strong><span>${on ? t('notifications.push_turned_on_note') : t('notifications.push_turned_off_note')}</span>`;
    document.body.append(hud);
    clearTimeout(hudTimer);
    hudTimer = setTimeout(() => hud.remove(), 2400);
  }

  function failed(error) {
    if (error.status === 401) refresh();
    else render(t('notifications.cant_connect_right_now_try_again'));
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
    if (target.dataset.notificationFilter) {
      unreadOnly = target.dataset.notificationFilter === 'unread';
      expanded = false;
      render(listStatus);
      panel.querySelector('[data-notification-filter][aria-pressed="true"]')?.focus({ preventScroll: true });
      return;
    }
    if (target.hasAttribute('data-more')) {
      expanded = true;
      render(listStatus);
      panel.querySelectorAll('li')[previewCount]?.querySelector('a, button')?.focus();
      return;
    }
    target.disabled = true;
    if (target.dataset.push) {
      await runPush(target);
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
    if (detail === '/logout') {
      ++request;
      signedOut();
      devicePush.forget().catch(() => {});
    }
    refresh();
  });
  navigator.serviceWorker?.addEventListener('message', ({ data }) => {
    if (data?.type !== 'notifications.open') return;
    if (localPath(data.url)) return location.assign(data.url);
    openRequested = true;
    if (root.hidden) location.assign('/home?notifications=1');
    else refresh();
  });
  document.addEventListener('rp:realtime', ({ detail }) => { if (['notifications.changed', 'realtime.open', 'realtime.failed', 'realtime.revoked'].includes(detail.type)) refresh(); });
  // 沒有即時連線時的補查：回到畫面且距上次超過 1 分鐘才查，不定時輪詢。
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    redraw(); // 可能剛從手機設定改過通知權限
    void refreshReminder();
    // 停在登入表單時立刻查：App 用 LINE 登入，可能是在另一個瀏覽器完成後切回來。
    if (document.querySelector('.login-line') || Date.now() - checkedAt > 60000) refresh();
  });
  // 返回瀏覽器保留的舊頁面時，另一個帳號已登入就先隱藏舊資料，再重新確認。
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    if (globalThis.rpHeader?.changed()) signedOut();
    refresh();
  });
  const cached = globalThis.rpHeader?.current();
  if (cached) showUnread(cached.unread ?? 0);
  refresh();
})();
