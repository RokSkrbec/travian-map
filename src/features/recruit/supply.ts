// Supply planner: what the training queues of the planned villages cost per hour, against what the villages make and what
// their trade routes move, and what to send where so that every queue keeps running.
// Field production, resource buildings, marketplace and trade office: Travian's own building tables
// (support.travian.com/articles/33). Merchants: articles 4–10. The gold bonus (article 129) is 25% of the total.
import type { Village } from '../../data/world';
import { dist, xyKey } from '../../lib/format';
import { fLv, type BVillage, type Queue } from '../builder/plan';
import { queuesOf } from '../dashboard/model';
import { active, sum4, type TradeData } from '../trade/model';
import { SMALL_ART, costMult, tribeOf, unitTime, type Place, type RecruitSettings, type Res4 } from './model';

/** production per hour of one field at level 0, 1, 2 … on a x1 world */
const FIELD = [3, 7, 13, 21, 31, 46, 70, 98, 140, 203, 280, 392, 525, 693, 889, 1120, 1400, 1820, 2240, 2800, 3430];
const BOOST = [['sm'], ['by'], ['fo'], ['gm', 'bk']];
/** what a merchant carries, and fields per hour on a x1 world */
const MERCHANT: Record<number, [number, number]> = { 1: [500, 16], 2: [1000, 12], 3: [750, 24], 6: [750, 16], 7: [500, 20], 8: [500, 14], 9: [750, 18] };

/** units to start with, by role; the user can pick others */
const START: Record<number, { off: string[]; def: string[] }> = {
  1: { off: ['Imperian', 'Equites Imperatoris', 'Battering ram'], def: ['Praetorian', 'Equites Caesaris'] }, 2: { off: ['Axeman', 'Teutonic Knight', 'Ram'], def: ['Spearman', 'Paladin'] },
  3: { off: ['Swordsman', 'Theutates Thunder', 'Ram'], def: ['Phalanx', 'Druidrider'] }, 6: { off: ['Khopesh Warrior', 'Resheph Chariot', 'Ram'], def: ['Ash Warden', 'Anhur Guard'] },
  7: { off: ['Mercenary', 'Marauder', 'Ram'], def: ['Bowman', 'Marksman'] }, 8: { off: ['Twinsteel Therion', 'Corinthian Crusher', 'Ram'], def: ['Hoplite', 'Elpida Rider'] },
  9: { off: ['Berserker', "Valkyrie's Blessing", 'Ram'], def: ['Shield Maiden', 'Huskarl Rider'] },
};
const PLACES: Place[] = ['b', 's', 'w', 'gb', 'gs'];
const BLDG = { b: 'bar', s: 'sta', w: 'ws' } as const;
export const isPlace = (q: Queue): q is Place => q !== 'h';
/** which kind of unit a place trains */
export const kindOf = (p: Place) => (p === 'gb' ? 'b' : p === 'gs' ? 's' : p);

/** units: by unit name, so they outlive a change in the unit tables · great: levels of the great buildings, which the builder doesn't plan */
export interface VSupply { units?: Partial<Record<Place, string>>; great?: Partial<Record<'gb' | 'gs', number>>; prod?: (number | null)[];
  /** when the crop production was read or typed in: troops trained since then eat on top of it */
  at?: number }
export interface SupplySettings {
  v: Record<string, VSupply>;
  gold: boolean;                                  // the +25% production bonuses are on
  routes: boolean;                                // count the saved trade routes
  helm: { at: string; inf: number; cav: number }; // the village where the hero wears a training helmet ('' = nowhere)
  art: number; small: string[];                   // Trainer's Talent: time multiplier of the account-wide one, and the villages with a small one
  ally: number;                                   // alliance recruitment level
  days: number;                                   // how far the crop forecast looks ahead
}
export const loadSupply = (raw: unknown): SupplySettings => {
  const { artAt, ...o } = (raw && typeof raw === 'object' ? raw : {}) as Partial<SupplySettings> & { artAt?: string };
  if (!o.small && artAt && o.art === SMALL_ART) { o.art = 1; o.small = [artAt]; }   // there used to be one artifact, with its village
  return { gold: false, routes: true, art: 1, small: [], ally: 0, days: 7, ...o, v: o.v ?? {}, helm: { at: '', inf: 0, cav: 0, ...o.helm } };
};

export const levelOf = (v: BVillage, p: Place, s: VSupply) => (p === 'gb' || p === 'gs' ? s.great?.[p] ?? 20 : +v.b[BLDG[p]] || 0);
export function unitOf(v: BVillage, p: Place, s: VSupply) {
  const units = tribeOf(+v.tribe).units.filter(u => u.b === kindOf(p)), role = v.role === 'def' ? 'def' : 'off', start = START[+v.tribe]?.[role] ?? [];
  return units.find(u => u.name === s.units?.[p]) ?? units.find(u => start.includes(u.name)) ?? units[0];
}

