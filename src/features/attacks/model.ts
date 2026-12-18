// Attacks: group attack, fake & defence coordinator. A plan = targets, sending villages with their speed settings,
// the sends (attacker → target, landing, kind) and one or more landing times. Saved in this browser and shared as a
// link (#attacks=<base64 JSON>). Villages are kept by coordinates; names come from today's map.sql. All times are
// server time (time zone set in the plan).
import type { WorldIndex } from '../../data/worldIndex';
import { pad, xyKey } from '../../lib/format';

export const UNITS: Record<number, [string, number][]> = {
  1: [['Legionnaire', 6], ['Praetorian', 5], ['Imperian', 7], ['Equites Legati', 16], ['Equites Imperatoris', 14], ['Equites Caesaris', 10], ['Battering ram', 4], ['Fire catapult', 3], ['Senator', 4], ['Settler', 5]],
  2: [['Clubswinger', 7], ['Spearman', 7], ['Axeman', 6], ['Scout', 9], ['Paladin', 10], ['Teutonic Knight', 9], ['Ram', 4], ['Catapult', 3], ['Chief', 4], ['Settler', 5]],
  3: [['Phalanx', 7], ['Swordsman', 6], ['Pathfinder', 17], ['Theutates Thunder', 19], ['Druidrider', 16], ['Haeduan', 13], ['Ram', 4], ['Trebuchet', 3], ['Chieftain', 5], ['Settler', 5]],
  6: [['Slave Militia', 7], ['Ash Warden', 6], ['Khopesh Warrior', 7], ['Sopdu Explorer', 16], ['Anhur Guard', 15], ['Resheph Chariot', 10], ['Ram', 4], ['Stone Catapult', 3], ['Nomarch', 4], ['Settler', 5]],
  7: [['Mercenary', 7], ['Bowman', 6], ['Spotter', 19], ['Steppe Rider', 16], ['Marksman', 15], ['Marauder', 14], ['Ram', 4], ['Catapult', 3], ['Logades', 5], ['Settler', 5]],
  8: [['Hoplite', 6], ['Sentinel', 9], ['Shieldsman', 8], ['Twinsteel Therion', 6], ['Elpida Rider', 16], ['Corinthian Crusher', 9], ['Ram', 4], ['Ballista', 3], ['Ephor', 4], ['Settler', 5]],
};
export const unitsOf = (tribe: number) => UNITS[tribe] ?? UNITS[2];
export const ARTS: [number, string][] = [[1, 'none'], [1.5, 'great Titan boots ×1.5'], [2, 'small Titan boots ×2'], [3, 'unique Titan boots ×3']];
export const BOOTS = [0, 25, 50, 75];
export const KIND_COL = { real: '#ff5a5a', fake: '#6ea8ff', support: '#3fdc6e' } as const;
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const CLASH_S = 20;   // two sends from one village closer than this are hard to do in time

export type Kind = 'real' | 'fake';
/** a sending village: [x, y, unitIdx, tsLevel, heroGoes(0/1), bootsPct, artifactMult, heroSpeed] */
export type Sender = number[];
/** a target: [x, y, planned kind] */
export type Target = [number, number, Kind];
export interface Send { k: string; l: string; c: Kind }   // k = 'ax|ay>tx|ty', l = landing id
export interface Landing { id: string; t: string }
export interface AttackPlan {
  mode: 'attack' | 'defence';
  t: Target[]; a: Sender[]; s: Send[]; L: Landing[];
  tz: number; map: number; ml: string;            // ml: draw only this landing on the map
  b: { l: string; k: 'auto' | Kind };              // the brush: which landing and kind a click in the grid adds
}

export const atkDefault = (): AttackPlan => ({ mode: 'attack', t: [], a: [], s: [], L: [{ id: 'A', t: '' }], tz: 0, map: 1, ml: '', b: { l: 'A', k: 'auto' } });

/** Any stored or linked plan → a complete one (older plans had one landing time and the kind per target). */
export function atkNorm(p: unknown): AttackPlan {
  const src = (p ?? {}) as Record<string, unknown> & Partial<AttackPlan> & { land?: string };
  const o: AttackPlan = Object.assign(atkDefault(), src);
  o.mode = o.mode === 'defence' ? 'defence' : 'attack';
  o.t = (Array.isArray(o.t) ? o.t : []).map(t => [+t[0], +t[1], t[2] === 'fake' ? 'fake' : 'real']);
  o.a = (Array.isArray(o.a) ? o.a : []).map(a => { const x = a.slice(); while (x.length < 8) x.push([0, 0, 0, 0, 0, 0, 1, 7][x.length]); return x; });
  if (!Array.isArray(src.L) || !src.L.length) o.L = [{ id: 'A', t: String(src.land || '') }];
  o.L = o.L.map((x, i) => ({ id: String(x?.id || LETTERS[i]), t: String(x?.t || '') }));
  const ids = new Set(o.L.map(x => x.id));
  const tKind = (k: string): Kind => { const t = o.t.find(t => `${t[0]}|${t[1]}` === String(k).split('>')[1]); return t?.[2] === 'fake' ? 'fake' : 'real'; };
  const seen = new Set<string>();
  o.s = (Array.isArray(o.s) ? o.s : []).map((x: Send | string) => {
    const k = typeof x === 'string' ? x : x?.k, sx = typeof x === 'string' ? null : x;
    return { k, l: sx && ids.has(sx.l) ? sx.l : o.L[0].id, c: sx && (sx.c === 'real' || sx.c === 'fake') ? sx.c : tKind(k) };
  }).filter(x => x.k && !seen.has(x.k + '@' + x.l) && seen.add(x.k + '@' + x.l));
  if (!o.b || !ids.has(o.b.l)) o.b = { l: o.L[0].id, k: 'auto' };
  if (!['auto', 'real', 'fake'].includes(o.b.k)) o.b.k = 'auto';
  if (o.ml && !ids.has(o.ml)) o.ml = '';
  o.tz = +o.tz || 0;
  delete (o as Partial<AttackPlan> & { land?: string; gap?: unknown }).land;
  delete (o as Partial<AttackPlan> & { gap?: unknown }).gap;
  return o;
}

