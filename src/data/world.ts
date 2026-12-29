// Loading a game world from the public data repo (travatlas-data): the world list, today's villages,
// the last days of history and alliance renames. Everything here comes from public map.sql files.
import { dayOf } from '../lib/days';
import { punishedOn, type Punish } from './punish';

const DATA_URL = 'https://rokskrbec.github.io/travatlas-data/';
export const HOME_WORLD = 'rog.x2.europe';
const HIST_DAYS = 8;

export interface WorldInfo {
  id: string; name: string; url: string; speed?: number; days: string[];
  hash?: string; date?: string; ended?: boolean;
}
export interface Region { n: string; d: string[] }
export interface Village {
  idx: number;       // position in today's list (history rows use it)
  x: number; y: number;
  r: number;         // region index, -1 = none
  tribe: number; name: string; player: string; ally: string; pop: number;
  flags: number;     // 1 capital, 2 city, 4 harbour
  vp: number;        // victory points
  id: number; pid: number;
}
/** [type, dayIndex, x, y, village, player, alliance, pop, tribe, extra, player id, previous owner's id (conquests, else 0)] */
export type HistEvent = [string, number, number, number, string, string, string, number, number, string | number, number, number];
export interface History {
  dates: string[];
  vp: number[][];                   // per village (today's order): population per day, -1 = not there
  pp: Record<string, number[]>;     // per player id: population per day
  pg: Record<string, string>;       // per player id: '1' on days any village grew
  ev: HistEvent[];
  pun: Punish[];                    // players who were probably punished
  players: Map<number, [number, string, string]>[];   // per day: player id → population, alliance, name
}
/** a slim day as rows: [villageId, x, y, playerId, tribe, pop, village, player, alliance] */
export type DayRow = [number, number, number, number, number, number, string, string, string];
export interface World {
  info: WorldInfo;
  worlds: WorldInfo[];
  regions: Region[];
  villages: Village[];
  h: History;
  ren: [string, string, string][];   // alliance renames: old tag, new tag, day
  days: string[];
  updated: string;
  troopSpeed: number;
  plans: boolean;                     // the alliance plans exist only for the home world
  size: number;
  /** a saved day as village rows (cached) */
  loadDay: (d: string) => Promise<DayRow[]>;
  /** what became of alliance tags that are gone today, worked out from their players (loads only the days it needs) */
  traceTags: (tags: string[]) => Promise<TagFate[]>;
}
/** rename: most of its players carry one tag that is new that day; merge: they joined an alliance that already existed */
export interface TagFate { from: string; to: string; day: string; kind: 'rename' | 'merge' }

/** The world in the link, else the last one used, else the home world. */
export const WORLD = (new URLSearchParams(location.search).get('w')
  || (() => { try { return localStorage.getItem('travatlas-world'); } catch { return null; } })()
  || HOME_WORLD).toLowerCase();

const get = <T,>(u: string): Promise<T> => fetch(DATA_URL + u).then(r => { if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json() as Promise<T>; });

interface SlimDay { date?: string; size?: number; v: number[]; p: Record<string, [string, number]>; a: Record<string, string> }
interface Latest extends Omit<SlimDay, 'v'> { v: (number | string)[][] }

export const worldLabel = (w: WorldInfo) => {
  const b = w.name.replace(/ - x\d+$/, '');
  return b + (/ x\d+$/.test(b) ? '' : ` x${w.speed}`) + (w.id.startsWith('rog.') ? ' · ROG' : '') + (w.ended ? ' (ended)' : '');
};
export const WORLD_GROUPS = ['International', 'Europe', 'America', 'Asia', 'Arabics', 'Other'];
export const worldGroup = (w: WorldInfo) => WORLD_GROUPS.find(g => w.name.startsWith(g)) ?? 'Other';

/** The world list only (for the picker when the world has no data). */
export async function loadWorlds(): Promise<WorldInfo[]> {
  // GitHub Pages caches for 10 min, so servers.json gets a new key every 5 min
  const servers = await get<{ worlds: WorldInfo[] }>(`servers.json?t=${Math.floor(Date.now() / 3e5)}`);
  const nat = new Intl.Collator('en', { numeric: true });
  return servers.worlds.filter(w => w.days?.length)
    .sort((a, b) => (+!!a.ended - +!!b.ended) || nat.compare(worldLabel(a), worldLabel(b)));
}

