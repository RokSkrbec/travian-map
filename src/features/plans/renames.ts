// Plan alliances are kept by tag, so a renamed alliance would lose its numbers. Tags missing from today's map.sql are
// traced through the saved days (by their players); renames then count as the new tag everywhere, map filters included.
import { useEffect } from 'react';
import { useApp } from '../../app/store';
import type { WorldIndex } from '../../data/worldIndex';

export function usePlanRenames(w: WorldIndex) {
  const plan = useApp(s => s.plan);
  useEffect(() => {
    const missing = [...new Set(plan.alliances.map(a => a.tag))].filter(t => t && !w.fates.has(t) && !w.allyByTag.has(w.allyCanon(t)));
    if (!missing.length) return;
    let live = true;
    w.traceTags(missing).then(found => {
      if (!live || !found.length) return;
      w.addFates(found);
      useApp.setState(s => ({ renVer: s.renVer + 1 }));
    }).catch(e => console.warn('Could not trace alliance renames', e));
    return () => { live = false; };
  }, [plan, w]);
}

/** today's tag for a plan alliance, and a note when it was renamed or merged */
export function useNowTag(w: WorldIndex, tag: string) {
  useApp(s => s.renVer);   // re-render when renames are found
  return { now: w.allyCanon(tag), fate: w.fates.get(tag) };
}
