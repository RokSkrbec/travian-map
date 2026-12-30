// Reminders while TravAtlas is open in a tab: a banner with a sound, and a system notification when allowed.
// Browsers slow down and pause tabs in the background, so this looks at the clock instead of counting, and looks again as soon as the tab
// comes back; what was missed meanwhile is still shown for half an hour. What was shown is remembered for all tabs and after a reload.
import { notifications } from '@mantine/notifications';
import { useEffect } from 'react';
import { pageOf } from '../app/pages';
import { set } from '../app/store';
import { useWorld } from '../data/worldIndex';
import { CORNER } from './ClearReminders';
import { asDoc, bridge, snapshot } from './bridge';
import { dueNow, itemsOf, type Item } from './doc';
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
/** a test: banner, sound and system notification now; returns what happened to the last one, in words */
export async function testHere(): Promise<string> {
  notifications.show({ id: 'test', position: CORNER, title: '🔔 Test reminder', message: 'Reminders look like this while TravAtlas is open.', color: 'orange', withBorder: true, autoClose: 8000 }); beep();
  if (!canNotify()) return 'This browser has no system notifications; the banner and sound are used.';
  if (Notification.permission === 'default') await Notification.requestPermission();
  if (Notification.permission !== 'granted') return 'System notifications are blocked for this site. Allow them with the icon left of the address; until then only the banner and sound are used.';
  try { await show({ id: 'test', title: 'Test reminder', body: 'System notifications work.', tab: 'home' }); }
  catch (e) { return `The browser refused the system notification: ${(e as Error).message}`; }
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
  for (const i of l) {
    notifications.show({ id: i.id, position: CORNER, title: '🔔 ' + i.title, message: i.body, autoClose: false, color: 'orange', withBorder: true, style: { whiteSpace: 'pre-line', cursor: 'pointer' }, onClick: () => set({ page: i.tab }) });
    show(i).catch(() => {});
  }
  beep();
  if (!oldTitle) { oldTitle = document.title; document.title = `🔔 ${l[0].title} · ${oldTitle}`; setTimeout(() => { document.title = oldTitle; oldTitle = ''; }, 60000); }
}

/** mounted once in the shell, whichever tab is open */
export function useReminders() {
  const w = useWorld();
  useEffect(() => {
    const check = () => {
      bridge(w);
      const now = Date.now(), due = dueNow(itemsOf(asDoc(snapshot(w, now))), now);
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
