// Colour helpers for the map and the alliance plans.
export function hslToRgb(str) {   // any CSS colour → [r, g, b], through the canvas colour parser
  const c = document.createElement('canvas').getContext('2d'); c.fillStyle = str; const h = c.fillStyle;
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
export const toHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export const hexRgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mixRgb = (c, t, f) => c.map((v, i) => v + (t[i] - v) * f);

// Each plan alliance has its own colour (hex, saved in plans.json and editable in the Plans tab).
// The coalition's alliances use the colours from its own map; others get a generated one:
// cool colours for friendly alliances, warm ones for enemies (far-apart hues first).
const KNOWN_COLORS = { 'B.U.': '#4f96d9', BUPhx: '#a12c93', 'BU-UN': '#4fa72e', NEFES: '#ffffff', NnFn: '#bf0000', 'C&D': '#cccd02' };
const GEN_HUES = { friend: [135, 215, 185, 265, 95, 160, 240, 200], enemy: [0, 30, 55, 320, 345, 15, 42, 295] };
export function defaultColor(tag, kind, list) {
  if (KNOWN_COLORS[tag]) return KNOWN_COLORS[tag];
  const used = new Set(list.map(a => (a.color || '').toLowerCase()).concat(Object.values(KNOWN_COLORS))), H = GEN_HUES[kind === 'enemy' ? 'enemy' : 'friend'];
  for (let k = 0; k < 32; k++) {
    const hex = toHex(hslToRgb(`hsl(${H[k % H.length] + (k >= H.length ? 12 * Math.floor(k / H.length) : 0)},${kind === 'enemy' ? 85 : 75}%,${k >= H.length ? 42 : 50}%)`));
    if (!used.has(hex)) return hex;
  }
  return '#888888';
}
// shades of an alliance's colour: taken = the colour itself, settling now = darker, planned next = lighter; enemies = the colour (hatched)
export const OV_MIX = { taken: null, enemy: null, settling: [[0, 0, 0], .42], planned: [[255, 255, 255], .55] };
