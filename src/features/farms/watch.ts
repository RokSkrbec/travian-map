// Neighbour watch: what changed around your villages between two daily snapshots.
import type { Village } from '../../data/world';
import type { WorldIndex } from '../../data/worldIndex';

export const KINDS = {
  new: ['New village', 'blue', 'Founded near you'],
  conq: ['Conquered', 'orange', 'Has a new owner'],
  gone: ['Gone', 'gray', 'No longer on the map (destroyed or deleted)'],
  stop: ['Stopped growing', 'green', 'None of the player’s villages has grown for 2 days after growing before: maybe inactive, a possible farm'],
  again: ['Growing again', 'red', 'The player grew after at least 2 days without: active again'],
  drop: ['Pop drop', 'pink', 'Population went down: catapults, or the owner demolishing'],
  ally: ['Alliance', 'violet', 'Joined, left or switched alliance (a renamed alliance is not counted)'],
} as const;
export type Kind = keyof typeof KINDS;

/** one change; near: your village it is closest to · n: the player's villages in range (for changes of a player) */
export interface Change { key: string; kind: Kind; day: number; x: number; y: number; vname: string; player: string; ally: string; pop: number; dist: number; near: Village; note: string; n?: number }

/** the changes after snapshot `since` within r fields of any of `mine`; the own player's villages are left out */
export function changesNear(w: WorldIndex, mine: Village[], r: number, since: number): Change[] {
  const H = w.h, HL = H.dates.length - 1, own = mine[0], out: Change[] = [];
  if (!own) return out;
  const near = (x: number, y: number) => { let v = own, d = Infinity; for (const m of mine) { const k = Math.hypot(m.x - x, m.y - y); if (k < d) { d = k; v = m; } } return { near: v, dist: d }; };
  // each player's villages in range, nearest first
  const byPid = new Map<number, { v: Village; near: Village; dist: number }[]>(), byName = new Map<string, number>();
  w.villages.forEach((v, i) => {
    if (v.pid === own.pid || v.pid === 1 || v.tribe === 5) return;
    const at = near(v.x, v.y); if (at.dist > r) return;
    const l = byPid.get(v.pid) ?? []; l.push({ v, ...at }); byPid.set(v.pid, l); byName.set(v.player, v.pid);
    const s = H.vp[i]; let lost = 0, last = -1, top = 0;
    for (let k = Math.max(0, since); k <= HL; k++) { top = Math.max(top, s[k]); if (k > since && s[k] >= 0 && s[k - 1] > s[k]) { lost += s[k - 1] - s[k]; last = k; } }
    if (lost) out.push({ key: `drop${v.id}`, kind: 'drop', day: last, x: v.x, y: v.y, vname: v.name, player: v.player, ally: v.ally, pop: v.pop, ...at, note: `−${lost} (${Math.round((100 * lost) / top)}%)` });
  });
  for (const l of byPid.values()) l.sort((a, b) => a.dist - b.dist);
  const ofPlayer = (pid: number, kind: Kind, day: number, note: string) => {
    const l = byPid.get(pid)!, { v, near: m, dist } = l[0];
    out.push({ key: `${kind}${pid}/${day}`, kind, day, x: v.x, y: v.y, vname: v.name, player: v.player, ally: v.ally, pop: v.pop, near: m, dist, note, n: l.length });
  };
  H.ev.forEach((e, i) => {
    const [t, day, x, y, vname, player, ally, pop, , extra] = e;
    if (day <= since) return;
    if (t === 'ally') { const pid = byName.get(player); if (pid != null && w.allyCanon(String(extra)) !== w.allyCanon(ally)) ofPlayer(pid, 'ally', day, `${extra || 'none'} → ${ally || 'none'}`); return; }
    if (player === own.player || (t !== 'new' && t !== 'conq' && t !== 'gone')) return;
    const at = near(x, y); if (at.dist > r) return;
    out.push({ key: `ev${i}`, kind: t, day, x, y, vname, player, ally, pop, ...at, note: t === 'conq' ? `from ${extra}` : t === 'new' && extra ? 'new player' : t === 'gone' && extra ? 'player gone' : '' });
  });
  // growth day by day: '1' = grew. The first snapshot has no day before it, and a day before the player existed says nothing
  for (const pid of byPid.keys()) {
    const g = H.pg[pid], p = H.pp[pid]; if (!g || !p) continue;
    let idle = 0, before = false, stop = -1;   // idle days in a row, and whether growth was seen before them
    for (let k = 1; k <= HL; k++) {
      if (p[k] < 0 || p[k - 1] < 0) { idle = 0; before = false; continue; }
      if (g[k] !== '1') { if (++idle === 2 && before) stop = k; continue; }
      if (idle >= 2 && k > since) ofPlayer(pid, 'again', k, `after ${before ? '' : 'at least '}${idle} days`);
      idle = 0; before = true; stop = -1;
    }
    if (stop > since) ofPlayer(pid, 'stop', stop, `${idle} days without growth`);
  }
  return out;
}
