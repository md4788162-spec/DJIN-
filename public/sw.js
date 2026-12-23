/* Radar Match — Service Worker for Web Push Notifications */
self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    const text = event.data ? event.data.text() : '';
    payload = { title: 'Radar Match · VIP Élite', body: text || 'Nouvelle mise à jour disponible.' };
  }

  const title = payload.title || 'Radar Match · VIP Élite';
  const options = {
    body: payload.body || 'Consultez les pronostics et résultats du jour.',
    icon: payload.icon || '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg',
    badge: payload.badge || '/assets/aistudio/IMG_20261202_041656_415_02936184.jpg',
    tag: payload.tag || 'radar-match-vip',
    renotify: Boolean(payload.renotify),
    data: {
      url: payload.url || '/?tab=vip',
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || '/?tab=vip';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.postMessage({ type: 'PUSH_NAVIGATE', url: targetUrl });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
