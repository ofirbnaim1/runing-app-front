/* Web Push handlers, pulled into the generated Workbox service worker with importScripts (see vite.config.ts).
 * Payload (JSON, sent by the backend): { title, body, url, tag }.
 * Kept dependency-free and written as a classic script: it runs in the service worker scope only. */

var PUSH_ICON = '/icons/icon-192.png';
var PUSH_FALLBACK_URL = '/';

self.addEventListener('push', function (event) {
  var data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    data = { body: event.data ? event.data.text() : '' };
  }

  var tag = typeof data.tag === 'string' && data.tag ? data.tag : undefined;
  // Browsers (and iOS in particular) require every push to show a notification.
  event.waitUntil(
    self.registration.showNotification(data.title || "Ofir's Running Club", {
      body: data.body || '',
      icon: PUSH_ICON,
      badge: PUSH_ICON,
      dir: 'rtl',
      lang: 'he',
      tag: tag,
      renotify: !!tag,
      data: { url: typeof data.url === 'string' && data.url ? data.url : PUSH_FALLBACK_URL },
    }),
  );
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = new URL((event.notification.data && event.notification.data.url) || PUSH_FALLBACK_URL, self.location.origin);
  // Never navigate to another origin from a notification.
  if (target.origin !== self.location.origin) target = new URL(PUSH_FALLBACK_URL, self.location.origin);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (windows) {
      for (var i = 0; i < windows.length; i += 1) {
        var client = windows[i];
        if (client.url && new URL(client.url).origin === self.location.origin && 'focus' in client) {
          return client.focus().then(function (focused) {
            var win = focused || client;
            if ('navigate' in win) {
              return win.navigate(target.href).catch(function () {
                return self.clients.openWindow(target.href);
              });
            }
            return self.clients.openWindow(target.href);
          });
        }
      }
      return self.clients.openWindow(target.href);
    }),
  );
});
