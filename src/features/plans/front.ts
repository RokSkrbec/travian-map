// The front line: for every region a friendly alliance holds, how much it can lose before the majority is gone,
// and which enemies live inside it and in the regions around it. Population is all map.sql shows; troops are unknown.
import type { WorldIndex } from '../../data/worldIndex';
import type { Village } from '../../data/world';
import { N } from '../../map/geometry';
import type { Plan } from './model';

/**
 * Victory points a region gives per day, measured from how much its villages gained between 17 and 26 Dec 2026.
 * Regions that changed hands in between are rounded guesses (negative = guess); missing = could not be measured.
 */
const VP_DAY: Record<string, number> = {
  Alalie: 1000, Alexandria: 1000, Ammon: 100, Ancyra: -120, Apollonia: 100, 'Apollonia Pontica': -100, Aquileia: 120, Argentorate: 1000, Athens: 1200,
  Athribis: 120, Augustodunum: 120, Bagacum: 120, Brundisium: 1200, Burdigala: 120, Burgundi: 1000, Byzantinum: -1000, Caesarea: -1000, Caledonia: 1200,
  Carthago: -100, 'Castra Regina': 120, Cherusci: 2000, Cimbri: -500, Corduba: -100, Corinium: 1000, Cyrene: 120, Delphi: 120, Durnonovaria: 100,
  Eburacum: 100, 'Emerita Augusta': -40, Emporiae: 1200, Epidaurum: 100, Hibernia: 40, Hyperborea: 2500, Iconium: 100, Jerusalem: 2000,
  'Lepcis Magna': 600, Londinium: 2000, Lutetia: 100, Marcomanni: 100, Massalia: 2000, Mediolanum: 100, Memphis: 1000, Mogontiacum: 100, Mursa: 120,
  Narbo: 1200, Nemausus: 100, Numantia: -1000, Olisipo: 2000, Paraitonion: 40, Petra: -120, Philippopolis: -2000, Pictavium: 100, Pisae: -100,
  Ravenna: 100, Rusadir: -2000, Saguntum: 1000, Salona: -2000, Sarmatia: 120, Scythia: 1500, Segestica: 100, Segovia: 100, Sparta: 4000,
  Syracusae: 1000, Tarraco: 100, Tarsus: 100, Teutones: 40, Thebes: 1200, Theodosia: 100, Tolosa: 100, Treverorum: 1000, Tyras: 40, Ulpiana: 1000,
  Vandali: -120, Venedae: 600,
};

export interface Foe { tag: string; n: number; pop: number }
export interface Neighbour { name: string; side: 'enemy' | 'friend' | ''; holder: string; pop: number; n: number; share: number; foes: Foe[]; foePop: number; pals: Foe[]; palPop: number }
export type Risk = 'lost' | 'high' | 'medium' | 'low';
export const RISK: Record<Risk, [string, string]> = {
  lost: ['No majority', 'grape'], high: ['High', 'red'], medium: ['Medium', 'orange'], low: ['Low', 'green'],
};
/** thin: this many conquered villages or fewer end the majority · exposed: this many times the holder's population in enemies nearby */
export const THIN = 4, NEAR = 2;
export interface FrontRow {
  region: string; tag: string; pop: number; share: number;
  /** the holder's villages an enemy has to conquer, biggest first and capitals left out, until the majority is gone; null = conquering them all is not enough */
  breakAt: number | null;
  villages: number; inside: Foe[]; insidePop: number; pals: Foe[]; palPop: number;
  around: Neighbour[]; enemyRegions: number; enemyRegionPop: number; nextPop: number; nextPals: number;
  /** enemy population inside and next door for each 1 of the holder's */
  pressure: number; thin: boolean; exposed: boolean; risk: Risk;
  vp: number | null; vpGuess: boolean;
}

/** region index → the regions it shares a border with (tiles side by side on the map) */
export function bordersOf(w: WorldIndex): Set<number>[] {
  const g = w.geo.grid, out = w.names.map(() => new Set<number>());
  const join = (a: number, b: number) => { if (a >= 0 && b >= 0 && a !== b) { out[a].add(b); out[b].add(a); } };
  for (let i = 0; i < N * N; i++) { if (i % N < N - 1) join(g[i], g[i + 1]); if (i + N < N * N) join(g[i], g[i + N]); }
  return out;
}

