// The colour picked under Settings, kept in this browser for every game world, the website and the phone app.
import { useMemo } from 'react';
import { create } from 'zustand';
import { isColor } from '../lib/shades';
import { themeOf } from '../theme';

export const BRAND_KEY = 'travatlas-color';
const load = () => { try { const c = localStorage.getItem(BRAND_KEY); return isColor(c) ? c : null; } catch { return null; } };
export const useBrand = create<{ color: string | null }>(() => ({ color: load() }));

/** shows a colour; null is the app's green. Saved only when asked, so dragging in the picker doesn't write all the time */
export function setBrand(color: string | null, save = true) {
  useBrand.setState({ color });
  if (save) try { if (color) localStorage.setItem(BRAND_KEY, color); else localStorage.removeItem(BRAND_KEY); } catch { /* private mode: until the page closes */ }
}
window.addEventListener('storage', e => { if (e.key === BRAND_KEY || e.key === null) useBrand.setState({ color: load() }); });

export function useBrandTheme() { const c = useBrand(s => s.color); return useMemo(() => themeOf(c), [c]); }
