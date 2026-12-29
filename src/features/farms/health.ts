// Alliance health: how an alliance's members did over the last days. Who grew, who stopped, who lost villages, who came and went.
import type { Village } from '../../data/world';
import type { Punish } from '../../data/punish';
import type { WorldIndex } from '../../data/worldIndex';
import type { Idle, playerIdle } from './model';

export const IDLE_DAYS = 2;
/** share of a village's population that has to go before it is flagged; less is mostly a building being demolished */
const BIG_DROP = 0.1;
export const FLAGS = {
  lost: ['Lost villages', 'red', 'A village was conquered by a player outside the alliance or vanished from the map. Villages passed on inside the alliance are not counted'],
  pun: ['Punished', 'violet', 'Nearly all villages lost about the same share of population on one day: most likely a punishment for breaking the rules'],
  drop: ['Pop drop', 'pink', `A village lost ${100 * BIG_DROP}% or more of its population: catapults, or the owner demolishing a lot`],
  idle: ['Not growing', 'orange', `None of the player’s villages has grown for ${IDLE_DAYS} days or more: maybe inactive, or fully built`],
  left: ['Left', 'gray', 'Was in the alliance at the start of the period and is not any more'],
  join: ['Joined', 'blue', 'Was not in the alliance at the start of the period'],
  ok: ['Growing', 'green', 'Member all along, growing, no losses'],
} as const;
export type Flag = keyof typeof FLAGS;

export interface Member {
  pid: number; name: string; flags: Flag[]; n: number; pop: number;
  was: number | null;                 // population at the start, null = not on the map then
  idle: Idle | null; drop: number;    // idle: null = no longer on the map
  bigDrop: boolean;                     // one of them lost a big part of its population
  founded: number; took: number; taken: number; gone: number; passed: number;   // taken = by outsiders, passed = to a member of the same alliance
  to: string[]; passedTo: string[];   // who took their villages
  pun: Punish[];                      // likely and possible punishments
  move: string;                       // where they came from or went
  big?: Village;                      // their biggest village today
}
export interface AllyHealth {
  tag: string; members: number; villages: number; pop: number;
  grow: number | null;                // population change in % of today's members who were on the map at the start: joining and leaving doesn't count
  idle: number; joined: number; left: number;
  pun: number;                        // most likely punished, of today's members and those who left
  won: number; lost: number;          // villages conquered from and by players outside the alliance
}
type Tally = Pick<Member, 'drop' | 'bigDrop' | 'founded' | 'took' | 'taken' | 'gone' | 'passed' | 'to' | 'passedTo'>;
const none = (): Tally => ({ drop: 0, bigDrop: false, founded: 0, took: 0, taken: 0, gone: 0, passed: 0, to: [], passedTo: [] });

