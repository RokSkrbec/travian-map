// Village picker: alliance → player → village, or x|y. Used by the Attacks and Oasis farm tabs.
// mode: undefined = add several (+ Village, + All of player), true = pick one (Use village), 'bare' = no buttons, onAdd(null) on every change.
import { esc } from '../lib/util.js';
import { parseXY, xyHtml, xyOf, xySet, wireXY } from '../lib/xy.js';

export function makePicker(V, allies) {
  const PL = new Map();   // player → {ally, vs:[v]}
  for (const v of V) { let p = PL.get(v[5]); if (!p) PL.set(v[5], p = { ally: v[6], vs: [] }); p.vs.push(v); }
  return function buildPicker(id, onAdd, one) {
    const el = document.getElementById(id);
    el.innerHTML = `<select data-r="ally" title="Alliance"><option value="*">Any alliance</option><option value="">No alliance</option>${allies.filter(a => a.tag).map(a => `<option value="${esc(a.tag)}">${esc(a.tag)} (${a.players.size})</option>`).join('')}</select>
    <select data-r="pl" title="Player"></select><select data-r="vil" title="Village"></select>
    ${one === 'bare' ? '' : `<button data-r="add1" title="${one ? 'Use the chosen village' : 'Add the chosen village'}">${one ? 'Use village' : '+ Village'}</button>`}${one ? '' : '<button data-r="addAll" title="Add every village of the chosen player">+ All of player</button>'}
    <span class="or">or</span><span data-r="xy" title="Type coordinates (or paste x|y) and press Enter">${xyHtml()}</span>${one === 'bare' ? '' : `<button data-r="addXY">${one ? 'Use' : 'Add'}</button>`}`;
    const q = r => el.querySelector(`[data-r=${r}]`);
    const fillVil = () => {
      const p = PL.get(q('pl').value);
      q('vil').innerHTML = (p ? p.vs : []).slice().sort((a, b) => b[7] - a[7]).map(v => `<option value="${v[0]}|${v[1]}">${esc(v[4])} (${v[0]}|${v[1]}) ${v[7]}</option>`).join('');
    };
    const fillPl = () => {
      const a = q('ally').value, ps = [...PL.entries()].filter(([, p]) => a === '*' || p.ally === a).sort((x, y) => x[0].localeCompare(y[0]));
      q('pl').innerHTML = ps.map(([n, p]) => `<option value="${esc(n)}">${esc(n)} (${p.vs.length})</option>`).join('');
      fillVil();
    };
    q('ally').onchange = fillPl; q('pl').onchange = fillVil; fillPl();
    if (one === 'bare') {
      q('ally').addEventListener('change', () => onAdd(null)); q('pl').addEventListener('change', () => onAdd(null));
      q('vil').onchange = () => onAdd(null); wireXY(q('xy'), () => onAdd(null));
      return;
    }
    q('add1').onclick = () => { const xy = parseXY(q('vil').value); if (xy) onAdd([xy]); };
    if (!one) q('addAll').onclick = () => { const p = PL.get(q('pl').value); if (p) onAdd(p.vs.map(v => ({ x: v[0], y: v[1] }))); };
    const addXY = () => { const xy = xyOf(q('xy')); if (!xy) { q('xy').querySelector('[data-c=x]').focus(); return; } onAdd([xy]); xySet(q('xy'), null); };
    q('addXY').onclick = addXY; wireXY(q('xy'), null, addXY);
  };
}
