// TravAtlas: the shell (header, world picker, menu, theme, link) around the map and the tools.
import {
  ActionIcon, Alert, AppShell, Box, Burger, Button, Center, Group, Image, Loader, MantineProvider, Menu, ScrollArea, Select, Stack, Tabs, Text,
  Tooltip, localStorageColorSchemeManager, useComputedColorScheme, useMantineColorScheme,
} from '@mantine/core';
import { useViewportSize } from '@mantine/hooks';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { IconChevronLeft, IconDownload, IconLink, IconMoon, IconSettings, IconSun, IconUpload } from '@tabler/icons-react';
import { lazy, Suspense, use, useEffect, useMemo, useRef, useState, type ComponentType, type LazyExoticComponent } from 'react';
import { loadWorld, loadWorlds, WORLD, WORLD_GROUPS, worldGroup, worldLabel, type WorldInfo } from '../data/world';
import { indexWorld, WorldContext, type WorldIndex } from '../data/worldIndex';
import { BellButton } from '../reminders/BellButton';
import { useReminders } from '../reminders/local';
import { attackLink } from '../features/attacks/state';
import { farmsUrlParams, useFarmSettings } from '../features/farms/settings';
import { PANEL_W, PlayerPanel } from '../features/player/PlayerPanel';
import { Search, SearchButton } from '../features/search/Search';
import { usePlanRenames } from '../features/plans/renames';
import { loadPlan } from '../features/plans/github';
import { currentVillage, pickVillage } from '../features/village/open';
import { useStored } from '../data/storage';
import { copyText } from '../lib/clipboard';
import { usePhone } from '../lib/phone';
import { lastView } from '../map/MapCanvas';
import { MapView } from '../map/MapView';
import { useBrandTheme } from './brand';
import { NavTree, useMenu } from './NavTree';
import { entryOf, ofVillage, pageOf, PAGES, villageIn, type Page } from './pages';
import { initState, persistState, set, urlQuery, useApp } from './store';
import { useBackup } from './useBackup';

const farmPages = () => import('../features/farms/FarmPages');
const settings = () => import('./SettingsPages');
const own = () => import('../features/dashboard/OwnPages');
/** every page but the map, which stays mounted, and Home */
const VIEW: Record<Exclude<Page, 'map' | 'home'>, LazyExoticComponent<ComponentType>> = {
  villages: lazy(() => import('../features/village/VillagesPage').then(m => ({ default: m.VillagesPage }))),
  village: lazy(() => import('../features/village/VillagePage').then(m => ({ default: m.VillagePage }))),
  build: lazy(() => import('../features/builder/BuilderTab').then(m => ({ default: m.BuilderTab }))),
  troops: lazy(() => import('../features/recruit/RecruitTab').then(m => ({ default: m.TroopsPage }))),
  supply: lazy(() => import('../features/recruit/SupplyPlanner').then(m => ({ default: m.SupplyPage }))),
  crop: lazy(() => import('../features/recruit/CropPage').then(m => ({ default: m.CropPage }))),
  trade: lazy(() => import('../features/trade/TradeTab').then(m => ({ default: m.TradeTab }))),
  away: lazy(() => own().then(m => ({ default: m.AwayPage }))),
  culture: lazy(() => own().then(m => ({ default: m.CulturePage }))),
  plans: lazy(() => import('../features/plans/PlansTab').then(m => ({ default: m.PlansTab }))),
  front: lazy(() => import('../features/plans/FrontLine').then(m => ({ default: m.FrontLine }))),
  members: lazy(() => import('../features/farms/AllianceHealth').then(m => ({ default: m.AllianceHealth }))),
  attacks: lazy(() => import('../features/attacks/AttacksTab').then(m => ({ default: m.AttacksTab }))),
  farms: lazy(() => farmPages().then(m => ({ default: m.FarmFinder }))),
  farmlists: lazy(() => farmPages().then(m => ({ default: m.MyFarmLists }))),
  oases: lazy(() => import('../features/oases/OasesTab').then(m => ({ default: m.OasesTab }))),
  neighbours: lazy(() => import('../features/farms/NeighbourWatch').then(m => ({ default: m.NeighbourWatch }))),
  punish: lazy(() => import('../features/farms/Punishments').then(m => ({ default: m.Punishments }))),
  changes: lazy(() => farmPages().then(m => ({ default: m.AllChanges }))),
  account: lazy(() => import('../features/account/AccountPage').then(m => ({ default: m.AccountPage }))),
  notifications: lazy(() => import('../reminders/NotificationsPage').then(m => ({ default: m.NotificationsPage }))),
  reminders: lazy(() => settings().then(m => ({ default: m.RemindersPage }))),
  look: lazy(() => settings().then(m => ({ default: m.LookPage }))),
  backup: lazy(() => settings().then(m => ({ default: m.BackupPage }))),
};
const Home = lazy(() => import('../features/dashboard/DashboardTab').then(m => ({ default: m.DashboardTab })));

const schemeManager = localStorageColorSchemeManager({ key: 'travian-rog-x2-theme' });

