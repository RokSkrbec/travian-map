// Alliance plans are shared through plans.json in the GitHub repo. Anyone can view; leaders with a GitHub token
// edit and save. Unsaved edits are kept as a draft in this browser. The plan itself lives in the app store,
// so the map overlay shows edits at once.
import { create } from 'zustand';
import { get as getApp, set as setApp } from '../../app/store';
import { SK } from '../../data/storage';
import { normPlan, type Plan } from './model';

const REPO = 'RokSkrbec/travian-map', API = `https://api.github.com/repos/${REPO}/contents/plans.json`;
const b64dec = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const b64enc = (s: string) => { const b = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < b.length; i += 0x8000) r += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(r); };

const TOKEN_KEY = () => SK('gh-token'), DRAFT_KEY = () => SK('plan-draft');
// read on every use, so removing the token (here or in another tab) takes effect at once
export const token = () => { try { return localStorage.getItem(TOKEN_KEY()) || ''; } catch { return ''; } };
const ghHeaders = (): Record<string, string> => ({ Accept: 'application/vnd.github+json', ...(token() ? { Authorization: 'Bearer ' + token() } : {}) });

export type MsgKind = '' | 'ok' | 'warn' | 'err';
export interface PlanMsg { text: string; kind: MsgKind; conflict?: 'save' | 'reload' }
interface PlanSync { loadedText: string | null; savedSig: string; msg: PlanMsg; saving: boolean; editor: boolean }
export const usePlanSync = create<PlanSync>()(() => ({ loadedText: null, savedSig: '[]', msg: { text: '', kind: '' }, saving: false, editor: !!token() }));
const sync = usePlanSync.setState;
export const say = (text: string, kind: MsgKind = '', conflict?: PlanMsg['conflict']) => sync({ msg: { text, kind, conflict } });

const sig = (p: Plan) => JSON.stringify(p.alliances);
export const isDirty = (p: Plan, s: PlanSync) => s.loadedText !== null && sig(p) !== s.savedSig;

/** the file text on GitHub now ('' if there is no plans.json yet) */
async function fetchPlanText() {
  let r: Response | null;
  try { r = await fetch(API + '?ref=main', { headers: ghHeaders(), cache: 'no-store' }); } catch { r = null; }
  if (r?.status === 404) return '';
  if (r?.ok) return b64dec((await r.json()).content);
  if (r?.status === 401) throw new Error('GitHub rejected the saved token (expired or revoked). Open Editor access and paste a new one.');
  // the anonymous API limit is 60 requests an hour per network: fall back to the raw file
  const raw = await fetch(`https://raw.githubusercontent.com/${REPO}/main/plans.json?t=${Date.now()}`, { cache: 'no-store' });
  if (raw.status === 404) return '';
  if (!raw.ok) throw new Error(`GitHub answered ${r ? r.status : '(no answer)'} / ${raw.status}`);
  return raw.text();
}

export async function loadPlan(keepDraft = true) {
  say('Loading plans…');
  try {
    const text = await fetchPlanText(), plan = normPlan(text ? JSON.parse(text) : null);
    sync({ loadedText: text, savedSig: sig(plan) }); say('');
    let d: (Plan & { base?: string }) | null = null;
    try { d = JSON.parse(localStorage.getItem(DRAFT_KEY()) || 'null'); } catch { /* none */ }
    if (d && keepDraft && token()) {
      if (d.base === text) { plan.alliances = normPlan(d).alliances; if (sig(plan) !== usePlanSync.getState().savedSig) say('Restored your unsaved changes from last time.', 'warn'); }
      else { dropDraft(); say('Someone saved the plans after your last unsaved edits, so those edits were dropped and you see the latest version.', 'warn'); }
    }
    setApp({ plan });
  } catch (e) { say('Could not load the plans: ' + (e as Error).message, 'err'); }
}
const dropDraft = () => { try { localStorage.removeItem(DRAFT_KEY()); } catch { /* none */ } };

/** Change the plan (a fresh copy is passed to `edit`) and keep the draft in step. */
export function editPlan(edit: (p: Plan) => void) {
  const p: Plan = structuredClone(getApp().plan);
  edit(p);
  setApp({ plan: p });
  const s = usePlanSync.getState();
  try {
    if (isDirty(p, s)) localStorage.setItem(DRAFT_KEY(), JSON.stringify({ base: s.loadedText, alliances: p.alliances }));
    else dropDraft();
  } catch { /* full */ }
}
export function discardChanges() {
  const s = usePlanSync.getState(), p = normPlan(s.loadedText ? JSON.parse(s.loadedText) : null);
  setApp({ plan: p }); sync({ savedSig: sig(p) }); dropDraft(); say('');
}
export const reloadDropping = () => { dropDraft(); return loadPlan(false); };

export async function savePlan(force = false): Promise<void> {
  if (!token()) return;
  sync({ saving: true }); say('Saving…');
  try {
    const cur = await fetch(API + '?ref=main', { headers: ghHeaders(), cache: 'no-store' });
    let sha: string | undefined, text = '';
    if (cur.ok) { const j = await cur.json(); sha = j.sha; text = b64dec(j.content); }
    else if (cur.status !== 404) throw new Error(cur.status === 401 ? 'GitHub rejected the token (expired or revoked).' : `GitHub answered ${cur.status}.`);
    if (!force && text !== usePlanSync.getState().loadedText) { say('Someone else saved the plans after you loaded them.', 'warn', 'save'); return; }
    const plan = getApp().plan, out = { updated: new Date().toISOString(), alliances: plan.alliances }, newText = JSON.stringify(out, null, 2) + '\n';
    const body: Record<string, string> = { message: 'Update alliance plans [skip ci]', content: b64enc(newText), branch: 'main' };
    if (sha) body.sha = sha;
    const r = await fetch(API, { method: 'PUT', headers: { ...ghHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) {
      if (r.status === 409) return savePlan(false);   // changed between the check and the write: check again
      throw new Error(r.status === 401 ? 'GitHub rejected the token (expired or revoked).'
        : r.status === 403 || r.status === 404 ? 'This token is not allowed to write to the repo. Check its permissions (Contents: Read and write).' : `GitHub answered ${r.status}.`);
    }
    const saved = { ...plan, updated: out.updated };
    setApp({ plan: saved }); sync({ loadedText: newText, savedSig: sig(saved) }); dropDraft();
    say('Saved. Everyone sees the new plan when they open or reload this tab.', 'ok');
  } catch (e) { say('Not saved: ' + (e as Error).message, 'err'); }
  finally { sync({ saving: false }); }
}

/** Check a token can write to the repo, then keep it in this browser. Throws with a reason if not. */
export async function saveToken(tk: string) {
  const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + tk } });
  if (!r.ok) throw new Error(r.status === 401 ? 'GitHub says this token is invalid.' : `GitHub answered ${r.status}.`);
  const j = await r.json();
  if (!j.permissions?.push) throw new Error('This token can read the repo but not write to it.');
  localStorage.setItem(TOKEN_KEY(), tk);
  sync({ editor: true });
}
export function removeToken() {
  try { localStorage.removeItem(TOKEN_KEY()); } catch { /* none */ }
  sync({ editor: false });
}
// a token removed in another tab
window.addEventListener('storage', e => { if (e.key === TOKEN_KEY()) sync({ editor: !!token() }); });