export async function loadWorld(id: string): Promise<World> {
  const [regionsAll, worlds] = await Promise.all([
    fetch(new URL('data/regions.json', document.baseURI)).then(r => r.json() as Promise<Region[]>),
    loadWorlds(),
  ]);
  const info = worlds.find(w => w.id === id);
  if (!info) throw Object.assign(new Error(`No data for "${id}". Pick a game world above.`), { worlds });
  try { localStorage.setItem('travatlas-world', id); } catch { /* private mode */ }

  const L = await get<Latest>(`${id}/latest.json?v=${info.hash || info.date}`);
  const size = L.size || 200, W = 2 * size + 1;
  const xyOf = (f: number) => [((f - 1) % W) - size, size - Math.floor((f - 1) / W)] as const;
  // latest.json row: [field, villageId, tribe, playerId, pop, name, flags, vp, region]
  const byField = new Map<number, (number | string)[]>(), tribeOf = new Map<number, number>();
  for (const r of L.v) { byField.set(+r[0], r); if (!tribeOf.has(+r[3])) tribeOf.set(+r[3], +r[2]); }

  // a slim day ([field, playerId, pop] × n) as rows; names and tribes come from today's file
  const rowsOf = (j: SlimDay): DayRow[] => {
    const out: DayRow[] = [], v = j.v;
    for (let i = 0; i < v.length; i += 3) {
      const f = v[i], pid = v[i + 1], pop = v[i + 2], t = byField.get(f), pl = j.p[pid] ?? ['', 0], [x, y] = xyOf(f);
      out.push([t ? +t[1] : -f, x, y, pid, t ? +t[2] : (tribeOf.get(pid) ?? 0), pop, t ? String(t[5]) : '', pl[0], j.a[pl[1]] ?? '']);
    }
    return out;
  };
  const dayCache = new Map<string, Promise<SlimDay>>();
  const getDay = (d: string) => {
    if (!dayCache.has(d)) dayCache.set(d, get<SlimDay>(`${id}/days/${d}.json`).catch(e => { dayCache.delete(d); throw e; }));
    return dayCache.get(d)!;
  };

  // region outlines are the official ones of the ROG (Rise of Governors) map; only worlds whose villages carry those regions get them
  const regNames = new Set(L.v.map(r => String(r[8] || '')).filter(Boolean));
  const regions = regionsAll.filter(r => regNames.has(r.n));
  const regIdx = new Map(regions.map((r, i) => [r.n, i]));
  const villages: Village[] = L.v.map((r, idx) => {
    const [x, y] = xyOf(+r[0]), pl = L.p[+r[3]] ?? ['', 0];
    return {
      idx, x, y, r: regIdx.get(String(r[8] || '')) ?? -1, tribe: +r[2], name: String(r[5]), player: pl[0], ally: L.a[pl[1]] ?? '',
      pop: +r[4], flags: +r[6], vp: +r[7], id: +r[1], pid: +r[3],
    };
  });

  // history: the last HIST_DAYS days (older ones load on demand under "Day & changes")
  const dates = info.days.slice(-HIST_DAYS), today = L.date || dates[dates.length - 1];
  const old = await Promise.all(dates.slice(0, -1).map(d => getDay(d).then(rowsOf).catch(() => null)));
  const todayRows: DayRow[] = villages.map(v => [v.id, v.x, v.y, v.pid, v.tribe, v.pop, v.name, v.player, v.ally]);
  const days = dates.slice(0, -1).map((d, i) => [d, old[i]] as const).filter((d): d is readonly [string, DayRow[]] => !!d[1])
    .concat([[today, todayRows]]);
  const h = buildHistory(days, villages);

  // alliance renames: same alliance id, new tag (exact, thanks to the ids in the data)
  const ren: [string, string, string][] = []; let prevA: Record<string, string> | null = null;
  for (const d of dates) {
    const j = d === L.date ? L : await getDay(d).catch(() => null); if (!j) continue;
    if (prevA) for (const [aid, tag] of Object.entries(j.a)) if (prevA[aid] && prevA[aid] !== tag) ren.push([prevA[aid], tag, d]);
    prevA = j.a;
  }

  const speed = info.speed || 1;
  return {
    info, worlds, regions, villages, h, ren, days: info.days, updated: info.date || L.date || '', size,
    troopSpeed: speed >= 10 ? 4 : speed >= 2 ? 2 : 1, plans: id === HOME_WORLD,
    loadDay: d => getDay(d).then(rowsOf),
    traceTags: tags => traceTags(info.days, getDay, new Set(Object.values(L.a)), tags),
  };
}

