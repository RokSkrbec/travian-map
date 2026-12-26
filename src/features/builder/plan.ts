// Village builder data and logic: buildings (Travian: Legends prerequisites and max levels), the build order per
// role / tribe / capital / field layout, and reading levels from pasted game pages.

import type { Place } from '../recruit/model';

/** a queue on the Dashboard: a training building, or h = the hospital */
export type Queue = Place | 'h';

export const FT: [string, string, string][] = [['wood', 'Woodcutters', 'woodcutter'], ['clay', 'Clay Pits', 'clay pit'], ['iron', 'Iron Mines', 'iron mine'], ['crop', 'Croplands', 'cropland']];
export const LAYOUTS = ['4-4-4-6', '3-4-5-6', '3-5-4-6', '4-3-5-6', '4-5-3-6', '5-3-4-6', '5-4-3-6', '4-4-3-7', '4-3-4-7', '3-4-4-7', '3-3-3-9', '1-1-1-15'];
const WALLS: Record<number, string> = { 1: 'City Wall', 2: 'Earth Wall', 3: 'Palisade', 6: 'Stone Wall', 7: 'Makeshift Wall', 8: 'Defensive Wall' };
// id: [name, max level, prerequisites {id: level}; 'f:crop' = one cropland at that level]
export const BLD: Record<string, [string, number, Record<string, number>]> = {
  mb: ['Main Building', 20, {}], rp: ['Rally Point', 20, {}], wh: ['Warehouse', 20, { mb: 1 }], gr: ['Granary', 20, { mb: 1 }], cr: ['Cranny', 10, {}],
  wall: ['Wall', 20, {}], bar: ['Barracks', 20, { mb: 3, rp: 1 }], mkt: ['Marketplace', 20, { mb: 3, wh: 1, gr: 1 }], emb: ['Embassy', 20, { mb: 1 }],
  aca: ['Academy', 20, { mb: 3, bar: 3 }], smi: ['Smithy', 20, { mb: 3, aca: 1 }], sta: ['Stable', 20, { smi: 3, aca: 5 }], ws: ['Workshop', 20, { mb: 5, aca: 10 }],
  res: ['Residence', 20, { mb: 5 }], pal: ['Palace', 20, { mb: 5, emb: 1 }], cc: ['Command Center', 20, { mb: 5 }],
  th: ['Town Hall', 20, { mb: 10, aca: 10 }], ts: ['Tournament Square', 20, { rp: 15 }], to: ['Trade Office', 20, { mkt: 20, sta: 10 }], hm: ["Hero's Mansion", 20, { mb: 3, rp: 1 }],
  gm: ['Grain Mill', 5, { 'f:crop': 5, mb: 5 }], bk: ['Bakery', 5, { 'f:crop': 10, mb: 5, gm: 5 }], sm: ['Sawmill', 5, { 'f:wood': 10, mb: 5 }], by: ['Brickyard', 5, { 'f:clay': 10, mb: 5 }], fo: ['Iron Foundry', 5, { 'f:iron': 10, mb: 5 }],
  hos: ['Hospital', 20, { mb: 10, aca: 15 }], sl: ["Stonemason's Lodge", 20, { mb: 5, pal: 3 }],
  trap: ['Trapper', 20, { rp: 1 }], hdt: ['Horse Drinking Trough', 20, { rp: 10, sta: 20 }], brew: ['Brewery', 20, { rp: 10, gr: 20 }], ww: ['Waterworks', 20, { hm: 10 }],
};
export const bName = (id: string, tribe: number) => (id === 'wall' ? WALLS[tribe] ?? 'Wall' : BLD[id][0]);
export const NOTE: Record<string, string> = {
  cr: 'hides resources from raids while you are small', rp: 'needed for barracks', res: 'residence 10 gives 2 settler slots for a new village',
  pal: 'palace 10 / 15 / 20 for settler slots', cc: 'Huns: command center replaces the residence', mkt: 'send and trade resources', ts: 'faster troops beyond 20 fields',
  ws: 'rams and catapults', to: 'merchants carry more', hos: 'heals part of the troops lost in battle', sl: 'capital only: buildings harder to destroy',
  bar: 'infantry', sta: 'cavalry', smi: 'weapon and armour upgrades for the units you train', aca: 'research units', emb: 'culture points; joins an alliance', wall: 'defence bonus for the troops in the village', th: 'celebrations for culture points', hdt: 'Romans: less crop upkeep for cavalry', trap: 'Gauls: catches attackers',
  ww: 'Egyptians: stronger oasis bonuses', brew: 'Teutons (capital): stronger attacks', gm: '+5% crop per level', bk: '+5% crop per level', sm: '+5% wood per level', by: '+5% clay per level', fo: '+5% iron per level',
};

