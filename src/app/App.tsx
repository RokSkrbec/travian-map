// TravAtlas: the shell (header, world picker, tabs, theme, link) around the map and the tools.
import {
  ActionIcon, Alert, AppShell, Box, Button, Center, Group, Image, Loader, MantineProvider, Menu, ScrollArea, Select, Stack, Tabs, Text,
  Tooltip, localStorageColorSchemeManager, useComputedColorScheme, useMantineColorScheme,
} from '@mantine/core';
import { ModalsProvider } from '@mantine/modals';
import { Notifications } from '@mantine/notifications';
import { IconChevronLeft, IconDownload, IconLink, IconMoon, IconSettings, IconSun, IconUpload } from '@tabler/icons-react';
import { notifications } from '@mantine/notifications';
import { lazy, Suspense, use, useEffect, useMemo, useRef, useState } from 'react';
import { loadWorld, loadWorlds, WORLD, WORLD_GROUPS, worldGroup, worldLabel, type WorldInfo } from '../data/world';
import { indexWorld, WorldContext, type WorldIndex } from '../data/worldIndex';
import { ClearReminders } from '../reminders/ClearReminders';
import { useReminders } from '../reminders/local';
import { attackLink } from '../features/attacks/state';
import { farmsUrlParams, useFarmSettings } from '../features/farms/settings';
import { usePlanRenames } from '../features/plans/renames';
import { loadPlan } from '../features/plans/github';
import { copyText } from '../lib/clipboard';
import { usePhone } from '../lib/phone';
import { lastView } from '../map/MapCanvas';
import { MapView } from '../map/MapView';
import { theme } from '../theme';
import { applyBackup, downloadBackup, readBackup } from './backup';
import { askConfirm } from '../lib/confirm';
import { initState, persistState, set, TABS, urlQuery, useApp, type Tab } from './store';

const DashboardTab = lazy(() => import('../features/dashboard/DashboardTab').then(m => ({ default: m.DashboardTab })));
const PlansTab = lazy(() => import('../features/plans/PlansTab').then(m => ({ default: m.PlansTab })));
const FarmsTab = lazy(() => import('../features/farms/FarmsTab').then(m => ({ default: m.FarmsTab })));
const OasesTab = lazy(() => import('../features/oases/OasesTab').then(m => ({ default: m.OasesTab })));
const AttacksTab = lazy(() => import('../features/attacks/AttacksTab').then(m => ({ default: m.AttacksTab })));
const TradeTab = lazy(() => import('../features/trade/TradeTab').then(m => ({ default: m.TradeTab })));
const BuilderTab = lazy(() => import('../features/builder/BuilderTab').then(m => ({ default: m.BuilderTab })));
const RecruitTab = lazy(() => import('../features/recruit/RecruitTab').then(m => ({ default: m.RecruitTab })));

const TAB_LABEL: Record<Tab, string> = {
  map: 'Map', dashboard: 'Dashboard', plans: 'Alliance plans', farms: 'Farms & changes', oases: 'Oasis farm', attacks: 'Attacks', trade: 'Trade routes', builder: 'Village builder', recruit: 'Recruitment',
};
const schemeManager = localStorageColorSchemeManager({ key: 'travian-rog-x2-theme' });

