// Everything the tools know about the saved villages, put together for the overview and a village's own page.
import { useEffect, useMemo, useState } from 'react';
import { useStored } from '../../data/storage';
import type { Village } from '../../data/world';
import { useWorld } from '../../data/worldIndex';
import { useAccount } from '../account/account';
import { bldPlan, isSkip, stepDone, type BVillage } from '../builder/plan';
import type { BState } from '../builder/state';
import { goingAway, loadStocks, type Away } from '../dashboard/away';
import { extraOf } from '../dashboard/model';
import { loadSupply, placeVillages, planSupply, type VPlan } from '../recruit/supply';
import { active, loadTrade, sum4, type Route, type TradeData } from '../trade/model';

/** steps of the build plan: built, left out, all of them */
export function progress(st: BState, v: BVillage) {
  const steps = bldPlan(v, extraOf(st, v)), done = steps.filter(s => stepDone(v, s)).length;
  return { done, skipped: steps.filter(s => !stepDone(v, s) && isSkip(v, s)).length, all: steps.length };
}
export interface RouteLine { src: string; from: string; r: Route }
/** the switched-on routes that leave a place, and those that arrive there */
export function routesAt(trd: TradeData, xy: string): { out: RouteLine[]; in: RouteLine[] } {
  const all = Object.entries(trd.v).flatMap(([src, s]) => s.routes.filter(r => r.rows.some(active)).map(r => ({ src, from: s.name, r })));
  return { out: all.filter(x => x.src === xy), in: all.filter(x => x.r.to === xy) };
}
export const perDay = (r: Route) => sum4(r.rows.filter(active));

/** hours: how far ahead to look for what runs out */
export function useVillages(st: BState, hours: number) {
  const w = useWorld(), speed = w.info.speed || 1, pid = useAccount().pid ?? undefined;
  const [sup, setSup] = useStored('supply', loadSupply), [trd] = useStored('trade', loadTrade), [stocks, setStocks] = useStored('stock', loadStocks), [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { setNow(Date.now()); }, [st, stocks]);   // a number typed just now is never from the future
  const where = useMemo<Map<string, Village>>(() => placeVillages(st.v, w.villages, trd, pid), [st, w, trd, pid]);
  const plans = useMemo<Map<string, VPlan>>(() => new Map(planSupply(st.v, sup, w.villages, trd, speed, pid).list.map(p => [p.v.id, p])), [st, sup, w, trd, speed, pid]);
  const away = useMemo<Away>(() => goingAway(st.v, stocks, sup, trd, where, speed, now, now + hours * 36e5), [st, stocks, sup, trd, where, speed, now, hours]);
  return { w, sup, setSup, trd, stocks, setStocks, now, where, plans, away };
}
