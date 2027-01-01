// 這台裝置的背景推播：開關是通知面板標題列右角的鈴鐺（toggle），結果顯示在它下面（notice），說明與其他動作在清單下方（view）。
// 只有本人按下鈴鐺或首頁開啟通知才會要求通知權限並安裝 Service Worker。
// 每一步都可能沒有回應（例如已安裝的 App 不跳權限詢問，requestPermission() 也永遠不回覆），所以都有期限，並把進度與結果顯示在畫面上。
const devicePush = (() => {
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  // 通知設定的位置依裝置而不同：iPhone／iPad 主畫面、Android 已安裝的 App，其餘（瀏覽器分頁、電腦安裝）看瀏覽器設定。
  const place = !installed ? 'browser' : apple ? 'apple' : navigator.userAgent.includes('Android') ? 'android' : 'browser';
  const storageKey = 'rp-push-session';
  const permissionHintAfter = 8000;
  const stepLimit = 20000;
  let state = null;
  let loadFailed = false;
  let busy = ''; // 進行中的說明；有值時按鈕停用，也不重新整理狀態，避免取消正在建立的訂閱
  let waiting = false; // 權限詢問遲遲沒有回覆：繼續等，同時顯示指引並可再試一次
  let message = '';
  let near = 'bell'; // 進度與結果寫在剛按的按鈕附近：鈴鐺在上面，測試與全部停用在下面
  let attempt = 0;
  let loading = null;
  let manuallyOff = false;
  const preferences = new Map();
  const preferenceKey = () => state?.account_id ? 'rp-push-reminder:' + state.account_id : null;
  function preference(value) {
    const key = preferenceKey();
    if (!key) return null;
    if (value) {
      preferences.set(key, value);
      try { localStorage.setItem(key, value); } catch { /* 本頁仍可記住選擇 */ }
      return value;
    }
    try { return localStorage.getItem(key) ?? preferences.get(key) ?? null; } catch { return preferences.get(key) ?? null; }
  }

  // 顯示給使用者的文字放在 text；code 供回報問題時辨識停在哪一步，不含個資。
  const pushError = (code, text = t('notifications.push_failed_with_code', { code })) => Object.assign(new Error(code), { text });
  const limited = (code, promise) => {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(pushError(code + '-timeout')), stepLimit); })]).finally(() => clearTimeout(timer));
  };

  async function api(path = '', body) {
    const response = await limited('server', fetch('/api/push' + path, { credentials: 'same-origin', cache: 'no-store', ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) }));
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw pushError('server-' + response.status, i18nError(data, t('notifications.couldnt_set_up_push_try_again')));
    return data;
  }
  const current = async () => supported ? (await (await navigator.serviceWorker.getRegistration('/'))?.pushManager.getSubscription()) ?? null : null;
  const remember = value => { try { value ? localStorage.setItem(storageKey, value) : localStorage.removeItem(storageKey); } catch { /* 無法使用儲存空間時，下次再確認一次即可 */ } };
  const remembered = () => { try { return localStorage.getItem(storageKey); } catch { return null; } };

  // 每次換了登入，確認這台裝置的訂閱是否仍屬於目前帳號；不是就取消，避免收到前一位使用者的通知。
  async function sync(session) {
    if (!supported || busy || waiting || remembered() === session) return;
    const mine = attempt;
    const subscription = await limited('subscription', current());
    if (mine !== attempt) return;
    if (subscription) {
      const status = await api('/check', { endpoint: subscription.endpoint });
      if (mine !== attempt) return;
      if (!status.enabled) await limited('subscription', subscription.unsubscribe());
    }
    if (mine === attempt) remember(session);
  }

  // 登出：伺服器已同時移除關聯，這裡取消瀏覽器端的訂閱，並放棄進行中的啟用。
  function reset() {
    attempt++;
    busy = message = '';
    waiting = loadFailed = manuallyOff = false;
    state = loading = null;
  }
  async function forget() {
    reset();
    remember(null);
    await (await current())?.unsubscribe();
  }

  async function read() {
    const mine = attempt;
    const [server, subscription] = await Promise.all([api(), limited('subscription', current())]);
    if (mine !== attempt) return;
    // 以伺服器為準：可能已在別台裝置按「全部停用」。
    const enabled = Boolean(subscription) && (await api('/check', { endpoint: subscription.endpoint })).enabled;
    if (mine !== attempt) return;
    if (subscription && !enabled) await limited('subscription', subscription.unsubscribe());
    if (mine !== attempt) return;
    state = { ...server, enabled: enabled && Notification.permission === 'granted' };
    if (state.enabled) preference('enabled');
    loadFailed = false;
  }
  async function load() {
    if (!supported || busy || waiting) return;
    if (loading) return loading;
    const mine = attempt;
    const pending = read().catch(error => { if (mine === attempt) { loadFailed = true; console.warn('Push status', error?.message); } });
    loading = pending;
    try { await pending; } finally { if (loading === pending) loading = null; }
  }

  // 使用者從手機設定開啟權限後回到畫面，原本的詢問不一定會回覆，所以回來時也檢查一次。
  function askPermission(onWaiting) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(onWaiting, permissionHintAfter);
      const check = () => { if (!document.hidden && Notification.permission !== 'default') done(resolve)(Notification.permission); };
      const done = settle => value => { clearTimeout(timer); document.removeEventListener('visibilitychange', check); settle(value); };
      document.addEventListener('visibilitychange', check);
      Notification.requestPermission().then(done(resolve), done(reject));
    });
  }

  async function enable({ live, progress, wait }) {
    const { key } = state;
    if (Notification.permission !== 'granted') {
      // 必須在點擊當下就要求權限，前面不能有其他等待。
      progress(t('notifications.push_asking_permission'));
      const answer = await askPermission(wait);
      if (!live()) return '';
      if (answer === 'denied') return ''; // view() 會顯示操作指引
      if (answer !== 'granted') return t('notifications.push_not_allowed_yet');
    }
    progress(t('notifications.push_setting_up'));
    const registration = await limited('service-worker', navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }));
    await limited('service-worker-ready', navigator.serviceWorker.ready);
    await (await limited('subscription', registration.pushManager.getSubscription()))?.unsubscribe();
    const applicationServerKey = Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
    const subscription = await limited('subscribe', registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }));
    if (!live()) { await subscription.unsubscribe(); return ''; }
    const { endpoint, keys } = subscription.toJSON();
    let devices;
    try { ({ devices } = await api('/subscribe', { endpoint, keys })); }
    catch (error) { await subscription.unsubscribe(); throw error; }
    if (live()) { state = { ...state, enabled: true, devices }; manuallyOff = false; preference('enabled'); }
    return t('notifications.push_ready_on_device');
  }

  async function disable() {
    const subscription = await limited('subscription', current());
    if (!subscription) { await read(); return ''; }
    const { devices } = await api('/unsubscribe', { endpoint: subscription.endpoint });
    await subscription.unsubscribe();
    state = { ...state, enabled: false, devices };
    manuallyOff = true;
    return ''; // 開關的結果由畫面中央的提示顯示
  }

  async function disableAll() {
    const { devices } = await api('/unsubscribe', { all: true });
    await (await limited('subscription', current()))?.unsubscribe();
    state = { ...state, enabled: false, devices };
    manuallyOff = true;
    return t('notifications.push_turned_off');
  }

  // 伺服器約 10 秒後才送出，讓使用者有時間關閉 App；收件人由登入身分決定。
  const test = () => api('/test', {}).then(({ delay }) => t('notifications.push_test_scheduled', { delay }));

  const actions = { enable, disable, disableAll, test, reload: () => read().then(() => '') };

  // changed：狀態改變時由通知清單重新繪製。回傳 false 表示已被下一次操作或登出取代。
  async function run(action, changed) {
    const mine = ++attempt;
    const live = () => mine === attempt;
    const progress = text => { if (live()) { busy = text; waiting = false; changed(); } };
    const wait = () => { if (live()) { busy = ''; waiting = true; changed(); } };
    message = '';
    near = ['enable', 'disable'].includes(action) ? 'bell' : 'below';
    let result;
    try {
      if (action !== 'enable') progress(t('notifications.push_updating'));
      result = await actions[action]({ live, progress, wait });
    } catch (error) {
      console.warn('Push ' + action, error?.name, error?.message);
      result = error?.text ?? (error?.name === 'NotAllowedError' ? (Notification.permission === 'denied' ? '' : t('notifications.push_not_allowed_yet')) : pushError(error?.name ?? 'unknown').text);
    }
    if (!live()) return false;
    busy = '';
    waiting = false;
    message = result;
    changed();
    return true;
  }

  const bell = '<path d="M6 10a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 15 6 10Zm4 9.5a2.2 2.2 0 0 0 4 0"/>';
  const icon = on => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${bell}${on ? '<path d="M2.6 8.2A9 9 0 0 1 5 3.6M21.4 8.2A9 9 0 0 0 19 3.6"/>' : '<path class="bell-gap" d="M4 3.5 20.5 20"/><path d="M4 3.5 20.5 20"/>'}</svg>`;
  const action = (name, text, subtle = true) => `<button type="button"${subtle ? ' class="subtle"' : ''} data-push="${name}"${busy ? ' disabled' : ''}>${text}</button>`;
  const others = () => state.devices > (state.enabled ? 1 : 0) ? `<p>${t('notifications.push_on_for_devices_device_on', { devices: state.devices })}${action('disableAll', t('notifications.turn_off_all'))}</p>` : '';
  const escape = value => String(value).replace(/[&<>"']/g, char => '&#' + char.charCodeAt(0) + ';');
  const said = where => near === where && (busy || message) ? `<p class="notification-push-status" role="status">${escape(busy || message)}</p>` : '';
  const usable = () => Boolean(supported && state?.key && Notification.permission !== 'denied');

  // 開關：能開才出現；不支援、未設定、權限被封鎖或還讀不到狀態時不放，由 view() 說明怎麼處理。
  function toggle() {
    if (!usable()) return '';
    const text = state.enabled ? t('notifications.push_turn_off') : t('notifications.push_turn_on');
    return `<button type="button" class="push-toggle" data-push="${state.enabled ? 'disable' : 'enable'}" aria-pressed="${state.enabled}" aria-label="${text}" title="${text}"${busy ? ' disabled aria-busy="true"' : ''}>${icon(state.enabled)}</button>`;
  }

  // 鈴鐺下面：進度、失敗原因、等不到權限時的指引。開啟時一併說明用瀏覽器開啟會露出網址，因為開關不在說明旁邊。
  function notice() {
    if (!usable()) return '';
    const guide = waiting ? '<p class="notification-push-status" role="status">' + { apple: t('notifications.push_no_answer_on_iphone'), android: t('notifications.push_no_answer_in_installed_app'), browser: t('notifications.push_no_answer_in_browser') }[place] + '</p>' + action('enable', t('notifications.push_try_again'), false) : '';
    const address = near === 'bell' && !installed && (busy || waiting || message) ? `<p>${t('notifications.if_enable_directly_in_browser_system')}</p>` : '';
    const content = guide || said('bell');
    return content ? `<div class="notification-push-notice">${content}${address}</div>` : '';
  }

  function view() {
    const section = content => `<section class="notification-push"${busy ? ' aria-busy="true"' : ''}><strong>${t('notifications.push_on_device')}</strong>${usable() ? said('below') : busy || message ? `<p class="notification-push-status" role="status">${escape(busy || message)}</p>` : ''}${content}</section>`;
    if (!supported) return section(apple && !installed
      ? '<p>' + t('notifications.on_iphone_ipad_open_site_in') + '</p>'
      : '<p>' + t('notifications.browser_doesnt_support_push_if_opened') + '</p>');
    if (!state) return loadFailed ? section('<p>' + t('notifications.push_status_unavailable') + '</p>' + action('reload', t('notifications.push_try_again'))) : '';
    if (!state.key) return section('<p>' + t('notifications.push_isnt_available_yet_in_app') + '</p>');
    if (Notification.permission === 'denied') return section('<p>' + { apple: t('notifications.push_blocked_in_installed_app'), android: t('notifications.push_blocked_in_installed_app'), browser: t('notifications.notifications_blocked_allow_them_for_site') }[place] + '</p>' + others());
    return section(state.enabled ? '<p>' + t('notifications.on_turns_off_automatically_when_log') + '</p>' + '<div class="notification-actions">' + action('test', t('notifications.push_send_test')) + '</div>' + others()
      : '<p>' + t('notifications.off_turn_on_get_reminders_even') + `</p><p>${t('notifications.notification_only_says_team_notice_without')}${installed ? '' : t('notifications.if_enable_directly_in_browser_system')}</p>` + others());
  }

  // 首頁只在確認這台裝置可啟用、未啟用且沒有拒絕提醒時顯示；不主動要求權限。
  function reminder() {
    if (loadFailed || !usable() || !state.account_id || state.enabled || manuallyOff || preference() === 'dismissed') return '';
    const returning = preference() === 'enabled';
    return `<section class="home-push-prompt"><div class="home-push-title">${icon(false)}<strong>${returning ? t('notifications.push_reminder_reenable') : t('notifications.push_reminder_title')}</strong></div>
<div class="home-push-actions">${waiting ? '' : action('enable', t('notifications.push_turn_on'), false)}<button type="button" class="subtle" data-push-dismiss${busy || waiting ? ' disabled' : ''}>${t('notifications.push_reminder_dont_ask')}</button></div>${notice()}</section>`;
  }

  return { sync, reset, forget, load, toggle, notice, view, reminder, dismissReminder: () => preference('dismissed'), icon, enabled: () => Boolean(state?.enabled), run, clear: () => { message = ''; } };
})();
