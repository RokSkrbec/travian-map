// Between the timer list and what this browser has saved for the open world: its data as list entries, and changes from other devices
// back into it. The computer has the villages; a phone that opens the Dashboard gets a copy of them and sends back what is changed there.
import { SK, readStored, writeStored } from '../data/storage';
import type { WorldIndex } from '../data/worldIndex';
import { worldLabel } from '../data/world';
import { sendRows, timesOf, unitTxt, waveTxt } from '../features/attacks/model';
import { remId, remLead, useAttack, useRemind } from '../features/attacks/state';
import type { BVillage } from '../features/builder/plan';
import { loadBuilder, type BState } from '../features/builder/state';
import { ahead, loadCp } from '../features/dashboard/cp';
import { queuesOf, toHeal } from '../features/dashboard/model';
import { loadDash } from '../features/dashboard/reminders';
import { hms } from '../lib/format';
import { keyOf, partsOf, type AtkV, type Doc, type Kind, type Values } from './doc';
import { phoneView } from '../lib/phone';
import { putAside } from './own';
import { soon, syncState, writeSync } from './sync';

/** what else the Dashboard calculates with: culture points, stock, production, trade routes and its own settings */
const KV = ['cp', 'stock', 'supply', 'trade', 'settle', 'cheapcp', 'away', 'watch'];
/** the part of a stored value that goes into the list: of the neighbour watch only who you are, of the culture points not the readings the
 *  Dashboard has yet to take in */
function kept(k: string, x: unknown): unknown {
  if (x == null || typeof x !== 'object') return null;
  if (k === 'watch') { const pid = (x as { pid?: number }).pid; return pid == null ? null : { pid }; }
  if (k === 'cp') { const { seen: _s, ...rest } = x as { seen?: unknown }; return rest; }
  return x;
}
/** the entries of the open world as this browser has them */
export function snapshot(w: WorldIndex, now: number): Record<string, unknown> {
  const W = w.info.id, out: Record<string, unknown> = {}, raw = readStored<unknown>('builder', null), dash = loadDash(readStored<unknown>('dash', null));
  out[keyOf(W, 'world')] = worldLabel(w.info);
  out[keyOf(W, 'set')] = { fest: dash.remind, lead: dash.lead, work: dash.work, train: dash.train };
  if (raw != null) {
    const st = loadBuilder(raw);
    for (const v of st.v) {
      out[keyOf(W, 'vil', v.id)] = { name: v.name, q: queuesOf(v).filter(p => p !== 'h' || toHeal(v)), th: +v.b.th > 0, ...(v.wounded != null ? { hurt: v.wounded } : {}) };
      const { fest: _f, work: _w, train: _t, ...rest } = v; out[keyOf(W, 'vd', v.id)] = rest;
      if (v.fest) out[keyOf(W, 'fest', v.id)] = v.fest;
      if (v.work?.length) out[keyOf(W, 'work', v.id)] = v.work;
      if (v.train && Object.keys(v.train).length) out[keyOf(W, 'train', v.id)] = v.train;
    }
    out[keyOf(W, 'bld')] = { order: st.v.map(v => v.id), ...(st.apo ? { apo: st.apo } : {}) };
    for (const k of KV) { const x = kept(k, readStored<unknown>(k, null)); if (x != null) out[keyOf(W, 'kv', k)] = x; }
    const a = ahead(loadCp(readStored<unknown>('cp', null)), st.v, w.info.speed || 1, now), s = a.stops[0];
    if (s) out[keyOf(W, 'slot')] = { slot: s.slot, at: Math.round(s.at / 6e5) * 6e5 };
  }
  const rem = useRemind.getState(), atk = useAttack.getState().atk, on = new Set(rem.on);
  if (on.size) {
    const { srv } = timesOf(atk.tz), lead = remLead(rem) * 60000, l: AtkV[] = [];
    for (const r of sendRows(w, atk)) if (r.send != null && r.send > now - 36e5 && on.has(remId(r))) l.push({ id: remId(r), at: r.send - lead, send: r.send,
      title: `${atk.mode === 'defence' ? 'Support' : r.kind.toUpperCase()}: send at ${srv(r.send, true).slice(11)}`,
      body: `From ${r.A.name} (${r.a[0]}|${r.a[1]}) to ${r.T.name} (${r.t[0]}|${r.t[1]})\n${unitTxt(w, r.a)}, travel ${hms(r.tr)}, lands ${srv(r.land!, true).slice(11)}${r.A.player ? ', ' + r.A.player : ''}${r.s.w && r.kind === 'real' ? `\n${r.waves.length > 1 ? `${r.waves.length} waves: ` : ''}${r.waves.map(waveTxt).join(', ')}` : ''}` });
    if (l.length) out[keyOf(W, 'atk')] = l;
  }
  return out;
}
export const asDoc = (l: Record<string, unknown>): Doc => Object.fromEntries(Object.entries(l).map(([k, v]) => [k, { t: 0, v }]));

