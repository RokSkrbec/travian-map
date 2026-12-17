// Coordinates typed in two fields, x and y; pasting "12|-39" (or "(12|−39)") into either fills both.
export const parseXY = t => { const m = String(t).match(/^\s*\(?(-?\d+)\s*[|,\s]\s*(-?\d+)\)?\s*$/); return m ? { x: +m[1], y: +m[2] } : null; };
export const xyHtml = (a = '') => `<span class="xyp"><span class="xl">x</span><input type="text" inputmode="numeric" placeholder="x" data-c="x" ${a}><span class="xl">y</span><input type="text" inputmode="numeric" placeholder="y" data-c="y" ${a}></span>`;
// direction marks and the other minus signs that copied game text carries
const xyClean = t => String(t).replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[−–]/g, '-');
export function xyOf(box) {
  const x = xyClean(box.querySelector('[data-c=x]').value).trim(), y = xyClean(box.querySelector('[data-c=y]').value).trim();
  return /^-?\d+$/.test(x) && /^-?\d+$/.test(y) ? { x: +x, y: +y } : null;
}
export function xySet(box, xy) { box.querySelector('[data-c=x]').value = xy ? xy.x : ''; box.querySelector('[data-c=y]').value = xy ? xy.y : ''; }
export function wireXY(box, onChange, onEnter) {
  for (const el of box.querySelectorAll('[data-c]')) {
    el.addEventListener('input', () => { const p = parseXY(xyClean(el.value)); if (p) xySet(box, p); if (onChange) onChange(xyOf(box)); });
    if (onEnter) el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); onEnter(xyOf(box)); } });
  }
}
