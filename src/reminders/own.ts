// A connected phone shows the computer's villages on its Dashboard. What the phone itself had saved under the same names is put aside
// first and comes back when the phone is disconnected.
const KEY = 'travatlas-own';
type Own = Record<string, string | null>;
const read = (): Own => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Own; } catch { return {}; } };
/** false when the browser refused: then nothing may be replaced */
export function putAside(keys: string[]): boolean {
  const own = read(); for (const k of keys) if (!(k in own)) own[k] = localStorage.getItem(k);
  try { localStorage.setItem(KEY, JSON.stringify(own)); return true; } catch { return false; }
}
export function giveBack() {
  for (const [k, v] of Object.entries(read())) try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* full */ }
  localStorage.removeItem(KEY);
}