export function App() {
  return (
    <MantineProvider theme={useBrandTheme()} colorSchemeManager={schemeManager} defaultColorScheme="auto">
      <ModalsProvider>
        <Notifications position="top-center" limit={3} />
        <Root />
      </ModalsProvider>
    </MantineProvider>
  );
}

function Root() {
  const [world, setWorld] = useState<WorldIndex | null>(null);
  const [error, setError] = useState<{ text: string; worlds?: WorldInfo[] } | null>(null);

  useEffect(() => {
    let live = true;
    loadWorld(WORLD)
      .then(w => {
        if (!live) return;
        const wi = indexWorld(w);
        initState(wi);
        pickVillage(villageIn(location.hash));
        document.title = `${w.info.name} – TravAtlas`;
        setWorld(wi);
        if (wi.plans) loadPlan();
      })
      .catch(async (e: Error & { worlds?: WorldInfo[] }) => {
        console.error(e);
        const worlds = e.worlds ?? await loadWorlds().catch(() => undefined);
        if (live) setError({ text: e.worlds ? e.message : 'Could not load the map data: ' + e.message, worlds });
      });
    return () => { live = false; };
  }, []);
  useEffect(() => (world ? persistState(world) : undefined), [world]);

  const phone = usePhone();
  if (!world) return (
    <Box h="100%">
      <Header phone={phone} worlds={error?.worlds} />
      <Center h="calc(100% - 52px)">
        {error ? <Alert color="red" maw={520} title="No map">{error.text}</Alert>
          : <Stack align="center" gap="xs"><Loader /><Text c="dimmed" fz="sm">Loading {WORLD} …</Text></Stack>}
      </Center>
    </Box>
  );
  return <WorldContext value={world}><Shell phone={phone} /></WorldContext>;
}

/** phone: only Home, with a way back to the timers */
function Shell({ phone }: { phone: boolean }) {
  const w = useWorldStrict(), open = useApp(s => s.page), page = phone ? 'home' : open;
  // another village on the same page is a step of its own too
  const [cur] = useStored('builder', currentVillage), vil = ofVillage(page) ? cur : '';
  const [menu, setMenu] = useMenu(), syncTimer = useRef(0), first = useRef(true);
  useReminders();   // they run whichever page is open
  usePlanRenames(w);   // plan alliances that were renamed since the plan was written

  // the address bar follows the view (debounced), so a reload or a copied link keeps it
  const address = () => {
    const qs = urlQuery(w, lastView.current, farmsUrlParams), page = phone ? 'home' : useApp.getState().page;   // as it is now: this also runs from a timer
    return location.pathname + (qs ? '?' + qs : '') + (page === 'attacks' && location.hash.startsWith('#attacks=') ? location.hash : '#' + page + (ofVillage(page) && currentVillage() ? '=' + currentVillage() : ''));
  };
  const syncUrl = () => { const url = address(); if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url); };
  const syncSoon = () => { clearTimeout(syncTimer.current); syncTimer.current = window.setTimeout(syncUrl, 250); };
  useEffect(() => { const a = useApp.subscribe(syncSoon), b = useFarmSettings.subscribe(syncSoon); return () => { a(); b(); }; });
  // another page is a step for the browser's Back button, unless the address says it already
  useEffect(() => {
    if (first.current || (pageOf(location.hash) === page && villageIn(location.hash) === vil)) { first.current = false; syncSoon(); return; }
    history.pushState(null, '', address());
  }, [page, vil]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = () => { const p = pageOf(location.hash); pickVillage(villageIn(location.hash)); if (p && p !== useApp.getState().page) set({ page: p }); };
    window.addEventListener('popstate', h); window.addEventListener('hashchange', h);
    return () => { window.removeEventListener('popstate', h); window.removeEventListener('hashchange', h); };
  }, []);

  const copyLink = () => {
    if (page === 'attacks') { const l = attackLink(); if (l) copyText(l, 'Plan link copied'); return; }
    syncUrl(); copyText(location.href, 'Link copied');
  };
  // the page makes room for the player panel when enough stays free beside it; otherwise the panel covers part of it
  const { width } = useViewportSize(), player = useApp(s => s.player), side = useApp(s => s.panel);
  const free = width - (menu.wide ? 232 : 57) - PANEL_W, room = !phone && player != null && free >= (page === 'map' ? 570 + (side === 'res' ? 520 : side ? 360 : 0) : 560);
  const View = page === 'map' || page === 'home' ? null : VIEW[page], tabs = entryOf(page)?.pages ?? [];

  return (
    <AppShell header={{ height: 52 }} navbar={phone ? undefined : { width: menu.wide ? 232 : 57, breakpoint: 0 }} padding={0} transitionDuration={0}>
      <AppShell.Header><Header phone={phone} onCopy={copyLink} menu={{ wide: menu.wide, toggle: () => setMenu(m => ({ ...m, wide: !m.wide })) }} /></AppShell.Header>
      {!phone && <AppShell.Navbar aria-label="Main menu"><NavTree menu={menu} setMenu={setMenu} /></AppShell.Navbar>}
      <AppShell.Main h="100dvh" style={{ display: 'flex', flexDirection: 'column', ...(room ? { paddingInlineEnd: PANEL_W } : {}) }}>
        {/* the map stays mounted so it keeps its view; the tools mount while open */}
        {!phone && <Box style={{ flex: 1, minHeight: 0, display: page === 'map' ? 'block' : 'none' }}><MapView onDrawn={syncSoon} /></Box>}
        {page !== 'map' && (
          <ScrollArea key={page} style={{ flex: 1 }} type="auto">
            {tabs.length > 1 && (
              <Tabs value={page} onChange={p => p && set({ page: p as Page })} px="md" pt={4}>
                <Tabs.List>{tabs.map(p => <Tabs.Tab key={p} value={p}>{PAGES[p]}</Tabs.Tab>)}</Tabs.List>
              </Tabs>)}
            <Suspense fallback={<Center p="xl"><Loader /></Center>}>{View ? <View /> : <Home phone={phone} />}</Suspense>
          </ScrollArea>
        )}
      </AppShell.Main>
      {!phone && <><Search /><PlayerPanel /></>}
    </AppShell>
  );
}
const useWorldOrNull = () => use(WorldContext);
function useWorldStrict() {
  const w = useWorldOrNull();
  if (!w) throw new Error('no world');
  return w;
}