/** Romans' horse drinking trough (support article 81): cavalry trains 1% faster per level, and each kind eats 1 less from a level on */
const TROUGH: Record<string, number> = { 'Equites Legati': 10, 'Equites Imperatoris': 15, 'Equites Caesaris': 20 };
const troughOf = (v: BVillage) => (+v.tribe === 1 ? Math.min(20, +v.b.hdt || 0) : 0);

/** upkeep: crop per hour one unit eats */
export interface QueueCost { place: Place; unit: string; lvl: number; perDay: number; upkeep: number; cost: Res4 }
/** resources per hour to keep one village's queues running without a break */
export const queueCosts = (v: BVillage, set: SupplySettings, speed: number): QueueCost[] => trainCosts(v, set, speed).filter(q => q.kept);
/** the same for every queue that is kept full or still running */
export function trainCosts(v: BVillage, set: SupplySettings, speed: number): (QueueCost & { kept: boolean })[] {
  const s = set.v[v.id] ?? {}, helm = set.helm.at === v.id ? set.helm : { inf: 0, cav: 0 };
  const kept = queuesOf(v), hdt = troughOf(v);
  return PLACES.filter(p => kept.includes(p) || v.train?.[p]).map(place => {
    const u = unitOf(v, place, s), lvl = levelOf(v, place, s);
    const t = unitTime({ lv: { [place]: lvl } as RecruitSettings['lv'], helmInf: helm.inf, helmCav: helm.cav, art: set.art, small: set.small.includes(v.id), ally: set.ally } as RecruitSettings, u, place, speed);
    const n = t ? 3600 / (t * (u.b === 's' ? 1 - hdt / 100 : 1)) : 0;
    return { place, kept: kept.includes(place), unit: u.name, lvl, perDay: n * 24, upkeep: u.u - (hdt >= (TROUGH[u.name] ?? 99) ? 1 : 0), cost: u.c.map(c => c * costMult(place) * n) as Res4 };
  });
}

/** production from the levels in the builder; oases and the hero are not known, crop is what's left after the population */
export function estimate(v: BVillage, speed: number, gold: boolean, pop: number): Res4 {
  return [0, 1, 2, 3].map(k => {
    const base = fLv(v, k).reduce((n, l) => n + (FIELD[Math.min(20, l)] ?? 0), 0) * speed;
    const boost = BOOST[k].reduce((n, id) => n + 0.05 * (+v.b[id] || 0), 0);
    return Math.round(base * (1 + boost) * (gold ? 1.25 : 1) - (k === 3 ? pop : 0));
  }) as Res4;
}

/** where each planned village is: by the name in the saved trade routes, else on the map */
export function placeVillages(list: BVillage[], villages: Village[], trd: TradeData, pid?: number): Map<string, Village> {
  const at = new Map(villages.map(v => [xyKey(v.x, v.y), v])), out = new Map<string, Village>(), own = new Set<number>(pid == null ? [] : [pid]);
  for (const xy in trd.v) { const v = at.get(xy); if (v) own.add(v.pid); }
  for (const b of list) {
    const name = b.name.trim(), saved = Object.keys(trd.v).filter(xy => trd.v[xy].name.trim() === name), c = villages.filter(v => v.name.trim() === name), mine = c.filter(v => own.has(v.pid));
    const v = saved.length === 1 ? at.get(saved[0]) : mine.length === 1 ? mine[0] : !own.size && c.length === 1 ? c[0] : undefined;
    if (v) out.set(b.id, v);
  }
  return out;
}

export interface VPlan {
  v: BVillage; at?: Village; queues: QueueCost[]; cost: Res4;
  make: Res4; typed: boolean[];     // production, and which of the four were typed in
  route: Res4;                      // what the saved routes bring minus what they take, per hour
  left: Res4;                       // make + route − cost
  after: Res4;                      // left, with the suggested sends
  cap: number; merchants: number; busy: number;   // a merchant's load, how many there are, how many the saved routes use on average
}
/** t: hours one way · merchants: how many it keeps busy when sent every hour */
export interface Send { from: VPlan; to: VPlan; res: Res4; dist: number; t: number; merchants: number }
export interface Supply { list: VPlan[]; sends: Send[]; cost: Res4; make: Res4; route: Res4; noRoom: boolean; lost: string[] }

const zero = (): Res4 => [0, 0, 0, 0];
const plus = (a: Res4, b: Res4, k = 1) => a.map((n, i) => n + k * b[i]) as Res4;
const MIN_SEND = 10;   // smaller hourly loads aren't worth a merchant

