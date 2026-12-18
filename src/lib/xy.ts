import { cleanGameText } from './format';

export interface XY { x: number; y: number }
/** "12|-39", "(12|−39)", "12, -39" or "12 -39" → {x, y} */
export function parseXY(t: string): XY | null {
  const m = cleanGameText(String(t)).match(/^\s*\(?(-?\d+)\s*[|,\s]\s*(-?\d+)\)?\s*$/);
  return m ? { x: +m[1], y: +m[2] } : null;
}
export const onMap = (p: XY, size = 200) => Math.abs(p.x) <= size && Math.abs(p.y) <= size;
