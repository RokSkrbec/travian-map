// Trade routes: pasted from the game's Marketplace → Trade routes page; kept in this browser only.
// Each row runs once a day at its start time (server time); merchants travel there and back in 2 × travel time.
import { cleanGameText, pad, xyKey } from '../../lib/format';

/** [wood, clay, iron, crop, startMinute, merchants, off?] */
export type TradeRow = number[];
export interface Route { to: string | null; name: string; travel: number; rows: TradeRow[] }
export interface Source { name: string; at: number; routes: Route[] }
export interface TradeData { v: Record<string, Source>; tz: number; map: number; per?: 'h' | 'd' }

export const RES: [string, string][] = [['Wood', '#a8743f'], ['Clay', '#d9773b'], ['Iron', '#9aa4ad'], ['Crop', '#e2c044']];
export const loadTrade = (raw: unknown): TradeData => ({ v: {}, tz: 0, map: 1, ...(raw as Partial<TradeData> | null) });

export interface Parsed { own: Record<string, string>; src: string; tz: number | null; routes: Route[] }
export function parseTrade(text: string): Parsed {
  const L = cleanGameText(text).split(/\r?\n/).map(s => s.trim());
  const own: Record<string, string> = {}; let src = '', tz: number | null = null, m: RegExpMatchArray | null;
  L.forEach((s, i) => {
    if ((m = s.match(/^\((-?\d+)\s*\|\s*(-?\d+)\)$/)) && i && L[i - 1]) own[L[i - 1]] = xyKey(+m[1], +m[2]);
    if (/^Population:/.test(s) && i) src = L[i - 1];
    if ((m = s.match(/^Server time:.*\(UTC\s*([+-]\s*\d+)?/))) tz = +(m[1] || '0').replace(/\s/g, '');
  });
  const routes: Route[] = []; let cur: Route | null = null, nums: number[] = [], wantN = false;
  for (const s of L) {
    if ((m = s.match(/^To:\s*(.+)$/))) { cur = { name: m[1].trim(), to: null, travel: 0, rows: [] }; routes.push(cur); nums = []; wantN = false; continue; }
    if (!cur) continue;
    if ((m = s.match(/^Travel time:\s*(\d+):(\d{2}):(\d{2})/))) { cur.travel = +m[1] * 3600 + +m[2] * 60 + +m[3]; continue; }
    if (/^(Add route|No trade route selected|Activate all|Create new trade route)/.test(s)) { cur = null; continue; }
    if ((m = s.match(/^(\d{1,2}):(\d{2})$/))) { if (nums.length >= 4) { cur.rows.push([...nums.slice(-4), +m[1] * 60 + +m[2], 0]); wantN = true; } nums = []; continue; }
    if (/^\d[\d,.\s]*$/.test(s)) { const n = +s.replace(/[,.\s]/g, ''); if (wantN) { cur.rows[cur.rows.length - 1][5] = n; wantN = false; } else nums.push(n); }
  }
  return { own, src, tz, routes: routes.filter(r => r.rows.length) };
}

export const active = (row: TradeRow) => !row[6];   // row[6]=1: switched off by hand
export const sum4 = (rows: TradeRow[]) => rows.reduce((a, row) => { for (let k = 0; k < 4; k++) a[k] += row[k]; return a; }, [0, 0, 0, 0]);
export const groupKey = (row: TradeRow) => row.slice(0, 4).concat(row[5]).join(',');

// ----- times: start minutes are server time; tz is the server's UTC offset (read from the pasted page) -----
export const clockOf = (tz: number) => {
  const tzMs = (+tz || 0) * 36e5;
  return {
    tzMs,
    dayStart: (now: number) => Math.floor((now + tzMs) / 864e5) * 864e5 - tzMs,   // this server day's midnight
    clock: (ms: number) => { const d = new Date(ms + tzMs); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; },
  };
};
export const hm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

export interface Trip { sk: string; r: Route; row: TradeRow; dep: number; T: number; out: boolean; f: number }
/** every delivery on the road now: out = loaded on the way there, else returning empty */
export function trips(t: TradeData, now: number): Trip[] {
  const out: Trip[] = [], d0 = clockOf(t.tz).dayStart(now);
  for (const sk in t.v) for (const r of t.v[sk].routes) {
    const T = r.travel * 1000; if (!T) continue;
    for (const row of r.rows.filter(active)) for (const d of [-1, 0]) {
      const dep = d0 + d * 864e5 + row[4] * 6e4, dt = now - dep;
      if (dt >= 0 && dt < 2 * T) out.push({ sk, r, row, dep, T, out: dt < T, f: dt < T ? dt / T : (dt - T) / T });
    }
  }
  return out;
}
export function nextArrival(t: TradeData, r: Route, now: number) {
  let best = Infinity; const d0 = clockOf(t.tz).dayStart(now);
  for (const row of r.rows.filter(active)) for (const d of [-1, 0, 1]) {
    const a = d0 + d * 864e5 + row[4] * 6e4 + r.travel * 1000;
    if (a > now && a < best) best = a;
  }
  return best === Infinity ? null : best;
}
/** 24 starts an hour apart → "every hour", else the list with hourly runs joined */
export function startTimes(mins: number[]) {
  mins = [...mins].sort((a, b) => a - b);
  if (mins.length === 24 && mins.every((m, i) => m === mins[0] + i * 60)) return mins[0] ? `every hour at :${pad(mins[0])}` : 'every hour';
  const out: string[] = [];
  for (let i = 0; i < mins.length;) {
    let j = i; while (j + 1 < mins.length && mins[j + 1] === mins[j] + 60) j++;
    out.push(j - i >= 2 ? `${hm(mins[i])}–${hm(mins[j])} hourly` : mins.slice(i, j + 1).map(hm).join(', '));
    i = j + 1;
  }
  return out.join(', ');
}
