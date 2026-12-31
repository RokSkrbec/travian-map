// Keeps the timer list in step between your devices through the reminder service, and tells the service when to send what.
// The service sees times and encrypted text, never villages or names.
import { useSyncExternalStore } from 'react';
import { SERVICE } from './config';
import { codeKey, keysOf, newCode, newSecret, open, seal, type Keys } from './crypto';
import { LATE, hash, itemsOf, merge, prune, type Doc } from './doc';
import { giveBack } from './own';
import { keepKey } from './push';

/** main: this browser holds the Village builder the list comes from · ver: the version at the service · base: see bridge.ts */
export interface SyncState { secret: string; main: boolean; ver: number; doc: Doc; base: Record<string, string>; ok: number; err: string }
const KEY = 'travatlas-sync';   // not part of a settings backup: it holds the secret
let cache: { raw: string | null; s: SyncState | null } = { raw: null, s: null };
export function syncState(): SyncState | null {
  let raw: string | null = null; try { raw = localStorage.getItem(KEY); } catch { /* blocked */ }
  if (raw !== cache.raw) { let s: SyncState | null = null; try { s = raw ? JSON.parse(raw) as SyncState : null; } catch { /* broken: as if not connected */ } cache = { raw, s: s?.secret ? s : null }; }
  return cache.s;
}
const listeners = new Set<() => void>(), told = () => listeners.forEach(f => f());
export function writeSync(s: SyncState | null) { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); told(); }
/** calls f whenever the list changed in this tab; returns how to stop */
export const onSync = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };
const patch = (f: (s: SyncState) => Partial<SyncState>) => { const s = syncState(); if (s) writeSync({ ...s, ...f(s) }); };
export const useSync = () => useSyncExternalStore(cb => {
  const st = (e: StorageEvent) => { if (e.key === KEY) cb(); };
  listeners.add(cb); window.addEventListener('storage', st); return () => { listeners.delete(cb); window.removeEventListener('storage', st); };
}, syncState);

let keys: { secret: string; k: Promise<Keys> } | null = null;
export const roomKeys = (secret: string) => { if (keys?.secret !== secret) keys = { secret, k: keysOf(secret) }; return keys.k; };
export async function call(path: string, method = 'GET', body?: unknown, auth?: string) {
  const r = await fetch(SERVICE + path, { method, headers: { ...(auth ? { authorization: 'Bearer ' + auth } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20000) });
  return { status: r.status, data: r.headers.get('content-type')?.includes('json') ? await r.json() as Record<string, unknown> : {} };
}

/** changes entries of the list on this device and sends them on; a value of null deletes */
export function change(entries: Record<string, unknown>) {
  const t = Date.now();
  patch(s => ({ doc: { ...s.doc, ...Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, { t: Math.max(t, (s.doc[k]?.t ?? 0) + 1), v }])) } }));
  soon();
}
let timer = 0;
export const soon = (ms = 800) => { clearTimeout(timer); timer = window.setTimeout(() => { sync().catch(() => {}); }, ms); };

/** fetches, merges and, when this device knows something newer, sends. One tab at a time. */
export const sync = () => navigator.locks.request('travatlas-sync', async () => {
  const start = syncState(); if (!start || !SERVICE) return;
  try {
    const k = await roomKeys(start.secret);
    for (let i = 0; i < 4; i++) {
      const got = await call(`/room/${k.room}`, 'GET', undefined, k.auth);
      if (got.status !== 200 && got.status !== 404) throw new Error(got.status === 403 ? 'the service refused this device' : `the service answered ${got.status}`);
      const ver = got.status === 200 ? got.data.ver as number : 0, there = got.status === 200 ? await open<Doc>(k.key, got.data.doc as string) : {};
      const s = syncState(); if (!s || s.secret !== start.secret) return;   // disconnected meanwhile
      const now = Date.now(), doc = prune(merge(s.doc, there), now);
      if (JSON.stringify(sorted(doc)) !== JSON.stringify(sorted(s.doc))) writeSync({ ...s, doc });
      if (got.status === 200 && JSON.stringify(sorted(doc)) === JSON.stringify(sorted(prune(there, now)))) { patch(() => ({ ver, ok: now, err: '' })); return; }
      const items = await Promise.all(itemsOf(doc).filter(x => x.at > now - LATE).slice(0, 300).map(async x => ({ id: hash(k.salt + x.id), at: x.at, c: await seal(k.key, { id: x.id, title: x.title, body: x.body, world: x.world, tab: x.tab, kind: x.kind, at: x.at }, 256) })));
      const put = await call(`/room/${k.room}`, 'PUT', { ver, doc: await seal(k.key, doc, 0, true), items }, k.auth);
      if (put.status === 200) { patch(() => ({ ver: put.data.ver as number, ok: Date.now(), err: '' })); return; }
      if (put.status !== 409) throw new Error(`the service answered ${put.status}`);   // 409: another device was quicker, so look again
    }
    throw new Error('other devices kept changing the list');
  } catch (e) { patch(() => ({ err: e instanceof TypeError || (e as Error).name === 'TimeoutError' ? 'no connection to the service' : (e as Error).message })); throw e; }
});
const sorted = (d: Doc) => Object.entries(d).sort(([a], [b]) => (a < b ? -1 : 1));

/** while the page is open: when it comes back to the front, when another tab changed something, and every minute */
export function startSync() {
  const go = () => { if (syncState() && !document.hidden) soon(50); };
  go(); const t = setInterval(go, 60000); document.addEventListener('visibilitychange', go); window.addEventListener('online', go);
  return () => { clearInterval(t); document.removeEventListener('visibilitychange', go); window.removeEventListener('online', go); };
}

/** this browser becomes the one the list comes from */
export function connectMain() { if (!syncState()) writeSync({ secret: newSecret(), main: true, ver: 0, doc: {}, base: {}, ok: 0, err: '' }); soon(0); }
/** a code for another device, good for 10 minutes and one use */
export async function offerCode() {
  const s = syncState(); if (!s) throw new Error('not connected');
  for (let i = 0; i < 3; i++) {
    const code = newCode(), r = await call(`/pair/${code.slice(0, 4)}`, 'PUT', { c: await seal(await codeKey(code), { secret: s.secret }) });
    if (r.status === 200) return code; if (r.status !== 409) throw new Error(`the service answered ${r.status}`);
  }
  throw new Error('no free code, try again');
}
/** connects this device with a code from another one */
export async function useCode(code: string) {
  const r = await call(`/pair/${code.slice(0, 4)}`, 'POST', {}); if (r.status === 404) throw new Error('This code is not known. It works once and for 10 minutes; make a new one on the computer.');
  if (r.status !== 200) throw new Error(`The service answered ${r.status}. Try again.`);
  const { secret } = await open<{ secret: string }>(await codeKey(code), r.data.c as string).catch(() => { throw new Error('This code does not fit. Make a new one on the computer.'); });
  await keepKey((await roomKeys(secret)).key);
  writeSync({ secret, main: false, ver: 0, doc: {}, base: {}, ok: 0, err: '' });
  await sync();
}
/** all: also deletes the list and every device at the service */
export async function disconnect(all: boolean) {
  const s = syncState(); if (!s) return; const k = await roomKeys(s.secret);
  if (all) { const r = await call(`/room/${k.room}`, 'DELETE', undefined, k.auth); if (r.status !== 200 && r.status !== 404) throw new Error(`the service answered ${r.status}`); }
  if (!s.main) giveBack();
  writeSync(null);
}
