// The attack plan and the reminder settings, shared by the Attacks tab, the map arrows, the reminders and the
// header's Copy link. Both are saved in this browser; the plan also travels as a link.
import { create } from 'zustand';
import { readStored, writeStored } from '../../data/storage';
import { atkNorm, b64e, type AttackPlan, type SendRow } from './model';

export const useAttack = create<{ atk: AttackPlan }>()(() => ({ atk: atkNorm(readStored('attack', null)) }));
/** change the plan (a copy is passed in) and save it */
export function editAtk(f: (p: AttackPlan) => void) {
  const p = structuredClone(useAttack.getState().atk);
  f(p);
  useAttack.setState({ atk: p });
  writeStored('attack', p);
}
export const replaceAtk = (p: AttackPlan) => { useAttack.setState({ atk: p }); writeStored('attack', p); };
/** a link with the whole plan, or the part given; of the address only the game world goes along */
export const attackLink = (p = useAttack.getState().atk) => {
  const w = new URLSearchParams(location.search).get('w');
  return `${location.origin}${location.pathname}${w ? `?w=${encodeURIComponent(w)}` : ''}#attacks=${b64e(JSON.stringify(p))}`;
};

// reminders: personal, never in the plan link
export const remId = (r: SendRow) => r.s.k + '@' + r.lid;
export interface Remind { on: string[]; lead: number }
export const useRemind = create<Remind>()(() => {
  const r = readStored<Partial<Remind>>('remind', {});
  return { on: Array.isArray(r.on) ? r.on : [], lead: +(r.lead ?? 10) || 10 };
});
export function editRemind(f: (r: Remind) => Partial<Remind>) {
  useRemind.setState(f(useRemind.getState()));
  writeStored('remind', useRemind.getState());
}
export const remLead = (r: Remind) => Math.max(1, Math.min(120, +r.lead || 10));
