// What the saved days tell about one player: population day by day and what happened to them.
import { punishedOn } from '../../data/punish';
import type { DayRow, Village } from '../../data/world';
import type { WorldIndex } from '../../data/worldIndex';
import { fmt } from '../../lib/format';

/** pop 0: no longer on the map */
export interface PlayerInfo { pid: number; name: string; ally: string; n: number; pop: number; vp: number; rank: number }
interface Players { list: PlayerInfo[]; by: Map<number, PlayerInfo>; id: Map<string, number> }
const cache = new WeakMap<object, Players>();
/** every player on the map, biggest first, then those who vanished in the last days; without the Natars */
export function playersOf(w: WorldIndex): Players {
  let c = cache.get(w); if (c) return c;
  const by = new Map<number, PlayerInfo>();
  for (const v of w.villages) {
    if (v.pid === 1) continue;
    let p = by.get(v.pid); if (!p) by.set(v.pid, p = { pid: v.pid, name: v.player, ally: v.ally, n: 0, pop: 0, vp: 0, rank: 0 });
    p.n++; p.pop += v.pop; p.vp += v.vp;
  }
  const list = [...by.values()].sort((a, b) => b.pop - a.pop); list.forEach((p, i) => { p.rank = i + 1; });
  const id = new Map(list.map(p => [p.name, p.pid]));
  for (const day of [...w.h.players].reverse()) for (const [pid, [, ally, name]] of day) {
    if (pid === 1 || !name) continue;
    if (!by.has(pid)) { const p = { pid, name, ally, n: 0, pop: 0, vp: 0, rank: 0 }; by.set(pid, p); list.push(p); }
    if (!id.has(name)) id.set(name, pid);   // names from before a rename lead to the player too
  }
  cache.set(w, c = { list, by, id });
  return c;
}

export const HAPPENED = {
  new: ['Founded', 'blue'], conq: ['Conquered', 'green'], lost: ['Lost', 'red'], gone: ['Destroyed', 'gray'], drop: ['Pop drop', 'pink'],
  punish: ['Punished?', 'violet'], ally: ['Alliance', 'violet'], name: ['New name', 'gray'], start: ['Started', 'green'], end: ['Gone', 'red'],
} as const;
export interface Happened { day: string; kind: keyof typeof HAPPENED; text: string; x?: number; y?: number }
export interface PlayerPast { days: { day: string; pop: number | null }[]; events: Happened[]; missing: number }

/** a village that lost at least this share in a day is mentioned */
const DROP = 0.1;
const key = (r: DayRow) => r[1] + '|' + r[2];
export const pastOf = (snaps: { day: string; rows: DayRow[] | null }[], pid: number, canon: (t: string) => string): PlayerPast => {
  const out: PlayerPast = { days: [], events: [], missing: 0 };
  let a: Map<string, DayRow> | null = null, aRows: DayRow[] = [];
  for (const { day, rows } of snaps) {
    if (!rows) { out.missing++; out.days.push({ day, pop: null }); continue; }
    const b = new Map(rows.map(r => [key(r), r])), mine = rows.filter(r => r[3] === pid);
    out.days.push({ day, pop: mine.length ? mine.reduce((n, r) => n + r[5], 0) : null });
    if (a) {
      const was = aRows.filter(r => r[3] === pid), put = (kind: Happened['kind'], text: string, r?: DayRow) => out.events.push({ day, kind, text, ...(r ? { x: r[1], y: r[2] } : {}) });
      const who = (r: DayRow) => r[7] + (r[8] ? ` [${r[8]}]` : ''), vil = (r: DayRow) => r[6] || key(r);
      if (!was.length && mine.length) put('start', `appeared with ${mine.length === 1 ? 'one village' : `${mine.length} villages`}`);
      const pun = was.length > 1 ? punishedOn(was, mine, day)[0] : undefined;
      for (const r of mine) {
        const o = a.get(key(r));
        if (!o) { if (was.length) put('new', vil(r), r); } else if (o[3] !== pid) put('conq', `${vil(r)} from ${who(o)}`, r);
        else if (!pun?.likely && o[5] > r[5] && o[5] - r[5] >= DROP * o[5]) put('drop', `${vil(r)}: ${fmt(o[5])} → ${fmt(r[5])} (−${Math.round((100 * (o[5] - r[5])) / o[5])}%)`, r);
      }
      if (pun?.likely) put('punish', `all villages lost about ${Math.round(100 * pun.typ)}%: ${fmt(pun.was)} → ${fmt(pun.now)}`);
      if (was.length && !mine.length && was.every(r => !b.has(key(r)))) put('end', `left the map with ${was.length === 1 ? 'one village' : `${was.length} villages`}`);
      else for (const o of was) { const r = b.get(key(o)); if (!r) put('gone', vil(o), o); else if (r[3] !== pid) put('lost', `${vil(r)} to ${who(r)}`, r); }
      if (was.length && mine.length) {
        if (canon(was[0][8]) !== canon(mine[0][8])) put('ally', `${was[0][8] || 'none'} → ${mine[0][8] || 'none'}`);
        if (was[0][7] !== mine[0][7]) put('name', `was ${was[0][7]}`);
      }
    }
    a = b; aRows = rows;
  }
  out.events.reverse();
  return out;
};

export const rowsOf = (vs: Village[]): DayRow[] => vs.map(v => [v.id, v.x, v.y, v.pid, v.tribe, v.pop, v.name, v.player, v.ally]);
/** all: every saved day instead of the ones the app has loaded already */
export async function loadPast(w: WorldIndex, pid: number, all: boolean): Promise<PlayerPast> {
  const H = w.h.dates, today = H[H.length - 1], days = all ? [...w.days.slice(0, Math.max(0, w.days.indexOf(H[0]))), ...H] : H;
  const snaps = await Promise.all(days.map(async day => ({ day, rows: day === today ? rowsOf(w.villages) : await w.loadDay(day).catch(() => null) })));
  // an alliance that only got a new name is not a switch
  const tags = new Set<string>(); for (const s of snaps) for (const r of s.rows ?? []) if (r[3] === pid && r[8] && !w.allyByTag.has(w.allyCanon(r[8])) && !w.fates.has(r[8])) tags.add(r[8]);
  if (tags.size) await w.traceTags([...tags]).then(w.addFates).catch(() => undefined);
  return pastOf(snaps, pid, w.allyCanon);
}
