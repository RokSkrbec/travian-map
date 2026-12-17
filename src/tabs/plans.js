// Alliance plans: shared through plans.json in the GitHub repo. Anyone can view; leaders with a GitHub token edit and save.
// The plan colours the map (overlay and side panels, still in the legacy script), which reads it through TA.plan.
import { $, esc, fmt } from '../lib/util.js';

const REPO = 'RokSkrbec/travian-map', API = `https://api.github.com/repos/${REPO}/contents/plans.json`;
const b64dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
const b64enc = s => { const b = new TextEncoder().encode(s); let r = ''; for (let i = 0; i < b.length; i += 0x8000) r += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(r); };
const swap = (arr, i, j) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };

export function initPlans(TA) {
  const TOKEN_KEY = TA.SK('gh-token'), DRAFT_KEY = TA.SK('plan-draft');
  // read on every use, so removing the token (here or in another tab) takes effect at once
  const token = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; } };
  const { names, nameIdx, regStats, allyVP, allyByTag } = TA;
  const regSorted = [...names].sort((a, b) => a.localeCompare(b));
  const regOptions = sel => '<option value="">— choose region —</option>' + regSorted.map(n => `<option${n === sel ? ' selected' : ''}>${esc(n)}</option>`).join('');

  let plan = TA.plan, loadedText = null, savedSig = '[]', confirmDel = -1;
  const setPlan = p => { plan = p; TA.plan = p; };
  const sig = () => JSON.stringify(plan.alliances);
  const dirty = () => loadedText !== null && sig() !== savedSig;
  function normPlan(p) {
    const out = { updated: p && p.updated || '', alliances: [] };
    for (const a of (p && Array.isArray(p.alliances) ? p.alliances : [])) out.alliances.push({
      tag: String(a.tag || ''), kind: a.kind === 'enemy' ? 'enemy' : 'friend', color: /^#[0-9a-f]{6}$/i.test(a.color || '') ? a.color.toLowerCase() : '',
      teams: (a.teams || []).map(t => ({ name: String(t.name || ''), region: String(t.region || '') })),
      taken: (a.taken || []).map(String),
      planned: (a.planned || []).map(x => ({ region: String(x.region || ''), team: String(x.team || '') })),
      notes: String(a.notes || ''),
    });
    for (const a of out.alliances) if (!a.color) a.color = TA.defaultColor(a.tag, a.kind, out.alliances);   // older plans had no colours
    return out;
  }
  const ghHeaders = () => Object.assign({ Accept: 'application/vnd.github+json' }, token() ? { Authorization: 'Bearer ' + token() } : {});
  function pMsg(html, kind = '') { const m = $('pMsg'); m.className = 'pmsg ' + kind; m.innerHTML = html; }

  // ----- loading and saving -----
  // returns the file text currently on GitHub ('' if there is no plans.json yet)
  async function fetchPlanText() {
    let r;
    try { r = await fetch(API + '?ref=main', { headers: ghHeaders(), cache: 'no-store' }); } catch (e) { r = null; }
    if (r && r.status === 404) return '';
    if (r && r.ok) return b64dec((await r.json()).content);
    if (r && r.status === 401) throw new Error('GitHub rejected the saved token (expired or revoked). Open Editor access and paste a new one.');
    // anonymous API limit is 60 requests an hour per network: fall back to the raw file
    const raw = await fetch(`https://raw.githubusercontent.com/${REPO}/main/plans.json?t=${Date.now()}`, { cache: 'no-store' });
    if (raw.status === 404) return '';
    if (!raw.ok) throw new Error(`GitHub answered ${r ? r.status : '(no answer)'} / ${raw.status}`);
    return await raw.text();
  }
  async function loadPlan(keepDraft = true) {
    pMsg('Loading plans…');
    try {
      const text = await fetchPlanText();
      loadedText = text; setPlan(normPlan(text ? JSON.parse(text) : null)); savedSig = sig(); pMsg('');
      let d = null; try { d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); } catch (e) { /* none */ }
      if (d && keepDraft && token()) {
        if (d.base === text) { plan.alliances = normPlan(d).alliances; if (dirty()) pMsg('Restored your unsaved changes from last time.', 'warn'); }
        else {
          try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* none */ }
          pMsg('Someone saved the plans after your last unsaved edits, so those edits were dropped and you see the latest version.', 'warn');
        }
      }
    } catch (e) { pMsg('Could not load the plans: ' + esc(e.message), 'err'); }
    render(); TA.planLoaded();
  }
  function changed() {
    try {
      if (dirty()) localStorage.setItem(DRAFT_KEY, JSON.stringify({ base: loadedText, alliances: plan.alliances }));
      else localStorage.removeItem(DRAFT_KEY);
    } catch (e) { /* full */ }
    render();
  }
  async function savePlan(force = false) {
    if (!token()) return;
    const btn = $('pSave'); btn.disabled = true; pMsg('Saving…');
    try {
      const cur = await fetch(API + '?ref=main', { headers: ghHeaders(), cache: 'no-store' });
      let sha, text = '';
      if (cur.ok) { const j = await cur.json(); sha = j.sha; text = b64dec(j.content); }
      else if (cur.status !== 404) throw new Error(cur.status === 401 ? 'GitHub rejected the token (expired or revoked).' : `GitHub answered ${cur.status}.`);
      if (!force && text !== loadedText) {
        pMsg('Someone else saved the plans after you loaded them. <button id="pTheirs">Load their version (drop my changes)</button><button id="pMine">Overwrite with mine</button>', 'warn');
        $('pTheirs').onclick = () => { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* none */ } loadPlan(false); };
        $('pMine').onclick = () => savePlan(true);
        btn.disabled = false; return;
      }
      const out = { updated: new Date().toISOString(), alliances: plan.alliances }, newText = JSON.stringify(out, null, 2) + '\n';
      const body = { message: 'Update alliance plans [skip ci]', content: b64enc(newText), branch: 'main' }; if (sha) body.sha = sha;
      const r = await fetch(API, { method: 'PUT', headers: Object.assign(ghHeaders(), { 'Content-Type': 'application/json' }), body: JSON.stringify(body) });
      if (!r.ok) {
        if (r.status === 409) return savePlan(false);   // changed between our check and the write: re-check
        throw new Error(r.status === 401 ? 'GitHub rejected the token (expired or revoked).'
          : r.status === 403 || r.status === 404 ? 'This token is not allowed to write to the repo. Check its permissions (Contents: Read and write).' : `GitHub answered ${r.status}.`);
      }
      loadedText = newText; plan.updated = out.updated; savedSig = sig();
      try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* none */ }
      pMsg('Saved. Everyone sees the new plan when they open or reload this tab.', 'ok');
    } catch (e) { pMsg('Not saved: ' + esc(e.message), 'err'); }
    render();
  }

  // ----- what the cards show -----
  // Best guess at the regions an alliance holds, from map.sql alone: regions where it has the most
  // population of any alliance and at least 3 villages. map.sql can't show real control, so leaders edit this.
  function suggestHeld(tag) {
    const out = [];
    regStats.forEach((s, r) => {
      const me = s.by.get(tag); if (!me || me.n < 3) return;
      for (const [t, x] of s.by) if (t && t !== tag && x.pop > me.pop) return;
      out.push([names[r], me.pop / s.pop]);
    });
    return out.sort((a, b) => b[1] - a[1]).map(x => x[0]);
  }
  // which alliances mention each region, for clash warnings
  function planIndex() {
    const m = new Map(), add = (rn, tag, st) => { if (!rn) return; if (!m.has(rn)) m.set(rn, []); m.get(rn).push({ tag, st }); };
    for (const a of plan.alliances) {
      if (a.kind === 'enemy') { for (const r of a.taken) add(r, a.tag, 'enemy, holds'); continue; }
      for (const r of a.taken) add(r, a.tag, 'taken');
      for (const t of a.teams) add(t.region, a.tag, 'settling' + (t.name ? ' · ' + t.name : ''));
      a.planned.forEach((p, i) => add(p.region, a.tag, 'planned #' + (i + 1)));
    }
    return m;
  }
  const statTh = (w = 'Our') => '<th class="num" title="Villages of this alliance / all villages in the region">Villages</th><th class="num">' + w + ' pop.</th><th class="num">' + w + ' VP</th><th title="This alliance\'s share of the region\'s population">Pop. share</th><th>Strongest other alliance</th><th>Also in plans of</th>';
  const STAT_TH = statTh();
  function statCells(tag, rn, idx) {
    const r = nameIdx[rn]; if (r == null) return '<td colspan="6"></td>';
    const s = regStats[r], me = s.by.get(tag) || { n: 0, pop: 0, vp: 0 }, sh = s.pop ? me.pop / s.pop : 0; let rv = null;
    for (const [t, x] of s.by) if (t && t !== tag && (!rv || x.pop > rv.pop)) rv = { tag: t, ...x };
    const others = (idx.get(rn) || []).filter(o => o.tag !== tag);
    return `<td class="num">${me.n} / ${s.n}</td><td class="num">${fmt(me.pop)}</td><td class="num">${me.vp ? fmt(me.vp) : ''}</td>`
      + `<td><span class="shb"><i style="width:${(sh * 100).toFixed(1)}%"></i></span>${Math.round(sh * 100)}%</td>`
      + `<td>${rv ? `${esc(rv.tag)} <span class="note">${rv.n} vill. · ${fmt(rv.pop)} pop</span>` : '<span class="note">—</span>'}</td>`
      + `<td>${others.length ? `<span class="warn">⚠ ${others.map(o => esc(o.tag) + ' <span class="note">(' + esc(o.st) + ')</span>').join(', ')}</span>` : ''}</td>`;
  }
  const rlink = rn => rn ? `<a class="rg" data-act="goto" data-r="${esc(rn)}" title="Show on the map">${esc(rn)}</a>` : '<span class="note">—</span>';

  function render() {
    const ed = !!token(), idx = planIndex(), d = dirty();
    $('pEdit').style.display = ed ? 'contents' : 'none';
    $('pEditor').textContent = ed ? 'Editor access ✓' : 'Editor access';
    $('pSave').disabled = !d; $('pDiscard').disabled = !d;
    $('pStatus').innerHTML = loadedText === null ? ''
      : (plan.updated ? `Last saved ${esc(plan.updated.replace('T', ' ').slice(0, 16))} UTC` : 'Nothing saved yet')
        + (d ? ' · <span class="warn">unsaved changes</span>' : '') + (ed ? '' : ' · view only');
    // regions that more than one alliance has in its plan
    const clash = [...idx].filter(([, l]) => new Set(l.map(o => o.tag)).size > 1).sort((a, b) => a[0].localeCompare(b[0]));
    $('pConf').innerHTML = clash.length ? '<div class="pconf"><b class="warn">⚠ Regions in more than one alliance\'s plan</b><br>'
      + clash.map(([rn, l]) => `${rlink(rn)}: ${l.map(o => esc(o.tag) + ' <span class="note">(' + esc(o.st) + ')</span>').join(', ')}`).join('<br>') + '</div>' : '';
    const el = $('pList');
    if (!plan.alliances.length) {
      el.innerHTML = loadedText === null ? '' : `<div class="empty">No alliances in the plan yet.${ed ? ' Add one with the box above.' : ' Leaders can add them with Editor access.'}</div>`;
      return;
    }
    const card = (a, ai) => a.kind === 'enemy' ? enemyCard(a, ai, ed, idx) : friendCard(a, ai, ed, idx);
    const fr = plan.alliances.map((a, ai) => [a, ai]).filter(([a]) => a.kind !== 'enemy'), en = plan.alliances.map((a, ai) => [a, ai]).filter(([a]) => a.kind === 'enemy');
    el.innerHTML = (fr.length ? '<h3 class="psec">Friendly alliances</h3>' + fr.map(x => card(...x)).join('') : '')
      + (en.length ? '<h3 class="psec">Enemy alliances</h3>' + en.map(x => card(...x)).join('') : '');
  }
  function cardHeader(a, ai, ed) {
    const info = allyByTag.get(a.tag), same = plan.alliances.map((x, j) => [x, j]).filter(([x]) => x.kind === a.kind).map(([, j]) => j), k = same.indexOf(ai);
    return `<section class="pcard${a.kind === 'enemy' ? ' enemy' : ''}" data-ai="${ai}"><header>${ed ? `<input type="color" class="pcol" data-act="color" value="${a.color}" title="Alliance colour (${a.color}): click to change">` : `<span class="sw" style="background:${TA.ovSw(ai, a.kind === 'enemy' ? 'enemy' : 'taken')}" title="${a.color}"></span>`}<h3>${esc(a.tag)}</h3>${a.kind === 'enemy' ? '<span class="etag">enemy</span>' : ''}`
      + `<span class="note">${info ? `${info.players.size} players · ${info.n} villages · ${fmt(info.pop)} pop · ${fmt(allyVP.get(a.tag) || 0)} VP` : 'not in today\'s map.sql (renamed or disbanded?)'}</span>`
      + (ed ? `<span class="sp">${k > 0 ? `<button data-act="aMove" data-to="${same[k - 1]}" title="Move up">↑</button>` : ''}${k < same.length - 1 ? `<button data-act="aMove" data-to="${same[k + 1]}" title="Move down">↓</button>` : ''}`
        + `<button data-act="kind" title="Switch between friendly and enemy">${a.kind === 'enemy' ? 'Make friendly' : 'Make enemy'}</button>`
        + `<button data-act="delAlly">${confirmDel === ai ? 'Click again to remove' : 'Remove alliance'}</button></span>` : '') + '</header>';
  }
  function notesBlock(a, ed, placeholder) {
    return '<h4>Notes</h4>' + (ed ? `<textarea class="pnotes" data-act="notes" placeholder="${placeholder}">${esc(a.notes)}</textarea>`
      : (a.notes ? `<div class="pnotesv">${esc(a.notes)}</div>` : '<div class="note">—</div>'));
  }
  function takenTable(a, ed, idx, th) {
    return `<div class="tw"><table class="ptab"><tr><th>Region</th>${th}${ed ? '<th></th>' : ''}</tr>`
      + a.taken.map((rn, i) => `<tr><td>${rlink(rn)}</td>${statCells(a.tag, rn, idx)}${ed ? `<td class="act"><button data-act="delTaken" data-i="${i}" title="Remove">✕</button></td>` : ''}</tr>`).join('') + '</table></div>';
  }
  function enemyCard(a, ai, ed, idx) {
    let h = cardHeader(a, ai, ed);
    h += '<h4>Regions they hold <span class="note">prefilled where they have the most population (3+ villages); map.sql can\'t show real control, so edit as needed</span></h4>';
    h += a.taken.length ? takenTable(a, ed, idx, statTh('Their')) : '<div class="note">None listed.</div>';
    if (ed) {
      const miss = suggestHeld(a.tag).filter(r => !a.taken.includes(r));
      h += `<div class="bar" style="justify-content:flex-start"><select data-act="addTaken">${regOptions('').replace('— choose region —', '+ Add region they hold…')}</select>`
        + (miss.length ? `<button data-act="suggest" title="${esc(miss.join(', '))}">Add ${miss.length} more suggested from map.sql</button>` : '') + '</div>';
    }
    return h + notesBlock(a, ed, 'Strength, activity, diplomacy…') + '</section>';
  }
  function friendCard(a, ai, ed, idx) {
    const teamOpts = sel => '<option value="">— any team —</option>' + a.teams.map(t => `<option${t.name === sel ? ' selected' : ''}>${esc(t.name)}</option>`).join('');
    let h = cardHeader(a, ai, ed);
    // teams
    h += '<h4>Teams</h4><div class="chips">' + (a.teams.length || ed ? '' : '<span class="note">No teams.</span>')
      + a.teams.map((t, ti) => ed ? `<span class="chip"><input type="text" data-act="teamName" data-i="${ti}" value="${esc(t.name)}" size="${Math.max(4, t.name.length)}" title="Rename team"><button data-act="delTeam" data-i="${ti}" title="Remove team">✕</button></span>`
        : `<span class="chip">${esc(t.name)}</span>`).join('')
      + (ed ? '<input type="text" class="newteam" data-act="newTeam" placeholder="New team (e.g. North)"><button data-act="addTeam">Add team</button>' : '') + '</div>';
    // settling now: one region per team
    h += '<h4>Settling now <span class="note">the region each team should settle next</span></h4>';
    h += a.teams.length ? `<div class="tw"><table class="ptab"><tr><th>Team</th><th>Region</th>${STAT_TH}</tr>`
      + a.teams.map((t, ti) => `<tr><td>${esc(t.name)}</td><td>${ed ? `<select data-act="teamRegion" data-i="${ti}">${regOptions(t.region)}</select> ` : ''}${t.region && ed ? rlink(t.region).replace('>' + esc(t.region) + '<', '>↗<') : (ed ? '' : rlink(t.region))}</td>${t.region ? statCells(a.tag, t.region, idx) : '<td colspan="6"></td>'}</tr>`).join('') + '</table></div>'
      : `<div class="note">${ed ? 'Add a team above, then pick the region it should settle.' : 'No teams yet.'}</div>`;
    // taken
    h += '<h4>Taken <span class="note">regions already claimed</span></h4>';
    h += a.taken.length ? takenTable(a, ed, idx, STAT_TH) : '<div class="note">None yet.</div>';
    if (ed) h += `<div class="bar" style="justify-content:flex-start"><select data-act="addTaken">${regOptions('').replace('— choose region —', '+ Add taken region…')}</select></div>`;
    // planned
    h += '<h4>Planned next <span class="note">in order</span></h4>';
    h += a.planned.length ? `<div class="tw"><table class="ptab"><tr><th>#</th><th>Region</th><th>Team</th>${STAT_TH}${ed ? '<th></th>' : ''}</tr>`
      + a.planned.map((p, i) => `<tr><td>${i + 1}</td><td>${rlink(p.region)}</td><td>${ed ? `<select data-act="planTeam" data-i="${i}">${teamOpts(p.team)}</select>` : (p.team ? esc(p.team) : '<span class="note">any</span>')}</td>${statCells(a.tag, p.region, idx)}`
        + (ed ? `<td class="act">${i > 0 ? `<button data-act="pUp" data-i="${i}" title="Move up">↑</button>` : ''}${i < a.planned.length - 1 ? `<button data-act="pDown" data-i="${i}" title="Move down">↓</button>` : ''}<button data-act="pToTaken" data-i="${i}" title="Mark as taken">✓ taken</button><button data-act="delPlan" data-i="${i}" title="Remove">✕</button></td>` : '') + '</tr>').join('') + '</table></div>'
      : '<div class="note">Nothing planned yet.</div>';
    if (ed) h += `<div class="bar" style="justify-content:flex-start"><select data-act="addPlan">${regOptions('').replace('— choose region —', '+ Add planned region…')}</select></div>`;
    return h + notesBlock(a, ed, 'Anything the teams should know') + '</section>';
  }

  // ----- editing (all through event delegation on the list) -----
  const pList = $('pList');
  function ctxOf(target) {
    const card = target.closest('.pcard'); if (!card) return null;
    return { a: plan.alliances[+card.dataset.ai], ai: +card.dataset.ai, i: +target.dataset.i, act: target.dataset.act };
  }
  pList.addEventListener('click', e => {
    const t = e.target.closest('[data-act]'); if (!t) return;
    if (t.dataset.act === 'goto') { e.preventDefault(); TA.gotoRegion(t.dataset.r); return; }
    if (t.tagName !== 'BUTTON') return;
    const c = ctxOf(t); if (!c) return;
    const { a, ai, i } = c;
    switch (t.dataset.act) {
      case 'delAlly': if (confirmDel !== ai) { confirmDel = ai; render(); return; } plan.alliances.splice(ai, 1); break;
      case 'aMove': swap(plan.alliances, ai, +t.dataset.to); break;
      case 'kind': a.kind = a.kind === 'enemy' ? 'friend' : 'enemy'; if (a.kind === 'enemy' && !a.taken.length) a.taken = suggestHeld(a.tag); break;
      case 'suggest': for (const r of suggestHeld(a.tag)) if (!a.taken.includes(r)) a.taken.push(r); break;
      case 'addTeam': {
        const inp = t.parentElement.querySelector('.newteam'), n = inp.value.trim();
        if (!n || a.teams.some(x => x.name.toLowerCase() === n.toLowerCase())) { inp.focus(); return; }
        a.teams.push({ name: n, region: '' }); break;
      }
      case 'delTeam': { const n = a.teams[i].name; a.teams.splice(i, 1); a.planned.forEach(p => { if (p.team === n) p.team = ''; }); break; }
      case 'delTaken': a.taken.splice(i, 1); break;
      case 'delPlan': a.planned.splice(i, 1); break;
      case 'pUp': swap(a.planned, i, i - 1); break;
      case 'pDown': swap(a.planned, i, i + 1); break;
      case 'pToTaken': { const rn = a.planned[i].region; a.planned.splice(i, 1); if (!a.taken.includes(rn)) a.taken.push(rn); break; }
      default: return;
    }
    confirmDel = -1; changed();
  });
  pList.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.act === 'newTeam') e.target.nextElementSibling.click(); });
  pList.addEventListener('change', e => {
    const c = ctxOf(e.target); if (!c || !c.act) return;
    const { a, i } = c, v = e.target.value;
    switch (c.act) {
      case 'teamName': {
        const n = v.trim(), old = a.teams[i].name;
        if (!n || a.teams.some((x, j) => j !== i && x.name.toLowerCase() === n.toLowerCase())) { e.target.value = old; return; }
        a.teams[i].name = n; a.planned.forEach(p => { if (p.team === old) p.team = n; }); break;
      }
      case 'teamRegion': a.teams[i].region = v; break;
      case 'addTaken': if (!v) return; if (!a.taken.includes(v)) a.taken.push(v); a.planned = a.planned.filter(p => p.region !== v); break;
      case 'addPlan': if (!v) return; if (!a.planned.some(p => p.region === v)) a.planned.push({ region: v, team: '' }); break;
      case 'planTeam': a.planned[i].team = v; break;
      case 'notes': a.notes = v; break;
      case 'color': if (/^#[0-9a-f]{6}$/i.test(v)) a.color = v.toLowerCase(); break;
      default: return;
    }
    changed();
  });
  function addAlliance() {
    const tag = $('pAddAlly').value.trim();
    const real = TA.allies.find(x => x.tag && x.tag.toLowerCase() === tag.toLowerCase());
    if (!real) { pMsg(tag ? `No alliance tagged “${esc(tag)}” in today's map.sql.` : 'Type an alliance tag first.', 'err'); return; }
    if (plan.alliances.some(x => x.tag === real.tag)) { pMsg(`${esc(real.tag)} is already in the plan.`, 'warn'); return; }
    const kind = $('pAddKind').value, held = kind === 'enemy' ? suggestHeld(real.tag) : [];
    plan.alliances.push({ tag: real.tag, kind, color: TA.defaultColor(real.tag, kind, plan.alliances), teams: [], taken: held, planned: [], notes: '' });
    $('pAddAlly').value = '';
    pMsg(kind === 'enemy' ? `Added enemy ${esc(real.tag)} with ${held.length} region${held.length === 1 ? '' : 's'} where it has the most population (3+ villages). map.sql can't show real control, so check the list.` : '');
    changed();
  }
  $('pAddBtn').addEventListener('click', addAlliance);
  $('pAddAlly').addEventListener('keydown', e => { if (e.key === 'Enter') addAlliance(); });
  $('pSave').addEventListener('click', () => savePlan(false));
  $('pDiscard').addEventListener('click', () => { setPlan(normPlan(loadedText ? JSON.parse(loadedText) : null)); savedSig = sig(); confirmDel = -1; pMsg(''); changed(); });
  $('pReload').addEventListener('click', () => {
    if (dirty()) {
      pMsg('You have unsaved changes. <button id="pRl">Reload anyway (drop them)</button>', 'warn');
      $('pRl').onclick = () => { try { localStorage.removeItem(DRAFT_KEY); } catch (e) { /* none */ } loadPlan(false); };
      return;
    }
    loadPlan(false);
  });
  $('pCopy').addEventListener('click', async e => {
    const L = [];
    for (const a of plan.alliances.filter(a => a.kind === 'enemy')) L.push(`[${a.tag}] enemy, holds: ${a.taken.join(', ') || '—'}` + (a.notes ? `\nNotes: ${a.notes}` : ''), '');
    for (const a of plan.alliances) {
      if (a.kind === 'enemy') continue;
      L.push(`[${a.tag}]`);
      if (a.teams.length) L.push('Settling now: ' + a.teams.map(t => `${t.name} → ${t.region || '(not set)'}`).join(' · '));
      if (a.taken.length) L.push('Taken: ' + a.taken.join(', '));
      if (a.planned.length) L.push('Planned next: ' + a.planned.map((p, i) => `${i + 1}. ${p.region}${p.team ? ` (${p.team})` : ''}`).join(', '));
      if (a.notes) L.push('Notes: ' + a.notes);
      L.push('');
    }
    const btn = e.currentTarget, old = btn.textContent;
    try { await navigator.clipboard.writeText(L.join('\n').trim()); btn.textContent = 'Copied'; } catch (_) { btn.textContent = 'Copy blocked by browser'; }
    setTimeout(() => { btn.textContent = old; }, 1600);
  });

  // ----- editor token -----
  const tokBox = $('pToken'), tokNote = $('pTokNote');
  $('pEditor').addEventListener('click', () => { tokBox.hidden = !tokBox.hidden; tokNote.textContent = token() ? 'A token is saved in this browser.' : ''; });
  $('pTokClose').addEventListener('click', () => { tokBox.hidden = true; });
  $('pTokDel').addEventListener('click', () => {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) { /* none */ }
    tokNote.textContent = 'Token removed. This browser is view-only now.'; render();
  });
  $('pTokSave').addEventListener('click', async () => {
    const inp = $('pTokIn'), tk = String(inp.value).trim(); if (!tk) return;
    tokNote.textContent = 'Checking token…';
    try {
      const r = await fetch(`https://api.github.com/repos/${REPO}`, { headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + tk } });
      if (!r.ok) throw new Error(r.status === 401 ? 'GitHub says this token is invalid.' : `GitHub answered ${r.status}.`);
      const j = await r.json();
      if (!(j.permissions && j.permissions.push)) throw new Error('This token can read the repo but not write to it.');
      try { localStorage.setItem(TOKEN_KEY, tk); } catch (e) { /* full */ }
      inp.value = ''; tokBox.hidden = true;
      pMsg('Editor access on. Changes are only shared once you press “Save for everyone”.', 'ok'); render();
    } catch (err) { tokNote.textContent = err.message; }
  });
  window.addEventListener('beforeunload', e => { if (dirty()) { e.preventDefault(); e.returnValue = ''; } });

  TA.tabs.plans = { render };
  if (TA.data.plans) loadPlan();
}
