// The planned villages, shared by the Village builder and the Dashboard. Kept in this browser under "builder".
import { readStored, writeStored } from '../../data/storage';
import { newVillage, type BVillage } from './plan';

/** apo: the village where Apollodorus is active (he can only be in one) and his level, which is the same everywhere */
export interface BState { cur: string; v: BVillage[]; apo?: { at: string; lvl: number } }
export const loadBuilder = (raw: unknown): BState => {
  const s = (raw ?? {}) as Partial<BState>;
  if (Array.isArray(s.v) && s.v.length) return { cur: s.cur || s.v[0].id, v: s.v, apo: s.apo };
  const v = newVillage(); return { cur: v.id, v: [v] };
};
/** changes the saved villages right away (a copy is passed in); every open useStored('builder') follows */
export function editBuilder(f: (s: BState) => void) {
  const s = structuredClone(loadBuilder(readStored<unknown>('builder', null)));
  f(s);
  writeStored('builder', s);
}
