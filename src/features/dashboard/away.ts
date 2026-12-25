// Going away check: what stops or gets lost in the villages while the player is offline: training queues that run dry,
// celebrations that end, full storage and an empty granary.
// Storage sizes: Travian's own building tables (support.travian.com/articles/33); they don't change with the world's speed.
import type { Village } from '../../data/world';
import { xyKey } from '../../lib/format';
import type { BVillage, Queue } from '../builder/plan';
import type { Res4 } from '../recruit/model';
import { eaten, feedsOf } from '../recruit/crop';
import { estimate, isPlace, queueCosts, type SupplySettings } from '../recruit/supply';
import { active, clockOf, type TradeData } from '../trade/model';
import { festEnd, queuesOf } from './model';

const STORE = [800, 1200, 1700, 2300, 3100, 4000, 5000, 6300, 7800, 9600, 11800, 14400, 17600, 21400, 25900, 31300, 37900, 45700, 55100, 66400, 80000];
/** what one warehouse or granary holds; the levels Apollodorus adds aren't in the tables and count as 20 */
export const storeAt = (lvl: number) => STORE[Math.max(0, Math.min(20, lvl || 0))];

/** a village's stock when it was last read or typed in (null = not known), and what the warehouse and granary hold if known */
export interface Stock { res?: (number | null)[]; at?: number; cap?: (number | null)[] }
export type Stocks = Record<string, Stock>;
export const loadStocks = (raw: unknown): Stocks => (raw && typeof raw === 'object' ? (raw as Stocks) : {});
export const STALE = 12 * 36e5;   // older numbers say too little: resources get spent
export const freshStock = (s: Stock | undefined, now: number) => (s?.res && s.at != null && now - s.at < STALE && s.at <= now + 6e4 ? { res: s.res, at: s.at } : null);
export const capOf = (v: BVillage, s?: Stock): Res4 => { const w = s?.cap?.[0] ?? storeAt(+v.b.wh), g = s?.cap?.[1] ?? storeAt(+v.b.gr); return [w, w, w, g]; };

