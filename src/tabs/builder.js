// Village builder tab: a build order per village, levels tracked in this browser (localStorage).
// A step is done when the village's levels reach it; ticking a step raises the levels to it, unticking lowers them back.
import { $, esc, stored } from '../lib/util.js';
import { askConfirm } from '../lib/confirm.js';
import { BLD, FT, LAYOUTS, NOTE, SLOTS, bName, bldParse, bldPlan, fieldDigits, layoutCounts } from './builder-plan.js';

const newVillage = name => ({
  id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
  name: name || 'My village', tribe: '1', layout: '4-4-4-6', role: 'off', cap: false, f: [[], [], [], []], b: { mb: 1 },
});

// field levels: one number per field of each type (missing = 0)
const fLv = (v, t) => { const n = layoutCounts(v.layout)[t], a = v.f[t] || []; return Array.from({ length: n }, (_, i) => +a[i] || 0); };
const fMin = (v, t) => { const a = fLv(v, t); return a.length ? Math.min(...a) : 99; };
const fMax = (v, t) => { const a = fLv(v, t); return a.length ? Math.max(...a) : 99; };
const stepKey = s => s.k === 'f' ? `f${s.t}:${s.lvl}${s.one ? 'o' : ''}` : `${s.id}:${s.lvl}`;
const isSkip = (v, s) => (v.skip || []).includes(stepKey(s));
const stepDone = (v, s) => s.k === 'f' ? (s.one ? fMax(v, s.t) : fMin(v, s.t)) >= s.lvl : (+v.b[s.id] || 0) >= s.lvl;
const stepTxt = (s, tribe) => s.k === 'f'
  ? (s.one ? `<b>One ${FT[s.t][2]}</b> to level ${s.lvl}` : `<b>All ${FT[s.t][1].toLowerCase()}</b> to level ${s.lvl}`)
  : `<b>${esc(bName(s.id, tribe))}</b> to level ${s.lvl}`;
const LAYOUT_NOTE = { '1-1-1-15': ' (15c)', '3-3-3-9': ' (9c)' };
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;

