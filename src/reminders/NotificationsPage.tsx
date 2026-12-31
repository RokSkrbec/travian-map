// The notification center: every reminder of the last 30 days, newest first, also the ones that came while TravAtlas was closed.
import { Alert, Badge, Button, Card, Group, SegmentedControl, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { IconBell, IconBuilding, IconConfetti, IconShield, IconSwords } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { PAGES } from '../app/pages';
import { set, setPage } from '../app/store';
import { Page } from '../components/Page';
import { worldLabel } from '../data/world';
import { useWorld } from '../data/worldIndex';
import { askConfirm } from '../lib/confirm';
import type { ItemKind } from './doc';
import { clearAll, markRead, useHistory, type Note } from './history';
import { testHere } from './local';
import { permission } from './push';

const KIND: Record<ItemKind, [label: string, icon: typeof IconBell, color: string]> = {
  atk: ['Attack sends', IconSwords, 'red'], train: ['Troops', IconShield, 'blue'], work: ['Buildings', IconBuilding, 'teal'], fest: ['Celebrations', IconConfetti, 'grape'],
};
const day = (t: number) => new Date(t).toDateString();
const dayName = (t: number) => { const now = Date.now(); return day(t) === day(now) ? 'Today' : day(t) === day(now - 864e5) ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); };

export function NotificationsPage() {
  const w = useWorld(), all = useHistory(), [kind, setKind] = useState<ItemKind | 'all'>('all'), [out, setOut] = useState(''), perm = permission();
  // what is new stays marked while this page is open, and counts as read once it was on the screen
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  useEffect(() => {
    const see = () => {
      if (document.hidden) return; const ids = all.filter(x => !x.read && !x.gone).map(x => x.id); if (!ids.length) return;
      setFresh(f => new Set([...f, ...ids])); markRead(new Set(ids)).catch(() => {});
    };
    see(); document.addEventListener('visibilitychange', see); return () => document.removeEventListener('visibilitychange', see);
  }, [all]);
  const there = all.filter(x => !x.gone), list = there.filter(x => kind === 'all' || x.kind === kind), days = [...new Set(list.map(x => day(x.at)))];
  const world = (x: Note) => (x.world && x.world !== w.info.id ? w.worlds.find(i => i.id === x.world) : undefined);
  const go = (x: Note) => { const o = world(x); if (o) location.href = `${location.pathname}?w=${encodeURIComponent(o.id)}#${x.tab ?? 'home'}`; else if (x.tab) set({ page: x.tab }); };
  const clear = async () => { if (await askConfirm(`Clear all ${there.length} notifications from the history? Your timers and reminders stay.`, { title: 'Clear history', ok: 'Clear' })) await clearAll().catch(() => {}); };
  const test = () => { testHere().then(setOut).catch(() => {}); };
  return (
    <Page title="Notifications" note="the reminders of the last 30 days · kept in this browser only" maw={900} right={<>
      <Button size="xs" variant="default" onClick={() => setPage('reminders')}>Reminder settings</Button>
      <Button size="xs" variant="default" disabled={!there.length} onClick={() => { void clear(); }}>Clear history</Button></>}>
      <Stack gap="md">
        {perm !== 'granted' && <Alert color="orange" title={perm === 'denied' ? 'System notifications are blocked' : perm === 'none' ? 'This browser has no system notifications' : 'System notifications are off'}>
          <Text fz="sm">Until they are on, reminders show as a popup in this page, which you only see while TravAtlas is in front.{perm === 'denied' && ' Allow them for this site with the icon left of the address.'}</Text>
          {perm === 'default' && <Button size="xs" mt="xs" onClick={test}>Turn on notifications</Button>}</Alert>}
        {out && <Text fz="sm">{out}</Text>}
        {there.length > 0 && <SegmentedControl size="xs" style={{ alignSelf: 'flex-start', maxWidth: '100%', overflowX: 'auto' }} value={kind} onChange={v => setKind(v as ItemKind | 'all')} data={[{ value: 'all', label: 'All' }, ...Object.entries(KIND).map(([value, [label]]) => ({ value, label }))]} />}
        {!list.length && <Card withBorder><Stack align="center" gap={6} py="lg"><IconBell size={28} stroke={1.4} /><Text fw={600}>{there.length ? 'None of this kind' : 'Nothing yet'}</Text>
          <Text fz="sm" c="dimmed" ta="center" maw={460}>{there.length ? 'Choose All to see the others.' : 'When a building is done, a troop queue runs empty, a celebration ends or an attack has to be sent, it is listed here.'}</Text></Stack></Card>}
        {days.map(d => { const l = list.filter(x => day(x.at) === d); return (
          <div key={d}><Title order={3} fz="sm" c="dimmed" mb={6}>{dayName(l[0].at)}</Title>
            <Card withBorder p={0}>{l.map(x => {
              const [, Icon, color] = x.kind ? KIND[x.kind] : ['', IconBell, 'gray'], o = world(x), isNew = fresh.has(x.id), to = x.tab && x.id !== 'test' ? PAGES[x.tab] : '';
              return (
                <UnstyledButton key={x.id} className="note" data-new={isNew || undefined} disabled={!to} onClick={() => go(x)} title={to ? `Open ${to}` : undefined}>
                  <ThemeIcon variant="light" color={color} size={32} radius="xl" style={{ flex: 'none' }}><Icon size={17} /></ThemeIcon>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <Group gap={6}><Text fz="sm" fw={600}>{x.title}</Text>{isNew && <Badge size="xs" tt="none">new</Badge>}{o && <Badge size="xs" variant="light" color="gray" tt="none">{worldLabel(o)}</Badge>}</Group>
                    <Text fz="sm" c="dimmed" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{x.body}</Text>
                    {x.late && <Text fz="xs" c="orange">Not announced: TravAtlas was closed</Text>}
                  </div>
                  <Text fz="xs" c="dimmed" style={{ flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</Text>
                </UnstyledButton>); })}</Card></div>); })}
      </Stack>
    </Page>
  );
}
