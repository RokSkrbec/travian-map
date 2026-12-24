// Culture point forecast: when the next villages can be settled.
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

export type Fests = 'no' | 'small' | 'large';
/** total: culture points at the time `at` (ms) · n: villages owned · day: culture points a day, null = the builder's estimate */
export interface CpState { total: number | null; at: number; n: number | null; day: number | null; fest: Fests;
  /** figures from the game waiting to be taken over (see CpForecast) */
  seen?: { day: number; n: number } }
export const loadCp = (raw: unknown): CpState => ({ total: null, at: 0, n: null, day: null, fest: 'no', ...(raw as Partial<CpState> | null) });

// Celebrations (support.travian.com/articles/82): a small one gives the village's culture points of a day, a large one those of all
// villages, each up to a limit by speed. They last 24 h / 60 h at town hall 1 and 3.6% less per level; x3 and x5 halve that, x10 quarters it.
const FAST = (speed: number) => (speed >= 10 ? 4 : speed >= 3 ? 2 : 1);
export const LARGE_FROM = 10;   // town hall level for large celebrations
/** culture points a day from celebrations held one after another in every town hall */
export function festDay(list: BVillage[], day: number, kind: Fests, speed: number) {
  if (kind === 'no') return 0;
  const f = FAST(speed);
  return list.reduce((sum, v) => {
    const th = +v.b.th || 0; if (!th) return sum;
    const large = kind === 'large' && th >= LARGE_FROM, days = ((large ? 60 : 24) * 0.964 ** (th - 1)) / f / 24;
    return sum + Math.min(large ? day : cpDay(v), (large ? 2000 : 500) / f) / days;
  }, 0);
}

export interface Goal { n: number; need: number; miss: number; at: number | null }   // at: when (ms), null = never at this rate
/** culture points now, counted on from when the total was entered, and the next villages */
export function forecast(total: number, at: number, perDay: number, villages: number, speed: number, now: number, count = 5) {
  const cp = total + (perDay * Math.max(0, now - at)) / 864e5, goals: Goal[] = [];
  for (let n = villages + 1; n <= villages + count; n++) {
    const need = cpNeed(n, speed); if (need == null) break;
    const miss = Math.max(0, need - cp);
    goals.push({ n, need, miss, at: !miss ? now : perDay > 0 ? now + (miss / perDay) * 864e5 : null });
  }
  return { cp, goals };
}
