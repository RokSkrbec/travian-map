// Farms & changes settings: kept in this browser, the main ones also in the link.
import { create } from 'zustand';
import { readStored, writeStored } from '../../data/storage';

export const FDEF = { fFrom: '', fIdle: '2', fJudge: 'player', fDist: '', fMin: '', fMax: '', fAlly: 'nofriend', fIn: 'all', fQ: '', cSince: '1', cQ: '' };
export type FarmSettings = typeof FDEF;
const FURL: Partial<Record<keyof FarmSettings, string>> = { fFrom: 'from', fIdle: 'idle', fJudge: 'judge', fDist: 'dist', fMin: 'fmin', fMax: 'fmax', fAlly: 'fally', cSince: 'since' };

function initial(): FarmSettings {
  const o = readStored<Partial<FarmSettings>>('farms', {}), q = new URLSearchParams(location.search), s = { ...FDEF };
  for (const id of Object.keys(FDEF) as (keyof FarmSettings)[]) {
    const k = FURL[id];
    s[id] = k && q.has(k) ? q.get(k)! : String(o[id] || FDEF[id]);   // '' (older "all") → the default
  }
  return s;
}
export const useFarmSettings = create<FarmSettings>()(initial);
export function setFarm(p: Partial<FarmSettings>) {
  useFarmSettings.setState(p);
  writeStored('farms', useFarmSettings.getState());
}
/** adds the farm settings that differ from the defaults to a link */
export function farmsUrlParams(q: URLSearchParams) {
  const s = useFarmSettings.getState();
  for (const [id, k] of Object.entries(FURL)) { const v = String(s[id as keyof FarmSettings]).trim(); if (v && v !== FDEF[id as keyof FarmSettings]) q.set(k!, v); }
}
