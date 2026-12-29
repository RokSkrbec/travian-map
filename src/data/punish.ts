// Finds players who were probably punished by the game staff: a punishment takes about the same share of population from every village at
// once (mostly around a third, sometimes less), while catapults hit some villages hard and others not at all.
import type { DayRow } from './world';

/** likely: nearly every village lost about the same share · otherwise every village lost something, but unevenly or little */
export interface Punish {
  day: string; pid: number; name: string; ally: string;   // alliance: on the day before
  likely: boolean;
  typ: number;                        // the middle of the villages' losses (share, 0–1)
  was: number; now: number;           // population of the villages below
  v: { x: number; y: number; name: string; was: number; now: number; loss: number }[];   // held on both days, biggest loss first
}
/** by account, not by tribe: saved days carry today's tribes, and a village can have become a Natar one since */
const NATARS = 1;
/** likely needs: this share of villages down (someone may already have rebuilt one past its old size) and close to the middle loss */
const MOST = 0.75;
const CLOSE = 0.07, CLOSE_2 = 0.05;   // how close, for two villages closer as they prove less; small losses have to match better too:
const CLOSE_REL = 0.4;                // at most this part of the middle loss
const MIN = 0.08;                     // smaller even losses also come from demolishing
const MIN_ALL = 0.03;                 // possible: the whole population fell at least this much

/** a, b: the rows of two snapshots, one after the other; day: the date of b. Players with a single village can't be judged */
export function punishedOn(a: Iterable<DayRow>, b: Iterable<DayRow>, day: string): Punish[] {
  const old = new Map<string, DayRow>(), by = new Map<number, [DayRow, DayRow][]>(), out: Punish[] = [];
  for (const r of a) old.set(r[1] + '|' + r[2], r);
  for (const r of b) {
    const o = old.get(r[1] + '|' + r[2]); if (!o || o[3] !== r[3] || r[3] === NATARS || !o[5]) continue;   // new or conquered
    const l = by.get(r[3]); if (l) l.push([o, r]); else by.set(r[3], [[o, r]]);
  }
  for (const [pid, l] of by) {
    const n = l.length, down = l.filter(([o, r]) => r[5] < o[5]).length; if (n < 2 || down < MOST * n) continue;
    const v = l.map(([o, r]) => ({ x: r[1], y: r[2], name: r[6], was: o[5], now: r[5], loss: (o[5] - r[5]) / o[5] })).sort((p, q) => q.loss - p.loss);
    const typ = (v[(n - 1) >> 1].loss + v[n >> 1].loss) / 2, was = v.reduce((s, x) => s + x.was, 0), now = v.reduce((s, x) => s + x.now, 0);
    const near = (c: number) => Math.min(c, CLOSE_REL * typ);
    const likely = typ >= MIN && (n === 2 ? down === 2 && v[0].loss - v[1].loss <= near(CLOSE_2) : v.filter(x => Math.abs(x.loss - typ) <= near(CLOSE)).length >= MOST * n);
    if (!likely && (down < n || was - now < MIN_ALL * was)) continue;
    out.push({ day, pid, name: l[0][1][7], ally: l[0][0][8], likely, typ, was, now, v });
  }
  return out;
}