export interface Flow { at: number; res: number[]; k: 1 | -1 }
/** every trade route delivery that reaches (+) or leaves (−) a village between two times */
export function flows(trd: TradeData, xy: string, from: number, to: number): Flow[] {
  const out: Flow[] = [], cl = clockOf(trd.tz), first = cl.dayStart(from);
  for (const src in trd.v) for (const r of trd.v[src].routes) {
    const mine = src === xy, here = r.to === xy; if (!mine && !here) continue;
    const T = r.travel * 1000, back = Math.ceil(T / 864e5);
    for (const row of r.rows.filter(active)) for (let d = first - back * 864e5; d <= to; d += 864e5) {
      const dep = d + row[4] * 6e4, arr = dep + T;
      if (mine && dep > from && dep <= to) out.push({ at: dep, res: row.slice(0, 4), k: -1 });
      if (here && arr > from && arr <= to) out.push({ at: arr, res: row.slice(0, 4), k: 1 });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export interface Store { now: number; end: number; full: number | null; lost: number; empty: number | null }
/** one resource from its reading to the end of the absence; full, empty and lost only count from `now` on */
export function follow(start: number, at: number, rate: number, cap: number, moves: { at: number; n: number; eat?: boolean }[], now: number, until: number): Store {
  let x = Math.min(start, cap), t = at, lost = 0, full: number | null = null, empty: number | null = null, atNow = x;
  const seen = (when: number) => Math.max(now, when);
  const run = (to: number) => {   // steady production up to a moment
    const raw = x + (rate * (to - t)) / 36e5;
    if (rate > 0 && raw >= cap) { const hit = t + ((cap - x) / rate) * 36e5; if (to > now) { full ??= seen(hit); lost += (rate * (to - seen(hit))) / 36e5; } }
    if (rate < 0 && raw <= 0) { const hit = t + (x / -rate) * 36e5; if (to > now) empty ??= seen(hit); }
    x = Math.max(0, Math.min(cap, raw)); t = to;
  };
  let passed = false;
  for (const m of [...moves.filter(m => m.at > at && m.at <= until), { at: until, n: 0 }]) {
    if (!passed && m.at >= now) { run(Math.max(at, now)); atNow = x; passed = true; }
    run(m.at);
    if (x + m.n > cap && m.at > now) { full ??= m.at; lost += x + m.n - cap; }
    if (x + m.n < 0 && 'eat' in m && m.eat && m.at > now) empty ??= m.at;   // eaten by new troops; a trade route just takes less
    x = Math.max(0, Math.min(cap, x + m.n));
  }
  return { now: atNow, end: x, full, lost, empty };
}

export type Issue =
  | { k: 'queue'; at: number; place: Queue; unit: string; add: number; cost: Res4 }
  | { k: 'fest'; at: number }
  | { k: 'full'; at: number; res: number; lost: number; cap: number }
  | { k: 'starve'; at: number };
export interface AwayVillage { v: BVillage; issues: Issue[]; first: number;
  /** what the extra troops cost together, and what is there now of it (null = stock not known) */
  need: Res4; have: (number | null)[] }
/** queues: kept queues whose time isn't known · stock: villages without a fresh stock · crop: those whose crop balance is only estimated */
export interface Away { list: AwayVillage[]; ok: BVillage[]; unknown: { queues: { v: BVillage; place: Queue }[]; stock: BVillage[]; crop: BVillage[] } }

export function goingAway(list: BVillage[], stocks: Stocks, set: SupplySettings, trd: TradeData, where: Map<string, Village>, speed: number, now: number, until: number): Away {
  const out: Away = { list: [], ok: [], unknown: { queues: [], stock: [], crop: [] } };
  for (const v of list) {
    const issues: Issue[] = [], need: Res4 = [0, 0, 0, 0], costs = queueCosts(v, set, speed);
    for (const place of queuesOf(v)) {
      if (!isPlace(place)) continue;   // an idle hospital is normal
      const c = costs.find(x => x.place === place); if (!c || !c.perDay) continue;
      const end = v.train?.[place];
      if (end == null) { out.unknown.queues.push({ v, place }); continue; }
      if (end >= until) continue;
      const from = Math.max(now, end), add = Math.ceil(((until - from) / 864e5) * c.perDay - 1e-9), cost = c.cost.map(n => Math.round((n * 24 * add) / c.perDay)) as Res4;
      cost.forEach((n, i) => { need[i] += n; });
      issues.push({ k: 'queue', at: from, place, unit: c.unit, add, cost });
    }
    const fest = v.fest ? festEnd(v.fest) : 0;
    if ((v.fest || +v.b.th > 0) && fest < until) issues.push({ k: 'fest', at: Math.max(now, fest) });

    const s = freshStock(stocks[v.id], now), have: (number | null)[] = [null, null, null, null], cap = capOf(v, stocks[v.id]);
    if (!s || s.res.every(n => n == null)) out.unknown.stock.push(v);
    else {
      const on = where.get(v.id), prod = set.v[v.id]?.prod, est = estimate(v, speed, set.gold, on?.pop ?? 0), move = on ? flows(trd, xyKey(on.x, on.y), s.at, until) : [];
      s.res.forEach((n, k) => {
        if (n == null) return;
        const typed = prod?.[k] != null;
        if (k === 3 && !typed) { have[3] = Math.min(n, cap[3]); out.unknown.crop.push(v); return; }   // an estimate doesn't know what the troops eat
        const moves: { at: number; n: number; eat?: boolean }[] = move.map(m => ({ at: m.at, n: m.k * m.res[k] }));
        if (k === 3) {   // troops trained since the crop balance was read eat on top of it
          const feeds = feedsOf(v, set, speed), from = Math.min(now, set.v[v.id]?.at ?? now), dt = 6e5;
          if (feeds.some(q => q.end)) for (let t = s.at + dt; t <= until; t += dt) moves.push({ at: t, n: (-eaten(feeds, from, t - dt / 2) * dt) / 36e5, eat: true });
          moves.sort((a, b) => a.at - b.at);
        }
        const f = follow(n, Math.min(s.at, now), prod?.[k] ?? est[k], cap[k], moves, now, until);
        have[k] = Math.floor(f.now);
        if (f.full != null && f.lost >= 1) issues.push({ k: 'full', at: f.full, res: k, lost: Math.round(f.lost), cap: cap[k] });
        if (k === 3 && f.empty != null) issues.push({ k: 'starve', at: f.empty });
      });
    }
    issues.sort((a, b) => a.at - b.at);
    if (issues.length) out.list.push({ v, issues, first: issues[0].at, need, have }); else out.ok.push(v);
  }
  out.list.sort((a, b) => a.first - b.first);
  return out;
}