function Header({ worlds, onCopy, phone, menu }: { worlds?: WorldInfo[]; onCopy?: () => void; phone: boolean; menu?: { wide: boolean; toggle: () => void } }) {
  const w = useWorldOrNull(), page = useApp(s => s.page);
  const list = w?.worlds ?? worlds ?? [];
  const data = useMemo(() => WORLD_GROUPS.map(g => ({ group: g, items: list.filter(x => worldGroup(x) === g).map(x => ({ value: x.id, label: worldLabel(x) })) }))
    .filter(g => g.items.length), [list]);
  const pick = (id: string | null) => {
    if (!id || id === WORLD) return;
    try { localStorage.setItem('travatlas-world', id); } catch { /* private mode */ }
    location.href = location.pathname + '?w=' + encodeURIComponent(id) + (w && !phone ? '#' + page : '');
  };
  const worldPick = <Select size="xs" w={phone ? undefined : 230} style={phone ? { flex: 1, minWidth: 0 } : undefined} placeholder="Game world" aria-label="Game world" searchable={!phone} data={data} value={list.some(x => x.id === WORLD) ? WORLD : null}
    onChange={pick} allowDeselect={false} comboboxProps={{ withinPortal: true }} maxDropdownHeight={420} />;
  if (phone) return (
    <Group h={52} px="sm" gap={8} wrap="nowrap">
      <Button component="a" href="./app.html" size="sm" px="sm" leftSection={<IconChevronLeft size={16} />} style={{ flexShrink: 0 }}>Timers</Button>
      {worldPick}<BackupMenu /><ThemeToggle />
    </Group>
  );
  return (
    <Group h={52} px="md" gap="md" wrap="nowrap">
      {menu && <Burger size="sm" ml={-6} aria-label={menu.wide ? 'Fold the menu to icons' : 'Unfold the menu'} aria-expanded={menu.wide} onClick={menu.toggle} />}
      <Group gap={8} wrap="nowrap" renderRoot={p => <a href="./" {...p} />} style={{ textDecoration: 'none', color: 'inherit' }}>
        <Image src="logo.svg" w={26} h={26} alt="" />
        <Text fw={700} fz="lg">TravAtlas</Text>
      </Group>
      {worldPick}
      <Group gap={6} ml="auto" wrap="nowrap">
        {onCopy && <SearchButton />}
        {onCopy && <BellButton />}
        <ThemeToggle />
        {onCopy && (
          <Tooltip label={page === 'attacks' ? 'Copy a link to this attack plan' : 'Copy a link to exactly this view: position, zoom, filters, highlighted regions, overlay, open panel and page'} multiline maw={300}>
            <Button size="xs" variant="default" leftSection={<IconLink size={14} />} onClick={onCopy}>Copy link</Button>
          </Tooltip>
        )}
      </Group>
    </Group>
  );
}

/** export and import on a phone; the computer has a page for it */
function BackupMenu() {
  const { exp, choose, input } = useBackup();
  return (
    <>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target><ActionIcon variant="default" size="md" aria-label="Settings backup"><IconSettings size={16} /></ActionIcon></Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Settings kept in this browser</Menu.Label>
          <Menu.Item leftSection={<IconDownload size={14} />} onClick={exp}>Export to a file</Menu.Item>
          <Menu.Item leftSection={<IconUpload size={14} />} onClick={choose}>Import from a file…</Menu.Item>
        </Menu.Dropdown>
      </Menu>
      {input}
    </>
  );
}
function ThemeToggle() {
  const { setColorScheme } = useMantineColorScheme(), cs = useComputedColorScheme('dark');
  return (
    <Tooltip label="Switch between light and dark">
      <ActionIcon variant="default" size="md" aria-label="Switch between light and dark" onClick={() => setColorScheme(cs === 'dark' ? 'light' : 'dark')}>
        {cs === 'dark' ? <IconSun size={16} /> : <IconMoon size={16} />}
      </ActionIcon>
    </Tooltip>
  );
}
