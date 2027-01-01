// What the search finds: coordinates, pages, your villages, players, alliances, regions and villages, best match first.
import { ofVillage, PAGES, TREE, type Page } from '../../app/pages';
import { gotoRegion, gotoXY, openAlliance, openPlayer, setPage } from '../../app/store';
import type { WorldIndex } from '../../data/worldIndex';
import { fmt, plural } from '../../lib/format';
import { onMap, parseXY } from '../../lib/xy';
import type { BVillage } from '../builder/plan';
import { playersOf } from '../player/data';
import { openVillage } from '../village/open';

export interface Hit { key: string; label: string; note: string; run: () => void }
export interface Group { name: string; hits: Hit[] }
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
/** 0 the same · 1 starts with it · 2 a word in it does · 3 has it inside · Infinity not at all */
export function score(text: string, q: string) {
  const t = fold(text); if (t === q) return 0; if (t.startsWith(q)) return 1;
  const i = t.indexOf(q); if (i < 0) return Infinity;
  return t.split(/[^\p{L}\p{N}]+/u).some(x => x.startsWith(q)) ? 2 : 3;
}
/** names the pages had before, and other words people look for */
const ALSO: Partial<Record<Page, string>> = {
  home: 'dashboard', build: 'village builder, build order', troops: 'troops, recruitment, training, tools', supply: 'supply and crop, resources, what to send, queues', crop: 'supply and crop, granary, upkeep, starvation', trade: 'merchants', away: 'offline', culture: 'culture points, cp, celebrations, settlers, next village',
  plans: 'alliance plans', members: 'alliance health', attacks: 'attacks, defence, sends, tools', farms: 'potential farms, inactive', farmlists: 'raids', oases: 'animals', changes: 'conquered, deleted accounts', punish: 'punished, banned',
  account: 'player, bonuses, helmet, artifact', reminders: 'notification settings, connect a phone', notifications: 'reminders, history, alerts', look: 'color, theme, appearance, design', backup: 'export, import, settings', villages: 'overview',
};
const areaOf = (p: Page) => TREE.find(a => a.entries?.some(e => e.pages.includes(p)))?.label ?? '';

export function find(w: WorldIndex, mine: BVillage[], text: string): Group[] {
  const q = fold(text), out: (Group & { best: number })[] = [];
  const own = (v: BVillage): Hit => ({ key: `m${v.id}`, label: v.name, note: 'open its page', run: () => openVillage(v.id) });
  if (!q) return mine.length ? [{ name: 'My villages', hits: mine.slice(0, 8).map(own) }] : [];
  const xy = parseXY(text);
  if (xy) {
    if (!onMap(xy, w.size)) return [];
    const v = w.villageAt(xy.x, xy.y), r = w.regionAt(xy.x, xy.y), hits: Hit[] = [{ key: 'xy', label: `${xy.x}|${xy.y}`, note: v ? `${v.name}, ${v.player}${v.ally ? ` [${v.ally}]` : ''}` : `no village${r ? ` · ${r}` : ''}`, run: () => gotoXY(w, xy.x, xy.y) }];
    if (v && v.pid !== 1) hits.push({ key: `p${v.pid}`, label: v.player, note: 'the owner', run: () => openPlayer(v.pid) });
    return [{ name: 'Coordinates', hits }];
  }
  const add = <T,>(name: string, list: Iterable<T>, max: number, rate: (x: T) => number, hit: (x: T) => Hit) => {
    const l: { x: T; s: number }[] = []; for (const x of list) { const s = rate(x); if (s < (q.length < 2 ? 2 : Infinity)) l.push({ x, s }); }
    l.sort((a, b) => a.s - b.s);   // equal ones keep the order they came in: the biggest first
    if (l.length) out.push({ name, best: l[0].s, hits: l.slice(0, max).map(y => hit(y.x)) });
  };
  const pages = (Object.keys(PAGES) as Page[]).filter(p => (w.plans || (p !== 'plans' && p !== 'front')) && (p !== 'village' || mine.length));
  add('Pages', pages, 5, p => Math.min(score(PAGES[p], q), ...(ALSO[p] ?? '').split(', ').filter(Boolean).map(x => score(x, q) + 0.5)), p => ({ key: `g${p}`, label: PAGES[p], note: ofVillage(p) ? 'My villages' : areaOf(p), run: () => setPage(p) }));
  add('My villages', mine, 5, v => score(v.name, q), own);
  add('Players', playersOf(w).list, 6, p => score(p.name, q), p => ({ key: `p${p.pid}`, label: p.name, note: p.n ? `${p.ally ? `${p.ally} · ` : ''}${plural(p.n, 'village')} · ${fmt(p.pop)} pop` : 'gone from the map', run: () => openPlayer(p.pid) }));
  const old = new Map<string, string[]>(); for (const from of [...w.ren.map(r => r[0]), ...w.fates.keys()]) { const to = w.allyCanon(from); if (to !== from) old.set(to, [...new Set([...(old.get(to) ?? []), from])]); }
  const was = (t: string) => old.get(t) ?? [];
  add('Alliances', w.allies.filter(a => a.tag), 5, a => Math.min(score(a.tag, q), ...was(a.tag).map(t => score(t, q) + 0.5)), a => ({ key: `a${a.tag}`, label: a.tag, note: `${was(a.tag).length ? `was ${was(a.tag).join(', ')} · ` : ''}${plural(a.players.size, 'player')} · ${fmt(a.pop)} pop`, run: () => openAlliance(a.tag) }));
  add('Regions', w.names, 5, n => score(n, q), n => { const s = w.regStats[w.nameIdx.get(n)!]; return { key: `r${n}`, label: n, note: `${plural(s.n, 'village')} · show on the map`, run: () => gotoRegion(w, n) }; });
  add('Villages', [...w.villages].filter(v => v.pid !== 1).sort((a, b) => b.pop - a.pop), 6, v => score(v.name, q), v => ({ key: `v${v.id}`, label: v.name, note: `${v.x}|${v.y} · ${v.player}${v.ally ? ` [${v.ally}]` : ''} · ${fmt(v.pop)} pop`, run: () => gotoXY(w, v.x, v.y) }));
  return out.sort((a, b) => Math.floor(a.best) - Math.floor(b.best));
}
