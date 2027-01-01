// Attacks: group attack, fake & defence coordinator. A plan = targets, sending villages with their speed settings,
// the sends (attacker → target, landing, kind, and the waves with their catapult aims) and one or more landing times. Saved in
// this browser and shared as a link (#attacks=<base64 JSON>). Villages are kept by coordinates; names come from today's map.sql. All times are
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
export const CLASH_S = 20;   // two sends of one player closer than this are hard to do in time
export const MAX_WAVES = 12;

/** what goes in a wave */
export const WHAT = { army: 'Whole army', part: 'Part of the army', cat: 'Catapults', chief: 'Escort and chief' } as const;
export type What = keyof typeof WHAT;
/** what catapults can aim at; two at once with the rally point at 20 */
export const AIMS = ['Random', 'Residence', 'Palace', 'Command Center', 'Main Building', 'Rally Point', 'Warehouse', 'Granary', 'Marketplace', 'Barracks', 'Stable', 'Workshop', 'Great Barracks', 'Great Stable',
  'Academy', 'Smithy', 'Hospital', 'Town Hall', 'Treasury', 'Tournament Square', 'Trade Office', 'Embassy', 'Cranny', 'Great Warehouse', 'Great Granary', 'Wonder of the World', 'Sawmill', 'Brickyard', 'Iron Foundry', 'Grain Mill', 'Bakery',
  'Woodcutter', 'Clay Pit', 'Iron Mine', 'Cropland'];
/** [what, aim, second aim]; an empty what = not said */
export type Wave = string[];

export type Kind = 'real' | 'fake';
/** a sending village: [x, y, unitIdx, tsLevel, heroGoes(0/1), bootsPct, artifactMult, heroSpeed] */
export type Sender = number[];
/** a target: [x, y, planned kind, goal] */
export type Target = [number, number, Kind, string?];
/** k = 'ax|ay>tx|ty', l = landing id · w: the waves of a real attack, a second apart · o: seconds after the landing time the first one lands ·
 *  u: another unit than the village's */
