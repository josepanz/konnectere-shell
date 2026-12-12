// Service worker mínimo para Web Push (se registra sólo si el usuario activa las notificaciones push).
self.addEventListener('push', (event) => {
  let payload;
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { title: 'Notificación', body: event.data ? event.data.text() : '' };
  }
  payload = payload || {};
  const title = payload.title || 'Notificación';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: payload.body || '',
      data: { link: payload.link || '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = (event.notification.data && event.notification.data.link) || '/';
  // Sólo rutas internas: nunca se abre un origen externo desde una notificación.
  const link = typeof raw === 'string' && raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(link);
          return client.focus();
        }
      }
      return self.clients.openWindow(link);
    }),
  );
});
