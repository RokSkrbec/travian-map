// App-wide state: the open page, the map's settings and filters, the plan and requests to move the map.
// Settings that were saved before are saved under the same keys; a link with map settings replaces them.
import { create } from 'zustand';
import { readStored, writeStored } from '../data/storage';
import type { Village } from '../data/world';
import type { WorldIndex } from '../data/worldIndex';
import { TRIBES } from '../map/colors';
import { EMPTY_PLAN, type Plan } from '../features/plans/model';
import { pageOf, type Page } from './pages';

export const DISPLAY = { labels: 'Region names', borders: 'Borders', grid: 'Grid every 50', tiles: 'Tile grid when zoomed in',
  villages: 'Show villages', colors: 'Region colours', mute: 'Mute region colours under villages' } as const;
export type DisplayKey = keyof typeof DISPLAY;
export const VTYPES = { normal: '● Village', capital: '◉ Capital', city: '■ City' } as const;
export type VType = keyof typeof VTYPES;
export const CMP = {
  new: ['New', '#3fdc6e', 'Not on the map on the compared day: founded since'],
  conq: ['Conquered', '#ffb020', 'Has a different owner than on the compared day'],
  grew: ['Grew', '#4da3ff', 'Population went up'],
  drop: ['Dropped', '#ff5ad2', 'Population went down'],
  same: ['No change', '#59606b', 'Same owner and population'],
  gone: ['Gone', '#ff4d4d', 'On the map on the compared day but not now (destroyed or deleted); shown as ×'],
} as const;
export type CmpType = keyof typeof CMP;

/** what a request to move the map asks for; the map applies it once it is on screen */
export type ViewRequest =
  | { kind: 'fit'; keys: string[] }
  | { kind: 'center'; x: number; y: number; zoom?: number; focus?: Village[] }
  | { kind: 'view'; x: number; y: number; z: number };

export interface MapState {
  page: Page;
  display: Record<DisplayKey, boolean>;
  types: Record<VType, boolean>;
  tribes: number[];          // shown tribes
  onlyVP: boolean; onlyHighlighted: boolean; minPop: number; who: string;
  colorBy: 'tribe' | 'ally';
  highlighted: number[];     // region indices
  allyOn: string[];          // alliances ticked under Alliances (empty = all)
  ovOff: string[];           // plan alliances hidden from the overlay
  panel: '' | 'res' | 'ap';
  resTab: 'players' | 'villages';
  day: string; cmp: string;  // '' = latest / no comparison
  cmpOn: CmpType[];
  focus: Village[];          // villages with a ring on the map
  lastRow: string;           // the last village clicked in a table, "x|y"
  plan: Plan;
  renVer: number;            // bumped when alliance renames are found later (traceTags)
  viewReq: ViewRequest | null;
  search: boolean;           // the search window is open
  player: number | null;     // the player in the side panel
}

const ALL_TRIBES = Object.keys(TRIBES).map(Number);
const DEFAULT_DISPLAY: Record<DisplayKey, boolean> = { labels: true, borders: true, grid: true, tiles: true, villages: true, colors: true, mute: true };
export const DEFAULTS = {
  display: DEFAULT_DISPLAY, types: { normal: true, capital: true, city: true }, tribes: ALL_TRIBES,
  onlyVP: false, onlyHighlighted: false, minPop: 0, who: '', allyOn: [] as string[],
  cmpOn: ['new', 'conq', 'drop', 'gone'] as CmpType[],   // growth is normal, so Grew and No change start hidden
};

export const useApp = create<MapState>()(() => ({
  page: 'home', display: { ...DEFAULT_DISPLAY }, types: { ...DEFAULTS.types }, tribes: ALL_TRIBES,
  onlyVP: false, onlyHighlighted: false, minPop: 0, who: '', colorBy: 'tribe',
  highlighted: [], allyOn: [], ovOff: [], panel: '', resTab: 'players', day: '', cmp: '', cmpOn: DEFAULTS.cmpOn,
  focus: [], lastRow: '', plan: EMPTY_PLAN, renVer: 0, viewReq: null, search: false, player: null,
}));
export const set = useApp.setState;
export const get = useApp.getState;

