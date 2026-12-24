// Reminders: some minutes before each send you tick, a banner in the page with a short sound, and a system
// notification when the browser allows it. They run on every tab while the page is open.
import { notifications } from '@mantine/notifications';
import { useEffect } from 'react';
import { set, type Tab } from '../../app/store';
import { useWorld } from '../../data/worldIndex';
import { hms } from '../../lib/format';
import { sendRows, timesOf, unitTxt, type SendRow } from './model';
import { remLead, useAttack, useRemind } from './state';

export const remId = (r: SendRow) => r.s.k + '@' + r.lid;
export const canNotify = () => 'Notification' in window;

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

/** Banner and sound always; a system notification when allowed. `report` hears what happened to the system notification; a click opens `tab`. */
export function remShow(title: string, body: string, tag: string, report?: (t: string) => void, tab: Tab = 'attacks') {
  notifications.show({ title: '🔔 ' + title, message: body, autoClose: false, color: 'orange', withBorder: true, style: { whiteSpace: 'pre-line', cursor: 'pointer' },
    onClick: () => set({ tab }) });
  beep();
  const say = (t: string) => report?.(t);
  if (!canNotify()) { say('This browser has no system notifications; the banner and sound are used.'); return; }
  if (Notification.permission !== 'granted') { say(`System notifications are not allowed for this site (${Notification.permission}); the banner and sound are used.`); return; }
  let shown = false;
  try {
    const n = new Notification(title, { body, tag: tag + '-' + Date.now(), requireInteraction: true });
    n.onshow = () => { shown = true; say('The browser sent the system notification. If you did not see it, the operating system hid it: on a Mac open System Settings → Notifications → your browser → Allow notifications (alert style "Persistent" keeps it on screen), and turn off Focus / Do Not Disturb.'); };
    n.onerror = () => say('The browser refused the system notification; the banner and sound still work.');
    n.onclick = () => { window.focus(); set({ tab }); n.close(); };
    setTimeout(() => { if (!shown) say("No confirmation from the browser that the system notification was shown. Check the browser's and the operating system's notification settings; the banner and sound still work."); }, 2500);
  } catch (err) { say(`System notifications are not available here (${(err as Error)?.message ?? err}), for example on Android. The banner and sound are used.`); }
}

const done = new Set<string>();   // reminded in this page only: after a reload a send that is still due reminds again
let oldTitle = '';

/** Checks every 2 s for ticked sends that are due; mounted once in the shell. */
export function useReminders() {
  const w = useWorld();
  useEffect(() => {
    const check = () => {
      const rem = useRemind.getState(); if (!rem.on.length) return;
      const atk = useAttack.getState().atk, on = new Set(rem.on), now = Date.now(), lead = remLead(rem) * 60000, { srv } = timesOf(atk.tz), due: SendRow[] = [];
      for (const r of sendRows(w, atk)) {
        if (r.send == null || !on.has(remId(r))) continue;
        const key = remId(r) + '#' + r.send;
        if (done.has(key) || now < r.send - lead || now >= r.send) continue;
        done.add(key); due.push(r);
      }
      for (const r of due) {
        const m = Math.max(0, Math.round((r.send! - now) / 60000));
        remShow(`${atk.mode === 'defence' ? 'Support' : r.kind.toUpperCase()} send in ${m} min · ${srv(r.send!, true).slice(11)}`,
          `From ${r.A.name} (${r.a[0]}|${r.a[1]}) to ${r.T.name} (${r.t[0]}|${r.t[1]})\n${unitTxt(w, r.a)} · travel ${hms(r.tr)} · lands ${srv(r.land!, true).slice(11)}${r.A.player ? ' · ' + r.A.player : ''}`, remId(r));
      }
      if (due.length && !oldTitle) { oldTitle = document.title; document.title = '🔔 Send soon · ' + oldTitle; setTimeout(() => { document.title = oldTitle; oldTitle = ''; }, 60000); }
    };
    check();
    const t = setInterval(check, 2000);
    return () => clearInterval(t);
  }, [w]);
}