// links: the whole plan, base64url
export const b64e = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const b64d = (b: string) => new TextDecoder().decode(Uint8Array.from(atob(b.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

export interface VLabel { name: string; player: string; ally: string; tribe: number; pop: number }
export const vLabel = (w: WorldIndex, x: number, y: number): VLabel => {
  const v = w.villageAt(x, y);
  return v ? { name: v.name, player: v.player, ally: v.ally, tribe: v.tribe, pop: v.pop } : { name: '?', player: '', ally: '', tribe: 0, pop: 0 };
};
export const sendKey = (a: ArrayLike<unknown>, t: ArrayLike<unknown>) => xyKey(+a[0]!, +a[1]!) + ">" + xyKey(+t[0]!, +t[1]!);
export const unitTxt = (w: WorldIndex, a: Sender) => { const us = unitsOf(vLabel(w, a[0], a[1]).tribe); return (us[a[2]] ?? us[0])[0] + (a[4] ? ' + hero' : ''); };

/** travel time in seconds with the village's unit (and the hero if he goes) */
export function travelSec(w: WorldIndex, a: Sender, t: readonly [number, number, ...unknown[]], hero: boolean) {
  const us = unitsOf(vLabel(w, a[0], a[1]).tribe);
  let v = (us[a[2]] ?? us[0])[1];
  if (hero) v = Math.min(v, +a[7] || 7);
  const d = Math.hypot(a[0] - t[0], a[1] - t[1]), sp = v * w.troopSpeed * (+a[6] || 1), f = 1 + (+a[3] || 0) * 0.2 + (hero ? (+a[5] || 0) / 100 : 0);
  return Math.round((d <= 20 ? d / sp : 20 / sp + (d - 20) / (sp * f)) * 3600);
}

// ----- times -----
export function timesOf(tz: number) {
  const tzMs = (+tz || 0) * 36e5;
  const srv = (ms: number, withDate = false) => {
    const d = new Date(ms + tzMs);
    return (withDate ? `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ` : '') + `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  };
  // this computer's clock for the same moment; the date is added when it is another day than on the server
  const local = (ms: number) => {
    const d = new Date(ms), sd = new Date(ms + tzMs);
    return (d.getDate() !== sd.getUTCDate() ? `${pad(d.getDate())}.${pad(d.getMonth() + 1)}. ` : '') + `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };
  /** "2026-12-10 22:30:00", "10.12.2026 22:30:00" or "22:30:00" (the next time it's 22:30) → ms; NaN if not understood, null if empty */
  const parse = (str: string): number | null => {
    const t = (str || '').trim(); if (!t) return null; let m: RegExpMatchArray | null;
    if ((m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0)) - tzMs;
    if ((m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})\.?,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) return Date.UTC(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)) - tzMs;
    if ((m = t.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/))) {
      const n = new Date(Date.now() + tzMs);
      let ms = Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate(), +m[1], +m[2], +(m[3] || 0)) - tzMs;
      if (ms < Date.now()) ms += 864e5;
      return ms;
    }
    return NaN;
  };
  return { srv, local, parse };
}

export interface SendRow {
  idx: number; s: Send; a: Sender; t: Target; A: VLabel; T: VLabel; tr: number; lid: string; d: number;
  kind: Kind | 'support'; land: number | null; send: number | null; clash?: SendRow;
}
/** every send in order of when to send it, with sends from one village too close together marked */
export function sendRows(w: WorldIndex, p: AttackPlan): SendRow[] {
  const { parse } = timesOf(p.tz), rows: SendRow[] = [], D = p.mode === 'defence';
  const findA = (k: string) => p.a.find(a => xyKey(a[0], a[1]) === k.split('>')[0]);
  const findT = (k: string) => p.t.find(t => xyKey(t[0], t[1]) === k.split('>')[1]);
  p.s.forEach((s, idx) => {
    const a = findA(s.k), t = findT(s.k); if (!a || !t) return;
    const L = parse(p.L.find(x => x.id === s.l)?.t ?? ''), tr = travelSec(w, a, t, !!a[4]), land = L != null && L > 0 ? L : null;
    rows.push({ idx, s, a, t, A: vLabel(w, a[0], a[1]), T: vLabel(w, t[0], t[1]), tr, lid: s.l, d: Math.hypot(a[0] - t[0], a[1] - t[1]),
      kind: D ? 'support' : s.c, land, send: land != null ? land - tr * 1000 : null });
  });
  rows.sort((x, y) => (x.send ?? 0) - (y.send ?? 0) || y.tr - x.tr || x.A.player.localeCompare(y.A.player));
  const last = new Map<string, SendRow>();
  for (const r of rows) {
    if (r.send == null) continue;
    const k = xyKey(r.a[0], r.a[1]), q = last.get(k);
    if (q && q.send != null && r.send - q.send < CLASH_S * 1000) { r.clash = q; q.clash = q.clash || r; }
    last.set(k, r);
  }
  return rows;
}
/** earliest possible landing for one landing time: now + the longest travel time among its sends */
export function earliest(rows: SendRow[], lid: string) {
  const mine = rows.filter(r => r.lid === lid); if (!mine.length) return null;
  const r = mine.reduce((m, x) => (x.tr > m.tr ? x : m));
  return { ms: Math.ceil((Date.now() + r.tr * 1000) / 1000) * 1000, r };
}
