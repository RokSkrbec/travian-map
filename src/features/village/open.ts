// The village that is open: the same one on its own page and in the build plans ("cur" of the saved villages).
import { set } from '../../app/store';
import { readStored } from '../../data/storage';
import { editBuilder, type BState } from '../builder/state';

/** its id, '' before there are any villages */
export const currentVillage = (raw: unknown = readStored<unknown>('builder', null)): string => {
  const s = raw as Partial<BState> | null, v = s?.v ?? [];
  return (v.find(x => x.id === s?.cur) ?? v[0])?.id ?? '';
};
/** makes it the open one; an id that isn't saved here (a link from someone else) changes nothing */
export function pickVillage(id: string) {
  if (!id || id === currentVillage() || !readStored<Partial<BState> | null>('builder', null)?.v?.some(x => x.id === id)) return;
  editBuilder(s => { s.cur = id; });
}
export function openVillage(id: string) { pickVillage(id); set({ page: 'village' }); }