// Apollodorus (Rise of Governors, support.travian.com/en/articles/241): in the one village where he is active, building is
// faster, part of the cost comes back to the hero's inventory, and these buildings can go past their normal maximum.
// Levels already built stay when he leaves. (Great warehouse and granary count too, but the builder doesn't plan them.)
export const APO: { time: number; back: number; extra: number }[] = [
  { time: 5, back: 2, extra: 0 }, { time: 10, back: 4, extra: 0 }, { time: 15, back: 6, extra: 1 }, { time: 20, back: 8, extra: 1 }, { time: 25, back: 10, extra: 2 },
];
const APO_RES = ['sm', 'by', 'fo', 'gm', 'bk'], APO_BLD = ['mb', 'wh', 'gr', ...APO_RES];
/** highest level of a building, with the extra levels Apollodorus gives (0 when he isn't active here) */
export const maxLv = (id: string, extra: number) => BLD[id][1] + (APO_BLD.includes(id) ? extra : 0);

// Culture points a building gives per day: base × 1.2^level, rounded; the bases give every value in Travian's own
// building tables (support.travian.com/articles/33). Spartans have the Asclepeion instead of the hospital, which gives more.
const CP: Record<string, number> = {
  mb: 2, rp: 1, wh: 1, gr: 1, cr: 1, wall: 1, bar: 1, mkt: 3, emb: 4, aca: 4, smi: 2, sta: 2, ws: 3, res: 2, pal: 5, cc: 2, th: 5, ts: 1, to: 3, hm: 1,
  gm: 1, bk: 1, sm: 1, by: 1, fo: 1, hos: 4, sl: 1, trap: 1, hdt: 3, brew: 4, ww: 2,
};
/** culture points per day at a level; a resource field counts as base 1 */
export const cpAt = (id: string | null, lvl: number, tribe = 0) => (lvl > 0 ? Math.round((!id ? 1 : id === 'hos' && tribe === 8 ? 5 : CP[id] ?? 0) * 1.2 ** lvl) : 0);

export type Role = 'off' | 'def' | 'sup' | 'cp';
/** a celebration timer (ms); q: those queued behind it, with the culture points each gives when it starts */
export interface Fest { end: number; len: number; q?: { at: number; end: number; cp: number }[] }
export interface BVillage { id: string; name: string; tribe: string; layout: string; role: Role; cap: boolean; f: number[][]; b: Record<string, number>; skip?: string[];
  /** Dashboard: in focus · queues to keep full (unset = by role) · celebration timer (end, and the length it was started with; ms) */
  star?: boolean; queue?: Queue[]; fest?: Fest;
  /** when each training queue runs out (ms, 0 = empty); shown on the Dashboard where known */
  train?: Partial<Record<Queue, number>>;
  /** troops waiting in the hospital to be healed, where known */
  wounded?: number;
  /** what is being built now, where known: name and when it is done (ms) */
  work?: { n: string; end: number }[] }
/** a template step: [building, level] · ['f', n] all fields · ['f1', n, type?] one field · ['ft', type, n] all of one type */
type TStep = [string, number] | ['f1', number, number] | ['ft', string, number];