export interface Send { k: string; l: string; c: Kind; w?: Wave[]; o?: number; u?: number }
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
  o.t = (Array.isArray(o.t) ? o.t : []).map(t => { const g = typeof t[3] === 'string' ? t[3].slice(0, 60) : ''; return g ? [+t[0], +t[1], t[2] === 'fake' ? 'fake' : 'real', g] : [+t[0], +t[1], t[2] === 'fake' ? 'fake' : 'real']; });
  o.a = (Array.isArray(o.a) ? o.a : []).map(a => { const x = a.slice(); while (x.length < 8) x.push([0, 0, 0, 0, 0, 0, 1, 7][x.length]); return x; });
  if (!Array.isArray(src.L) || !src.L.length) o.L = [{ id: 'A', t: String(src.land || '') }];
  o.L = o.L.map((x, i) => ({ id: String(x?.id || LETTERS[i]), t: String(x?.t || '') }));
  const ids = new Set(o.L.map(x => x.id));
  const tKind = (k: string): Kind => { const t = o.t.find(t => `${t[0]}|${t[1]}` === String(k).split('>')[1]); return t?.[2] === 'fake' ? 'fake' : 'real'; };
  const seen = new Set<string>();
  o.s = (Array.isArray(o.s) ? o.s : []).map((x: Send | string) => {
    const k = typeof x === 'string' ? x : x?.k, sx = typeof x === 'string' ? null : x;
    const out: Send = { k, l: sx && ids.has(sx.l) ? sx.l : o.L[0].id, c: sx && (sx.c === 'real' || sx.c === 'fake') ? sx.c : tKind(k) };
    const w = (Array.isArray(sx?.w) ? sx.w : []).filter(Array.isArray).slice(0, MAX_WAVES).map(x => [x[0] in WHAT ? x[0] : '', ...x.slice(1, 3).filter(a => AIMS.includes(a))]);
    const off = Math.round(+(sx?.o ?? 0)), u = sx?.u;
    if (w.length) out.w = w;
    if (off > 0) out.o = Math.min(3600, off);
    if (typeof u === 'number' && u >= 0 && u < 10) out.u = Math.floor(u);
    return out;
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
  waves: Wave[];                                   // at least one
}
/** the waves of a send; fakes and support are one */
export const wavesOf = (s: Send, D = false): Wave[] => (D || s.c === 'fake' || !s.w?.length ? [['']] : s.w);
export const waveTxt = (x: Wave) => (x[0] ? WHAT[x[0] as What] : 'Attack') + (x.length > 1 ? ` on ${x.slice(1).join(' and ')}` : '');
/** every send in order of when to send it, with sends of one player too close together marked */
export function sendRows(w: WorldIndex, p: AttackPlan): SendRow[] {
  const { parse } = timesOf(p.tz), rows: SendRow[] = [], D = p.mode === 'defence';
  const findA = (k: string) => p.a.find(a => xyKey(a[0], a[1]) === k.split('>')[0]);
  const findT = (k: string) => p.t.find(t => xyKey(t[0], t[1]) === k.split('>')[1]);
  p.s.forEach((s, idx) => {
    const v = findA(s.k), t = findT(s.k); if (!v || !t) return;
    const a = s.u == null ? v : v.with(2, s.u), L = parse(p.L.find(x => x.id === s.l)?.t ?? ''), tr = travelSec(w, a, t, !!a[4]), land = L != null && L > 0 ? L + (s.o ?? 0) * 1000 : null;
    rows.push({ idx, s, a, t, A: vLabel(w, a[0], a[1]), T: vLabel(w, t[0], t[1]), tr, lid: s.l, d: Math.hypot(a[0] - t[0], a[1] - t[1]),
      kind: D ? 'support' : s.c, land, send: land != null ? land - tr * 1000 : null, waves: wavesOf(s, D) });
  });
  rows.sort((x, y) => (x.send ?? 0) - (y.send ?? 0) || y.tr - x.tr || x.A.player.localeCompare(y.A.player));
  const last = new Map<string, SendRow>();
  for (const r of rows) {
    if (r.send == null) continue;
    const k = r.A.player || xyKey(r.a[0], r.a[1]), q = last.get(k);
    if (q && q.send != null && r.send - sent(q) < CLASH_S * 1000) { r.clash = q; q.clash = q.clash || r; }
    last.set(k, r);
  }
  return rows;
}
/** when the last wave has left */
const sent = (r: SendRow) => r.send! + (r.waves.length - 1) * 1000;
/** earliest possible landing for one landing time: now + the longest travel time among its sends */
export function earliest(rows: SendRow[], lid: string) {
  const mine = rows.filter(r => r.lid === lid); if (!mine.length) return null;
  const need = (x: SendRow) => x.tr - (x.s.o ?? 0), r = mine.reduce((m, x) => (need(x) > need(m) ? x : m));
  return { ms: Math.ceil((Date.now() + need(r) * 1000) / 1000) * 1000, r };
}

/** the seconds after a landing time at which the next real attack on a target should start, so it lands after the ones planned */
export const nextOff = (p: AttackPlan, tk: string, lid: string) =>
  p.s.reduce((n, s) => (s.l === lid && s.c === 'real' && s.w && s.k.endsWith('>' + tk) ? Math.max(n, (s.o ?? 0) + s.w.length) : n), 0);
/** the waves a new real attack starts with */
export const newWaves = (n: number): Wave[] => Array.from({ length: n }, (_, i) => [i ? 'cat' : 'army']);

/** a new send: a real attack lands after the real ones already planned on the target */
export function newSend(p: AttackPlan, k: string, l: string, c: Kind, waves: number): Send {
  if (p.mode === 'defence' || c === 'fake') return { k, l, c };
  const o = nextOff(p, k.split('>')[1], l); return { k, l, c, w: newWaves(waves), ...(o ? { o } : {}) };
}

/** a mistake in the plan; tk, lid: the target and landing to open */
export interface Problem { text: string; tk?: string; lid?: string }
export function problemsOf(p: AttackPlan, rows: SendRow[]): Problem[] {
  const out: Problem[] = [], { parse } = timesOf(p.tz), D = p.mode === 'defence', tkOf = (r: SendRow) => xyKey(r.t[0], r.t[1]), many = p.L.length > 1;
  const at = (lid: string) => (many ? ` (landing ${lid})` : '');
  for (const x of p.L) if (rows.some(r => r.lid === x.id)) { const L = parse(x.t); if (L == null || !(L > 0)) out.push({ text: `${many ? `Landing ${x.id}` : 'The plan'} has no ${D ? 'arrival' : 'landing'} time`, lid: x.id }); }
  if (!D) {
    for (const r of rows) { const n = r.waves.filter(x => x[0] === 'cat' && x.length < 2).length; if (n) out.push({ text: `${r.A.name} to ${r.T.name}${at(r.lid)}: ${n === 1 ? 'a wave has' : `${n} waves have`} no catapult aim`, tk: tkOf(r), lid: r.lid }); }
    // the whole army leaves again before it is back (rows are in the order of sending)
    const away = new Map<string, SendRow>();
    for (const r of rows) {
      if (r.send == null || !r.waves.some(x => x[0] === 'army')) continue;
      const k = xyKey(r.a[0], r.a[1]), q = away.get(k);
      if (q && r.send < q.land! + q.tr * 1000) out.push({ text: `${r.A.name}'s whole army is planned twice: to ${q.T.name}${at(q.lid)} and ${r.T.name}${at(r.lid)}`, tk: tkOf(r), lid: r.lid });
      if (!q || r.land! + r.tr * 1000 > q.land! + q.tr * 1000) away.set(k, r);
    }
    // waves of two villages in the same second: which one hits first is luck
    const sec = new Map<string, SendRow>(), told = new Set<string>();
    for (const r of rows) if (r.s.w && r.kind === 'real' && r.land != null) r.waves.forEach((_, i) => {
      const k = `${tkOf(r)}@${r.land! + i * 1000}`, q = sec.get(k); if (!q) { sec.set(k, r); return; }
      const pair = [r.idx, q.idx].sort().join(); if (q === r || told.has(pair)) return; told.add(pair);
      out.push({ text: `${q.A.name} and ${r.A.name} land on ${r.T.name} in the same second${at(r.lid)}`, tk: tkOf(r), lid: r.lid });
    });
  }
  const tight = new Map<string, number>(); for (const r of rows) if (r.clash) tight.set(r.A.player || r.A.name, (tight.get(r.A.player || r.A.name) ?? 0) + 1);
  for (const [who, n] of tight) out.push({ text: `${who} has ${n} sends less than ${CLASH_S} s apart` });
  return out;
}
/** the part of a plan one player needs */
export function planOf(w: WorldIndex, p: AttackPlan, player: string): AttackPlan {
  const a = p.a.filter(x => vLabel(w, x[0], x[1]).player === player), from = new Set(a.map(x => xyKey(x[0], x[1]))), s = p.s.filter(x => from.has(x.k.split('>')[0]));
  const to = new Set(s.map(x => x.k.split('>')[1])), lids = new Set(s.map(x => x.l)), used = new Set(s.map(x => x.k.split('>')[0]));
  return atkNorm({ ...p, s, a: a.filter(x => used.has(xyKey(x[0], x[1]))), t: p.t.filter(x => to.has(xyKey(x[0], x[1]))), L: p.L.filter(x => lids.has(x.id)) });
}
