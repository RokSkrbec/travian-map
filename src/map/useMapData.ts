// What the map shows, worked out from the world and the settings: the day (today or a saved one), the changes
// since a compared day, the villages that pass the filters, their colours and the plan overlay.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { CMP, useApp, type CmpType } from '../app/store';
import type { Village } from '../data/world';
import { tileOf, type WorldIndex } from '../data/worldIndex';
import { overlayRegions, type OverlayEntry } from '../features/plans/model';
import { TRIBES } from './colors';
import { vType } from './render';

export interface Change { t: CmpType; from?: string; pop?: number; d?: number }
export interface Comparison {
  by: Map<number, Change>;               // village id → change (missing = no change)
  gone: Village[]; goneAt: Map<number, Village>;
  n: Record<CmpType, number>;
}
export interface MapData {
  mv: Village[];                         // the day's villages
  mvAt: Map<number, Village>;
  cmp: Comparison | null;
  loading: boolean; error: string;
  visible: Village[];
  colorOf: (v: Village) => string;
  allyColor: (tag: string) => string;
  overlay: Map<number, OverlayEntry[]>;
  dayAllies: { tag: string; n: number; pop: number; players: Set<string>; was: Set<string> }[];
}

const PAL = ['#ff4d4d', '#4dd2ff', '#ffd24d', '#7dff4d', '#ff4dd2', '#b54dff', '#ff9a4d', '#4dffb8', '#ffffff', '#4d7dff', '#c8ff4d', '#ff8fb3', '#8fe3ff', '#e0b0ff', '#ffe08f', '#9aff9a'];
const GREY = '#6b7280';

function compare(A: Village[], B: Village[]): Comparison {
  const a = new Map(A.map(v => [v.id, v])), by = new Map<number, Change>(), inB = new Set<number>();
  const n: Record<CmpType, number> = { new: 0, conq: 0, grew: 0, drop: 0, same: 0, gone: 0 };
  for (const v of B) {
    inB.add(v.id); const o = a.get(v.id); let c: Change | null = null;
    if (!o) c = { t: 'new' };
    else if (o.pid !== v.pid) c = { t: 'conq', from: o.player + (o.ally ? ` [${o.ally}]` : ''), pop: o.pop, d: v.pop - o.pop };
    else if (v.pop !== o.pop) c = { t: v.pop > o.pop ? 'grew' : 'drop', pop: o.pop, d: v.pop - o.pop };
    if (c) by.set(v.id, c);
    n[c ? c.t : 'same']++;
  }
  const gone = A.filter(v => !inB.has(v.id)); n.gone = gone.length;
  return { by, gone, goneAt: new Map(gone.map(v => [tileOf(v.x, v.y), v])), n };
}

