// The player's own account on the chosen world: who they are on the map and the bonuses every tool counts with. Edited on
// My account. The player is kept with Neighbour watch's settings ("watch") and the bonuses with the supply planner's ("supply").
import { useMemo } from 'react';
import { readStored, useStored, writeStored } from '../../data/storage';
import type { Village } from '../../data/world';
import { useWorld } from '../../data/worldIndex';
import { newVillage, type BVillage } from '../builder/plan';
import type { BState } from '../builder/state';
import { ARTIFACTS } from '../recruit/model';
import type { SupplySettings } from '../recruit/supply';

const pidOf = (raw: unknown) => (raw as { pid?: number | null } | null)?.pid ?? null;
export interface Account { pid: number | null; name: string; ally: string; tribe: number; villages: Village[] }

/** the player's id, their name, alliance and villages on the newest map; villages: biggest first, empty when they are gone from the map */
export function useAccount(): Account {
  const w = useWorld(), [pid] = useStored('watch', pidOf);
  return useMemo(() => {
    const villages = pid == null ? [] : w.villages.filter(v => v.pid === pid).sort((a, b) => b.pop - a.pop), v = villages[0];
    return { pid, villages, name: v?.player ?? '', ally: v?.ally ?? '', tribe: mainTribe(villages) };
  }, [w, pid]);
}
/** the capital's tribe; conquered villages can be of others */
export const mainTribe = (vs: Village[]) => (vs.find(v => v.flags & 1) ?? vs[0])?.tribe ?? 1;

/** another player also starts Neighbour watch with all of their villages */
export const setPlayer = (pid: number | null) => writeStored('watch', { ...readStored<object | null>('watch', null), pid, on: [] });

/** which of the account's villages have a build plan, matched by name; two villages of one name need two plans */
export function matchPlans(villages: Village[], plans: BVillage[]) {
  const free = [...plans], at = new Map<number, BVillage>();
  for (const v of villages) { const i = free.findIndex(p => p.name.trim() === v.name.trim()); if (i >= 0) at.set(v.id, free.splice(i, 1)[0]); }
  return { at, rest: free };
}
/** the owner of most villages named like the build plans, when that is clear */
export function guessPlayer(villages: Village[], plans: BVillage[]): Village | null {
  const names = new Set(plans.map(p => p.name.trim())), n = new Map<number, Set<string>>();
  for (const v of villages) if (v.pid !== 1 && names.has(v.name.trim())) n.set(v.pid, (n.get(v.pid) ?? new Set()).add(v.name.trim()));
  const [a, b] = [...n].sort((x, y) => y[1].size - x[1].size);
  return a && a[1].size >= 2 && a[1].size > (b?.[1].size ?? 0) ? villages.find(v => v.pid === a[0])! : null;
}
/** adds build plans for villages on the map; their levels are not on the map and start empty */
export function addPlans(s: BState, list: Village[], tribe: number) {
  for (const v of list) {
    const n: BVillage = { ...newVillage(v.name.trim()), tribe: String(v.tribe === 5 ? tribe : v.tribe), role: 'sup', cap: !!(v.flags & 1) };
    s.v.push(n); s.cur ||= n.id;
  }
}

/** the bonuses on training time, in words; name: the build plan a village id belongs to */
export function bonusText(s: SupplySettings, name: (id: string) => string | undefined) {
  const helm = s.helm.at ? [s.helm.inf && `barracks helmet ${s.helm.inf}%`, s.helm.cav && `stable helmet ${s.helm.cav}%`].filter(Boolean).join(', ') : '';
  const where = helm && name(s.helm.at), art = s.art < 1 && ARTIFACTS.find(a => a.v === s.art)?.label.toLowerCase().replace(' ', ' artifact '), small = s.small.map(name).filter(Boolean);
  return [helm && helm + (where ? ` in ${where}` : ''), art && `${art} in all villages`, small.length > 0 && `small artifact −50% in ${small.join(' and ')}`, s.ally && `alliance ${2 * s.ally}%`].filter(Boolean).join(' · ') || 'none';
}