// ----- actions -----
export const setPage = (page: Page) => set({ page });
export const openPlayer = (player: number | null) => set({ player });
/** the members of an alliance, on the Members page */
export function openAlliance(ally: string) { writeStored('health', { ...readStored<object | null>('health', null), ally }); set({ page: 'members' }); }
export const toggleRegion = (r: number) => set(s => ({ highlighted: s.highlighted.includes(r) ? s.highlighted.filter(x => x !== r) : [...s.highlighted, r] }));
export const requestView = (viewReq: ViewRequest) => set({ viewReq });
/** open the map on a village, with a ring around it */
export function gotoXY(w: WorldIndex, x: number, y: number) {
  const v = w.villageAt(x, y);
  set({ page: 'map', focus: v ? [v] : [], viewReq: { kind: 'center', x, y, zoom: 8 } });
}
export function gotoRegion(w: WorldIndex, name: string) {
  const r = w.nameIdx.get(name), a = r != null ? w.geo.anchor[r] : null;
  if (r == null || !a) return;
  set(s => ({ page: 'map', highlighted: s.highlighted.includes(r) ? s.highlighted : [...s.highlighted, r],
    viewReq: { kind: 'center', x: a.col - 200, y: 200 - a.row, zoom: 4 } }));
}
export function markRow(x: number, y: number) {
  const lastRow = `${x}|${y}`;
  set({ lastRow }); writeStored('lastrow', lastRow);
}
export function resetFilters() {
  set({ types: { ...DEFAULTS.types }, tribes: ALL_TRIBES, onlyVP: false, onlyHighlighted: false, minPop: 0, who: '', allyOn: [], focus: [] });
}

// ----- links: map settings in the query string -----
// Only settings that differ from the defaults are written. A link with any of these parameters replaces
// the settings saved in the browser; a plain link keeps them.
const URL_OPTS: Record<string, [keyof MapState, string]> = {
  labels: ['display', 'labels'], borders: ['display', 'borders'], grid: ['display', 'grid'], tiles: ['display', 'tiles'],
  villages: ['display', 'villages'], colors: ['display', 'colors'], mute: ['display', 'mute'],
  normal: ['types', 'normal'], capital: ['types', 'capital'], city: ['types', 'city'],
};
const URL_KEYS = ['v', 'o', 'by', 'r', 't', 'p', 'pop', 'a', 'hide', 'panel', 'list', 'day', 'cmp'];

/** `view` is the map centre and zoom "x,y,z" as last drawn */
export function urlQuery(w: WorldIndex, view: string, extra?: (q: URLSearchParams) => void) {
  const s = get(), q = new URLSearchParams();
  q.set('w', w.info.id);
  if (view) q.set('v', view);
  const tog = Object.entries(URL_OPTS).filter(([, [g, k]]) => !(s[g] as Record<string, boolean>)[k]).map(([k]) => k);
  if (s.onlyVP) tog.push('vp');
  if (s.onlyHighlighted) tog.push('insel');
  if (tog.length) q.set('o', tog.join(','));
  if (s.colorBy !== 'tribe') q.set('by', 'ally');
  if (s.highlighted.length) q.set('r', s.highlighted.map(r => w.names[r]).sort().join(','));
  if (s.tribes.length !== ALL_TRIBES.length) q.set('t', [...s.tribes].sort().join(',') || 'none');
  if (s.who.trim()) q.set('p', s.who.trim());
  if (s.minPop > 0) q.set('pop', String(s.minPop));
  for (const tg of s.allyOn) q.append('a', tg);
  for (const tg of s.ovOff) q.append('hide', tg);
  if (s.panel) q.set('panel', s.panel);
  if (s.panel === 'res' && s.resTab !== 'players') q.set('list', s.resTab);
  if (s.day) q.set('day', s.day);
  if (s.cmp) q.set('cmp', s.cmp);
  extra?.(q);
  return q.toString().replace(/%2C/g, ',').replace(/%7C/g, '|');
}

