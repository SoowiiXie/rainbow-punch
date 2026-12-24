'use strict';

// 只處理背景推播。刻意沒有 fetch 事件，也不使用 Cache：不快取頁面、程式或任何 API 回應，部署後立即使用新版。
// 推播本身沒有內容。收到後用登入身分問本站最新一則是哪一類，只取 type，換成 pushTexts（push-texts.js）的中性文字；
// 不得顯示標題、內文、隊名、彩虹圖示、姓名、金額或賽事名稱（可能出現在鎖定畫面）。問不到、太慢或已登出，一律顯示共用的那句。
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });

const kindOf = type => {
  const [area, name] = type.split('.');
  if (area === 'push') return 'test';
  if (name === 'closing' && ['practice', 'activity'].includes(area)) return area + '_closing';
  return area === 'practice' && !['opening', 'signup_opened', 'signup_reopened'].includes(name) ? 'practice_changed' : area;
};
async function latestKind() {
  const response = await fetch('/api/notifications', { credentials: 'same-origin', cache: 'no-store' });
  const latest = response.ok ? (await response.json()).items?.[0] : null;
  const kind = latest && !latest.read_at ? kindOf(latest.type) : null;
  return kind && Object.hasOwn(pushTexts.kinds, kind) ? kind : null;
}

self.addEventListener('push', event => {
  event.waitUntil((async () => {
    // 每一次推播都一定要顯示通知，否則瀏覽器會停用推播，所以最多等 3 秒。
    const kind = await Promise.race([latestKind().catch(() => null), new Promise(resolve => { setTimeout(resolve, 3000, null); })]);
    await self.registration.showNotification(pushTexts.title, {
      body: kind ? pushTexts.kinds[kind] : pushTexts.any,
      icon: '/app/icon-192.png?v=2',
      badge: '/app/badge-96.png?v=2',
      lang: pushTexts.lang,
      tag: 'notice' + (kind ? '-' + kind : ''), // 同一類只留最新一則，不同類各自保留
      renotify: true,
    });
  })());
});

// 只開啟本站固定頁面；看得到什麼仍由登入身分決定。
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!open) return self.clients.openWindow('/home?notifications=1');
    open.postMessage({ type: 'notifications.open' });
    return open.focus();
  })());
});
