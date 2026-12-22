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
    if (!response.ok) throw new Error(data.error ?? '推播設定失敗，請稍後再試。');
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

  const privacy = `<p>通知只會顯示「隊務通知」，不含隊名、姓名或內容。${installed ? '' : '<strong>直接用瀏覽器啟用時，系統可能在通知上顯示本站網址（網址含隊名英文）</strong>；較在意隱私的話，請先加入主畫面，從「隊務」圖示開啟後再啟用。'}</p>`;
  const others = () => state.devices > (state.enabled ? 1 : 0) ? `<p>你的帳號共有 ${state.devices} 台裝置啟用。<button type="button" class="subtle" data-push="disableAll">全部停用</button></p>` : '';
  function view() {
    const section = content => `<section class="notification-push"><strong>這台裝置的背景推播</strong>${content}</section>`;
    if (!supported) return section(apple && !installed
      ? '<p>iPhone／iPad 請先用 Safari 開啟本站，按「分享」→「加入主畫面」，再從主畫面的「隊務」開啟、登入後啟用（需 iOS 16.4 以上）。</p>'
      : '<p>這個瀏覽器不支援背景推播。LINE 等 App 內開啟的網頁請改用手機瀏覽器；站內通知不受影響。</p>');
    if (!state) return '';
    if (!state.key) return section('<p>背景推播尚未開放，站內通知不受影響。</p>');
    if (Notification.permission === 'denied') return section('<p>已拒絕通知權限。要啟用請先到瀏覽器或手機的通知設定允許本站，再回來重新整理。</p>' + others());
    return section(state.enabled ? '<p>已啟用。登出後會自動停用。</p><button type="button" class="subtle" data-push="disable">停用這台裝置</button>' + others()
      : '<p>未啟用。啟用後，關閉網站也能收到提醒。</p>' + privacy + '<button type="button" data-push="enable">啟用這台裝置</button>' + others());
  }

  return { sync, forget, load, view, run: action => ({ enable, disable, disableAll })[action]() };
})();
