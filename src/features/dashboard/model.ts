// Dashboard logic: what to build next, which queues to keep full and the celebration timer of each planned village.
import { APO, bldPlan, fLv, isSkip, stepDone, type BVillage, type Queue, type Step } from '../builder/plan';
import type { BState } from '../builder/state';
import { PLACE_NAME } from '../recruit/model';

export const extraOf = (s: BState, v: BVillage) => (s.apo?.at === v.id ? APO[Math.min(5, Math.max(1, s.apo.lvl)) - 1].extra : 0);
/** the first n steps that are neither built nor skipped, and how many are left in all */
export function nextSteps(v: BVillage, extra: number, n = 2): { next: Step[]; left: number } {
  const open = bldPlan(v, extra).filter(s => !stepDone(v, s) && !isSkip(v, s));
  return { next: open.slice(0, n), left: open.length };
}
/** "3 of 6 to go" for a step that raises all fields of a type */
export const fieldsLeft = (v: BVillage, s: Step) => {
  if (s.k !== 'f' || s.one) return null;
  const a = fLv(v, s.t); return { left: a.filter(l => l < s.lvl).length, of: a.length };
};

export const QUEUE_NAME: Record<Queue, string> = { ...PLACE_NAME, h: 'Hospital' };
const BUILT: Record<Queue, string> = { b: 'bar', s: 'sta', w: 'ws', gb: '', gs: '', h: 'hos' };
/** queues to keep full: what was picked, else by role from the buildings that stand */
export function queuesOf(v: BVillage): Queue[] {
  if (v.queue) return v.queue;
  const want: Queue[] = v.role === 'off' ? ['b', 's', 'w'] : v.role === 'def' ? ['b', 's'] : [];
  const q = want.filter(p => +v.b[BUILT[p]] > 0);
  return want.length && v.train?.h != null ? [...q, 'h'] : q;   // the hospital only where its queue is known
}

/** the queues to show: the ones to keep full, and any other that is running */
export const shownQueues = (v: BVillage, now: number): Queue[] => {
  const q = queuesOf(v), run = (Object.keys(v.train ?? {}) as Queue[]).filter(p => (v.train?.[p] ?? 0) > now && !q.includes(p));
  return [...q, ...run];
};

/** "7:30:12" (h:mm:ss), "7:30" (h:mm) or "7h 30m" → milliseconds; null when it can't be read or isn't between 0 and 7 days */
export function parseSpan(t: string): number | null {
  const c = /^\s*(\d{1,3}):([0-5]\d)(?::([0-5]\d))?\s*$/.exec(t), h = /^\s*(?:(\d{1,3})\s*h)?\s*(?:(\d{1,4})\s*m(?:in)?)?\s*$/i.exec(t);
  const s = c ? +c[1] * 3600 + +c[2] * 60 + +(c[3] ?? 0) : h && (h[1] || h[2]) ? +(h[1] ?? 0) * 3600 + +(h[2] ?? 0) * 60 : 0;
  return s > 0 && s <= 7 * 86400 ? s * 1000 : null;
}
/** sets the timer; the length is remembered from a start, not from a correction while one is running */
export const setFest = (v: BVillage, ms: number, now: number, next?: { cp: number; len: number }) => {
  const end = now + ms;
  v.fest = { end, len: v.fest && v.fest.end > now ? Math.max(v.fest.len, ms) : ms, ...(next ? { q: [{ at: end, end: end + next.len, cp: next.cp }] } : {}) };
};
/** when the last celebration ends, the queued ones included */
export const festEnd = (f: { end: number; q?: { end: number }[] }) => Math.max(f.end, ...(f.q ?? []).map(x => x.end));