// Orders follow Travian's own guides (support.travian.com, Game Guides):
//  - every village starts with "Developing resource villages": main building 10, all fields 2, rally point, one cropland 5, storage, marketplace,
//    residence 1 against conquest, main building 14–15
//  - economy before army: all fields 8, one of each 10 with the resource buildings to 3, all fields 9, all 10 with the resource buildings to 5;
//    15-croppers build only the grain mill and bakery
//  - offence ("Operational hammer"): barracks, stable and workshop running non-stop, smithy, tournament square, hospital; no great barracks/stable
//  - defence ("Defensive play"): infantry bulk, about 1 stable per 3–4 barracks (Romans none), tournament square ~15, hospital, high wall
//  - support / economy: storage, marketplace 20, trade office, academy, town hall for celebrations, cheap culture-point buildings
//  - culture points (our own order): cheapest culture points first by resources per point (Kirilloid's costs): embassy, marketplace, academy and
//    cranny early, town hall 1 for celebrations, then main building 20 and embassy / marketplace / academy 15, economy, and those three to 20
//  - capital: main building 20 first, fields above 10, stonemason's lodge, palace
function bldTemplate(role: Role, tribe: number, cap: boolean, crop: number): TStep[] {
  const settle = tribe === 7 && !cap ? 'cc' : cap ? 'pal' : 'res', c15 = crop >= 15;
  const res3: TStep[] = c15 ? [['gm', 3]] : [['sm', 3], ['by', 3], ['fo', 3], ['gm', 3]];
  const res5: TStep[] = c15 ? [['gm', 5], ['bk', 5]] : [['sm', 5], ['by', 5], ['fo', 5], ['gm', 5], ['bk', 5]];
  const T: TStep[] = [['mb', 3], ['f', 1], ['mb', 5], ['f', 2], ['rp', 1], ['f1', 5, 3], ['wh', 3], ['gr', 2], ['mb', 10], ['mkt', 1], [settle, 1], ['wh', 5], ['gr', 3]];
  if (role === 'cp') T.push(['emb', 5], ['mkt', 5], ['cr', 3], ['aca', 5]);
  if (cap) T.push(['mb', 15], ['f', 5], ['mb', 20], ['wh', 8], ['gr', 8]);
  else T.push(['mb', 14], ['wh', 8], ['gr', 5], ['f', 5], ['mb', 15]);
  const eco: TStep[] = [['f', 8], ['f1', 10] as TStep, ...res3, ['wh', 12], ['gr', 10], ['f', 9], ['f', 10], ...res5];
  const when = (c: boolean, s: TStep[]): TStep[] => (c ? s : []);
  if (role === 'off') T.push(
    ['bar', 1], ['f', 6], ['aca', 5], ['smi', 3], ['bar', 5], ['f', 7], ...when(!cap, [['mb', 20]]), ['sta', 1],
    ...eco.slice(0, 2), ['bar', 10], ['aca', 10], ['sta', 10], ['ws', 1], ...eco.slice(2),
    ['bar', 15], ['sta', 15], ['smi', 10], ['ws', 10], ['rp', 10], ['ts', 10], ['hos', 5], ['wh', 15], ['gr', 15],
    ['bar', 20], ['sta', 20], ['ws', 20], ['smi', 20], ['ts', 15], ['hos', 10], ['rp', 20], ['aca', 20], [settle, 10],
    ...when(tribe === 1, [['hdt', 10]]), ...when(tribe === 2 && cap, [['brew', 10]]),
    ['ts', 20], ['wh', 20], ['gr', 20], ['hos', 20], ['wall', 10], ...when(tribe === 1, [['hdt', 20]]));
  else if (role === 'def') T.push(
    ['bar', 1], ['wall', 3], ...when(tribe === 3, [['trap', 3]]), ['f', 6], ['aca', 5], ['smi', 3], ['bar', 5], ['f', 7], ...when(!cap, [['mb', 20]]),
    ['wall', 8], ...eco.slice(0, 2), ['bar', 10], ['smi', 10], ...when(tribe === 3, [['trap', 10]]), ...eco.slice(2),
    ...when(tribe === 6, [['hm', 10], ['ww', 5]]),
    ['bar', 15], ['smi', 15], ...when(tribe !== 1, [['sta', 5]]), ['wall', 15], ['wh', 15], ['gr', 15], ['rp', 15], ['ts', 10], ['hos', 5],
    ['bar', 20], ['smi', 20], ...when(tribe !== 1, [['sta', 10]]), ['ts', 15], ['hos', 10], ['wall', 20], [settle, 10],
    ...when(tribe === 6, [['ww', 15]]), ...when(tribe === 3, [['trap', 20]]), ['wh', 20], ['gr', 20], ['hos', 15], ...when(tribe === 6, [['ww', 20]]));
  else if (role === 'cp') T.push(
    ['mkt', 10], ['aca', 10], ['th', 1], ['emb', 10], ['cr', 10], ['f', 6], ['ws', 1], ['smi', 3], ['sta', 1], ...when(!cap, [['mb', 20]]), ['f', 8],
    ['wh', 10], ['mkt', 15], ['aca', 15], ['emb', 15], ...eco.slice(1, -res5.length),
    ['wh', 15], ['mkt', 20], ['aca', 20], ['emb', 20], ...res5, ['gr', 15], [settle, 10], ['smi', 5], ['sta', 10], ['wall', 10], ['rp', 10], ['th', 10],
    ['hos', 10], ['gr', 20], ['wall', 20], ['wh', 20], ['rp', 20], ['hos', 15], ['smi', 20], ['to', 10], [settle, 20]);
  else T.push(
    ...eco.slice(0, 2), ...res3, ['mkt', 5], ['emb', 1], ['f', 9], ['wh', 12], ['gr', 12], ['f', 10], ...res5, ...when(!cap, [['mb', 20]]),
    ['mkt', 10], ['aca', 10], ['th', 1], ['rp', 10], ['wall', 5], ['bar', 3], ['smi', 3], ['sta', 3], ['emb', 5],
    ['th', 10], ['to', 5], ['mkt', 15], ['wh', 15], ['gr', 15], [settle, 10], ['aca', 15], ['mkt', 20], ['to', 10], ['wall', 10], ['emb', 10],
    ...when(tribe === 6, [['hm', 10], ['ww', 10]]), ['aca', 20], ['th', 15], ['to', 15], ['wh', 20], ['gr', 20], ['th', 20], ['to', 20]);
  // capital: fields go past 10, buildings harder to destroy, palace for settlers / chiefs
  if (cap) T.push(['pal', 10], ['sl', 10], ['ft', 'crop', c15 ? 13 : 12], ...when(!c15, [['f', 12]]), ['pal', 15], ['ft', 'crop', c15 ? 16 : 15], ['sl', 20], ['pal', 20],
    ...when(!c15, [['f', 15]]), ['ft', 'crop', c15 ? 20 : 18]);
  return T;
}
/**
 * Adds the levels past the maximum: storage right after its level 20; the main building and the resource buildings once the
 * resource buildings are at 5 (they are finished last in the economy part), or after main building 20 when that comes later.
 */
