// Culture points: what the account has now, what the queued celebrations add, and when the next village slot opens.
import { cpDay, type BVillage } from '../builder/plan';

/** culture points needed to own 1, 2, 3 … 50 villages, in hundreds, by server speed (support.travian.com/articles/51) */
const NEED: Record<number, number[]> = {
  1: [
    0, 20, 80, 200, 390, 650, 990, 1410, 1910, 2510, 3190, 3970, 4860, 5840, 6920, 8110, 9410, 10820, 12340, 13970, 15720, 17590, 19570, 21680, 23910,
    26270, 28740, 31350, 34090, 36950, 39950, 43080, 46340, 49740, 53270, 56950, 60760, 64710, 68810, 73040, 77420, 81950, 86620, 91430, 96400, 101510, 106770, 112190, 117750, 123470,
  ],
  2: [
    0, 8, 39, 100, 194, 324, 493, 703, 955, 1253, 1596, 1987, 2428, 2918, 3461, 4056, 4705, 5409, 6169, 6986, 7861, 8794, 9787, 10841, 11956,
    13133, 14372, 15676, 17043, 18476, 19974, 21539, 23170, 24870, 26637, 28474, 30380, 32356, 34403, 36521, 38710, 40973, 43308, 45716, 48198, 50755, 53387, 56094, 58877, 61736,
  ],
  3: [
    0, 5, 26, 67, 129, 216, 329, 469, 637, 835, 1064, 1325, 1619, 1946, 2307, 2704, 3137, 3606, 4113, 4657, 5240, 5863, 6525, 7227, 7970,
    8755, 9582, 10450, 11362, 12317, 13316, 14359, 15447, 16580, 17758, 18983, 20253, 21571, 22935, 24347, 25807, 27315, 28872, 30477, 32132, 33837, 35591, 37396, 39251, 41158,
  ],
  5: [
    0, 3, 16, 40, 78, 130, 197, 281, 382, 501, 638, 795, 971, 1167, 1384, 1622, 1882, 2164, 2468, 2794, 3144, 3518, 3915, 4336, 4782,
    5253, 5749, 6270, 6817, 7390, 7990, 8616, 9268, 9948, 10655, 11390, 12152, 12942, 13761, 14608, 15484, 16389, 17323, 18286, 19279, 20302, 21355, 22438, 23551, 24695,
  ],
  10: [
    0, 2, 8, 20, 39, 65, 99, 141, 191, 251, 319, 397, 486, 584, 692, 811, 941, 1082, 1234, 1397, 1572, 1759, 1957, 2168, 2391,
    2627, 2874, 3135, 3409, 3695, 3995, 4308, 4634, 4974, 5327, 5695, 6076, 6471, 6881, 7304, 7742, 8195, 8662, 9143, 9640, 10151, 10677, 11219, 11775, 12347,
  ],
};
export const MAX_VILLAGES = 50;
/** null: more villages than the list has, or a speed it doesn't have */
export const cpNeed = (villages: number, speed: number) => { const n = NEED[speed]?.[villages - 1]; return n == null ? null : n * 100; };

/** What the game showed at one moment. pct: the bar in the village list (0–1) · slots: villages allowed now · day: CP a day ·
 *  next: when the game expects the next slot, its clock read as if it were UTC (ms) */
export interface Seen { at: number; pct: number; slots: number; day?: number; next?: number | null }
/** total: culture points at `at` (ms) · slots: villages allowed at that time · day: CP a day, null = the builder's estimate
 *  helm, worn: the hero's culture helmet, its points a day and the hours a day it is on (it gets swapped for training or health)
 *  bar: what the game's bar measures, all points ('all') or those since the last slot ('step') · seen: readings to take over */
export interface CpState { total: number | null; at: number; slots: number | null; day: number | null; helm?: number; worn?: number; bar?: 'all' | 'step'; seen?: Seen[] }
/** what the helmet gives a day on average */
export const helmDay = (s: CpState) => ((s.helm ?? 0) * (s.worn ?? 24)) / 24;
export const loadCp = (raw: unknown): CpState => ({ total: null, at: 0, slots: null, day: null, ...(raw as Partial<CpState> | null) });

const HOUR = 36e5, DAY = 864e5;
/** Works out the total from a reading. The bar gives it to a few points, once it is known what the bar measures: that follows from the
 *  bar itself when it is too short to count all points, else from the date the game expects. tz: the clock's distance to UTC in hours. */