export function useMapData(w: WorldIndex): MapData {
  const s = useApp(useShallow(x => ({ renVer: x.renVer, day: x.day, cmp: x.cmp, allyOn: x.allyOn, colorBy: x.colorBy, tribes: x.tribes, highlighted: x.highlighted,
    who: x.who, cmpOn: x.cmpOn, types: x.types, onlyVP: x.onlyVP, onlyHighlighted: x.onlyHighlighted, minPop: x.minPop, plan: x.plan, ovOff: x.ovOff })));
  const [snaps, setSnaps] = useState<{ key: string; mv: Village[]; cmp: Comparison | null; error: string }>({ key: '>', mv: w.villages, cmp: null, error: '' });
  const latest = w.days[w.days.length - 1];
  const key = s.day + '>' + s.cmp;

  // a saved day as villages; type and victory points aren't in the snapshots, so today's are used
  useEffect(() => {
    let live = true;
    const todayById = new Map(w.villages.map(v => [v.id, v]));
    const load = async (d: string): Promise<Village[]> => {
      if (!d || d === latest) return w.villages;
      const rows = await w.loadDay(d);
      return rows.map((r, idx) => {
        const t = todayById.get(r[0]), reg = t && t.x === r[1] && t.y === r[2] ? t.r : w.geo.grid[tileOf(r[1], r[2])];
        return { idx, x: r[1], y: r[2], r: reg, tribe: r[4], name: r[6], player: r[7], ally: r[8], pop: r[5], flags: t?.flags ?? 0, vp: t?.vp ?? 0, id: r[0], pid: r[3] };
      });
    };
    const cmpDay = s.cmp && s.cmp < (s.day || latest) ? s.cmp : '';
    Promise.all([load(s.day), cmpDay ? load(cmpDay) : null])
      .then(([B, A]) => { if (live) setSnaps({ key, mv: B, cmp: A ? compare(A, B) : null, error: '' }); })
      .catch(() => { if (live) { setSnaps({ key, mv: w.villages, cmp: null, error: "Couldn't load that day's snapshot." }); useApp.setState({ day: '', cmp: '' }); } });
    return () => { live = false; };
  }, [w, key, latest, s.day, s.cmp]);

  const { mv, cmp } = snaps;
  const mvAt = useMemo(() => new Map(mv.map(v => [tileOf(v.x, v.y), v])), [mv]);

  const allyRank = useMemo(() => new Map(w.allies.map((a, i) => [a.tag, i])), [w]);
  const allyColor = useMemo(() => (tag: string) => {
    if (s.allyOn.length) { const i = s.allyOn.indexOf(tag); return i < 0 ? GREY : PAL[i % PAL.length]; }
    const r = allyRank.get(tag); return tag && r != null && r < PAL.length ? PAL[r] : GREY;
  }, [s.allyOn, allyRank]);
  const colorOf = useMemo(() => (v: Village) => {
    if (cmp) return CMP[cmp.by.get(v.id)?.t ?? 'same'][1];
    return s.colorBy === 'ally' ? allyColor(w.allyCanon(v.ally)) : (TRIBES[v.tribe]?.[1] ?? '#fff');
  }, [cmp, s.colorBy, allyColor, w, s.renVer]);

  const visible = useMemo(() => {
    const tribes = new Set(s.tribes), hl = new Set(s.highlighted), allyOn = new Set(s.allyOn), who = s.who.trim().toLowerCase(), cmpOn = new Set(s.cmpOn);
    return mv.filter(v => s.types[vType(v)] && tribes.has(v.tribe) && (!s.onlyVP || v.vp > 0)
      && (!s.onlyHighlighted || !hl.size || hl.has(v.r)) && v.pop >= s.minPop
      && (!who || v.player.toLowerCase().includes(who)) && (!allyOn.size || allyOn.has(w.allyCanon(v.ally)))
      && (!cmp || cmpOn.has(cmp.by.get(v.id)?.t ?? 'same')));
  }, [mv, cmp, w, s.types, s.tribes, s.onlyVP, s.onlyHighlighted, s.highlighted, s.minPop, s.who, s.allyOn, s.cmpOn, s.renVer]);

  const overlay = useMemo(() => overlayRegions(s.plan, new Set(s.ovOff), w.nameIdx), [s.plan, s.ovOff, w]);

  // the alliance list follows the day: an older day lists its alliances under today's name (renamed ones show the old name too)
  const dayAllies = useMemo(() => {
    const m = new Map<string, MapData['dayAllies'][number]>();
    for (const v of mv) {
      const k = w.allyCanon(v.ally), a = m.get(k) ?? { tag: k, n: 0, pop: 0, players: new Set<string>(), was: new Set<string>() };
      a.n++; a.pop += v.pop; a.players.add(v.player); if (v.ally !== k) a.was.add(v.ally); m.set(k, a);
    }
    return [...m.values()].sort((a, b) => b.n - a.n || b.pop - a.pop);
  }, [mv, w, s.renVer]);

  return { mv, mvAt, cmp, loading: snaps.key !== key, error: snaps.error, visible, colorOf, allyColor, overlay, dayAllies };
}

export const MapDataContext = createContext<MapData | null>(null);
export const useMapContext = () => {
  const d = useContext(MapDataContext);
  if (!d) throw new Error('useMapContext outside MapDataContext');
  return d;
};