export function App() {
  return (
    <MantineProvider theme={theme} colorSchemeManager={schemeManager} defaultColorScheme="auto">
      <ModalsProvider>
        <Notifications position="top-center" limit={3} />
        <ClearReminders />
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

/** phone: only the Dashboard, with a way back to the timers */
function Shell({ phone }: { phone: boolean }) {
  const w = useWorldStrict(), open = useApp(s => s.tab), tab = phone ? 'dashboard' : open;
  const syncTimer = useRef(0);
  useReminders();   // they run whichever tab is open
  usePlanRenames(w);   // plan alliances that were renamed since the plan was written

  // the address bar follows the view (debounced), so a reload or a copied link keeps it
  const syncUrl = () => {
    const qs = urlQuery(w, lastView.current, farmsUrlParams), hash = tab === 'map' ? '' : '#' + tab;
    const keepHash = tab === 'attacks' && location.hash.startsWith('#attacks=') ? location.hash : hash;
    const url = location.pathname + (qs ? '?' + qs : '') + keepHash;
    if (url !== location.pathname + location.search + location.hash) history.replaceState(null, '', url);
  };
  const syncSoon = () => { clearTimeout(syncTimer.current); syncTimer.current = window.setTimeout(syncUrl, 250); };
  useEffect(() => { const a = useApp.subscribe(syncSoon), b = useFarmSettings.subscribe(syncSoon); return () => { a(); b(); }; });
  useEffect(syncSoon, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const h = () => { const t = location.hash.slice(1).split('=')[0] as Tab; if (TABS.includes(t) && t !== useApp.getState().tab) set({ tab: t }); };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);

  const copyLink = () => {
    if (tab === 'attacks') { const l = attackLink(); if (l) copyText(l, 'Plan link copied'); return; }
    syncUrl(); copyText(location.href, 'Link copied');
  };

  return (
    <AppShell header={{ height: 52 }} padding={0}>
      <AppShell.Header><Header phone={phone} onCopy={copyLink} /></AppShell.Header>
      <AppShell.Main h="100dvh" style={{ display: 'flex', flexDirection: 'column' }}>
        {/* the map stays mounted so it keeps its view; the tools mount while open */}
        {!phone && <Box style={{ flex: 1, minHeight: 0, display: tab === 'map' ? 'block' : 'none' }}><MapView onDrawn={syncSoon} /></Box>}
        {tab !== 'map' && (
          <ScrollArea style={{ flex: 1 }} type="auto">
            <Suspense fallback={<Center p="xl"><Loader /></Center>}>
              {tab === 'dashboard' && <DashboardTab phone={phone} />}
              {tab === 'plans' && <PlansTab />}
              {tab === 'farms' && <FarmsTab />}
              {tab === 'oases' && <OasesTab />}
              {tab === 'attacks' && <AttacksTab />}
              {tab === 'trade' && <TradeTab />}
              {tab === 'builder' && <BuilderTab />}
              {tab === 'recruit' && <RecruitTab />}
            </Suspense>
          </ScrollArea>
        )}
      </AppShell.Main>
    </AppShell>
  );
}
const useWorldOrNull = () => use(WorldContext);
function useWorldStrict() {
  const w = useWorldOrNull();
  if (!w) throw new Error('no world');
  return w;
}

function Header({ worlds, onCopy, phone }: { worlds?: WorldInfo[]; onCopy?: () => void; phone: boolean }) {
  const w = useWorldOrNull(), tab = useApp(s => s.tab);
  const list = w?.worlds ?? worlds ?? [];
  const data = useMemo(() => WORLD_GROUPS.map(g => ({ group: g, items: list.filter(x => worldGroup(x) === g).map(x => ({ value: x.id, label: worldLabel(x) })) }))
    .filter(g => g.items.length), [list]);
  const pick = (id: string | null) => {
    if (!id || id === WORLD) return;
    try { localStorage.setItem('travatlas-world', id); } catch { /* private mode */ }
    location.href = location.pathname + '?w=' + encodeURIComponent(id);
  };
  const go = (t: string | null) => {
    if (!t) return;
    set({ tab: t as Tab });
    history.replaceState(null, '', location.pathname + location.search + (t === 'map' ? '' : '#' + t));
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
      <Group gap={8} wrap="nowrap" renderRoot={p => <a href="./" {...p} />} style={{ textDecoration: 'none', color: 'inherit' }}>
        <Image src="logo.svg" w={26} h={26} alt="" />
        <Text fw={700} fz="lg">TravAtlas</Text>
      </Group>
      {worldPick}
      {w && (
        <Tabs value={tab} onChange={go} variant="pills" radius="sm" style={{ flex: 1, minWidth: 0 }}>
          <Tabs.List style={{ flexWrap: 'nowrap', overflowX: 'auto' }}>
            {TABS.filter(t => t !== 'plans' || w.plans).map(t => <Tabs.Tab key={t} value={t} fz="sm" py={6} px={10}>{TAB_LABEL[t]}</Tabs.Tab>)}
          </Tabs.List>
        </Tabs>
      )}
      <Group gap={6} ml="auto" wrap="nowrap">
        <BackupMenu />
        <ThemeToggle />
        {onCopy && (
          <Tooltip label={tab === 'attacks' ? 'Copy a link to this attack plan' : 'Copy a link to exactly this view: position, zoom, filters, highlighted regions, overlay and open panel'} multiline maw={300}>
            <Button size="xs" variant="default" leftSection={<IconLink size={14} />} onClick={onCopy}>Copy link</Button>
          </Tooltip>
        )}
      </Group>
    </Group>
  );
}

/** export / import of everything kept in this browser, as a JSON file */
function BackupMenu() {
  const file = useRef<HTMLInputElement>(null);
  const exp = () => { const n = downloadBackup(); notifications.show({ message: `Exported ${n} items`, color: 'green', autoClose: 2500 }); };
  const imp = async (f: File | undefined) => {
    if (!f) return;
    const r = readBackup(await f.text());
    if ('error' in r) { notifications.show({ title: 'Import failed', message: r.error, color: 'red' }); return; }
    const when = new Date(r.b.exported).toLocaleString();
    const ok = await askConfirm(`Import ${r.n} items exported on ${when} (worlds: ${r.worlds.join(', ') || 'none'})? Settings in the file replace the ones in this browser; anything not in the file stays. The page reloads afterwards.`,
      { title: 'Import settings', ok: 'Import', danger: false });
    if (!ok) return;
    if (!applyBackup(r.b)) { notifications.show({ title: 'Import failed', message: 'The browser refused to store the settings (storage full or blocked).', color: 'red' }); return; }
    location.reload();
  };
  return (
    <>
      <Menu position="bottom-end" withinPortal>
        <Menu.Target>
          <Tooltip label="Back up or restore your settings"><ActionIcon variant="default" size="md" aria-label="Settings backup"><IconSettings size={16} /></ActionIcon></Tooltip>
        </Menu.Target>
        <Menu.Dropdown>
          <Menu.Label>Settings kept in this browser</Menu.Label>
          <Menu.Item leftSection={<IconDownload size={14} />} onClick={exp}>Export to a file</Menu.Item>
          <Menu.Item leftSection={<IconUpload size={14} />} onClick={() => file.current?.click()}>Import from a file…</Menu.Item>
          <Menu.Divider />
          <Text fz="xs" c="dimmed" px="sm" pb={6} maw={260}>All worlds: filters, farm lists, oasis data, attack plans, recruitment and more. The Alliance plans GitHub token is left out.</Text>
        </Menu.Dropdown>
      </Menu>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={e => { void imp(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />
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
