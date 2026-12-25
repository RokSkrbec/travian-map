// Settling checklist: what the next village still needs (culture points, an expansion slot, three settlers, resources), when each
// is ready if you start now, and which one holds it up.
// Slots per level: support.travian.com/articles/216; building times: Travian's own tables (articles/33); founding: 750 of each
// resource (articles/56). Settlers: Kirilloid's Travian model, Spartans and Vikings from the community tables.
import { addRes, costOf, type Res } from '../builder/cost';
import type { BVillage } from '../builder/plan';

const SETTLER: Record<number, { c: Res; t: number }> = {
  1: { c: [4600, 4200, 5800, 4400], t: 26900 }, 2: { c: [5800, 4400, 4600, 5200], t: 31000 }, 3: { c: [4400, 5600, 4200, 3900], t: 22700 }, 6: { c: [4560, 5890, 4370, 4180], t: 24800 },
  7: { c: [6100, 4600, 4800, 5400], t: 28950 }, 8: { c: [5115, 5580, 6045, 3255], t: 34100 }, 9: { c: [5800, 4600, 4800, 4800], t: 31000 },
};
export const SETTLERS = 3, SETTLER_SPEED = 5;
const FOUND: Res = [750, 750, 750, 750];
/** building with expansion slots: the levels that open one, and the seconds level l takes on x1 with main building 1: a × 1.16^(l−1) − 1875 */
const HOUSE = { res: { at: [10, 20], a: 3875 }, pal: { at: [10, 15, 20], a: 6875 }, cc: { at: [10, 15, 20], a: 4375 } } as const;
export type House = keyof typeof HOUSE;
/** the one that stands, else the one the builder plans for this village */
export const houseOf = (v: BVillage): House => (Object.keys(HOUSE) as House[]).find(id => +v.b[id] > 0) ?? (v.cap ? 'pal' : +v.tribe === 7 ? 'cc' : 'res');
export const slotsAt = (id: House, lvl: number) => HOUSE[id].at.filter(l => l <= lvl).length;
/** seconds to build one level */
export const houseTime = (id: House, lvl: number, mb: number, speed: number) => ((HOUSE[id].a * 1.16 ** (lvl - 1) - 1875) * 0.964 ** (Math.max(1, mb) - 1)) / speed;

/** used: villages founded or conquered from here · settlers: trained already, by village · from: the village they leave ('' = the quickest) · xy: where to */
export interface SettleState { from: string; used: Record<string, number>; settlers: Record<string, number>; xy: { x: number; y: number } | null }
export const loadSettle = (raw: unknown): SettleState => {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<SettleState>;
  return { from: o.from ?? '', used: o.used ?? {}, settlers: o.settlers ?? {}, xy: o.xy ?? null };
};

export interface Prep {
  v: BVillage; house: House; lvl: number;
  target: number | null;              // level that opens a free slot (= lvl when one is free now); null = every slot is used
  buildMs: number; buildCost: Res;    // the levels still to build
  left: number; trainMs: number; trainCost: Res;   // settlers still to train
  cost: Res;                          // all of it, founding included
  resMs: number | null;               // until the resources are together; null = stock not known or never at this production
  short: number[];                    // what is missing now (0 when enough); empty = stock not known
}
/** stock: resources in the village now (null = not known) · make: production per hour */
export function prepare(v: BVillage, s: SettleState, speed: number, stock: (number | null)[] | null, make: number[]): Prep {
  const house = houseOf(v), lvl = +v.b[house] || 0, used = s.used[v.id] ?? 0, left = Math.max(0, SETTLERS - (s.settlers[v.id] ?? 0)), unit = SETTLER[+v.tribe] ?? SETTLER[2];
  // trained settlers already hold their slot
  const target = slotsAt(house, lvl) > used || !left ? lvl : HOUSE[house].at[used] ?? null;
  let buildMs = 0, buildCost: Res = [0, 0, 0, 0];
  if (target != null) for (let l = lvl + 1; l <= target; l++) { buildMs += houseTime(house, l, +v.b.mb || 1, speed) * 1000; buildCost = addRes(buildCost, costOf(house, l, +v.tribe)); }
  const trainMs = (left * unit.t * 0.9 ** (Math.max(1, target ?? lvl) - 1) * 1000) / speed, trainCost = unit.c.map(n => n * left) as Res, cost = addRes(addRes(buildCost, trainCost), FOUND);
  const short = stock && stock.every(n => n != null) ? cost.map((n, k) => Math.max(0, n - stock[k]!)) : [];
  const wait = short.map((n, k) => (n ? (make[k] > 0 ? (n / make[k]) * 36e5 : Infinity) : 0)), resMs = wait.length && wait.every(Number.isFinite) ? Math.max(...wait) : null;
  return { v, house, lvl, target, buildMs, buildCost, left, trainMs, trainCost, cost, resMs, short };
}
/** ms until the settlers can leave, culture points aside; Infinity when no slot can open here */
export const readyIn = (p: Prep) => (p.target == null ? Infinity : Math.max(p.buildMs + p.trainMs, p.resMs ?? 0));
export const quickest = (l: Prep[]) => l.reduce<Prep | undefined>((a, b) => (!a || readyIn(b) < readyIn(a) ? b : a), undefined);
/** hours on the way for settlers; they walk at troop speed (x2 on x2 to x5, x4 on x10; support article 20) */
export const walkHours = (fields: number, speed: number) => fields / (SETTLER_SPEED * (speed >= 10 ? 4 : speed > 1 ? 2 : 1));