/** the game's share: only the five biggest alliances in the region count */
function shareIn(by: Map<string, number>, tag: string) {
  const top = [...by].filter(([t]) => t).sort((a, b) => b[1] - a[1]).slice(0, 5), all = top.reduce((s, x) => s + x[1], 0);
  return all && top.some(x => x[0] === tag) ? by.get(tag)! / all : 0;
}

export function frontLine(w: WorldIndex, plan: Plan): FrontRow[] {
  const canon = (t: string) => w.allyCanon(t), holder = new Map<number, { tag: string; side: 'enemy' | 'friend' }>();
  const enemies = new Set<string>(), friends = new Set<string>();
  for (const a of plan.alliances) {
    const tag = canon(a.tag), side = a.kind === 'enemy' ? 'enemy' : 'friend';
    (side === 'enemy' ? enemies : friends).add(tag);
    for (const rn of a.taken) { const r = w.nameIdx.get(rn); if (r != null && !holder.has(r)) holder.set(r, { tag, side }); }
  }
  const pops = w.regStats.map(s => new Map([...s.by].map(([t, x]) => [t, x.pop])));
  const inRegion = (r: number, who: Set<string>): Foe[] => [...w.regStats[r].by].filter(([t]) => who.has(t)).map(([tag, x]) => ({ tag, n: x.n, pop: x.pop })).sort((a, b) => b.pop - a.pop);
  const sum = (l: { pop: number }[]) => l.reduce((s, x) => s + x.pop, 0);
  const mine = new Map<string, Village[]>();
  for (const v of w.villages) if (v.r >= 0) { const k = v.r + '|' + v.ally, l = mine.get(k); if (l) l.push(v); else mine.set(k, [v]); }
  const borders = bordersOf(w);

  return [...holder].filter(([, h]) => h.side === 'friend').map(([r, { tag }]) => {
    const share = shareIn(pops[r], tag), own = mine.get(r + '|' + tag) ?? [], inside = inRegion(r, enemies), insidePop = sum(inside), pals = inRegion(r, friends), pop = sum(own);
    // the strongest enemy there (or a newcomer) conquers the biggest villages one by one
    let breakAt: number | null = share > 0.5 ? null : 0;
    if (breakAt == null) {
      const by = new Map(pops[r]), foe = inside[0]?.tag ?? ' new', can = own.filter(v => !(v.flags & 1)).sort((a, b) => b.pop - a.pop);
      for (let i = 0; i < can.length && breakAt == null; i++) {
        by.set(tag, by.get(tag)! - can[i].pop); by.set(foe, (by.get(foe) ?? 0) + can[i].pop);
        if (shareIn(by, tag) <= 0.5) breakAt = i + 1;
      }
    }
    const around = [...borders[r]].map((o): Neighbour => {
      const h = holder.get(o), foes = inRegion(o, enemies), pals = inRegion(o, friends), st = h && w.regStats[o].by.get(h.tag);
      return { name: w.names[o], side: h?.side ?? '', holder: h?.tag ?? '', pop: st?.pop ?? 0, n: st?.n ?? 0, share: h ? shareIn(pops[o], h.tag) : 0, foes, foePop: sum(foes), pals, palPop: sum(pals) };
    }).sort((a, b) => +(b.side === 'enemy') - +(a.side === 'enemy') || b.foePop - a.foePop);
    const en = around.filter(o => o.side === 'enemy'), nextPop = around.reduce((s, o) => s + o.foePop, 0), pressure = pop ? (insidePop + nextPop) / pop : 0;
    const thin = breakAt != null && breakAt <= THIN, exposed = pressure >= NEAR, vp = VP_DAY[w.names[r]];
    return {
      region: w.names[r], tag, pop, share, breakAt, villages: own.length, inside, insidePop, pals, palPop: sum(pals), around, enemyRegions: en.length, enemyRegionPop: sum(en), nextPop, nextPals: around.reduce((s, o) => s + o.palPop, 0), pressure, thin, exposed,
      risk: breakAt === 0 ? 'lost' : thin && exposed ? 'high' : thin || exposed ? 'medium' : 'low', vp: vp == null ? null : Math.abs(vp), vpGuess: vp < 0,
    };
  });
}
