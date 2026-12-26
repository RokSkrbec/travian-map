// The computer's side of the timer list: what this browser knows about the open world as list entries, and changes from the phone back
// into the Village builder's data.
import { readStored, writeStored } from '../data/storage';
import type { WorldIndex } from '../data/worldIndex';
import { worldLabel } from '../data/world';
import { sendRows, timesOf, unitTxt } from '../features/attacks/model';
import { remId, remLead, useAttack, useRemind } from '../features/attacks/state';
import { editBuilder, loadBuilder } from '../features/builder/state';
import { ahead, loadCp } from '../features/dashboard/cp';
import { queuesOf } from '../features/dashboard/model';
import { loadDash } from '../features/dashboard/reminders';
import { hms } from '../lib/format';
import { keyOf, partsOf, type AtkV, type Doc, type FestV, type Place, type Values, type Work } from './doc';
import { soon, syncState, writeSync } from './sync';

/** the entries of the open world as this browser has them */
export function snapshot(w: WorldIndex, now: number): Record<string, unknown> {
  const W = w.info.id, out: Record<string, unknown> = {}, raw = readStored<unknown>('builder', null), dash = loadDash(readStored<unknown>('dash', null));
  out[keyOf(W, 'world')] = worldLabel(w.info);
  out[keyOf(W, 'set')] = { fest: dash.remind, lead: dash.lead, work: dash.work, train: dash.train };
  if (raw != null) {
    const st = loadBuilder(raw);
    for (const v of st.v) {
      out[keyOf(W, 'vil', v.id)] = { name: v.name, q: queuesOf(v), th: +v.b.th > 0 };
      if (v.fest) out[keyOf(W, 'fest', v.id)] = v.fest;
      if (v.work?.length) out[keyOf(W, 'work', v.id)] = v.work;
      if (v.train && Object.keys(v.train).length) out[keyOf(W, 'train', v.id)] = v.train;
    }
    const a = ahead(loadCp(readStored<unknown>('cp', null)), st.v, w.info.speed || 1, now), s = a.stops[0];
    if (s) out[keyOf(W, 'slot')] = { slot: s.slot, at: Math.round(s.at / 6e5) * 6e5 };
  }
  const rem = useRemind.getState(), atk = useAttack.getState().atk, on = new Set(rem.on);
  if (on.size) {
    const { srv } = timesOf(atk.tz), lead = remLead(rem) * 60000, l: AtkV[] = [];
    for (const r of sendRows(w, atk)) if (r.send != null && r.send > now - 36e5 && on.has(remId(r))) l.push({ id: remId(r), at: r.send - lead, send: r.send,
      title: `${atk.mode === 'defence' ? 'Support' : r.kind.toUpperCase()}: send at ${srv(r.send, true).slice(11)}`,
      body: `From ${r.A.name} (${r.a[0]}|${r.a[1]}) to ${r.T.name} (${r.t[0]}|${r.t[1]})\n${unitTxt(w, r.a)}, travel ${hms(r.tr)}, lands ${srv(r.land!, true).slice(11)}${r.A.player ? ', ' + r.A.player : ''}` });
    if (l.length) out[keyOf(W, 'atk')] = l;
  }
  return out;
}
export const asDoc = (l: Record<string, unknown>): Doc => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { t: 0, v }]));

/**
 * Compares three states of every entry: what this browser has, what the list has, and what both had the last time (base).
 * Changed here goes into the list; changed only in the list (on the phone) goes into the builder.
 */
export function bridge(w: WorldIndex) {
  const s = syncState(); if (!s?.main) return;
  const now = Date.now(), W = w.info.id, here = snapshot(w, now), txt = (v: unknown) => (v == null ? '' : JSON.stringify(v));
  const base = { ...s.base }, doc = { ...s.doc }, back: [string, unknown][] = []; let sent = false;
  for (const k of new Set([...Object.keys(here), ...Object.keys(doc).filter(x => partsOf(x).world === W)])) {
    const L = txt(here[k]), D = txt(doc[k]?.v), B = base[k] ?? '', kind = partsOf(k).kind;
    if (L === D) { if (L) base[k] = L; else delete base[k]; continue; }
    if (L !== B || !['fest', 'work', 'train', 'set'].includes(kind)) { doc[k] = { t: Math.max(now, (doc[k]?.t ?? 0) + 1), v: here[k] ?? null }; if (L) base[k] = L; else delete base[k]; sent = true; }
    else { back.push([k, doc[k]?.v ?? null]); if (D) base[k] = D; else delete base[k]; }
  }
  if (sent || back.length || JSON.stringify(base) !== JSON.stringify(s.base)) writeSync({ ...s, doc, base });
  if (back.length) {
    const vs = back.filter(([k]) => partsOf(k).kind !== 'set'), set = back.find(([k]) => partsOf(k).kind === 'set')?.[1] as Values['set'] | undefined;
    if (vs.length) editBuilder(st => {
      for (const [k, v] of vs) {
        const { kind, vid } = partsOf(k), x = st.v.find(y => y.id === vid); if (!x) continue;
        if (kind === 'fest') { if (v) x.fest = v as FestV; else delete x.fest; }
        else if (kind === 'work') { if (v) x.work = v as Work[]; else delete x.work; }
        else if (kind === 'train') { if (v) x.train = v as Partial<Record<Place, number>>; else delete x.train; }
      }
    });
    if (set) saveDash({ remind: set.fest, lead: set.lead, work: set.work, train: set.train });
  }
  if (sent) soon();
}
const saveDash = (p: object) => writeStored('dash', { ...loadDash(readStored<unknown>('dash', null)), ...p });
