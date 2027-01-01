// Troop recruitment planner: how many units the barracks, stable and workshop (and the great barracks / great stable)
// can train in a period, and what that costs.
// Unit data: Romans, Teutons, Gauls, Egyptians and Huns from Kirilloid's Travian model (T4); Spartans and Vikings from
// the community tables (their upkeep matches Travian's own comparison table). Times are base seconds at speed x1,
// building level 1.

export type Res4 = [number, number, number, number];
export type Bld = 'b' | 's' | 'w';   // barracks, stable, workshop
export interface Unit { name: string; c: Res4; u: number; t: number; b: Bld }

const U = (name: string, c: Res4, u: number, t: number, b: Bld): Unit => ({ name, c, u, t, b });

export const TRIBES: { id: number; name: string; units: Unit[] }[] = [
  { id: 1, name: 'Romans', units: [
    U('Legionnaire', [120, 100, 150, 30], 1, 1600, 'b'), U('Praetorian', [100, 130, 160, 70], 1, 1760, 'b'), U('Imperian', [150, 160, 210, 80], 1, 1920, 'b'),
    U('Equites Legati', [140, 160, 20, 40], 2, 1360, 's'), U('Equites Imperatoris', [550, 440, 320, 100], 3, 2640, 's'), U('Equites Caesaris', [550, 640, 800, 180], 4, 3520, 's'),
    U('Battering ram', [900, 360, 500, 70], 3, 4600, 'w'), U('Fire catapult', [950, 1350, 600, 90], 6, 9000, 'w')] },
  { id: 2, name: 'Teutons', units: [
    U('Clubswinger', [95, 75, 40, 40], 1, 720, 'b'), U('Spearman', [145, 70, 85, 40], 1, 1120, 'b'), U('Axeman', [130, 120, 170, 70], 1, 1200, 'b'), U('Scout', [160, 100, 50, 50], 1, 1120, 'b'),
    U('Paladin', [370, 270, 290, 75], 2, 2400, 's'), U('Teutonic Knight', [450, 515, 480, 80], 3, 2960, 's'),
    U('Ram', [1000, 300, 350, 70], 3, 4200, 'w'), U('Catapult', [900, 1200, 600, 60], 6, 9000, 'w')] },
  { id: 3, name: 'Gauls', units: [
    U('Phalanx', [100, 130, 55, 30], 1, 1040, 'b'), U('Swordsman', [140, 150, 185, 60], 1, 1440, 'b'),
    U('Pathfinder', [170, 150, 20, 40], 2, 1360, 's'), U('Theutates Thunder', [350, 450, 230, 60], 2, 2480, 's'), U('Druidrider', [360, 330, 280, 120], 2, 2560, 's'), U('Haeduan', [500, 620, 675, 170], 3, 3120, 's'),
    U('Ram', [950, 555, 330, 75], 3, 5000, 'w'), U('Trebuchet', [960, 1450, 630, 90], 6, 9000, 'w')] },
  { id: 6, name: 'Egyptians', units: [
    U('Slave Militia', [45, 60, 30, 15], 1, 530, 'b'), U('Ash Warden', [115, 100, 145, 60], 1, 1320, 'b'), U('Khopesh Warrior', [170, 180, 220, 80], 1, 1440, 'b'),
    U('Sopdu Explorer', [170, 150, 20, 40], 2, 1360, 's'), U('Anhur Guard', [360, 330, 280, 120], 2, 2560, 's'), U('Resheph Chariot', [450, 560, 610, 180], 3, 3240, 's'),
    U('Ram', [995, 575, 340, 80], 3, 4800, 'w'), U('Stone Catapult', [980, 1510, 660, 100], 6, 9000, 'w')] },
  { id: 7, name: 'Huns', units: [
    U('Mercenary', [130, 80, 40, 40], 1, 810, 'b'), U('Bowman', [140, 110, 60, 60], 1, 1120, 'b'),
    U('Spotter', [170, 150, 20, 40], 2, 1360, 's'), U('Steppe Rider', [290, 370, 190, 45], 2, 2400, 's'), U('Marksman', [320, 350, 330, 50], 2, 2480, 's'), U('Marauder', [450, 560, 610, 140], 3, 2990, 's'),
    U('Ram', [1060, 330, 360, 70], 3, 4400, 'w'), U('Catapult', [950, 1280, 620, 60], 6, 9000, 'w')] },
  { id: 8, name: 'Spartans', units: [
    U('Hoplite', [110, 185, 110, 35], 1, 1700, 'b'), U('Sentinel', [185, 150, 35, 75], 1, 1232, 'b'), U('Shieldsman', [145, 95, 245, 45], 1, 1936, 'b'), U('Twinsteel Therion', [130, 200, 400, 65], 1, 2112, 'b'),
    U('Elpida Rider', [555, 445, 330, 110], 2, 2816, 's'), U('Corinthian Crusher', [660, 495, 995, 165], 3, 3432, 's'),
    U('Ram', [525, 260, 790, 130], 3, 4620, 'w'), U('Ballista', [550, 1240, 825, 135], 6, 9900, 'w')] },
  { id: 9, name: 'Vikings', units: [
    U('Thrall', [95, 80, 50, 40], 1, 800, 'b'), U('Shield Maiden', [125, 70, 85, 40], 1, 1080, 'b'), U('Berserker', [235, 220, 200, 70], 2, 1550, 'b'), U("Heimdall's Eye", [155, 95, 50, 50], 1, 1120, 'b'),
    U('Huskarl Rider', [385, 295, 290, 85], 2, 2650, 's'), U("Valkyrie's Blessing", [475, 535, 515, 100], 2, 3060, 's'),
    U('Ram', [950, 325, 375, 70], 3, 4200, 'w'), U('Catapult', [850, 1225, 625, 60], 6, 9000, 'w')] },
];
export const tribeOf = (id: number) => TRIBES.find(t => t.id === id) ?? TRIBES[0];

