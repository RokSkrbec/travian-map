// The menu: a tree of areas and their pages. Folded to icons, an area with pages opens them in a small menu.
import { Menu, NavLink, ScrollArea, Stack, Tooltip, UnstyledButton } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useWorld } from '../data/worldIndex';
import { areaOf, TREE, type Area, type Entry, type Page } from './pages';
import { set, useApp } from './store';

const KEY = 'travatlas-menu';
interface MenuState { wide: boolean; open: string[] }
export function useMenu() {
  const [m, setM] = useState<MenuState>(() => {
    const d = { wide: innerWidth >= 1000, open: ['villages'] };
    try { return { ...d, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<MenuState>) }; } catch { return d; }
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* private mode */ } }, [m]);
  return [m, setM] as const;
}

export function NavTree({ menu, setMenu }: { menu: MenuState; setMenu: (f: (m: MenuState) => MenuState) => void }) {
  const w = useWorld(), page = useApp(s => s.page), here = areaOf(page).id;
  // coming to a page from elsewhere (a link, the Back button) unfolds its area
  useEffect(() => { setMenu(m => (m.open.includes(here) ? m : { ...m, open: [...m.open, here] })); }, [here, setMenu]);
  const go = (p: Page) => set({ page: p });
  const entries = (a: Area): Entry[] => (a.entries ?? []).filter(e => w.plans || !e.pages.some(p => p === 'plans' || p === 'front'));

  return (
    <ScrollArea h="100%" type="auto">
      <Stack gap={2} p={8}>
        {TREE.map(a => {
          const active = a.id === here, mt = a.id === 'settings' ? 'md' : 0, icon = <a.icon size={20} stroke={1.7} />;
          if (!menu.wide) {
            const btn = <UnstyledButton key={a.id} mt={mt} className="nav-icon" data-active={active || undefined} aria-label={a.label} aria-current={active && a.page ? 'page' : undefined} onClick={a.page ? () => go(a.page!) : undefined}>{icon}</UnstyledButton>;
            return a.page ? <Tooltip key={a.id} label={a.label} position="right">{btn}</Tooltip> : (
              <Menu key={a.id} trigger="click-hover" position="right-start" withArrow openDelay={80} closeDelay={150}>
                <Menu.Target>{btn}</Menu.Target>
                <Menu.Dropdown><Menu.Label>{a.label}</Menu.Label>
                  {entries(a).map(e => <Menu.Item key={e.label} color={e.pages.includes(page) ? 'brand' : undefined} aria-current={e.pages.includes(page) ? 'page' : undefined} onClick={() => go(e.pages[0])}>{e.label}</Menu.Item>)}
                </Menu.Dropdown>
              </Menu>);
          }
          const link = { component: 'button' as const, label: a.label, leftSection: icon, mt, className: 'nav-link', fw: 600 };
          if (a.page) return <NavLink key={a.id} {...link} active={active} aria-current={active ? 'page' : undefined} onClick={() => go(a.page!)} />;
          const open = menu.open.includes(a.id);
          return (
            <NavLink key={a.id} {...link} active={active && !open} opened={open} childrenOffset={28} aria-expanded={open}
              onChange={o => setMenu(m => ({ ...m, open: o ? [...m.open, a.id] : m.open.filter(x => x !== a.id) }))}>
              {entries(a).map(e => { const on = e.pages.includes(page); return (
                <NavLink key={e.label} component="button" className="nav-link" py={6} label={e.label} active={on} aria-current={on ? 'page' : undefined} onClick={() => { if (!on) go(e.pages[0]); }} />); })}
            </NavLink>);
        })}
      </Stack>
    </ScrollArea>
  );
}
