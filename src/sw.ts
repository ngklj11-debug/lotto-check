/// <reference lib="webworker" />
import { CacheableResponsePlugin } from 'workbox-cacheable-response';
import { clientsClaim } from 'workbox-core';
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst } from 'workbox-strategies';
import { fetchDraws } from './data/drawSource';
import { markAnnounced, nextAnnouncement, SYNC_TAG } from './data/notify';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: { url: string; revision: string | null }[] };

/** OCR 파일을 교체하면 숫자를 올린다 */
const OCR_CACHE = 'ocr-v1';

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
clientsClaim();
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html')));
registerRoute(({ url }) => url.origin === self.location.origin && url.pathname.includes('/ocr/'), new CacheFirst({ cacheName: OCR_CACHE, plugins: [new CacheableResponsePlugin({ statuses: [200] })] }));

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('ocr-') && k !== OCR_CACHE).map((k) => caches.delete(k)))));
});

// 사용자가 업데이트를 누른 뒤에만 새 버전으로 바꾼다
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') void self.skipWaiting();
});

async function announce(): Promise<void> {
  await fetchDraws([0, 2000]);
  const news = await nextAnnouncement();
  if (!news) return;
  await self.registration.showNotification(`${news.round}회 추첨 결과`, { body: news.body, icon: 'icons/icon-192.png', tag: 'draw-result' });
  await markAnnounced(news.round);
}

self.addEventListener('periodicsync', ((event: ExtendableEvent & { tag: string }) => {
  if (event.tag === SYNC_TAG) event.waitUntil(announce());
}) as EventListener);

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((list) => (list[0] ? list[0].focus() : self.clients.openWindow('./#/home'))),
  );
});