function withExtra(T: TStep[], extra: number): TStep[] {
  if (!extra) return T;
  const eco = T.findLastIndex(s => APO_RES.includes(s[0]) && s[1] === 5), mb = T.findIndex(s => s[0] === 'mb' && s[1] === 20), out: TStep[] = [];
  T.forEach((s, i) => {
    out.push(s);
    if ((s[0] === 'wh' || s[0] === 'gr') && s[1] === 20) out.push([s[0], 20 + extra]);
    if (i === eco) for (let n = 1; n <= extra; n++) for (const id of APO_RES) if (T.some(x => x[0] === id)) out.push([id, 5 + n]);
    if (mb >= 0 && i === Math.max(mb, eco)) out.push(['mb', 20 + extra]);
  });
  return out;
}
export const layoutCounts = (l: string) => l.split('-').map(Number);

export type Step =
  | { k: 'f'; t: number; lvl: number; from: number; one?: boolean; why?: string }
  | { k: 'b'; id: string; lvl: number; from: number; why?: string };

/** the template as single steps; prerequisites are put in front of what needs them */
export function bldPlan(v: BVillage, extra = 0): Step[] {
  const cnt = layoutCounts(v.layout), crop = cnt[3], order = crop >= 9 ? [3, 0, 1, 2] : [0, 1, 2, 3], tribe = +v.tribe, fmax = v.cap ? 20 : 10;
  const sim = { f: cnt.map((n): number => (n ? 0 : 99)), hi: cnt.map((n): number => (n ? 0 : 99)), b: { mb: 1 } as Record<string, number> }, steps: Step[] = [];
  // all fields of a type to n / the best field of a type to n (one-field steps are only needed while not all fields are there yet)
  const fstep = (t: number, n: number) => { n = Math.min(n, fmax); if (!cnt[t] || sim.f[t] >= n) return; steps.push({ k: 'f', t, lvl: n, from: sim.f[t] }); sim.f[t] = n; sim.hi[t] = Math.max(sim.hi[t], n); };
  const ostep = (t: number, n: number, why?: string) => { n = Math.min(n, fmax); if (!cnt[t] || sim.hi[t] >= n) return; if (cnt[t] === 1) return fstep(t, n); steps.push({ k: 'f', t, lvl: n, one: true, from: sim.hi[t], why }); sim.hi[t] = n; };
  const bstep = (id: string, lvl: number, why?: string) => {
    const B = BLD[id]; lvl = Math.min(lvl, maxLv(id, extra)); if ((sim.b[id] || 0) >= lvl) return;
    for (const [p, pl] of Object.entries(B[2])) { if (p.startsWith('f:')) ostep(FT.findIndex(f => f[0] === p.slice(2)), pl, bName(id, tribe)); else bstep(p, pl, bName(id, tribe)); }
    steps.push({ k: 'b', id, lvl, from: sim.b[id] || 0, why }); sim.b[id] = lvl;
  };
  for (const s of withExtra(bldTemplate(v.role, tribe, v.cap, crop), extra)) {
    if (s[0] === 'f') for (const t of order) fstep(t, s[1] as number);
    else if (s[0] === 'f1') for (const t of s.length > 2 ? [s[2] as number] : order) ostep(t, s[1] as number);
    else if (s[0] === 'ft') fstep(FT.findIndex(f => f[0] === s[1]), s[2] as number);
    else bstep(s[0], s[1] as number);
  }
  for (const t of order) fstep(t, 10);
  return steps;
}

