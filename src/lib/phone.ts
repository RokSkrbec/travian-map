// A phone gets the Dashboard only. Told by the screen, not by the window's height, so an open keyboard or a turned phone changes nothing.
import { useSyncExternalStore } from 'react';

const coarse = matchMedia('(pointer: coarse)');
export const phoneView = () => innerWidth <= 600 || (coarse.matches && Math.min(screen.width, screen.height) < 600);
export const usePhone = () => useSyncExternalStore(cb => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); }, phoneView);
