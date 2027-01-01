// Every page of the app and the tree in the sidebar: areas, the pages in them, and pages that share one entry as tabs.
import { IconBell, IconBuildingCastle, IconCalculator, IconHome, IconMap2, IconSettings, IconShieldHalf, IconWorld, type Icon } from '@tabler/icons-react';

export const PAGES = {
  home: 'Home', map: 'Map', notifications: 'Notifications',
  villages: 'All villages', village: 'Village', build: 'Build plans', supply: 'Training supply', crop: 'Crop forecast', trade: 'Trade routes', away: 'Going away', culture: 'Culture and settling',
  plans: 'Region plans', front: 'Front line', members: 'Members',
  farms: 'Farm finder', farmlists: 'My farm lists', oases: 'Oases', neighbours: 'Neighbour watch', punish: 'Punishments', changes: 'All changes',
  troops: 'Troop calculator', attacks: 'Attack planner',
  account: 'My account', reminders: 'Phone and reminders', look: 'Colour', backup: 'Backup',
} as const;
export type Page = keyof typeof PAGES;

/** one entry in the tree; with several pages they are tabs on top of the page */
export interface Entry { label: string; pages: Page[] }
export interface Area { id: string; label: string; icon: Icon; page?: Page; entries?: Entry[] }
const one = (p: Page): Entry => ({ label: PAGES[p], pages: [p] });
export const TREE: Area[] = [
  { id: 'home', label: 'Home', icon: IconHome, page: 'home' },
  { id: 'map', label: 'Map', icon: IconMap2, page: 'map' },
  { id: 'notifications', label: 'Notifications', icon: IconBell, page: 'notifications' },
  { id: 'villages', label: 'My villages', icon: IconBuildingCastle, entries: [{ label: 'Villages', pages: ['villages', 'village', 'build'] }, one('supply'), one('crop'), one('trade'), one('away'), one('culture')] },
  { id: 'alliance', label: 'Alliance', icon: IconShieldHalf, entries: [one('plans'), one('front'), one('members')] },
  { id: 'world', label: 'World', icon: IconWorld, entries: [{ label: 'Farms', pages: ['farms', 'farmlists'] }, one('oases'), one('neighbours'), one('punish'), one('changes')] },
  { id: 'tools', label: 'Tools', icon: IconCalculator, entries: [one('troops'), one('attacks')] },
  { id: 'settings', label: 'Settings', icon: IconSettings, entries: [one('account'), one('reminders'), one('look'), one('backup')] },
];
export const areaOf = (p: Page) => TREE.find(a => a.page === p || a.entries?.some(e => e.pages.includes(p)))!;
export const entryOf = (p: Page) => areaOf(p).entries?.find(e => e.pages.includes(p));

/** names in links and notifications from before the pages were arranged in a tree */
const OLD: Record<string, Page> = { dashboard: 'home', builder: 'build', recruit: 'troops' };
/** the page a link's #name stands for; what follows a "=" belongs to the page */
export function pageOf(hash: string): Page | null {
  const n = hash.replace(/^#/, '').split('=')[0];
  return Object.hasOwn(PAGES, n) ? n as Page : Object.hasOwn(OLD, n) ? OLD[n] : null;
}

/** pages about the village that is open in the build plans; their address names it, so Back and a reload return to it */
export const ofVillage = (p: Page) => p === 'village' || p === 'build';
export const villageIn = (hash: string) => { const p = pageOf(hash); return p && ofVillage(p) ? hash.split('=')[1] ?? '' : ''; };
