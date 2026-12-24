// Celebration reminders: a banner with a sound, and a system notification when allowed, when a celebration set on the
// Dashboard ends (or some minutes before). Runs on every tab while the page is open.
import { useEffect } from 'react';
import { readStored, writeStored } from '../../data/storage';
import { remShow } from '../attacks/reminders';
import { festEnd } from './model';

export interface DashSettings { remind: boolean; lead: number; told: Record<string, number> }
export const loadDash = (raw: unknown): DashSettings => {
  const r = (raw ?? {}) as Partial<DashSettings>;
  return { remind: r.remind ?? true, lead: Math.max(0, Math.min(120, Math.round(+(r.lead ?? 0)) || 0)), told: r.told ?? {} };
};
interface Timed { id: string; name: string; fest?: { end: number; q?: { end: number }[] } }
const LATE = 30 * 60000;   // older ones only show on the Dashboard

/** the celebrations to remind of now */
export const dueFests = (v: Timed[], d: DashSettings, now: number) => !d.remind ? []
  : v.filter(x => x.fest && d.told[x.id] !== festEnd(x.fest) && now >= festEnd(x.fest) - d.lead * 60000 && now < festEnd(x.fest) + LATE);

export function useFestReminders() {
  useEffect(() => {
    const check = () => {
      const v = readStored<{ v?: Timed[] }>('builder', {})?.v ?? [];
      if (!v.some(x => x.fest)) return;
      const d = loadDash(readStored<unknown>('dash', null)), now = Date.now(), due = dueFests(v, d, now);
      if (!due.length) return;
      const told = Object.fromEntries(Object.entries(d.told).filter(([id]) => v.some(x => x.id === id)));
      for (const x of due) told[x.id] = festEnd(x.fest!);
      writeStored('dash', { ...d, told });
      const m = Math.round((Math.min(...due.map(x => festEnd(x.fest!))) - now) / 60000);
      remShow(m > 0 ? `Celebration ends in ${m} min` : due.length > 1 ? 'Celebrations ended' : 'Celebration ended', `${due.map(x => x.name).join(', ')}\nStart the next one`, 'fest', undefined, 'dashboard');
    };
    check();
    const t = setInterval(check, 5000);
    return () => clearInterval(t);
  }, []);
}
