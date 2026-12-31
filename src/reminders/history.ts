// What the reminders said, for the Notifications page. Kept in this browser's IndexedDB and not with the settings, because the service
// worker (public/sw.js, which writes the same entries) can't reach localStorage and adds the ones that come while TravAtlas is closed.
import { useSyncExternalStore } from 'react';
import type { Page } from '../app/pages';
import type { Item, ItemKind } from './doc';

/** at: when it was due · read: seen on the Notifications page · late: due while nothing was running, so it was never announced ·
 *  gone: cleared; the id stays for a while so that the entry doesn't come back */
export interface Note { id: string; at: number; title: string; body: string; world?: string; tab?: Page; kind?: ItemKind; read?: boolean; late?: boolean; gone?: boolean }
const KEEP = 30 * 864e5, MOST = 500;
/** reminders that were due this long ago still get into the history */
const PAST = 7 * 864e5;
const CHANNEL = 'travatlas-history';

export function openDb() {
  return new Promise<IDBDatabase>((ok, no) => {
    const o = indexedDB.open('travatlas', 1); o.onupgradeneeded = () => o.result.createObjectStore('kv'); o.onerror = () => no(o.error); o.onsuccess = () => ok(o.result);
  });
}
/** reads and writes in one go, so tabs and the service worker don't undo each other; f returns null when nothing changes */
async function change(f: (l: Note[]) => Note[] | null) {
  const db = await openDb();
  try {
    await new Promise<void>((ok, no) => {
      const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'), r = s.get('history');
      r.onsuccess = () => { const l = (r.result as Note[] | undefined) ?? [], n = f(l); if (n) s.put(n, 'history'); cache = n ?? l; };
      t.oncomplete = () => ok(); t.onerror = () => no(t.error); t.onabort = () => no(t.error);
    });
  } finally { db.close(); }
  told(); say?.postMessage(1);
}
/** the same reminder: finished builds move up in their list, which gives the others a new id, and a time read again can differ by seconds */
export const same = (a: Note, b: Note) => a.id === b.id || (a.world === b.world && a.title === b.title && Math.abs(a.at - b.at) < 60000 && a.body.split(':')[0] === b.body.split(':')[0]);
/** adds the ones that are not there yet */
export function added(l: Note[], fresh: Note[], now: number): Note[] | null {
  const add: Note[] = []; for (const x of fresh) if (![...l, ...add].some(o => same(o, x))) add.push(x);
  return add.length ? [...add, ...l].filter(x => x.at > now - KEEP).sort((a, b) => b.at - a.at).slice(0, MOST) : null;
}
const noteOf = (i: Item, late: boolean): Note => ({ id: i.id, at: i.at, title: i.title, body: i.body, world: i.world, tab: i.tab, kind: i.kind, ...(late ? { late } : {}) });
export const remember = (fresh: Note[]) => change(l => added(l, fresh, Date.now()));
/** a test takes the place of the one before */
export const rememberTest = (n: Note) => change(l => [n, ...l.filter(x => x.id !== n.id)]);
export const markRead = (ids: Set<string>) => change(l => (l.some(x => ids.has(x.id) && !x.read) ? l.map(x => (ids.has(x.id) ? { ...x, read: true } : x)) : null));
export const clearAll = () => change(l => l.map(x => ({ id: x.id, at: x.at, title: x.title, body: x.body, world: x.world, read: true, gone: true })));
/** true once after a notification was tapped in the last minute (the service worker leaves the time of the tap) */
export async function tapped() {
  const db = await openDb();
  try {
    return await new Promise<boolean>((ok, no) => {
      const t = db.transaction('kv', 'readwrite'), s = t.objectStore('kv'), r = s.get('tapped'); let yes = false;
      r.onsuccess = () => { if (r.result == null) return; yes = Date.now() - (r.result as number) < 60000; s.delete('tapped'); };
      t.oncomplete = () => ok(yes); t.onerror = () => no(t.error);
    });
  } finally { db.close(); }
}
/** a disconnected phone keeps nothing */
export const forget = () => change(() => []);
/** what of these reminders belongs in the history: due, and not longer ago than a week · tell: the ones announced now */
export const pastOf = (items: Item[], tell: Item[], now: number) => items.filter(i => i.at <= now && i.at > now - PAST).map(i => noteOf(i, !tell.includes(i)));

let cache: Note[] = [], started = false;
const listeners = new Set<() => void>(), told = () => { cache = [...cache]; listeners.forEach(f => f()); };
const say = 'BroadcastChannel' in window ? new BroadcastChannel(CHANNEL) : null;
const load = () => { openDb().then(db => { const r = db.transaction('kv').objectStore('kv').get('history'); r.onsuccess = () => { cache = (r.result as Note[] | undefined) ?? []; db.close(); told(); }; r.onerror = () => db.close(); }).catch(() => { /* no storage: no history */ }); };
export const useHistory = () => useSyncExternalStore(cb => {
  if (!started) { started = true; load(); if (say) say.onmessage = load; document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); }); }
  listeners.add(cb); return () => { listeners.delete(cb); };
}, () => cache);
export const unreadOf = (l: Note[]) => l.filter(x => !x.read && !x.gone).length;