export function takeSeen(s: CpState, r: Seen, speed: number, tz: number): CpState {
  const need = cpNeed(r.slots + 1, speed), prev = cpNeed(r.slots, speed), day = r.day ?? s.day, base = { ...s, slots: r.slots, day };
  if (need == null || prev == null) return base;
  const total = { all: need * r.pct, step: prev + (need - prev) * r.pct };
  let bar = need * r.pct < prev * 0.999 ? 'step' as const : s.bar;
  if (r.next && day) {
    const left = r.next - tz * HOUR - r.at, // the game doesn't say whether its date counts the helmet, so either will do
      off = (k: 'all' | 'step') => Math.min(...[day, day + (s.helm ?? 0)].map(d => Math.abs(((need - total[k]) / d) * DAY - left))), best = off('all') < off('step') ? 'all' : 'step';
    if (bar !== 'step' || off(best) < off(bar) / 4) bar = off(best) <= 1.5 * HOUR + left * 0.05 ? best : undefined;
    if (!bar) return { ...base, bar, total: Math.max(prev, Math.min(need, Math.round(need - (day * left) / DAY))), at: r.at };
  }
  return bar ? { ...base, bar, total: Math.round(total[bar]), at: r.at } : base;
}

export interface Jump { at: number; cp: number }
/** the queued celebrations: they pay when they start. The running one has paid already */
export const jumps = (list: BVillage[]): Jump[] => list.flatMap(v => v.fest?.q ?? []).map(({ at, cp }) => ({ at, cp })).sort((a, b) => a.at - b.at);
/** culture points at a time */
export const cpTime = (s: CpState, day: number, js: Jump[], t: number) => (s.total ?? 0) + (day * Math.max(0, t - s.at)) / DAY + js.reduce((n, j) => n + (j.at > s.at && j.at <= t ? j.cp : 0), 0);
/** when an amount is reached (ms), null = never at this rate */
export function reach(s: CpState, day: number, js: Jump[], need: number, now: number): number | null {
  let t = now, cp = cpTime(s, day, js, now);
  for (const j of js.filter(x => x.at > now)) {
    const upTo = cp + (day * (j.at - t)) / DAY;
    if (cp >= need || upTo >= need) break;
    cp = upTo + j.cp; t = j.at;
  }
  return cp >= need ? t : day > 0 ? t + ((need - cp) / day) * DAY : null;
}
export interface Stop { slot: number; need: number; at: number }
/** what the account makes a day (without the helmet), and the next three village slots with their dates; none without a known total.
 *  more: extra points a day from now on */
export function ahead(s: CpState, list: BVillage[], speed: number, now: number, more = 0) {
  const guess = list.reduce((n, v) => n + cpDay(v), 0), own = s.day ?? guess, day = own + helmDay(s), js = jumps(list), t = Math.max(now, s.at), cp = cpTime(s, day, js, t);
  let slot = (s.slots ?? Math.max(1, list.length)) + 1; while ((cpNeed(slot, speed) ?? Infinity) <= cp) slot++;   // reached since the last reading
  const from = { ...s, total: cp, at: t }, stops: Stop[] = s.total == null ? [] : [slot, slot + 1, slot + 2].flatMap(n => {
    const need = cpNeed(n, speed), at = need == null ? null : reach(from, day + more, js, need, t); return need == null || at == null ? [] : [{ slot: n, need, at }]; });
  return { guess, own, day, js, t, cp, slot, stops };
}

// Celebrations set by hand (support.travian.com/articles/82): a small one gives the village's culture points of a day, a great one those
// of all villages, each up to a limit by speed. They last 24 h / 60 h at town hall 1 and 3.6% less per level; x3 and x5 halve that, x10 quarters it.
export type FestKind = 'small' | 'great';
export const GREAT_FROM = 10;   // town hall level for great celebrations
export function festOf(kind: FestKind, v: BVillage, accountDay: number, speed: number) {
  const f = speed >= 10 ? 4 : speed >= 3 ? 2 : 1, great = kind === 'great';
  return { cp: Math.round(Math.min(great ? accountDay : cpDay(v), (great ? 2000 : 500) / f)), len: ((great ? 60 : 24) * 0.964 ** (Math.max(1, +v.b.th || 1) - 1) * HOUR) / f };
}