/** entries that are worked out from others: only the computer writes them */
const DERIVED = (k: string) => { const { kind, vid } = partsOf(k); return ['world', 'vil', 'slot', 'atk'].includes(kind) || (kind === 'kv' && vid === 'watch'); };
const ORDER: Kind[] = ['vd', 'fest', 'work', 'train', 'bld', 'set', 'kv'];

/**
 * Compares three states of every entry: what this browser has, what the list has, and what both had the last time (base).
 * Changed here goes into the list; changed only in the list (on another device) goes into this browser's data.
 */
export function bridge(w: WorldIndex) {
  const s = syncState(); if (!s || (!s.main && !phoneView())) return;
  const now = Date.now(), W = w.info.id, mine = (x: string) => partsOf(x).world === W, txt = (v: unknown) => (v == null ? '' : JSON.stringify(v));
  let base = { ...s.base }, here = snapshot(w, now);
  if (!s.main && (!base[keyOf(W, 'bld')] || readStored<unknown>('builder', null) == null)) {
    // the first time on this phone: what it had itself is put aside, the computer's data comes in its place
    if (!s.doc[keyOf(W, 'bld')]?.v || !putAside(['builder', 'dash', ...KV].map(SK))) return;
    base = Object.fromEntries(Object.entries(base).filter(([k]) => !mine(k))); here = {};
    for (const k of ['builder', ...KV]) writeStored(k, undefined);
  }
  const doc = { ...s.doc }, back: [string, unknown][] = []; let sent = false;
  const put = (k: string) => { doc[k] = { t: Math.max(now, (doc[k]?.t ?? 0) + 1), v: here[k] ?? null }; sent = true; };
  for (const k of new Set([...Object.keys(here), ...Object.keys(doc).filter(mine)])) {
    const L = txt(here[k]), D = txt(doc[k]?.v), B = base[k] ?? '', only = DERIVED(k);
    if (L === D) { if (L) base[k] = L; else delete base[k]; continue; }
    if (s.main ? L !== B || only : L !== B && !only && !(D && !B)) { put(k); if (L) base[k] = L; else delete base[k]; }
    else if (!only || !s.main) { back.push([k, doc[k]?.v ?? null]); if (D) base[k] = D; else delete base[k]; }
  }
  // a queue or a village changed on the phone: its short entry for the timers follows, even while the computer is off
  if (!s.main && sent && !back.some(([k]) => partsOf(k).kind === 'vd')) for (const k of Object.keys(here)) if (partsOf(k).kind === 'vil' && txt(here[k]) !== txt(doc[k]?.v)) put(k);
  if (back.length && !takeIn(back)) return;   // no room in this browser: nothing counts as taken over
  if (sent || back.length || JSON.stringify(base) !== JSON.stringify(s.base)) writeSync({ ...s, doc, base });
  if (sent) soon();
}

/** writes entries from the list into this browser's data */
function takeIn(back: [string, unknown][]): boolean {
  const l = back.map(([k, v]) => ({ ...partsOf(k), v })).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)); let ok = true;
  if (l.some(x => ['vd', 'fest', 'work', 'train', 'bld'].includes(x.kind))) {
    const raw = readStored<unknown>('builder', null), st: BState = raw ? structuredClone(loadBuilder(raw)) : { cur: '', v: [] };
    for (const { kind, vid, v } of l) {
      const i = st.v.findIndex(y => y.id === vid), x = st.v[i];
      if (kind === 'vd') {
        if (!v) { if (x) st.v.splice(i, 1); }
        else if (x) st.v[i] = { ...(v as BVillage), ...(x.fest ? { fest: x.fest } : {}), ...(x.work ? { work: x.work } : {}), ...(x.train ? { train: x.train } : {}) };
        else st.v.push(v as BVillage);
      } else if (kind === 'fest' || kind === 'work' || kind === 'train') { if (x) { if (v) Object.assign(x, { [kind]: v }); else delete x[kind]; } }
      else if (kind === 'bld' && v) {
        const { order, apo } = v as { order: string[]; apo?: BState['apo'] }, at = (y: BVillage) => { const n = order.indexOf(y.id); return n < 0 ? order.length : n; };
        st.v.sort((a, b) => at(a) - at(b)); if (apo) st.apo = apo; else delete st.apo;
      }
    }
    if (!st.v.some(y => y.id === st.cur)) st.cur = st.v[0]?.id ?? '';
    if (st.v.length) ok = writeStored('builder', st);
  }
  for (const { kind, vid, v } of l) {
    if (!ok) return false;
    if (kind === 'set' && v) { const set = v as Values['set']; ok = saveDash({ remind: set.fest, lead: set.lead, work: set.work, train: set.train }); }
    if (kind === 'kv' && KV.includes(vid)) {
      const seen = vid === 'cp' ? readStored<{ seen?: unknown } | null>('cp', null)?.seen : undefined;
      ok = writeStored(vid, v == null ? undefined : seen ? { ...(v as object), seen } : v);
    }
  }
  return ok;
}
const saveDash = (p: object) => writeStored('dash', { ...loadDash(readStored<unknown>('dash', null)), ...p });
