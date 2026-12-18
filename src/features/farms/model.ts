// Farms & changes logic: idle days from the daily snapshots, pasted farm lists matched to map villages, raid advice.
import type { History, Village } from '../../data/world';
import { dayNum } from '../../lib/days';
import { cleanGameText } from '../../lib/format';
import type { XY } from '../../lib/xy';

export interface Idle { days: number; atLeast: boolean; delta: number; first?: number }
/** days without growth: from the last snapshot where the population went up to today; never went up = at least the whole span */
export function idleOf(H: History, s: number[] | null | undefined): Idle {
  const HL = H.dates.length - 1;
  if (!s || HL < 1) return { days: 0, atLeast: true, delta: 0 };
  let f = s.findIndex(x => x >= 0); if (f < 0) f = HL;
  let k = HL; while (k > f && !(s[k] >= 0 && s[k - 1] >= 0 && s[k] > s[k - 1])) k--;
  return { days: dayNum(H.dates[HL]) - dayNum(H.dates[k]), atLeast: k === f, delta: s[HL] - s[f], first: f };
}
/**
 * Per player: idle days and size. A player counts as growing on a day when any of their villages grew, or they founded
 * or conquered one (H.pg). Not by total population: catapult and conquest losses would hide growth elsewhere.
 */
export function playerIdle(H: History, villages: Village[]) {
  const info = new Map<number, { n: number; pop: number }>(), idle = new Map<number, Idle>();
  for (const v of villages) { const p = info.get(v.pid) ?? { n: 0, pop: 0 }; p.n++; p.pop += v.pop; info.set(v.pid, p); }
  for (const uid of info.keys()) {
    const pp = H.pp[uid], g = H.pg?.[uid];
    if (!pp) { idle.set(uid, idleOf(H, null)); continue; }
    let c = 0; idle.set(uid, idleOf(H, pp.map((x, k) => (x < 0 ? -1 : (c += g && g[k] === '1' && k > 0 ? 1 : 0)))));
  }
  return { info, idle };
}

// ----- my farm lists: pasted from Travian's rally point -----
// The farm list page has no coordinates, only "name <tab> population <tab> distance" per target. Each row is matched to the
// village with that name at that distance from the list's own village (the village list on the page gives its coordinates);
// renamed villages fall back to distance + population.
export interface FarmEntry { n: string; p: number; d: number; t?: string; tr?: number; a?: number; b?: number; x?: number; y?: number; u?: number; how?: string }
export interface FarmList { name: string; e: FarmEntry[]; src?: { name: string; x: number; y: number } | null }
export interface FarmLists { at: string; own: number; lists: FarmList[]; cap: number }

