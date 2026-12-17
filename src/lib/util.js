// Small helpers shared by the tab modules. (src/legacy/app.js still has its own copies until its tabs move here.)
export const $ = id => document.getElementById(id);
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmt = n => Number(n).toLocaleString('en-US');
export const pad = n => String(n).padStart(2, '0');
export const hms = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return `${h}:${pad(m)}:${pad(x)}`;
};
export const xyKey = (x, y) => x + '|' + y;

/** JSON kept in localStorage; save() reports whether it worked (storage can be full or blocked). */
export function stored(key, defaults) {
  let value = defaults;
  try { value = Object.assign(defaults, JSON.parse(localStorage.getItem(key) || '{}')); } catch (e) { /* keep defaults */ }
  return {
    value,
    save() { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } },
  };
}

/** Copy text to the clipboard and say so on the button for a moment (falls back to a prompt to copy from). */
export async function copyWithFeedback(btn, text) {
  const old = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = '✓ Copied'; } catch (e) { window.prompt('Copy:', text); }
  setTimeout(() => { btn.textContent = old; }, 1600);
}