/** Day-to-day history from the snapshots (oldest first): per-village and per-player population, growth days and events. */
function buildHistory(days: (readonly [string, DayRow[]])[], villages: Village[]): History {
  const byF = days.map(([, rows]) => new Map(rows.map(r => [r[1] + '|' + r[2], r])));
  const players = byF.map(d => {
    const p = new Map<number, [number, string, string]>();
    for (const r of d.values()) { let e = p.get(r[3]); if (!e) p.set(r[3], e = [0, r[8], r[7]]); e[0] += r[5]; }
    return p;
  });
  const last = byF.length - 1, ev: HistEvent[] = [], grew = new Map<number, Set<number>>();
  for (let i = 1; i <= last; i++) {
    const a = byF[i - 1], b = byF[i], pa = players[i - 1], pb = players[i];
    for (const [k, r] of b) {
      const o = a.get(k);
      if ((o && (o[3] !== r[3] || r[5] > o[5])) || (!o && pa.has(r[3]))) { let g = grew.get(r[3]); if (!g) grew.set(r[3], g = new Set()); g.add(i); }
      if (!o) ev.push(['new', i, r[1], r[2], r[6], r[7], r[8], r[5], r[4], pa.has(r[3]) ? 0 : 1, r[3], 0]);
      else if (o[3] !== r[3]) ev.push(['conq', i, r[1], r[2], r[6], r[7], r[8], r[5], r[4], o[7] + (o[8] ? ` [${o[8]}]` : ''), r[3], o[3]]);
    }
    for (const [k, r] of a) if (!b.has(k)) ev.push(['gone', i, r[1], r[2], r[6], r[7], r[8], r[5], r[4], pb.has(r[3]) ? 0 : 1, r[3], 0]);
    for (const [uid, e] of pb) { const o = pa.get(uid); if (o && o[1] !== e[1]) ev.push(['ally', i, 0, 0, '', e[2], e[1], e[0], 0, o[1], uid, 0]); }
  }
  const pp: Record<string, number[]> = {}, pg: Record<string, string> = {};
  for (const uid of players[last].keys()) {
    pp[uid] = players.map(p => p.get(uid)?.[0] ?? -1);
    pg[uid] = players.map((_, i) => grew.get(uid)?.has(i) ? '1' : '0').join('');
  }
  const pun = days.slice(1).flatMap(([d, rows], i) => punishedOn(days[i][1], rows, d));
  const vp = villages.map(v => byF.map(d => d.get(v.x + '|' + v.y)?.[5] ?? -1));
  return { dates: days.map(d => d[0]), vp, pp, pg, ev, pun, players };
}

export const historyNote = (w: World) => {
  const D = w.h.dates, last = D.length - 1;
  return D.length ? `Data as of the end of ${dayOf(D[last])} · ${D.length} daily snapshot${D.length > 1 ? 's' : ''}, end of ${dayOf(D[0])} – ${dayOf(D[last])}` : '';
};

/**
 * Follows each tag that is gone today through the saved days: finds the last day it existed, then where its players
 * were the next day. At least 75% of them (and 3+, or all of a smaller alliance) under one tag counts; a tag that didn't
 * exist the day before is a rename, otherwise a merge. A renamed alliance can be renamed again, so the new tag is
 * followed too. Alliance ids aren't enough: the data changed its ids on 7 Dec 2026.
 */
async function traceTags(days: string[], getDay: (d: string) => Promise<SlimDay>, today: Set<string>, tags: string[]): Promise<TagFate[]> {
  const has = async (i: number, tag: string) => { const j = await getDay(days[i]).catch(() => null); return !!j && Object.values(j.a).includes(tag); };
  const members = (j: SlimDay, tag: string) => {
    const ids = new Set(Object.entries(j.a).filter(([, t]) => t === tag).map(([id]) => +id));
    return Object.entries(j.p).filter(([, p]) => ids.has(p[1])).map(([pid]) => pid);
  };
  /** the last day index on which the tag exists, searching backwards from `before` */
  async function lastDay(tag: string, before: number) {
    let lo = 0, hi = before;                       // binary search, assuming a tag exists for one stretch of days
    if (!(await has(lo, tag))) { for (let i = before; i >= 0; i--) if (await has(i, tag)) return i; return -1; }
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (await has(mid, tag)) lo = mid; else hi = mid - 1; }
    return lo;
  }
  const out: TagFate[] = [];
  for (const start of tags) {
    let tag = start, before = days.length - 1;
    for (let hop = 0; hop < 5 && !today.has(tag); hop++) {
      const i = await lastDay(tag, before); if (i < 0 || i + 1 >= days.length) break;
      const a = await getDay(days[i]), b = await getDay(days[i + 1]), ps = members(a, tag);
      const count = new Map<string, number>();
      for (const pid of ps) { const p = b.p[pid]; const t = p ? b.a[p[1]] ?? '' : ''; if (t) count.set(t, (count.get(t) ?? 0) + 1); }
      const [to, n] = [...count].sort((x, y) => y[1] - x[1])[0] ?? ['', 0];
      if (!to || n < 0.75 * ps.length || (n < 3 && n < ps.length)) break;
      const kind = Object.values(a.a).includes(to) ? 'merge' : 'rename';
      out.push({ from: tag, to, day: days[i + 1], kind });
      if (kind === 'merge') break;
      tag = to; before = days.length - 1;
    }
  }
  return out;
}