export function parseFarmLists(text: string, villages: Village[], from: XY | null): FarmLists {
  const byName = new Map<string, Village[]>(); for (const v of villages) { const a = byName.get(v.name); if (a) a.push(v); else byName.set(v.name, [v]); }
  const matchEntry = (e: FarmEntry, src: XY) => {
    const dist = (v: Village) => Math.hypot(v.x - src.x, v.y - src.y);
    let c = (byName.get(e.n) ?? []).filter(v => Math.abs(dist(v) - e.d) <= 0.15);
    if (c.length) return { v: c.sort((a, b) => Math.abs(a.pop - e.p) - Math.abs(b.pop - e.p))[0], how: 'name' };
    c = villages.filter(v => Math.abs(dist(v) - e.d) <= 0.06 && Math.abs(v.pop - e.p) <= Math.max(10, e.p * 0.1));
    return c.length === 1 ? { v: c[0], how: 'distance' } : null;
  };
  const lines = cleanGameText(text).split(/\r?\n/), own: { name: string; x: number; y: number }[] = [], lists: FarmList[] = [];
  let cur: FarmList | null = null, prev = '';
  lines.forEach((ln, i) => {
    const m = (lines[i + 1] || '').match(/^\s*\(\s*(-?\d+)\s*\|\s*(-?\d+)\s*\)\s*$/);
    if (m && ln.trim()) own.push({ name: ln.trim(), x: +m[1], y: +m[2] });
    if (/being raided\s*$/.test(ln)) { cur = { name: prev, e: [] }; lists.push(cur); return; }
    const p = ln.split('\t').map(s => s.trim()).filter(Boolean);
    if (cur && ln.includes('\t') && p.length === 3 && /^\d+$/.test(p[1]) && /^\d+(\.\d+)?$/.test(p[2])) {
      // the lines after a target hold its last raid: troops sent, time, loot, and a second total
      const e: FarmEntry = { n: p[0], p: +p[1], d: +p[2] }, nums: number[] = [];
      for (let j = i + 1; j < lines.length && j <= i + 6; j++) {
        const t2 = lines[j].trim(); if (lines[j].includes('\t') || /being raided\s*$/.test(t2)) break;
        if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(t2)) e.t = t2; else if (/^[\d,.]+$/.test(t2)) nums.push(+t2.replace(/[,.]/g, ''));
      }
      if (nums.length >= 2) { e.tr = nums[0]; e.a = nums[1]; if (nums.length > 2) e.b = nums[2]; }
      (cur as FarmList).e.push(e);
    }
    if (ln.trim()) prev = ln.trim();
  });
  const srcs = own.length ? own : from ? [{ name: 'From', ...from }] : [];
  for (const L of lists) {
    let best: { s: typeof srcs[number]; n: number } | null = null;   // the list's own village: the one that matches the most rows
    for (const s of srcs) { const n = L.e.filter(e => matchEntry(e, s)).length; if (!best || n > best.n) best = { s, n }; }
    L.src = best ? best.s : null;
    L.e = L.e.map(e => { const mm = L.src && matchEntry(e, L.src); return mm ? { ...e, x: mm.v.x, y: mm.v.y, u: mm.v.pid, how: mm.how } : e; });
  }
  // carry per unit: the best loot per unit in the paste (a full raid)
  let cap = 0; for (const L of lists) for (const e of L.e) if (e.tr) cap = Math.max(cap, (e.a ?? 0) / e.tr);
  return { at: new Date().toISOString(), own: own.length, lists, cap: Math.round(cap) || 0 };
}

export const ST = {
  inactive: ['Inactive', 'green', 'The player (or village, depending on "Judged by") has not grown for the selected number of days'],
  growing: ['Growing', 'orange', 'Grew within the selected number of days: probably active again'],
  owner: ['New owner', 'red', 'Someone else owns this village since you pasted the list (conquered)'],
  gone: ['Gone', 'red', 'No longer on the map'],
  natars: ['Natars', 'gray', 'Natars village'],
  notfound: ['Not found', 'gray', 'No village with this name at this distance; it may be an oasis, or renamed and resized'],
} as const;
export type Status = keyof typeof ST;
// raid advice from the last raid: full bags → more troops, under 30% → fewer, nothing → check or remove
export const ADV = {
  more: ['More', 'green', 'Came back full: the farm had more. Send more troops or raid it more often'],
  fewer: ['Fewer', 'orange', 'Came back under 30% full: send fewer troops or raid it less often'],
  empty: ['Empty', 'red', 'Came back with nothing: someone else farms it, it is empty, or the troops died. Check the report or remove it'],
  remove: ['Remove', 'red', 'The village is gone or has a new owner'],
  ok: ['OK', 'gray', '30–95% full'],
} as const;
export type Advice = keyof typeof ADV | '';
export interface Raid { u?: number; a?: number; t?: string; fill: number | null; adv: Advice; sug: number | null }
export function raidOf(e: FarmEntry, st: Status, carry: number): Raid {
  if (st === 'owner' || st === 'gone') return { u: e.tr, a: e.a, t: e.t, fill: null, adv: 'remove', sug: 0 };
  if (!e.tr || !carry) return { fill: null, adv: '', sug: null };
  const a = e.a ?? 0, fill = a / (e.tr * carry);
  const adv: Advice = !a ? 'empty' : fill >= 0.95 ? 'more' : fill < 0.3 ? 'fewer' : 'ok';
  const sug = adv === 'more' ? Math.ceil(e.tr * 1.5) : adv === 'fewer' ? Math.max(1, Math.ceil((a * 1.25) / carry)) : adv === 'empty' ? 0 : e.tr;
  return { u: e.tr, a, t: e.t, fill, adv, sug };
}