// ----- reading pasted page text -----
// Looks for "<building or field name> … level N" (building pages, the construction list, tooltips). Fields of one type are filled
// in the order they appear. Several pages can be pasted after each other.
const B_ALIAS: Record<string, string | null> = Object.assign({}, ...Object.entries(BLD).map(([id, [n]]) => ({ [n.toLowerCase()]: id })), ...Object.values(WALLS).map(n => ({ [n.toLowerCase()]: 'wall' })),
  { mainbuilding: 'mb', 'main bldg': 'mb', rallypoint: 'rp', 'heros mansion': 'hm', 'hero’s mansion': 'hm', 'great warehouse': null, 'great granary': null });
const F_ALIAS: Record<string, number | null> = { woodcutter: 0, 'clay pit': 1, 'iron mine': 2, cropland: 3, 'crop field': 3, 'grain field': 3, forester: 0, lumber: null };
// The Resources page copies its 18 field levels as one run of digits in slot order ("101010…" = all at 10).
// Field types sit in fixed slots for each layout (1 wood, 2 clay, 3 iron, 4 crop); only the layouts known here can be mapped,
// for the others the levels are used only when all fields share one level.
export const SLOTS: Record<string, string> = { '3-3-3-9': '441442344334414212', '3-4-5-6': '341322344334414212', '4-4-4-6': '141322344334414212', '4-5-3-6': '141222344334414212', '5-3-4-6': '141312344334414212', '1-1-1-15': '441344444444444244' };
export function fieldDigits(text: string, max: number): number[] | { bad: string } | null {
  const line = text.split('\n').map(l => l.trim()).find(l => /^\d{18,40}$/.test(l)); if (!line) return null;
  // split into exactly 18 levels (0…max), taking two-digit levels where the count allows
  const memo = new Map<string, number[] | null>();
  const go = (i: number, k: number): number[] | null => {
    if (i === line.length) return k === 18 ? [] : null; if (k === 18) return null;
    const key = i + ',' + k; if (memo.has(key)) return memo.get(key)!;
    let r: number[] | null = null;
    if (line[i] !== '0' && i + 1 < line.length && +line.slice(i, i + 2) <= max) { const t = go(i + 2, k + 1); if (t) r = [+line.slice(i, i + 2), ...t]; }
    if (!r) { const t = go(i + 1, k + 1); if (t) r = [+line[i], ...t]; }
    memo.set(key, r); return r;
  };
  return go(0, 0) ?? { bad: line };
}
export function bldParse(text: string) {
  text = text.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '');
  const names = [...Object.keys(B_ALIAS), ...Object.keys(F_ALIAS)].filter(Boolean).sort((a, b) => b.length - a.length)
    .map(s => s.replace(/[.*+?^${}()|[\]\\’']/g, m => (m === '’' || m === "'" ? "['’]?" : '\\' + m)));
  // the level may run straight into a time ("Woodcutter Level 92:01:42 hrs." = level 9, 2:01:42 left)
  const re = new RegExp(`(${names.join('|')})s?\\s*[\\(\\[:–-]?\\s*(?:level|lvl\\.?|lv\\.?|stufe|nivel|stopnja)\\s*(\\d{1,2}?)(?=(?:[1-9]\\d?|0):\\d\\d:\\d\\d|[^\\d]|$)`, 'gi');
  const b: Record<string, number> = {}, f: number[][] = [[], [], [], []], queue: string[] = []; let m: RegExpExecArray | null, n = 0;
  while ((m = re.exec(text))) {
    const k = m[1].toLowerCase().replace(/['’]/g, ''), lvl = +m[2]; n++;
    // construction list: being built, not built yet
    const line = text.slice(text.lastIndexOf('\n', m.index) + 1, (text.indexOf('\n', m.index) + 1 || text.length + 1) - 1);
    if (/done at|hrs\.|\d:\d\d:\d\d/i.test(line)) { queue.push(m[1].replace(/^cancel/i, '') + ' to ' + lvl); continue; }
    const fk = Object.keys(F_ALIAS).find(a => a.replace(/['’]/g, '') === k);
    if (fk != null && F_ALIAS[fk] != null) { f[F_ALIAS[fk]!].push(lvl); continue; }
    const bk = Object.keys(B_ALIAS).find(a => a.replace(/['’]/g, '') === k), id = bk && B_ALIAS[bk];
    if (id) b[id] = Math.max(b[id] || 0, lvl);
  }
  return { b, f, n, queue };
}

// ----- a village's levels -----
export const newVillage = (name = 'My village'): BVillage => ({
  id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  name, tribe: '1', layout: '4-4-4-6', role: 'off', cap: false, f: [[], [], [], []], b: { mb: 1 },
});
/** field levels: one number per field of each type (missing = 0) */
export const fLv = (v: BVillage, t: number) => { const n = layoutCounts(v.layout)[t], a = v.f[t] || []; return Array.from({ length: n }, (_, i) => +a[i] || 0); };
const fMin = (v: BVillage, t: number) => { const a = fLv(v, t); return a.length ? Math.min(...a) : 99; };
const fMax = (v: BVillage, t: number) => { const a = fLv(v, t); return a.length ? Math.max(...a) : 99; };
export const stepKey = (s: Step) => (s.k === 'f' ? `f${s.t}:${s.lvl}${s.one ? 'o' : ''}` : `${s.id}:${s.lvl}`);
export const isSkip = (v: BVillage, s: Step) => (v.skip ?? []).includes(stepKey(s));
/** raises the village's levels to a step (on), or puts them back to where the step starts */
export function applyStep(v: BVillage, s: Step, on: boolean) {
  if (s.k === 'f' && s.one) { const a = fLv(v, s.t), j = a.indexOf(Math.max(...a)); a[j] = on ? Math.max(a[j], s.lvl) : Math.min(a[j], s.from); v.f[s.t] = a; }
  else if (s.k === 'f') v.f[s.t] = fLv(v, s.t).map(l => (on ? Math.max(l, s.lvl) : Math.min(l, s.from)));
  else v.b[s.id] = on ? Math.max(+v.b[s.id] || 0, s.lvl) : Math.min(+v.b[s.id] || 0, s.from);
}
/** culture points per day from the village's levels */
export const cpDay = (v: BVillage) => Object.entries(v.b).reduce((n, [id, l]) => n + cpAt(id, +l, +v.tribe), 0) + FT.reduce((n, _, t) => n + fLv(v, t).reduce((m, l) => m + cpAt(null, l), 0), 0);
export const stepDone = (v: BVillage, s: Step) => (s.k === 'f' ? (s.one ? fMax(v, s.t) : fMin(v, s.t)) >= s.lvl : (+v.b[s.id] || 0) >= s.lvl);
