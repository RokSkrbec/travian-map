// Colour helpers for the map and the alliance plans.
export type RGB = number[];

/** any CSS colour → [r, g, b], through the canvas colour parser */
export function hslToRgb(str: string): RGB {
  const c = document.createElement('canvas').getContext('2d')!;
  c.fillStyle = str;
  const h = String(c.fillStyle);
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
export const toHex = (c: RGB) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
export const hexRgb = (h: string): RGB => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
export const mixRgb = (c: RGB, t: RGB, f: number): RGB => c.map((v, i) => v + (t[i] - v) * f);

export const TRIBES: Record<number, [string, string]> = {
  1: ['Romans', '#e5534b'], 2: ['Teutons', '#4f8fe6'], 3: ['Gauls', '#3fcf6e'], 5: ['Natars', '#a0a0a0'],
  6: ['Egyptians', '#f0cf3a'], 7: ['Huns', '#b56cf0'], 8: ['Spartans', '#f58b35'],
};
export const tribeName = (t: number) => TRIBES[t]?.[0] ?? '?';

// Each plan alliance has its own colour (saved in plans.json, editable in the Alliance plans tab).
// The coalition's alliances use the colours from its own map; others get a generated one:
// cool colours for friendly alliances, warm ones for enemies (far-apart hues first).
const KNOWN_COLORS: Record<string, string> = { 'B.U.': '#4f96d9', BUPhx: '#a12c93', 'BU-UN': '#4fa72e', NEFES: '#ffffff', NnFn: '#bf0000', 'C&D': '#cccd02' };
const GEN_HUES = { friend: [135, 215, 185, 265, 95, 160, 240, 200], enemy: [0, 30, 55, 320, 345, 15, 42, 295] };
export function defaultColor(tag: string, kind: string, list: { color?: string }[]) {
  if (KNOWN_COLORS[tag]) return KNOWN_COLORS[tag];
  const used = new Set(list.map(a => (a.color || '').toLowerCase()).concat(Object.values(KNOWN_COLORS)));
  const H = GEN_HUES[kind === 'enemy' ? 'enemy' : 'friend'];
  for (let k = 0; k < 32; k++) {
    const hue = H[k % H.length] + (k >= H.length ? 12 * Math.floor(k / H.length) : 0);
    const hex = toHex(hslToRgb(`hsl(${hue},${kind === 'enemy' ? 85 : 75}%,${k >= H.length ? 42 : 50}%)`));
    if (!used.has(hex)) return hex;
  }
  return '#888888';
}

// Plan overlay shades of an alliance's colour: taken = the colour itself, settling now = darker,
// planned next = lighter; enemies = the colour, hatched.
export type OvStatus = 'taken' | 'settling' | 'planned' | 'enemy';
export const OV_ST: OvStatus[] = ['taken', 'settling', 'planned'];
const OV_MIX: Record<OvStatus, [RGB, number] | null> = { taken: null, enemy: null, settling: [[0, 0, 0], 0.42], planned: [[255, 255, 255], 0.55] };
export const shadeRgb = (color: string, st: OvStatus): RGB => {
  const c = hexRgb(color || '#888888'), m = OV_MIX[st];
  return m ? mixRgb(c, m[0], m[1]) : c;
};
export const shadeCss = (color: string, st: OvStatus) => toHex(shadeRgb(color, st));
/** a CSS background for a swatch: enemies get the same dark hatching as on the map */
export const swatchCss = (color: string, st: OvStatus) =>
  st === 'enemy' ? `repeating-linear-gradient(135deg,${shadeCss(color, st)} 0 3px,rgba(0,0,0,.65) 3px 4.5px)` : shadeCss(color, st);
