// System notifications. They go through the service worker (public/sw.js), which also shows the ones the reminder service sends while
// TravAtlas is closed. No "stay on screen" option: Chrome on a Mac sends those through a helper app with a permission of its own, and
// Android has no notifications without a service worker at all.
import type { Page } from '../app/pages';
import { phoneView } from '../lib/phone';
import { SERVICE } from './config';
import { b64, unb64 } from './crypto';
import { openDb } from './history';
import { call, roomKeys, syncState } from './sync';

export const canNotify = () => 'Notification' in window && 'serviceWorker' in navigator;
export const canPush = () => canNotify() && 'PushManager' in window && !!SERVICE;
export const permission = () => (canNotify() ? Notification.permission : 'none' as const);
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const installed = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

let reg: Promise<ServiceWorkerRegistration> | null = null;
/** also called when a page opens, so the first reminder doesn't have to wait for it */
export const worker = () => (reg ??= navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready));

/** what the service worker needs while no page is open: the key for the texts and which page a click opens */
function keep(k: string, v: unknown) {
  return openDb().then(db => new Promise<void>((ok, no) => {
    const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = () => { db.close(); ok(); }; t.onerror = () => no(t.error);
  }));
}
export const keepKey = (key: CryptoKey) => keep('key', key);
export const keepHome = (home: 'app' | 'web') => keep('home', home);

/** on a computer it goes away after 10 seconds; the service worker does that, because timers in a background tab run late */
export async function show(x: { id: string; title: string; body: string; world?: string; tab?: Page }) {
  if (permission() !== 'granted') return false;
  const r = await worker();
  await r.showNotification(x.title, { body: x.body, tag: x.id, icon: './icon-192.png', badge: './badge-96.png', data: { world: x.world, tab: x.tab } });
  if (!phoneView()) r.active?.postMessage({ ta: 'close', id: x.id });
  return true;
}

/** the push address of this browser at the reminder service; asks for permission when `ask` (needs a click) */
export async function enablePush(ask: boolean): Promise<'on' | 'off' | 'denied'> {
  const s = syncState(); if (!canPush() || !s) return 'off';
  if (Notification.permission === 'default' && ask) await Notification.requestPermission();
  if (Notification.permission !== 'granted') return Notification.permission === 'denied' ? 'denied' : 'off';
  const [k, w, { data }] = await Promise.all([roomKeys(s.secret), worker(), call('/key')]), key = data.key as string;
  await keepKey(k.key);
  let sub = await w.pushManager.getSubscription(); const cur = sub?.options.applicationServerKey;
  if (sub && cur && b64(cur) !== key) { await sub.unsubscribe(); sub = null; }   // the service got a new key
  sub ??= await w.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64(key) });
  const j = sub.toJSON(), r = await call(`/room/${k.room}/device`, 'PUT', { endpoint: j.endpoint, p256dh: j.keys?.p256dh, auth: j.keys?.auth }, k.auth);
  if (r.status !== 200) throw new Error(r.status === 404 ? 'the list has not reached the service yet, try again' : `the service answered ${r.status}`);
  return 'on';
}
export const pushOn = async () => canPush() && !!syncState() && Notification.permission === 'granted' && !!(await (await worker()).pushManager.getSubscription());
export async function disablePush() {
  if (!canPush()) return; const sub = await (await worker()).pushManager.getSubscription(), s = syncState();
  if (sub && s) { const k = await roomKeys(s.secret); await call(`/room/${k.room}/device`, 'DELETE', { endpoint: sub.endpoint }, k.auth).catch(() => {}); }
  await sub?.unsubscribe();
}
/** sends a test through the service to every connected device; returns how many it went to */
export async function testPush() {
  const s = syncState(); if (!s) return 0; const k = await roomKeys(s.secret), { seal } = await import('./crypto');
  const r = await call(`/room/${k.room}/test`, 'POST', { c: await seal(k.key, { id: 'test', title: 'Test reminder', body: 'Reminders reach this device.', tab: 'home' }, 256) }, k.auth);
  if (r.status !== 200) throw new Error(`the service answered ${r.status}`); return r.data.sent as number;
}
