// Export and import of everything TravAtlas keeps in this browser, as one JSON file.
// The GitHub token for Alliance plans is never exported: a backup file gets copied around, a token shouldn't be.

const FORMAT = 'travatlas-settings', VERSION = 1;

/** our localStorage keys: per-world data, the last world, the colour scheme, the main colour */
const ours = (k: string) => k.startsWith('travian-rog-x2-') || k.startsWith('travatlas:') || k === 'travatlas-world' || k === 'travatlas-color';   // the theme is travian-rog-x2-theme
const secret = (k: string) => k.endsWith('-gh-token') || k.endsWith(':gh-token');

export interface Backup {
  format: typeof FORMAT; version: number; exported: string;
  /** values that are JSON, readable in the file */
  data: Record<string, unknown>;
  /** values that are plain text (not JSON), kept as they are */
  text?: Record<string, string>;
}

export function makeBackup(): Backup {
  const data: Record<string, unknown> = {}, text: Record<string, string> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i)!;
    if (!ours(k) || secret(k)) continue;
    const v = localStorage.getItem(k) ?? '';
    try { data[k] = JSON.parse(v); } catch { text[k] = v; }
  }
  return { format: FORMAT, version: VERSION, exported: new Date().toISOString(), data, text };
}

export function downloadBackup() {
  const b = makeBackup(), n = Object.keys(b.data).length + Object.keys(b.text ?? {}).length;
  const url = URL.createObjectURL(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url; a.download = `travatlas-settings-${b.exported.slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return n;
}

/** checks a file's text; returns the backup and how many items it holds, or an error message */
export function readBackup(txt: string): { b: Backup; n: number; worlds: string[] } | { error: string } {
  let b: Backup;
  try { b = JSON.parse(txt); } catch { return { error: "This file isn't JSON." }; }
  if (!b || b.format !== FORMAT || typeof b.data !== 'object') return { error: "This isn't a TravAtlas settings file." };
  if (b.version > VERSION) return { error: 'This file comes from a newer version of TravAtlas. Reload the page and try again.' };
  const keys = [...Object.keys(b.data), ...Object.keys(b.text ?? {})].filter(k => ours(k) && !secret(k));
  const worlds = [...new Set(keys.filter(k => k !== 'travian-rog-x2-theme').map(k => (k.startsWith('travian-rog-x2-') ? 'rog.x2.europe' : k.startsWith('travatlas:') ? k.split(':')[1] : '')).filter(Boolean))];
  return { b, n: keys.length, worlds };
}

/** writes the file's items over the current ones; items not in the file are kept. Returns false when storage refused. */
export function applyBackup(b: Backup): boolean {
  try {
    for (const [k, v] of Object.entries(b.data)) if (ours(k) && !secret(k)) localStorage.setItem(k, JSON.stringify(v));
    for (const [k, v] of Object.entries(b.text ?? {})) if (ours(k) && !secret(k) && typeof v === 'string') localStorage.setItem(k, v);
    return true;
  } catch { return false; }
}