/** every alliance over the snapshots after `since`, and the members of one of them; renamed alliances count as the same one */
export function healthOf(w: WorldIndex, pl: ReturnType<typeof playerIdle>, since: number) {
  const H = w.h, HL = H.dates.length - 1, P = H.players, canon = (t: string) => (t ? w.allyCanon(t) : '');
  const tagOn = (k: number, pid: number) => { const p = P[k].get(pid); return p ? canon(p[1]) : null; };
  const natar = new Set<number>([1]), vs = new Map<number, Village[]>(), tally = new Map<number, Tally>(), sum = new Map<string, AllyHealth & { a: number; b: number }>();
  for (const v of w.villages) { if (v.tribe === 5) natar.add(v.pid); const l = vs.get(v.pid); if (l) l.push(v); else vs.set(v.pid, [v]); }
  const of = (pid: number) => { let t = tally.get(pid); if (!t) tally.set(pid, t = none()); return t; };
  const ally = (tag: string) => { let a = sum.get(tag); if (!a) sum.set(tag, a = { tag, members: 0, villages: 0, pop: 0, grow: null, idle: 0, joined: 0, left: 0, pun: 0, won: 0, lost: 0, a: 0, b: 0 }); return a; };

  const pun = new Map<number, Punish[]>(), punDay = new Set<string>();
  for (const p of H.pun) {
    const k = H.dates.indexOf(p.day); if (k <= since) continue;
    const l = pun.get(p.pid); if (l) l.push(p); else pun.set(p.pid, [p]);
    if (!p.likely) continue;
    punDay.add(`${p.pid}|${k}`); if (l?.some(x => x !== p && x.likely)) continue;
    for (const t of new Set([tagOn(since, p.pid), tagOn(HL, p.pid)])) if (t) ally(t).pun++;   // the same players the member list shows
  }
  const owned = new Map<string, number>();   // the day a village got its present owner
  for (const [t, day, x, y, , player, tag, , , , pid, prev] of H.ev) {
    if (t === 'conq') owned.set(`${x}|${y}`, day);
    if (day <= since || t === 'ally') continue;
    if (t === 'new') of(pid).founded++;
    else if (t === 'gone') of(pid).gone++;
    else if (t === 'conq') {
      const a = tagOn(day, pid), b = tagOn(day - 1, prev), o = of(prev), inside = !!a && a === b, who = player + (tag && !inside ? ` [${tag}]` : ''), l = inside ? o.passedTo : o.to;
      of(pid).took++; if (inside) o.passed++; else o.taken++; if (!l.includes(who)) l.push(who);
      if (!inside) { if (a) ally(a).won++; if (b) ally(b).lost++; }
    }
  }
  w.villages.forEach((v, i) => {
    const s = H.vp[i];   // a conquest itself costs population too: count only what the present owner lost
    let lost = 0, hit = 0, top = 0;   // hit: without what a punishment took
    for (let k = Math.max(since, owned.get(`${v.x}|${v.y}`) ?? 0) + 1; k <= HL; k++) { top = Math.max(top, s[k - 1]); if (s[k] >= 0 && s[k - 1] > s[k]) { lost += s[k - 1] - s[k]; if (!punDay.has(`${v.pid}|${k}`)) hit += s[k - 1] - s[k]; } }
    if (lost) { const t = of(v.pid); t.drop += lost; if (hit && hit >= BIG_DROP * top) t.bigDrop = true; }
  });

  const isIdle = (pid: number) => (pl.idle.get(pid)?.days ?? 0) >= IDLE_DAYS;
  for (const [pid, [pop]] of P[HL]) {
    const tag = tagOn(HL, pid); if (!tag || natar.has(pid)) continue;
    const a = ally(tag), was = P[since].get(pid);
    a.members++; a.villages += vs.get(pid)?.length ?? 0; a.pop += pop; if (isIdle(pid)) a.idle++;
    if (was) { a.a += was[0]; a.b += pop; }
    if (tagOn(since, pid) !== tag) a.joined++;
  }
  for (const pid of P[since].keys()) { const tag = tagOn(since, pid); if (tag && !natar.has(pid) && tagOn(HL, pid) !== tag) ally(tag).left++; }
  const allies = [...sum.values()].filter(a => a.members).map(({ a, b, ...r }): AllyHealth => ({ ...r, grow: a ? (100 * (b - a)) / a : null })).sort((x, y) => y.pop - x.pop);

  const membersOf = (tag: string): Member[] => {
    const out: Member[] = [];
    for (const pid of new Set([...P[HL].keys(), ...P[since].keys()])) {
      const now = tagOn(HL, pid), then = tagOn(since, pid); if ((now !== tag && then !== tag) || natar.has(pid)) continue;
      const t = tally.get(pid) ?? none(), p = P[HL].get(pid), was = P[since].get(pid), l = vs.get(pid) ?? [], flags: Flag[] = [];
      if (t.taken || t.gone) flags.push('lost'); if (pun.get(pid)?.some(p => p.likely)) flags.push('pun'); if (t.bigDrop) flags.push('drop');
      if (now !== tag) flags.push('left'); else { if (isIdle(pid)) flags.push('idle'); if (then !== tag) flags.push('join'); }
      if (!flags.length) flags.push('ok');
      const move = now !== tag ? (now == null ? (t.gone ? 'account gone' : 'lost every village') : now ? `now in ${now}` : 'no alliance now') : then !== tag ? (then == null ? 'new player' : then ? `from ${then}` : 'had no alliance') : '';
      out.push({ pid, name: (p ?? was)![2], flags, n: l.length, pop: p?.[0] ?? 0, was: was?.[0] ?? null, idle: p ? pl.idle.get(pid) ?? null : null, ...t, pun: pun.get(pid) ?? [], move, big: l.reduce<Village | undefined>((a, b) => (!a || b.pop > a.pop ? b : a), undefined) });
    }
    return out;
  };
  // the middle of the bigger alliances, to compare with
  const g = allies.filter(a => a.members >= 10 && a.grow != null).map(a => a.grow!).sort((a, b) => a - b), k = g.length >> 1;
  return { allies, membersOf, typical: g.length < 3 ? null : g.length % 2 ? g[k] : (g[k - 1] + g[k]) / 2 };
}
