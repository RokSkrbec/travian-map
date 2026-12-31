// Reminders while TravAtlas is open in a tab: a system notification with a sound, and an entry on the Notifications page. Only where the
// browser may not show system notifications, a popup in the page takes their place.
// Browsers slow down and pause tabs in the background, so this looks at the clock instead of counting, and looks again as soon as the tab
// comes back; what was missed meanwhile is still shown for half an hour. What was shown is remembered for all tabs and after a reload.
import { notifications } from '@mantine/notifications';
import { useEffect } from 'react';
import { pageOf } from '../app/pages';
import { set } from '../app/store';
import { useWorld } from '../data/worldIndex';
import { asDoc, bridge, snapshot } from './bridge';
import { dueNow, itemsOf, type Item } from './doc';
import { noteOf, PAST, remember, rememberTest } from './history';
import { canNotify, enablePush, permission, show, worker } from './push';
import { onSync, startSync, syncState } from './sync';

function beep() {
  try {
    const C = new AudioContext(), t = C.currentTime;
    [0, 0.25, 0.5].forEach(d => {
      const o = C.createOscillator(), g = C.createGain(); o.frequency.value = 880;
      g.gain.setValueAtTime(0.0001, t + d); g.gain.exponentialRampToValueAtTime(0.25, t + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.2);
      o.connect(g).connect(C.destination); o.start(t + d); o.stop(t + d + 0.22);
    });
    setTimeout(() => C.close(), 1500);
  } catch { /* no sound */ }
}
const MAC = /Mac/.test(navigator.platform);
/** the stand-in for a system notification, for as long as one stays */
const popup = (id: string, title: string, message: string) => notifications.show({ id, position: 'top-right', title: '🔔 ' + title, message, autoClose: 10000, color: 'orange', withBorder: true, style: { whiteSpace: 'pre-line', cursor: 'pointer' }, onClick: () => { notifications.hide(id); set({ page: 'notifications' }); } });
/** a test: sound, an entry in the history and a system notification now; returns what happened to that one, in words */
export async function testHere(): Promise<string> {
  const T = 'Test reminder', B = 'Reminders look like this. A click opens Notifications.', instead = () => popup('test', T, B);
  beep(); rememberTest({ id: 'test', at: Date.now(), title: T, body: B }).catch(() => {});
  if (!canNotify()) { instead(); return 'This browser has no system notifications; a popup in the page and the sound are used.'; }
  if (Notification.permission === 'default') await Notification.requestPermission();
  if (Notification.permission !== 'granted') { instead(); return 'System notifications are not allowed for this site. Allow them with the icon left of the address; until then a popup in the page and the sound are used.'; }
  try { await show({ id: 'test', title: T, body: B }); }
  catch (e) { instead(); return `The browser refused the system notification: ${(e as Error).message}`; }
  return `The browser sent a system notification. If you did not see it, the computer hides it: ${MAC ? 'open System Settings → Notifications, choose your browser, turn on Allow notifications, and turn off Focus / Do Not Disturb' : "check your system's notification settings and Do Not Disturb"}.`;
}

const TOLD = 'travatlas-told';
/** marks the ones that were not shown yet and returns them; one tab at a time */
export const claim = (l: Item[], now: number) => navigator.locks.request(TOLD, () => {
  let told: Record<string, number> = {}; try { told = JSON.parse(localStorage.getItem(TOLD) ?? '{}') as typeof told; } catch { /* broken: start over */ }
  const fresh = l.filter(i => !(i.id in told)); if (!fresh.length) return fresh;
  told = Object.fromEntries(Object.entries(told).filter(([, t]) => t > now - 2 * 864e5)); for (const i of fresh) told[i.id] = now;
  try { localStorage.setItem(TOLD, JSON.stringify(told)); } catch { /* full: it may be shown again */ }
  return fresh;
});
let oldTitle = '';
function announce(l: Item[]) {
  const instead = (x: Item[]) => { if (x.length > 3) popup(x[0].id, `${x.length} reminders`, x.slice(0, 3).map(i => i.title).join('\n') + '\n…'); else for (const i of x) popup(i.id, i.title, i.body); };
  Promise.all(l.map(i => show(i).catch(() => false))).then(ok => instead(l.filter((_, k) => !ok[k])));
  beep();
  if (!oldTitle) { oldTitle = document.title; document.title = `🔔 ${l[0].title} · ${oldTitle}`; setTimeout(() => { document.title = oldTitle; oldTitle = ''; }, 60000); }
}

/** mounted once in the shell, whichever tab is open */
export function useReminders() {
  const w = useWorld();
  useEffect(() => {
    const kept = new Set<string>();   // written to the history from here already
    const check = () => {
      bridge(w);
      const now = Date.now(), items = itemsOf(asDoc(snapshot(w, now))), due = dueNow(items, now), past = items.filter(i => i.at <= now && i.at > now - PAST && !kept.has(i.id));
      if (past.length) { for (const i of past) kept.add(i.id); remember(past.map(i => noteOf(i, !due.includes(i)))).catch(() => { /* no storage: no history */ }); }
      if (due.length) claim(due, now).then(l => { if (l.length) announce(l); }).catch(() => {});
    };
    let soon = 0; const later = () => { clearTimeout(soon); soon = window.setTimeout(check, 300); }, back = () => { if (!document.hidden) check(); };
    const said = (e: MessageEvent) => { const d = e.data as { ta?: string; tab?: string }, page = d?.ta === 'open' && d.tab ? pageOf(d.tab) : null; if (page) set({ page }); };
    check(); const t = setInterval(check, 5000), stop = startSync(), quiet = onSync(later);
    window.addEventListener('ta-stored', later); window.addEventListener('storage', later); document.addEventListener('visibilitychange', back); navigator.serviceWorker?.addEventListener('message', said);
    if ('serviceWorker' in navigator) worker().catch(() => {});
    if (permission() === 'granted' && syncState()) enablePush(false).catch(() => {});   // the push address can change
    return () => { clearInterval(t); clearTimeout(soon); stop(); quiet(); window.removeEventListener('ta-stored', later); window.removeEventListener('storage', later); document.removeEventListener('visibilitychange', back); navigator.serviceWorker?.removeEventListener('message', said); };
  }, [w]);
}
