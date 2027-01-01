// Ten shades from one picked colour. They keep its hue (in OKLCH, where a hue looks the same light or dark) and take their brightness
// from a model set of shades, so text on them is as readable as with the model. Only a picked colour darker than the model's button
// shade is used as it is, for the button; a lighter one is darkened until white text on it can be read.
import type { MantineColorsTuple } from '@mantine/core';

type V3 = [number, number, number];
/** the shade of buttons and links in light mode, and of buttons in dark mode */
const MAIN = 7, DARK = 6;
/** the darkest button that still stands out from a dark page */
const DARK_MIN = 0.09;

const linear = (hex: string) => [1, 3, 5].map(i => { const c = parseInt(hex.slice(i, i + 2), 16) / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }) as V3;
const hexOf = (c: V3) => '#' + c.map(v => { const x = Math.min(1, Math.max(0, v)); return Math.round(255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); }).join('');
/** relative luminance, 0 to 1, as contrast is measured */
const light = ([r, g, b]: V3) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function toLab([r, g, b]: V3): V3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b), m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b), s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
function fromLab([L, a, b]: V3): V3 {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
}
const shown = (c: V3) => c.every(v => v >= -0.0005 && v <= 1.0005);
/** halves [lo, hi] until it is narrow; `low` says whether the answer is above the middle */
const search = (lo: number, hi: number, low: (x: number) => boolean) => { for (let i = 0; i < 24; i++) { const x = (lo + hi) / 2; if (low(x)) lo = x; else hi = x; } return lo; };

/** the colour of this hue and brightness, as strong as asked or as a screen can show */
function shade(hue: number, strength: number, want: number): string {
  const at = (c: number) => { const a = c * Math.cos(hue), b = c * Math.sin(hue); return fromLab([search(0, 1, L => light(fromLab([L, a, b])) < want), a, b]); };
  return hexOf(at(shown(at(strength)) ? strength : search(0, strength, c => shown(at(c)))));
}

export const isColor = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);

export function shadesOf(color: string, model: MantineColorsTuple): MantineColorsTuple {
  const [, a, b] = toLab(linear(color)), hue = Math.atan2(b, a), lum = model.map(h => light(linear(h)));
  const chroma = (h: string) => { const [, x, y] = toLab(linear(h)); return Math.hypot(x, y); }, strong = chroma(color) / chroma(model[MAIN]);
  // a dark colour makes the button shade and the ones below it darker than the model's
  const main = Math.min(lum[MAIN], Math.max(0.004, light(linear(color)))), down = main / lum[MAIN];
  const want = lum.map((l, i) => (i >= MAIN ? l * down : l));
  want[DARK] = Math.max(DARK_MIN, lum[DARK] * down);
  want[DARK - 1] = Math.sqrt(want[DARK] * want[DARK - 2]);
  const out = want.map((w, i) => shade(hue, strong * chroma(model[i]), w));
  if (down < 1) out[MAIN] = color.toLowerCase();
  return out as unknown as MantineColorsTuple;
}
