// Crop forecast: the crop balance of each village once the queued troops are trained, and how long it lasts when the queues
// are kept full. Each unit eats from the moment it is trained; Travian's help pages don't say this outright.
import type { BVillage } from '../builder/plan';
import { trainCosts, type SupplySettings, type VPlan } from './supply';

export const H = 36e5;
/** one queue: crop per hour its troops add every hour it runs, and when it runs dry (null = not known) */
export interface Feed { grow: number; end: number | null; kept: boolean }
export const feedsOf = (v: BVillage, set: SupplySettings, speed: number): Feed[] =>
  trainCosts(v, set, speed).map(q => ({ grow: (q.perDay / 24) * q.upkeep, end: v.train?.[q.place] ?? null, kept: q.kept }));

/** crop per hour eaten at time t by troops trained since `from`; keep: from `now` on the kept queues never stop */
export const eaten = (feeds: Feed[], from: number, t: number, keep?: number) => feeds.reduce((n, f) => {
  const end = Math.max(from, f.end ?? 0), run = Math.max(0, Math.min(t, end) - from);
  const more = keep != null && f.kept ? Math.max(0, t - Math.max(keep, Math.min(t, end))) : 0;
  return n + (f.grow * (run + more)) / H;
}, 0);

export interface CropVillage {
  p: VPlan; now: number; done: number;      // crop per hour now, and when the queues as they are have run out
  later: number;                            // after the days ahead with the queues kept full
  zero: number | null;                      // when it goes below zero with the queues kept full (null = not within the horizon)
  empty: number | null; stock: boolean;     // when the granary is empty then, training costs included; stock: is it known
  blind: boolean;                           // a kept queue whose time isn't known: counted as empty now
}
export interface CropForecast { list: CropVillage[]; unknown: VPlan[]; now: number; later: number; zero: number | null }

const LONG = 60;   // days looked ahead for a date
/** first time a falling balance is below zero, to the minute; null when it stays above */
function below(f: (t: number) => number, now: number): number | null {
  const end = now + LONG * 24 * H;
  if (f(now) < 0) return now;
  if (f(end) >= 0) return null;
  let a = now, b = end; while (b - a > 6e4) { const m = (a + b) / 2; if (f(m) < 0) b = m; else a = m; }
  return b;
}

/** stock: crop in the granary now and what it holds, by village id */
export function forecastCrop(plans: VPlan[], set: SupplySettings, speed: number, now: number, days: number, stock: (v: BVillage) => { crop: number; cap: number } | null): CropForecast {
  const until = now + days * 24 * H, known = plans.filter(p => p.typed[3]), curves: ((t: number) => number)[] = [];
  const list = known.map((p): CropVillage => {
    const feeds = feedsOf(p.v, set, speed), from = Math.min(now, set.v[p.v.id]?.at ?? now), base = p.make[3] + p.route[3];
    const asIs = (t: number) => base - eaten(feeds, from, t), keep = (t: number) => base - eaten(feeds, from, t, now);
    curves.push(keep);
    const s = stock(p.v); let empty: number | null = null;
    if (s) {
      let x = Math.min(s.crop, s.cap); const dt = H / 2;
      for (let t = now; t < now + LONG * 24 * H; t += dt) { const flow = ((keep(t + dt / 2) - p.cost[3]) * dt) / H; if (x + flow < 0) { empty = t + (dt * x) / -flow; break; } x = Math.min(s.cap, x + flow); }
    }
    return { p, now: asIs(now), done: asIs(Math.max(now, ...feeds.map(f => f.end ?? 0))), later: keep(until), zero: below(keep, now), empty, stock: !!s, blind: feeds.some(f => f.kept && f.end == null) };
  });
  const all = (t: number) => curves.reduce((n, f) => n + f(t), 0);
  return { list, unknown: plans.filter(p => !p.typed[3]), now: all(now), later: all(until), zero: curves.length ? below(all, now) : null };
}
