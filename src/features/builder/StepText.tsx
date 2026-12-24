import { FT, bName, type Step } from './plan';

/** "All croplands to level 8", "Embassy to level 5" */
export const StepText = ({ s, tribe }: { s: Step; tribe: number }) => s.k === 'f'
  ? (s.one ? <><b>One {FT[s.t][2]}</b> to level {s.lvl}</> : <><b>All {FT[s.t][1].toLowerCase()}</b> to level {s.lvl}</>)
  : <><b>{bName(s.id, tribe)}</b> to level {s.lvl}</>;
