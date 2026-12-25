// The cheapest culture points: every building level that could be built now, ranked by resources per culture point a day.
import { addRes, costOf, sumRes, type Res } from '../builder/cost';
import { BLD, FT, bldPlan, cpAt, fLv, maxLv, type BVillage } from '../builder/plan';

/** levels of one building, or of one field (i: its place among the fields of that type) */
export interface Raise { v: BVillage; id: string | number; i: number; from: number; to: number; cp: number; cost: Res; sum: number }
const SETTLE = ['res', 'pal', 'cc'];   // a village has one of them, and which one is the player's choice
const SLOTS = 22;                      // building slots, without the rally point and the wall

/** what can be built in a village: the buildings that stand or are planned, and others whose requirements are met while a slot is free */
function open(v: BVillage, extra: number): string[] {
  const has = (id: string) => (+v.b[id] || 0) > 0, plan = new Set(bldPlan(v, extra).flatMap(s => (s.k === 'b' ? [s.id] : []))), tribe = +v.tribe;
  const known = new Set([...plan, ...Object.keys(v.b).filter(has)]), slots = [...known].filter(id => id !== 'rp' && id !== 'wall').length;
  const fits: Record<string, boolean> = { sl: v.cap, brew: v.cap && tribe === 2, trap: tribe === 3, hdt: tribe === 1, ww: tribe === 6 };
  return Object.keys(BLD).filter(id => {
    if (has(id)) return true;
    if (fits[id] === false || (SETTLE.includes(id) && (!plan.has(id) || SETTLE.some(has))) || (!known.has(id) && slots >= SLOTS)) return false;
    return Object.entries(BLD[id][2]).every(([p, l]) => (p.startsWith('f:') ? Math.max(0, ...fLv(v, FT.findIndex(f => f[0] === p.slice(2)))) : +v.b[p] || 0) >= l);
  });
}

/** Splits the way to the top level into stretches, each the cheapest per point from where the last one ended. Points are whole numbers,
 *  so a single level can bring none; the price per point never falls from one stretch to the next. */
function stretches(v: BVillage, id: string | number, i: number, from: number, max: number): Raise[] {
  const out: Raise[] = [], cp = (l: number) => cpAt(typeof id === 'number' ? null : id, l, +v.tribe);
  while (from < max) {
    let best: Raise | null = null, cost: Res = [0, 0, 0, 0];
    for (let to = from + 1; to <= max; to++) {
      cost = addRes(cost, costOf(id, to, +v.tribe));
      const gain = cp(to) - cp(from), sum = sumRes(cost);
      if (gain > 0 && (!best || sum / gain < best.sum / best.cp)) best = { v, id, i, from, to, cp: gain, cost, sum };
    }
    if (!best) break;
    out.push(best); from = best.to;
  }
  return out;
}
export const raisesOf = (v: BVillage, extra: number): Raise[] => [
  ...open(v, extra).flatMap(id => stretches(v, id, 0, +v.b[id] || 0, maxLv(id, extra))),
  ...FT.flatMap((_, t) => fLv(v, t).flatMap((l, i) => stretches(v, t, i, l, v.cap ? 20 : 10))),
];

/** the same step for n fields shows as one line; n is 1 for buildings */
export interface Pick extends Raise { at: number[] }
/** spends the budget on the cheapest points first; stretches of one building are joined */
export function spend(all: Raise[], budget: number): Pick[] {
  const key = (r: Raise) => `${r.v.id}/${r.id}/${r.i}`, got = new Map<string, Raise>(), shut = new Set<string>();
  for (const r of [...all].sort((a, b) => a.sum / a.cp - b.sum / b.cp || a.sum - b.sum || a.from - b.from)) {
    const k = key(r), o = got.get(k);
    if (shut.has(k)) continue;
    if (r.sum > budget) { shut.add(k); continue; }
    budget -= r.sum;
    got.set(k, o ? { ...o, to: r.to, cp: o.cp + r.cp, cost: addRes(o.cost, r.cost), sum: o.sum + r.sum } : r);
  }
  const out = new Map<string, Pick>();
  for (const r of got.values()) {
    const k = typeof r.id === 'number' ? `${r.v.id}/${r.id}/${r.from}/${r.to}` : key(r), o = out.get(k);
    out.set(k, o ? { ...o, at: [...o.at, r.i], cp: o.cp + r.cp, cost: addRes(o.cost, r.cost), sum: o.sum + r.sum } : { ...r, at: [r.i] });
  }
  return [...out.values()].sort((a, b) => a.sum / a.cp - b.sum / b.cp || a.sum - b.sum);
}
/** sets the levels of a line as built */
export function applyPick(v: BVillage, p: Pick) {
  if (typeof p.id === 'string') { v.b[p.id] = Math.max(+v.b[p.id] || 0, p.to); return; }
  const a = fLv(v, p.id); for (const i of p.at) a[i] = Math.max(a[i], p.to); v.f[p.id] = a;
}