export function planSupply(list: BVillage[], set: SupplySettings, villages: Village[], trd: TradeData, speed: number, pid?: number): Supply {
  const where = placeVillages(list, villages, trd, pid), byXY = new Map([...where].map(([id, v]) => [xyKey(v.x, v.y), id]));
  const route = new Map(list.map(v => [v.id, zero()])), busy = new Map<string, number>(), seenCap = new Map<string, number>(), pace: number[] = [];
  const at = new Map(villages.map(v => [xyKey(v.x, v.y), v]));
  for (const xy in trd.v) for (const r of trd.v[xy].routes) {
    const from = byXY.get(xy), to = r.to ? byXY.get(r.to) : undefined, rows = r.rows.filter(active), a = at.get(xy), b = r.to ? at.get(r.to) : undefined;
    // how fast merchants really are on this world, from the travel time the game showed
    if (a && b && r.travel > 0 && MERCHANT[a.tribe]) pace.push((dist(a, b) / (r.travel / 3600)) / MERCHANT[a.tribe][1]);
    if (from) for (const row of r.rows) if (row[5] > 0) seenCap.set(from, Math.max(seenCap.get(from) ?? 0, Math.ceil((row[0] + row[1] + row[2] + row[3]) / row[5])));
    if (!set.routes) continue;
    const day = sum4(rows).map(n => n / 24) as Res4;
    if (from) { route.set(from, plus(route.get(from)!, day, -1)); busy.set(from, (busy.get(from) ?? 0) + rows.reduce((n, row) => n + row[5], 0) * (2 * r.travel) / 86400); }
    if (to) route.set(to, plus(route.get(to)!, day));
  }
  pace.sort((a, b) => a - b);
  const quick = pace.length ? pace[Math.floor(pace.length / 2)] : speed >= 10 ? 4 : speed > 1 ? 2 : 1;   // without routes: like troops (article 20)

  const plans = list.map((v): VPlan => {
    const s = set.v[v.id] ?? {}, on = where.get(v.id), queues = queueCosts(v, set, speed), cost = queues.reduce((r, q) => plus(r, q.cost), zero());
    const est = estimate(v, speed, set.gold, on?.pop ?? 0), typed = [0, 1, 2, 3].map(k => s.prod?.[k] != null), make = est.map((n, k) => s.prod?.[k] ?? n) as Res4;
    const r = route.get(v.id)!, left = plus(plus(make, r), cost, -1), tribe = +v.tribe, base = MERCHANT[tribe]?.[0] ?? 500;
    const cap = Math.max(Math.round(base * (1 + (tribe === 1 ? 0.4 : 0.2) * (+v.b.to || 0))), seenCap.get(v.id) ?? 0);
    return { v, at: on, queues, cost, make, typed, route: r, left, after: [...left] as Res4, cap, merchants: +v.b.mkt || 0, busy: Math.ceil((busy.get(v.id) ?? 0) - 1e-9) };
  });

  // nearest pairs first; a village only gives what it has over, and crop only when its real crop balance was typed in
  const pairs: { from: VPlan; to: VPlan; dist: number }[] = [];
  for (const from of plans) for (const to of plans) if (from !== to && from.at && to.at && to.queues.length) pairs.push({ from, to, dist: dist(from.at, to.at) });
  pairs.sort((a, b) => a.dist - b.dist);
  const free = new Map(plans.map(p => [p, Math.max(0, p.merchants - p.busy)])), sends: Send[] = []; let noRoom = false;
  for (const { from, to, dist: d } of pairs) {
    const want = from.after.map((n, k) => (k === 3 && !from.typed[3] ? 0 : Math.max(0, Math.floor(Math.min(n, -to.after[k]))))) as Res4, sum = want.reduce((a, b) => a + b, 0);
    if (sum < MIN_SEND) continue;
    const t = d / ((MERCHANT[+from.v.tribe]?.[1] ?? 16) * quick), waves = Math.max(1, Math.ceil(2 * t - 1e-9)), room = Math.floor(free.get(from)! / waves) * from.cap;
    if (room < sum) noRoom = true;
    if (room < MIN_SEND) continue;
    const res = want.map(n => Math.floor(n * Math.min(1, room / sum))) as Res4, load = res.reduce((a, b) => a + b, 0), merchants = Math.ceil(load / from.cap) * waves;
    free.set(from, free.get(from)! - merchants);
    from.after = plus(from.after, res, -1); to.after = plus(to.after, res);
    sends.push({ from, to, res, dist: d, t, merchants });
  }
  const total = (f: (p: VPlan) => Res4) => plans.reduce((r, p) => plus(r, f(p)), zero());
  return { list: plans, sends, cost: total(p => p.cost), make: total(p => p.make), route: total(p => p.route), noRoom, lost: plans.filter(p => !p.at).map(p => p.v.name) };
}

/**
 * Share of the queues' time the account can pay for (0–1): with the resources as they are, and when they are swapped one for one.
 * Crop that is only estimated doesn't know what the troops eat, so it is never counted as something to swap away.
 */
export function covered(s: Pick<Supply, 'cost' | 'make' | 'route' | 'list'>): { asIs: number; swapped: number; cropKnown: boolean } {
  const cropKnown = s.list.every(p => p.typed[3]), have = s.make.map((n, k) => Math.max(0, n + s.route[k])), sum = (r: number[]) => r.reduce((a, b) => a + b, 0), need = sum(s.cost);
  if (!need) return { asIs: 1, swapped: 1, cropKnown };
  const swap = have.map((n, k) => (k === 3 && !cropKnown ? Math.min(n, s.cost[3]) : n));
  return { asIs: Math.min(1, ...s.cost.map((c, k) => (c > 0 ? have[k] / c : 1))), swapped: Math.min(1, sum(swap) / need), cropKnown };
}
