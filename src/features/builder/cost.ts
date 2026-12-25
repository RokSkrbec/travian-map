// What building levels cost. Level 1 costs and growth per level from Travian's own building tables
// (support.travian.com/articles/33); the formula gives every level in them exactly.
import { FT } from './plan';

/** lumber, clay, iron, crop */
export type Res = [number, number, number, number];
const COST: Record<string, [...Res, number]> = {
  wood: [40, 100, 50, 60, 1.67], clay: [80, 40, 80, 50, 1.67], iron: [100, 80, 30, 60, 1.67], crop: [70, 90, 70, 20, 1.67],
  sm: [520, 380, 290, 90, 1.8], by: [440, 480, 320, 50, 1.8], fo: [200, 450, 510, 120, 1.8], gm: [500, 440, 380, 1240, 1.8], bk: [1200, 1480, 870, 1600, 1.8],
  wh: [130, 160, 90, 40, 1.28], gr: [80, 100, 70, 20, 1.28], smi: [180, 250, 500, 160, 1.28], ts: [1750, 2250, 1530, 240, 1.28], mb: [70, 40, 60, 20, 1.28],
  rp: [110, 160, 90, 70, 1.28], mkt: [80, 70, 120, 70, 1.28], emb: [180, 130, 150, 80, 1.28], bar: [210, 140, 260, 120, 1.28], sta: [260, 140, 220, 100, 1.28],
  ws: [460, 510, 600, 320, 1.28], aca: [220, 160, 90, 40, 1.28], cr: [40, 50, 30, 10, 1.28], th: [1250, 1110, 1260, 600, 1.28], res: [580, 460, 350, 180, 1.28],
  pal: [550, 800, 750, 250, 1.28], cc: [1600, 1250, 1050, 200, 1.22], to: [1400, 1330, 1200, 400, 1.28], sl: [155, 130, 125, 70, 1.28], brew: [3210, 2050, 2750, 3830, 1.24],
  trap: [80, 120, 70, 90, 1.28], hm: [700, 670, 700, 240, 1.33], hdt: [780, 420, 660, 540, 1.28], ww: [910, 945, 910, 340, 1.31], hos: [320, 280, 420, 360, 1.28],
};
const WALL: Record<number, Res> = { 1: [70, 90, 170, 70], 2: [120, 200, 0, 80], 3: [160, 100, 80, 60], 6: [110, 160, 70, 60], 7: [50, 80, 40, 30], 8: [160, 100, 80, 60] };

/** what one level costs; id: a building, or a field type (0–3) */
export function costOf(id: string | number, lvl: number, tribe: number): Res {
  const [w, c, i, r, k] = id === 'wall' ? [...(WALL[tribe] ?? WALL[1]), 1.28] : COST[typeof id === 'number' ? FT[id][0] : id];
  return [w, c, i, r].map(n => 5 * Math.round((n * k ** (lvl - 1)) / 5)) as Res;
}
export const addRes = (a: Res, b: Res) => a.map((n, i) => n + b[i]) as Res;
export const sumRes = (a: Res) => a[0] + a[1] + a[2] + a[3];
