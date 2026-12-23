// 這台裝置的背景推播設定，顯示在通知清單下方。只有按下啟用才會要求通知權限並安裝 Service Worker。
const devicePush = (() => {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const storageKey = 'rp-push-session';
  let state = null;

  async function api(path = '', body) {
    const response = await fetch('/api/push' + path, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(i18nError(data, t('notifications.couldnt_set_up_push_try_again')));
    return data;
  }
  const current = async () => supported ? (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) ?? null : null;
  const remember = value => { try { value ? localStorage.setItem(storageKey, value) : localStorage.removeItem(storageKey); } catch { /* 無法使用儲存空間時，下次再確認一次即可 */ } };
  const remembered = () => { try { return localStorage.getItem(storageKey); } catch { return null; } };

  // 每次換了登入，確認這台裝置的訂閱是否仍屬於目前帳號；不是就取消，避免收到前一位使用者的通知。
  async function sync(session) {
    if (!supported || remembered() === session) return;
    const subscription = await current();
    if (subscription && !(await api('/check', { endpoint: subscription.endpoint })).enabled) await subscription.unsubscribe();
    remember(session);
  }

  // 登出：伺服器已同時移除關聯，這裡取消瀏覽器端的訂閱。
  async function forget() {
    remember(null);
    state = null;
    await (await current())?.unsubscribe();
  }

  async function load() {
    const [server, subscription] = await Promise.all([api(), current()]);
    // 以伺服器為準：可能已在別台裝置按「全部停用」。
    const enabled = Boolean(subscription) && (await api('/check', { endpoint: subscription.endpoint })).enabled;
    if (subscription && !enabled) await subscription.unsubscribe();
    state = { ...server, enabled: enabled && Notification.permission === 'granted' };
  }

  async function enable() {
    // 必須在點擊當下就要求權限，前面不能有其他等待。
    if (await Notification.requestPermission() !== 'granted') return;
    const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
    await navigator.serviceWorker.ready;
    await (await registration.pushManager.getSubscription())?.unsubscribe();
    const applicationServerKey = Uint8Array.from(atob(state.key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
    const { endpoint, keys } = subscription.toJSON();
    try { await api('/subscribe', { endpoint, keys }); }
    catch (error) { await subscription.unsubscribe(); throw error; }
  }

  async function disable() {
    const subscription = await current();
    if (!subscription) return;
    await api('/unsubscribe', { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
  }

  async function disableAll() {
    await api('/unsubscribe', { all: true });
    await (await current())?.unsubscribe();
  }

  const privacy = `<p>${t('notifications.notification_only_says_team_notice_without')}${installed ? '' : t('notifications.if_enable_directly_in_browser_system')}</p>`;
  const others = () => state.devices > (state.enabled ? 1 : 0) ? `<p>${t('notifications.push_on_for_devices_device_on', { devices: state.devices })}<button type="button" class="subtle" data-push="disableAll">${t('notifications.turn_off_all')}</button></p>` : '';
  function view() {
    const section = content => `<section class="notification-push"><strong>${t('notifications.push_on_device')}</strong>${content}</section>`;
    if (!supported) return section(apple && !installed
      ? '<p>' + t('notifications.on_iphone_ipad_open_site_in') + '</p>'
      : '<p>' + t('notifications.browser_doesnt_support_push_if_opened') + '</p>');
    if (!state) return '';
    if (!state.key) return section('<p>' + t('notifications.push_isnt_available_yet_in_app') + '</p>');
    if (Notification.permission === 'denied') return section('<p>' + t('notifications.notifications_blocked_allow_them_for_site') + '</p>' + others());
    return section(state.enabled ? '<p>' + t('notifications.on_turns_off_automatically_when_log') + '</p><button type="button" class="subtle" data-push="disable">' + t('notifications.turn_off_on_device') + '</button>' + others()
      : '<p>' + t('notifications.off_turn_on_get_reminders_even') + '</p>' + privacy + '<button type="button" data-push="enable">' + t('notifications.turn_on_for_device') + '</button>' + others());
  }

  return { sync, forget, load, view, run: action => ({ enable, disable, disableAll })[action]() };
})();
