'use strict';

// 只處理背景推播。刻意沒有 fetch 事件，也不使用 Cache：不快取頁面、程式或任何 API 回應，部署後立即使用新版。
// 通知文字固定且中性，不讀取推播內容；不得加入隊名、彩虹圖示、姓名、金額或賽事等資訊（可能顯示在鎖定畫面）。
self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', event => { event.waitUntil(self.clients.claim()); });

self.addEventListener('push', event => {
  event.waitUntil(self.registration.showNotification('隊務通知', {
    body: '您有一則新通知，請登入查看。',
    icon: '/app/icon-192.png',
    badge: '/app/badge-96.png',
    lang: 'zh-Hant',
    tag: 'notice',
    renotify: true,
  }));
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
