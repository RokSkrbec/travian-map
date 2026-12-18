// Oasis farm: free oases with animals, from the game map's "position" responses the user loads (HAR file) or pastes.
// Each tile is stored by its coordinates; a newer load replaces older data for that tile. Kept in this browser only.

export const ANIMALS: Record<string, [string, number]> = {
  31: ['Rat', 1], 32: ['Spider', 1], 33: ['Snake', 1], 34: ['Bat', 1], 35: ['Wild boar', 2], 36: ['Wolf', 2], 37: ['Bear', 3], 38: ['Crocodile', 3], 39: ['Tiger', 3], 40: ['Elephant', 5],
};
export const RES_NAME: Record<number, string> = { 1: 'wood', 2: 'clay', 3: 'iron', 4: 'crop' };

export interface Tile {
  x: number; y: number; oasis: boolean; free: boolean; bonus: [number, number][]; animals: Record<string, number>; seen: number;
  repTxt?: string; rep?: number | null; loot?: number; loot2?: number;
}
export interface RaidVillage { x: number; y: number; reg: string[] }
export interface OasisSettings { pre: RaidVillage[]; cur: number; min: string; dist: string; stale: string; hideStale: boolean }

interface RawTile { position: { x: number; y: number }; text?: string; title?: string; did?: number; uid?: number }

/** "07.12.26, 17:02" / "today, 09:31" / "yesterday, 22:10" → ms (relative days count from the load time) */
function reportTime(t: string, now: number) {
  let m = t.match(/(\d{1,2})\.(\d{1,2})\.(\d{2,4}),?\s*(\d{1,2}):(\d{2})/);
  if (m) { const y = +m[3] < 100 ? 2000 + +m[3] : +m[3]; return new Date(y, +m[2] - 1, +m[1], +m[4], +m[5]).getTime(); }
  m = t.match(/(today|yesterday)\D*(\d{1,2}):(\d{2})/i);
  if (m) { const d = new Date(now); d.setHours(+m[2], +m[3], 0, 0); if (m[1].toLowerCase() === 'yesterday') d.setDate(d.getDate() - 1); return d.getTime(); }
  return null;
}
function parseTile(t: RawTile, now: number): Tile {
  const txt = String(t.text || '').replace(/&#x[0-9a-f]+;/gi, '').replace(/&minus;/g, '-');
  const o: Tile = { x: t.position.x, y: t.position.y, oasis: false, free: false, bonus: [], animals: {}, seen: now };
  if (t.did === -1 || /\{k\.(fo|bt)\}/.test(t.title || '')) { o.oasis = true; o.free = !t.uid && /\{k\.fo\}/.test(t.title || ''); }
  if (!o.oasis) return o;
  for (const m of txt.matchAll(/\{a\.r(\d)\}\s*(\d+)%/g)) o.bonus.push([+m[1], +m[2]]);
  for (const m of txt.matchAll(/unit u(\d+)"><\/i><span class="value\s*">\s*(\d+)/g)) if (ANIMALS[m[1]]) o.animals[m[1]] = (o.animals[m[1]] || 0) + +m[2];
  const r = txt.match(/\{b:ri1\}\s*(.*?)\s*\{b\.ri1\}/); if (r) { o.repTxt = r[1]; o.rep = reportTime(r[1], now); }
  const b = txt.match(/\{b:bi1\}\s*(\d+)\s*\/\s*(\d+)/); if (b) { o.loot = +b[1]; o.loot2 = +b[2]; }
  return o;
}

/** a HAR file, or one or many pasted responses (also with other text between them) */
export function parseMapData(text: string): { tiles: Tile[]; blocks: number; bad: number; har?: boolean } {
  const now = Date.now(), out: Tile[] = [];
  const take = (j: { tiles?: RawTile[] }) => { for (const t of j.tiles || []) if (t?.position) out.push(parseTile(t, now)); };
  if (/^\s*\{\s*"log"/.test(text)) {
    let har: { log?: { entries?: { response?: { content?: { text?: string; encoding?: string } } }[] } };
    try { har = JSON.parse(text); } catch { return { tiles: [], blocks: 0, bad: 1, har: true }; }
    let blocks = 0, bad = 0;
    for (const en of har?.log?.entries ?? []) {
      const c = en?.response?.content; if (!c?.text) continue;
      let body = c.text;
      if (c.encoding === 'base64') { try { body = new TextDecoder().decode(Uint8Array.from(atob(body), ch => ch.charCodeAt(0))); } catch { continue; } }
      if (!/^\s*\{\s*"tiles"/.test(body)) continue;
      try { take(JSON.parse(body)); blocks++; } catch { bad++; }
    }
    return { tiles: out, blocks, bad, har: true };
  }
  let i = text.indexOf('{"tiles"'), blocks = 0, bad = 0;
  while (i >= 0) {
    const next = text.indexOf('{"tiles"', i + 1), chunk = text.slice(i, next < 0 ? undefined : next).trim();
    let j: { tiles?: RawTile[] } | null = null;
    for (let end = chunk.length, k = 0; end > 1 && !j && k < 40; end = chunk.lastIndexOf('}', end - 2) + 1, k++) { try { j = JSON.parse(chunk.slice(0, end)); } catch { /* shorter */ } }
    if (j && Array.isArray(j.tiles)) { blocks++; take(j); } else bad++;
    i = next;
  }
  return { tiles: out, blocks, bad };
}
export const upkeep = (o: Tile) => Object.entries(o.animals).reduce((s, [u, n]) => s + ANIMALS[u][1] * n, 0);
export const count = (o: Tile) => Object.values(o.animals).reduce((s, n) => s + n, 0);