export function initBuilder(TA) {
  const store = stored(TA.SK('builder'), { cur: '', v: [] }), bst = store.value, save = () => store.save();
  if (!bst.v.length) { const v = newVillage(); bst.v = [v]; bst.cur = v.id; }
  const cur = () => bst.v.find(v => v.id === bst.cur) || bst.v[0];
  let hideDone = false;

  // the tribe and layout lists don't change: fill them once
  $('bTribe').innerHTML = Object.entries(TA.TRIBES).filter(([id]) => id !== '5').map(([id, [n]]) => `<wa-option value="${id}">${n}</wa-option>`).join('');
  $('bLayout').innerHTML = LAYOUTS.map(l => `<wa-option value="${l}">${l}${LAYOUT_NOTE[l] || ''}</wa-option>`).join('');

  function render() {
    const v = cur(), tribe = +v.tribe, steps = bldPlan(v);
    const done = steps.map(s => stepDone(v, s)), skip = steps.map((s, i) => !done[i] && isSkip(v, s));
    const nd = done.filter(Boolean).length, nk = skip.filter(Boolean).length, nx = steps.findIndex((s, i) => !done[i] && !skip[i]);

    $('bVil').innerHTML = bst.v.map(x => `<wa-option value="${x.id}">${esc(x.name)}</wa-option>`).join('');
    $('bVil').value = v.id;
    if (document.activeElement !== $('bName')) $('bName').value = v.name;
    $('bTribe').value = String(v.tribe);
    $('bLayout').value = v.layout;
    $('bRole').value = v.role;
    $('bCap').checked = !!v.cap;
    $('bHide').checked = hideDone;

    const slots = new Set(steps.filter(s => s.k === 'b' && !['rp', 'wall'].includes(s.id)).map(s => s.id)).size;
    $('bSum').innerHTML = `<div class="bprog"><span style="width:${(100 * nd / steps.length).toFixed(1)}%"></span><span class="sk" style="width:${(100 * nk / steps.length).toFixed(1)}%"></span></div>
      <span><b>${nd}</b> of ${steps.length} steps done</span>` + (nk ? ` · <span class="tr">${nk} skipped</span>` : '')
      + (nx >= 0 ? ` · next: ${stepTxt(steps[nx], tribe)}` : ' · <span class="ok">all done</span>')
      + ` · <span class="tr" title="Building slots in the village centre, not counting the rally point and wall">uses ${slots} of 22 building slots</span>`;

    let rows = '';
    steps.forEach((s, i) => {
      if (hideDone && (done[i] || skip[i])) return;
      const why = s.why ? `<span class="tr">for ${esc(s.why)}</span>` : (s.k === 'b' && NOTE[s.id] && s.from === 0 ? `<span class="tr">${esc(NOTE[s.id])}</span>` : '');
      const st = done[i] ? '<span class="bst done">✓ done</span>' : skip[i] ? '<span class="bst skip">skipped</span>' : '';
      rows += `<tr class="${done[i] ? 'done' : skip[i] ? 'skipped' : ''}${i === nx ? ' next' : ''}"><td><input type="checkbox" data-i="${i}"${done[i] ? ' checked' : ''} title="Built"></td><td class="num tr">${i + 1}</td>
        <td>${s.k === 'f' ? '<span class="kind fk">fields</span>' : ''}${stepTxt(s, tribe)} <span class="tr">from ${s.from}</span> ${st}</td><td>${why}</td>
        <td class="bskc">${done[i] ? '' : `<button class="ghost sm" data-skip="${i}" title="${skip[i] ? 'Plan this step again' : 'Leave this step out: it stays in the list as skipped and is not next'}">${skip[i] ? 'Unskip' : 'Skip'}</button>`}</td></tr>`;
    });
    $('bSteps').tBodies[0].innerHTML = rows || '<tr><td colspan="5"><div class="aempty">Everything in this plan is built or skipped.</div></td></tr>';
    renderLevels(v, steps);
  }

  function renderLevels(v, steps) {
    const tribe = +v.tribe, ids = [...new Set(['mb', 'rp', 'wall', ...steps.filter(s => s.k === 'b').map(s => s.id), ...Object.keys(v.b).filter(k => +v.b[k] > 0)])];
    $('bLevels').innerHTML = '<div class="blv">' + FT.map(([, n], t) => {
      const a = fLv(v, t);
      return a.length ? `<div class="bfr"><span class="bl">${n}</span>${a.map((x, i) => `<input type="number" min="0" max="20" data-ft="${t}" data-fi="${i}" value="${x}">`).join('')}</div>` : '';
    }).join('') + `</div>
      <div class="bbg">${ids.map(id => `<label>${esc(bName(id, tribe))} <input type="number" min="0" max="${BLD[id][1]}" data-b="${id}" value="${+v.b[id] || 0}"></label>`).join('')}</div>`;
  }

  function readPasted() {
    const v = cur(), text = $('bText').value, r = bldParse(text), out = [], warn = [];
    const fd = fieldDigits(text.replace(BIDI, ''), v.cap ? 20 : 10);
    if (fd && fd.bad) warn.push(`The field levels (${esc(fd.bad)}) could not be split into 18 fields.`);
    else if (fd) {
      r.f = [[], [], [], []];   // the slot run is the whole truth for fields; ignore a field named in an info box
      const sl = SLOTS[v.layout];
      if (sl) fd.forEach((l, i) => r.f[+sl[i] - 1].push(l));
      else if (fd.every(l => l === fd[0])) layoutCounts(v.layout).forEach((n, t) => { for (let i = 0; i < n; i++) r.f[t].push(fd[0]); });
      else warn.push(`Read 18 field levels (${fd.join(' ')}), but which slot holds which field is not known here for ${v.layout}: set the fields by hand under <b>Current levels</b>.`);
    }
    for (const [id, l] of Object.entries(r.b)) { v.b[id] = l; out.push(bName(id, +v.tribe) + ' ' + l); }
    r.f.forEach((a, t) => {
      if (!a.length) return;
      const now = fLv(v, t); a.slice(0, now.length).forEach((l, i) => { now[i] = l; }); v.f[t] = now;
      out.push(`${FT[t][1]} ${a.join(' ')}`);
    });
    $('bMsg').innerHTML = (out.length ? `Read: ${esc(out.join(' · '))}` : '<span class="warn">No levels found in this text.</span> Paste the <b>Resources</b> page for the fields, or a building\'s own page for that building.')
      + (r.queue.length ? `<br><span class="tr">Under construction, not counted yet: ${esc(r.queue.join(', '))}</span>` : '')
      + (warn.length ? '<br><span class="warn">' + warn.join('<br>') + '</span>' : '');
    if (out.length) { $('bText').value = ''; save(); render(); }
  }

  // ----- events (Web Awesome controls send ordinary input / change events) -----
  const set = (k, val) => { cur()[k] = val; save(); render(); };
  $('bVil').addEventListener('change', e => { if (e.target.value && e.target.value !== bst.cur) { bst.cur = e.target.value; save(); render(); } });
  $('bName').addEventListener('input', e => { cur().name = e.target.value || 'My village'; save(); });
  $('bName').addEventListener('change', () => render());
  $('bAdd').addEventListener('click', () => {
    const v = newVillage('Village ' + (bst.v.length + 1)); v.tribe = cur().tribe;
    bst.v.push(v); bst.cur = v.id; save(); render();
    $('bName').focus(); $('bName').select();
  });
  $('bDel').addEventListener('click', async () => {
    const v = cur();
    if (!await askConfirm(`Delete "${v.name}" and its levels from this browser?`, { ok: 'Delete' })) return;
    bst.v = bst.v.filter(x => x !== v); if (!bst.v.length) bst.v = [newVillage()];
    bst.cur = bst.v[0].id; save(); render();
  });
  $('bTribe').addEventListener('change', e => set('tribe', e.target.value));
  $('bLayout').addEventListener('change', e => set('layout', e.target.value));
  $('bRole').addEventListener('change', e => set('role', e.target.value));
  $('bCap').addEventListener('change', e => set('cap', e.target.checked));
  $('bHide').addEventListener('change', e => { hideDone = e.target.checked; render(); });
  $('bSteps').tBodies[0].addEventListener('click', e => {
    const b = e.target.closest('button[data-skip]'); if (!b) return;
    const v = cur(), k = stepKey(bldPlan(v)[+b.dataset.skip]);
    v.skip = (v.skip || []).includes(k) ? v.skip.filter(x => x !== k) : [...(v.skip || []), k];
    save(); render();
  });
  $('bSteps').tBodies[0].addEventListener('change', e => {
    const i = e.target.dataset.i; if (i == null) return;
    const v = cur(), s = bldPlan(v)[+i], on = e.target.checked;
    if (s.k === 'f' && s.one) { const a = fLv(v, s.t), j = a.indexOf(Math.max(...a)); a[j] = on ? Math.max(a[j], s.lvl) : Math.min(a[j], s.from); v.f[s.t] = a; }
    else if (s.k === 'f') v.f[s.t] = fLv(v, s.t).map(x => on ? Math.max(x, s.lvl) : Math.min(x, s.from));
    else v.b[s.id] = on ? Math.max(+v.b[s.id] || 0, s.lvl) : Math.min(+v.b[s.id] || 0, s.from);
    save(); render();
  });
  $('bLevels').addEventListener('change', e => {
    const el = e.target, v = cur(), n = Math.max(0, Math.min(+el.max || 20, Math.round(+el.value || 0)));
    if (el.dataset.ft != null) { const t = +el.dataset.ft, a = fLv(v, t); a[+el.dataset.fi] = n; v.f[t] = a; }
    else if (el.dataset.b) v.b[el.dataset.b] = n;
    else return;
    save(); render();
  });
  $('bReset').addEventListener('click', async () => {
    if (!await askConfirm('Set every level of this village back to a new village (main building 1, rest 0)?', { ok: 'Reset levels' })) return;
    const v = cur(); v.f = [[], [], [], []]; v.b = { mb: 1 }; save(); render();
  });
  $('bRead').addEventListener('click', readPasted);

  TA.tabs.builder = { render };
}
