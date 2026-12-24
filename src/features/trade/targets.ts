// Routes to villages that aren't in the game's own village list are found on the map by name.
import { useEffect } from 'react';
import type { Village } from '../../data/world';
import { useWorld } from '../../data/worldIndex';
import { xyKey } from '../../lib/format';
import type { TradeData } from './model';

/** the village called `name`: the sender's own one, else the only one on the map with that name */
export function findTarget(villages: Village[], from: string, name: string): string | null {
  const c = villages.filter(v => v.name === name); if (!c.length) return null;
  const me = villages.find(v => xyKey(v.x, v.y) === from), mine = me ? c.filter(v => v.player === me.player) : [];
  const v = (mine.length === 1 ? mine : c.length === 1 ? c : [])[0];
  return v ? xyKey(v.x, v.y) : null;
}
/** fills in targets that are saved without a place */
export function useFindTargets(trd: TradeData, setTrd: (f: (t: TradeData) => TradeData) => void) {
  const { villages } = useWorld();
  useEffect(() => {
    const found: [string, string, string][] = [];
    for (const sk in trd.v) for (const r of trd.v[sk].routes) if (!r.to) { const to = findTarget(villages, sk, r.name); if (to) found.push([sk, r.name, to]); }
    if (found.length) setTrd(t => { const n = structuredClone(t); for (const [sk, name, to] of found) for (const r of n.v[sk]?.routes ?? []) if (!r.to && r.name === name) r.to = to; return n; });
  }, [trd, setTrd, villages]);
}
