// Everything worked out once from a loaded world: region geometry, alliances, per-region stats and lookups.
import { createContext, useContext } from 'react';
import { buildRegions, MIN, N, type Geometry } from '../map/geometry';
import type { TagFate, Village, World } from './world';

export interface AllyInfo { tag: string; n: number; pop: number; players: Set<string> }
export interface RegionStats { n: number; pop: number; by: Map<string, { n: number; pop: number; vp: number }> }

export interface WorldIndex extends World {
  names: string[];
  nameIdx: Map<string, number>;
  geo: Geometry;
  allies: AllyInfo[];                 // most villages first
  allyByTag: Map<string, AllyInfo>;
  regStats: RegionStats[];
  allyVP: Map<string, number>;
  /** tile index of a coordinate on the 401×401 grid */
  tile: (x: number, y: number) => number;
  villageAt: (x: number, y: number) => Village | undefined;
  regionAt: (x: number, y: number) => string;
  /** an alliance's newest name (renames found by the build, and those added from traceTags) */
  allyCanon: (tag: string) => string;
  /** renames and merges found by traceTags, by old tag */
  fates: Map<string, TagFate>;
  addFates: (f: TagFate[]) => void;
}

export const tileOf = (x: number, y: number) => (200 - y) * N + (x - MIN);

export function indexWorld(w: World): WorldIndex {
  const names = w.regions.map(r => r.n), nameIdx = new Map(names.map((n, i) => [n, i]));
  const geo = buildRegions(w.regions, w.villages);
  const at = new Map<number, Village>();
  for (const v of w.villages) at.set(tileOf(v.x, v.y), v);

  const m = new Map<string, AllyInfo>();
  for (const v of w.villages) {
    const a = m.get(v.ally) ?? { tag: v.ally, n: 0, pop: 0, players: new Set<string>() };
    a.n++; a.pop += v.pop; a.players.add(v.player); m.set(v.ally, a);
  }
  const allies = [...m.values()].sort((a, b) => b.n - a.n || b.pop - a.pop);

  const regStats: RegionStats[] = names.map(() => ({ n: 0, pop: 0, by: new Map() }));
  const allyVP = new Map<string, number>();
  for (const v of w.villages) {
    allyVP.set(v.ally, (allyVP.get(v.ally) ?? 0) + v.vp);
    if (v.r < 0) continue;
    const s = regStats[v.r]; s.n++; s.pop += v.pop;
    let a = s.by.get(v.ally); if (!a) s.by.set(v.ally, a = { n: 0, pop: 0, vp: 0 });
    a.n++; a.pop += v.pop; a.vp += v.vp;
  }

  const ren = new Map(w.ren.map(([o, n]) => [o, n]));
  const allyCanon = (t: string) => { let x = t, k = 0; while (ren.has(x) && k++ < 20) x = ren.get(x)!; return x; };
  const fates = new Map<string, TagFate>();
  const addFates = (fs: TagFate[]) => { for (const f of fs) { fates.set(f.from, f); if (f.kind === 'rename' && !ren.has(f.from)) ren.set(f.from, f.to); } };

  return {
    ...w, names, nameIdx, geo, allies, allyByTag: new Map(allies.map(a => [a.tag, a])), regStats, allyVP,
    tile: tileOf,
    villageAt: (x, y) => at.get(tileOf(x, y)),
    regionAt: (x, y) => { const r = geo.grid[tileOf(x, y)]; return r >= 0 ? names[r] : ''; },
    allyCanon, fates, addFates,
  };
}

export const WorldContext = createContext<WorldIndex | null>(null);
export function useWorld(): WorldIndex {
  const w = useContext(WorldContext);
  if (!w) throw new Error('useWorld outside WorldContext');
  return w;
}
