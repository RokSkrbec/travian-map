// Personal data lives in this browser only (localStorage), one set of keys per game world.
// The home world keeps the key names it had before TravAtlas, so nobody loses their settings.
import { useCallback, useEffect, useState } from 'react';
import { HOME_WORLD, WORLD } from './world';

export const SK = (k: string) => (WORLD === HOME_WORLD ? `travian-rog-x2-${k}` : `travatlas:${WORLD}:${k}`);

export function readStored<T>(key: string, fallback: T): T {
  try {
    const s = localStorage.getItem(SK(key));
    return s == null ? fallback : (JSON.parse(s) as T);
  } catch {
    return fallback;
  }
}
/** Returns false when the browser refused (storage full or blocked). */
export function writeStored(key: string, value: unknown): boolean {
  try {
    if (value === undefined) localStorage.removeItem(SK(key));
    else localStorage.setItem(SK(key), JSON.stringify(value));
    window.dispatchEvent(new CustomEvent('ta-stored', { detail: key }));
    return true;
  } catch {
    return false;
  }
}

/**
 * State kept in localStorage under SK(key). `load` turns what is stored (or null) into a full value,
 * so older saved shapes keep working. Every component using the same key stays in step.
 */
export function useStored<T>(key: string, load: (raw: unknown) => T): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => load(readStored<unknown>(key, null)));
  useEffect(() => {
    const sync = (e: Event) => {
      const k = e instanceof StorageEvent ? e.key : (e as CustomEvent<string>).detail;
      if (k === key || k === SK(key)) setValue(load(readStored<unknown>(key, null)));
    };
    window.addEventListener('ta-stored', sync);
    window.addEventListener('storage', sync);
    return () => { window.removeEventListener('ta-stored', sync); window.removeEventListener('storage', sync); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = useCallback((next: T | ((prev: T) => T)) => {
    setValue(prev => {
      const v = typeof next === 'function' ? (next as (p: T) => T)(prev) : next;
      queueMicrotask(() => writeStored(key, v));
      return v;
    });
  }, [key]);
  return [value, set];
}
