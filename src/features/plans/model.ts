// Alliance plans: the shape of plans.json and what the map overlay makes of it.
import { defaultColor, type OvStatus } from '../../map/colors';

export interface Team { name: string; region: string }
export interface PlanAlliance {
  tag: string; kind: 'friend' | 'enemy'; color: string;
  teams: Team[]; taken: string[]; planned: { region: string; team: string }[]; notes: string;
}
/** a region the nightly job (build/plan_regions.py) added or removed; from/to: alliance tags, '' = nobody */
export interface AutoChange { day: string; region: string; from: string; to: string }
/** auto: the last day the nightly job has worked in */
export interface Plan { updated: string; auto?: string; changes?: AutoChange[]; alliances: PlanAlliance[] }
export const EMPTY_PLAN: Plan = { updated: '', alliances: [] };

/** Any stored or loaded plan → a complete one (older plans had no colours). */
export function normPlan(p: unknown): Plan {
  const src = (p ?? {}) as Partial<Plan> & { alliances?: Partial<PlanAlliance>[] };
  const out: Plan = { updated: String(src.updated || ''), alliances: [] };
  if (src.auto) out.auto = String(src.auto);
  if (Array.isArray(src.changes)) out.changes = src.changes.map(c => ({ day: String(c.day || ''), region: String(c.region || ''), from: String(c.from || ''), to: String(c.to || '') }));
  for (const a of Array.isArray(src.alliances) ? src.alliances : []) out.alliances.push({
    tag: String(a.tag || ''), kind: a.kind === 'enemy' ? 'enemy' : 'friend',
    color: /^#[0-9a-f]{6}$/i.test(a.color || '') ? a.color!.toLowerCase() : '',
    teams: (a.teams || []).map(t => ({ name: String(t.name || ''), region: String(t.region || '') })),
    taken: (a.taken || []).map(String),
    planned: (a.planned || []).map(x => ({ region: String(x.region || ''), team: String(x.team || '') })),
    notes: String(a.notes || ''),
  });
  for (const a of out.alliances) if (!a.color) a.color = defaultColor(a.tag, a.kind, out.alliances);
  return out;
}

export interface OverlayEntry { ai: number; tag: string; color: string; st: OvStatus; team?: string; n?: number }
const ORDER: OvStatus[] = ['taken', 'settling', 'planned'];

/** region index → the shown alliances' best status there */
export function overlayRegions(plan: Plan, hidden: Set<string>, nameIdx: Map<string, number>) {
  const m = new Map<number, OverlayEntry[]>();
  plan.alliances.forEach((a, ai) => {
    if (hidden.has(a.tag)) return;
    const put = (rn: string, st: OvStatus, extra: { team?: string; n?: number } = {}) => {
      const r = nameIdx.get(rn); if (r == null) return;
      let l = m.get(r); if (!l) m.set(r, l = []);
      const e = l.find(x => x.ai === ai);
      if (!e) l.push({ ai, tag: a.tag, color: a.color, st, ...extra });
      else if (ORDER.indexOf(st) < ORDER.indexOf(e.st)) Object.assign(e, { st, ...extra });
      else if (st === 'settling' && e.st === 'settling') e.team += ', ' + extra.team;
    };
    if (a.kind === 'enemy') { a.taken.forEach(rn => put(rn, 'enemy')); return; }
    a.taken.forEach(rn => put(rn, 'taken'));
    a.teams.forEach(t => put(t.region, 'settling', { team: t.name }));
    a.planned.forEach((p, i) => put(p.region, 'planned', { n: i + 1, team: p.team }));
  });
  return m;
}
export const overlayText = (e: OverlayEntry) => `${e.tag}: ${e.st === 'enemy' ? 'enemy-held' : e.st === 'taken' ? 'taken'
  : e.st === 'settling' ? 'settling' + (e.team ? ` (${e.team})` : '') : `planned #${e.n}` + (e.team ? ` (${e.team})` : '')}`;
