// Arka Ofis — tarayıcı bildirimleri. Panel kapalıyken de çalışır; başka hiçbir isteğe karışmaz, bir şey önbelleğe almaz.
self.addEventListener('push', (e) => {
  let d = {}; try { d = e.data.json(); } catch (x) { /* boş bildirim */ }
  e.waitUntil(self.registration.showNotification(d.baslik || 'Arka Ofis', { body: d.metin || '', icon: 'simge.svg', data: { yol: /^#[a-z]+$/.test(d.yol || '') ? d.yol : '' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close(); const yol = '/' + ((e.notification.data && e.notification.data.yol) || '');
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((l) => { for (const c of l) if (new URL(c.url).origin === location.origin) { c.postMessage({ git: yol.slice(2) }); return c.focus(); } return self.clients.openWindow(yol); }));
});
