// TravAtlas service worker: shows the reminders the service sends while the app is closed and adds them to the history, opens the right page on a click, and keeps
// the app's own files so it opens without a connection. Village texts arrive encrypted; the key is in this browser only.
const CACHE = 'travatlas-1', KEEP = 80;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

function kept(k) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('travatlas', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error);
    o.onsuccess = () => { const r = o.result.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => { o.result.close(); ok(r.result); }; r.onerror = () => no(r.error); };
  });
}
/** the history of the Notifications page (src/reminders/history.ts); the app may have added the same reminder already */
function remember(x) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('travatlas', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error);
    o.onsuccess = () => {
      const t = o.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'), r = s.get('history');
      r.onsuccess = () => { const l = r.result ?? []; if (x.id === 'test' || !l.some(n => n.id === x.id)) s.put([x, ...l.filter(n => n.id !== x.id)].sort((a, b) => b.at - a.at), 'history'); };
      t.oncomplete = () => { o.result.close(); new BroadcastChannel('travatlas-history').postMessage(1); ok(); }; t.onerror = () => no(t.error);
    };
  });
}
/** on a computer a notification goes away by itself, on a phone it waits: there it is often seen only later */
const SHOWN = 10000, later = ms => new Promise(ok => setTimeout(ok, ms));
async function close(tag) { for (const n of await self.registration.getNotifications({ tag })) n.close(); }
self.addEventListener('message', e => { if (e.data?.ta === 'close') e.waitUntil(later(SHOWN).then(() => close(e.data.id))); });
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function read(text) {
  const b = unb64(text), key = await kept('key');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12))));
}
self.addEventListener('push', e => e.waitUntil((async () => {
  // a push must always show something, or the browser takes the permission away
  const x = await read(e.data.text()).catch(() => ({ id: 'unread', title: 'TravAtlas reminder', body: 'Open TravAtlas to see it.' }));
  await self.registration.showNotification(x.title, { body: x.body, tag: x.id, icon: './icon-192.png', badge: './badge-96.png', data: { world: x.world, tab: x.tab } });
  if (x.id !== 'unread') await remember({ id: x.id, at: x.at ?? Date.now(), title: x.title, body: x.body, world: x.world, tab: x.tab, kind: x.kind }).catch(() => {});
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ ta: 'pushed' });
  // not waited for: a push that ends with nothing on the screen makes the browser show a message of its own
  if ((await kept('home').catch(() => '')) !== 'app') void later(SHOWN).then(() => close(x.id));
})()));
const PHONE = /Android|iPhone|iPad|iPod/.test(navigator.userAgent), within = (p, ms) => Promise.race([p, later(ms).then(() => { throw new Error('no answer'); })]);
function keep(k, v) {
  return new Promise((ok, no) => {
    const o = indexedDB.open('travatlas', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error);
    o.onsuccess = () => { const t = o.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => { o.result.close(); ok(); }; t.onerror = () => no(t.error); };
  });
}
self.addEventListener('notificationclick', e => {
  e.notification.close(); const { world } = e.notification.data ?? {}, tab = 'notifications';
  // an iPhone may open the app at its start page and lose messages to an app that sleeps: the app also looks for this note (Companion.tsx)
  const note = keep('tapped', Date.now()).catch(() => {});
  e.waitUntil((async () => {
    const home = await within(kept('home'), 1000).catch(() => undefined), app = home ? home === 'app' : PHONE;
    const url = new URL(app ? './app.html#notifications' : `./${world ? `?w=${encodeURIComponent(world)}` : ''}#${tab}`, self.registration.scope).href;
    const all = await within(self.clients.matchAll({ type: 'window', includeUncontrolled: true }), 1000).catch(() => []), open = all.find(c => new URL(c.url).pathname.endsWith('/app.html') === app);
    if (open) {
      open.postMessage({ ta: 'open', world, tab });
      // an iPhone refuses to focus an app in the background; opening its address brings it to the front
      if (await within(open.focus(), 1500).then(() => true, () => false)) return note;
    }
    await self.clients.openWindow(url).catch(() => {}); return note;
  })());
});

// pages: the newest one when there is a connection, else the kept one. Files under assets/ never change under the same name.
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin || !u.href.startsWith(self.registration.scope)) return;
  const path = u.href.slice(self.registration.scope.length).split(/[?#]/)[0];
  if (r.mode === 'navigate') e.respondWith((async () => {
    const c = await caches.open(CACHE), name = self.registration.scope + path;
    try {
      const got = await fetch(r); if (got.ok) { await c.put(name, got.clone()); e.waitUntil(tidy(c)); } return got;
    } catch (err) { const old = await c.match(name); if (old) return old; throw err; }
  })());
  else if (path.startsWith('assets/')) e.respondWith((async () => {
    const c = await caches.open(CACHE), old = await c.match(r); if (old) return old;
    const got = await fetch(r); if (got.ok) await c.put(r, got.clone()); return got;
  })());
});
async function tidy(c) { const l = (await c.keys()).filter(k => k.url.includes('/assets/')); await Promise.all(l.slice(0, Math.max(0, l.length - KEEP)).map(k => c.delete(k))); }