export const RES_NAMES = ['Wood', 'Clay', 'Iron', 'Crop'] as const;
export const PERIODS = [{ v: '1h', s: 3600, label: '1 hour' }, { v: '24h', s: 86400, label: '24 hours' }, { v: '3d', s: 3 * 86400, label: '3 days' }, { v: '1w', s: 7 * 86400, label: '1 week' }] as const;
export type Period = typeof PERIODS[number]['v'];

/** where a row is trained: the three normal buildings, and the great barracks / great stable (3× cost, own queue) */
export type Place = 'b' | 's' | 'w' | 'gb' | 'gs';
export const PLACE_NAME: Record<Place, string> = { b: 'Barracks', s: 'Stable', w: 'Workshop', gb: 'Great barracks', gs: 'Great stable' };
export const placesFor = (b: Bld, great: { gb: boolean; gs: boolean }): Place[] =>
  b === 'b' ? (great.gb ? ['b', 'gb'] : ['b']) : b === 's' ? (great.gs ? ['s', 'gs'] : ['s']) : ['w'];

export const HELMETS = [0, 10, 15, 17, 20, 22, 25, 30];   // % faster training; stronger helmets go up to 30%
/** Trainer's Talent: one for the whole account (large or unique), and small ones that each work in one village. Effects don't add up:
 *  in its village the small one counts. Three artifacts can be active, one of them account-wide (support article 151) */
export const ARTIFACTS = [{ v: 1, label: 'None' }, { v: 0.75, label: 'Large −25%' }, { v: 0.5, label: 'Unique −50%' }];
export const SMALL_ART = 0.5, maxSmall = (art: number) => (art < 1 ? 2 : 3);

export interface RecruitSettings {
  tribe: number;
  lv: Record<Place, number>;              // building levels (0 = not built)
  gb: boolean; gs: boolean;               // great barracks / great stable in use
  helmInf: number; helmCav: number;       // hero helmet: % faster in barracks / stable
  art: number; small: boolean;            // Trainer's Talent: time multiplier of the account-wide one, and a small one in this village
  ally: number;                           // alliance recruitment bonus level 0–5 (2% each)
  own: boolean;                           // use the helmets, artifact and alliance bonus of My account instead of these
  period: Period;
  rows: { id: string; unit: number; place: Place; share: number }[];   // share: % of that building's time
}
export const DEFAULT: RecruitSettings = {
  tribe: 1, lv: { b: 20, s: 20, w: 20, gb: 20, gs: 20 }, gb: false, gs: false, helmInf: 0, helmCav: 0, art: 1, small: false, ally: 0, own: true, period: '24h', rows: [],
};
export function normSettings(raw: unknown): RecruitSettings {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Partial<RecruitSettings>, s = { ...DEFAULT, ...o, lv: { ...DEFAULT.lv, ...o.lv } };
  const t = tribeOf(s.tribe);
  if (o.own == null) s.own = !(s.helmInf || s.helmCav || s.art !== 1 || s.small || s.ally);   // bonuses picked here before stay
  s.tribe = t.id;
  s.rows = (Array.isArray(o.rows) ? o.rows : []).filter(r => t.units[r.unit] && r.place in PLACE_NAME);
  if (!PERIODS.some(p => p.v === s.period)) s.period = DEFAULT.period;
  return s;
}

/** seconds to train one unit of this row (fractional; the game rounds to whole seconds) */
export function unitTime(s: RecruitSettings, u: Unit, place: Place, speed: number) {
  const lvl = s.lv[place];
  if (!lvl) return null;
  const helm = place === 'b' || place === 'gb' ? s.helmInf : place === 's' || place === 'gs' ? s.helmCav : 0;
  return (u.t / speed) * 0.9 ** (lvl - 1) * (1 - helm / 100) * (s.small ? SMALL_ART : s.art) * (1 - (2 * s.ally) / 100);
}
export const costMult = (place: Place) => (place === 'gb' || place === 'gs' ? 3 : 1);