/** First state for a world: the link's settings if it has any, otherwise the ones saved in this browser. */
export function initState(w: WorldIndex) {
  const q = new URLSearchParams(location.search), linked = URL_KEYS.some(k => q.has(k)), asked = pageOf(location.hash);
  // links to the map used to have no #name, so map settings alone still open the map
  const page: Page = asked ? (!w.plans && (asked === 'plans' || asked === 'front') ? 'home' : asked) : linked ? 'map' : 'home';
  const base: Partial<MapState> = {
    page,
    lastRow: readStored('lastrow', ''),
    ovOff: readStored<string[]>('overlay', []),
    highlighted: readStored<string[]>('highlighted', []).map(n => w.nameIdx.get(n)).filter((r): r is number => r != null),
    allyOn: readStored<string[]>('alliances', []).filter(t => w.allyByTag.has(t)),
    panel: readStored('list', '') ? 'res' : readStored('ap', '') && w.plans ? 'ap' : '',
  };
  if (linked) {
    const tog = new Set((q.get('o') || '').split(',').filter(Boolean));
    const display = { ...DEFAULT_DISPLAY }, types = { ...DEFAULTS.types };
    for (const [k, [g, key]] of Object.entries(URL_OPTS)) (g === 'display' ? display : types as Record<string, boolean>)[key as DisplayKey] = !tog.has(k);
    const ts = q.get('t'), v = (q.get('v') || '').split(',').map(Number);
    Object.assign(base, {
      display, types, onlyVP: tog.has('vp'), onlyHighlighted: tog.has('insel'),
      colorBy: q.get('by') === 'ally' ? 'ally' : 'tribe',
      highlighted: (q.get('r') || '').split(',').map(n => w.nameIdx.get(n)).filter((r): r is number => r != null),
      tribes: ALL_TRIBES.filter(id => !ts || ts.split(',').includes(String(id))),
      who: q.get('p') || '', minPop: +(q.get('pop') || 0) || 0,
      // old names are kept for links to an older day
      allyOn: q.getAll('a').filter(tg => w.allyByTag.has(tg) || q.get('day')).map(w.allyCanon),
      ovOff: q.getAll('hide'),
      panel: q.get('panel') === 'res' ? 'res' : q.get('panel') === 'ap' && w.plans ? 'ap' : '',
      resTab: q.get('list') === 'villages' ? 'villages' : 'players',
      day: w.days.includes(q.get('day') || '') ? q.get('day')! : '',
      cmp: w.days.includes(q.get('cmp') || '') ? q.get('cmp')! : '',
      viewReq: v.length === 3 && v.every(Number.isFinite) ? { kind: 'view', x: v[0], y: v[1], z: Math.min(40, Math.max(0.8, v[2])) } : null,
    } satisfies Partial<MapState>);
  }
  if (base.day === w.days[w.days.length - 1]) base.day = '';
  set(base);
}

/** Save what is remembered per browser whenever it changes. */
export function persistState(w: WorldIndex) {
  return useApp.subscribe((s, p) => {
    if (s.highlighted !== p.highlighted) writeStored('highlighted', s.highlighted.map(r => w.names[r]));
    if (s.allyOn !== p.allyOn) writeStored('alliances', s.allyOn);
    if (s.ovOff !== p.ovOff) writeStored('overlay', s.ovOff);
    if (s.panel !== p.panel) { writeStored('list', s.panel === 'res' ? '1' : ''); writeStored('ap', s.panel === 'ap' ? '1' : ''); }
  });
}
