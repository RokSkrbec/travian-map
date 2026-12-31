// The list of timers the reminders come from. It is what the computer and the phone keep in step: small entries, each with the time it
// was changed, so the newest change of an entry wins. Entry keys: "<world>|<kind>|<village or empty>".
import type { Page } from '../app/pages';

export type Place = 'b' | 's' | 'w' | 'gb' | 'gs' | 'h';
export const PLACES: Record<Place, string> = { b: 'Barracks', s: 'Stable', w: 'Workshop', gb: 'Great barracks', gs: 'Great stable', h: 'Hospital' };
export interface FestV { end: number; len: number; q?: { at: number; end: number; cp: number }[] }
/** something being built: its name (may be empty) and when it is done */
export interface Work { n: string; end: number }
export interface AtkV { id: string; at: number; send: number; title: string; body: string }
/** which reminders are on · lead: minutes before the end of a celebration */
export interface RemSet { fest: boolean; lead: number; work: boolean; train: boolean }
export const SET0: RemSet = { fest: true, lead: 0, work: true, train: true };
export interface Values {
  vil: { name: string; q: Place[]; th: boolean; hurt?: number };   // hurt: troops to heal, unset = not known
  fest: FestV; work: Work[];
  train: Partial<Record<Place, number>>;   // when each queue runs out, 0 = empty
  atk: AtkV[]; set: RemSet; slot: { slot: number; at: number }; world: string;
}
/** for the Dashboard on the phone: a village as in the builder without its timers · the villages in order and Apollodorus · the Dashboard's
 *  own numbers, one entry per storage key */
export type Kind = keyof Values | 'vd' | 'bld' | 'kv';
export interface Entry { t: number; v: unknown }
export type Doc = Record<string, Entry>;
export const keyOf = (world: string, kind: Kind, vid = '') => `${world}|${kind}|${vid}`;
export const partsOf = (key: string) => { const [world, kind, ...r] = key.split('|'); return { world, kind: kind as Kind, vid: r.join('|') }; };
export const valOf = <K extends keyof Values>(d: Doc, world: string, kind: K, vid = '') => (d[keyOf(world, kind, vid)]?.v ?? null) as Values[K] | null;
export const setOf = (d: Doc, world: string): RemSet => ({ ...SET0, ...valOf(d, world, 'set') });
export const healTxt = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'troop' : 'troops'} to heal`;
export const festOver = (f: FestV) => Math.max(f.end, ...(f.q ?? []).map(x => x.end));

/** the newest entry of each key; the same time on both sides is settled by the text, so every device ends with the same list */
export function merge(a: Doc, b: Doc): Doc {
  const out = { ...a };
  for (const [k, e] of Object.entries(b)) { const o = out[k]; if (!o || e.t > o.t || (e.t === o.t && JSON.stringify(e.v) > JSON.stringify(o.v))) out[k] = e; }
  return out;
}
/** forgets what was deleted over 30 days ago */
export const prune = (d: Doc, now: number): Doc => Object.fromEntries(Object.entries(d).filter(([, e]) => e.v != null || e.t > now - 30 * 864e5));

export type ItemKind = 'atk' | 'fest' | 'work' | 'train';
/** one reminder. id: the same on every device, so a notification that arrives twice replaces itself */
export interface Item { id: string; at: number; title: string; body: string; world: string; tab: Page; kind: ItemKind; end: number }
/** short text hash (cyrb53) */
export function hash(s: string) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** every reminder in the list, soonest first; end = when the thing itself happens */
export function itemsOf(d: Doc): Item[] {
  const out: Item[] = [];
  for (const [k, e] of Object.entries(d)) {
    if (e.v == null) continue;
    const { world, kind, vid } = partsOf(k), set = setOf(d, world), vil = valOf(d, world, 'vil', vid), name = vil?.name ?? '';
    const add = (what: string, end: number, at: number, title: string, body: string, tab: Page = 'home') => out.push({ id: hash(`${k}#${what}#${end}`), at, title, body, world, tab, kind: kind as ItemKind, end });
    if (kind === 'atk') { for (const a of e.v as AtkV[]) add(a.id, a.send, a.at, a.title, a.body, 'attacks'); continue; }
    if (!name) continue;   // a village that was deleted
    if (kind === 'fest' && set.fest) {
      const end = festOver(e.v as FestV);
      add('', end, end - set.lead * 60000, set.lead ? `Celebration ends in ${set.lead} min` : 'Celebration ended', `${name}: start the next one`);
    } else if (kind === 'work' && set.work) {
      const l = e.v as Work[], last = Math.max(...l.map(x => x.end));
      l.forEach((x, i) => add(String(i), x.end, x.end, x.n ? `${x.n} is done` : 'Building is done', name + (x.end === last ? ': nothing else is being built' : '')));
    } else if (kind === 'train' && set.train) for (const [p, end] of Object.entries(e.v as Values['train'])) {
      if (!end) continue;
      if (p !== 'h') add(p, end, end, `${PLACES[p as Place]} queue is empty`, name);
      else if (vil?.hurt !== 0) add(p, end, end, vil?.hurt ? healTxt(vil.hurt) : 'Healing is done', vil?.hurt ? `${name}: the hospital is idle` : name);   // nobody left to heal: no reminder
    }
  }
  return out.sort((a, b) => a.at - b.at);
}
/** older ones are only shown in the app, not announced any more */
export const LATE = 30 * 60000;
export const dueNow = (l: Item[], now: number) => l.filter(i => i.at <= now && now < Math.max(i.at, i.end) + LATE);

/** "7:30:12" (h:mm:ss), "7:30" (h:mm) or "7h 30m" → milliseconds; null when it can't be read or isn't between 0 and 7 days */
export function parseSpan(t: string): number | null {
  const c = /^\s*(\d{1,3}):([0-5]\d)(?::([0-5]\d))?\s*$/.exec(t), h = /^\s*(?:(\d{1,3})\s*h)?\s*(?:(\d{1,4})\s*m(?:in)?)?\s*$/i.exec(t);
  const s = c ? +c[1] * 3600 + +c[2] * 60 + +(c[3] ?? 0) : h && (h[1] || h[2]) ? +(h[1] ?? 0) * 3600 + +(h[2] ?? 0) * 60 : 0;
  return s > 0 && s <= 7 * 86400 ? s * 1000 : null;
}
