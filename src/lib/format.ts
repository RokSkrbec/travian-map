// Number, time and text helpers shared across the app.
export const fmt = (n: number) => Number(n).toLocaleString('en-US');
export const pad = (n: number) => String(n).padStart(2, '0');
/** seconds → h:mm:ss */
export const hms = (s: number) => {
  s = Math.max(0, Math.round(s));
  return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
};
export const xyKey = (x: number, y: number) => `${x}|${y}`;
export const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
/** Text copied from the game carries direction marks and other minus signs. */
export const cleanGameText = (t: string) => t.replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/[−–]/g, '-');
export const plural = (n: number, one: string, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
export const ago = (ms: number) => {
  const h = (Date.now() - ms) / 36e5;
  return h < 1 ? `${Math.max(0, Math.round(h * 60))} min ago` : h < 48 ? `${Math.round(h)} h ago` : `${Math.round(h / 24)} days ago`;
};
