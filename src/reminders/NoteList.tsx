// The history of reminders as a list, newest first, by day: for the Notifications page and the phone app.
import { Badge, Card, Group, SegmentedControl, Stack, Text, ThemeIcon, Title, UnstyledButton } from '@mantine/core';
import { IconBell, IconBuilding, IconConfetti, IconShield, IconSwords } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import type { ItemKind } from './doc';
import { markRead, type Note } from './history';

const KIND: Record<ItemKind, [label: string, icon: typeof IconBell, color: string]> = {
  atk: ['Attack sends', IconSwords, 'red'], train: ['Troops', IconShield, 'blue'], work: ['Buildings', IconBuilding, 'teal'], fest: ['Celebrations', IconConfetti, 'grape'],
};
const day = (t: number) => new Date(t).toDateString();
const dayName = (t: number) => { const now = Date.now(); return day(t) === day(now) ? 'Today' : day(t) === day(now - 864e5) ? 'Yesterday' : new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }); };

interface Props {
  all: Note[];
  /** the name of the game world, where it has to be said */
  worldOf: (x: Note) => string | undefined;
  /** what a click opens */
  goesTo?: (x: Note) => { name: string; go: () => void } | undefined;
  /** the remark at entries that were never announced */
  late: string;
}
export function NoteList({ all, worldOf, goesTo, late }: Props) {
  const [kind, setKind] = useState<ItemKind | 'all'>('all');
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
  return (
    <Stack gap="md">
      {there.length > 0 && <SegmentedControl size="xs" style={{ alignSelf: 'flex-start', maxWidth: '100%', overflowX: 'auto' }} value={kind} onChange={v => setKind(v as ItemKind | 'all')} data={[{ value: 'all', label: 'All' }, ...Object.entries(KIND).map(([value, [label]]) => ({ value, label }))]} />}
      {!list.length && <Card withBorder><Stack align="center" gap={6} py="lg"><IconBell size={28} stroke={1.4} /><Text fw={600}>{there.length ? 'None of this kind' : 'Nothing yet'}</Text>
        <Text fz="sm" c="dimmed" ta="center" maw={460}>{there.length ? 'Choose All to see the others.' : 'When a building is done, a troop queue runs empty, a celebration ends or an attack has to be sent, it is listed here.'}</Text></Stack></Card>}
      {days.map(d => { const l = list.filter(x => day(x.at) === d); return (
        <div key={d}><Title order={3} fz="sm" c="dimmed" mb={6}>{dayName(l[0].at)}</Title>
          <Card withBorder p={0}>{l.map(x => {
            const [, Icon, color] = x.kind ? KIND[x.kind] : ['', IconBell, 'gray'], from = worldOf(x), isNew = fresh.has(x.id), to = goesTo?.(x);
            return (
              <UnstyledButton key={x.id} className="note" data-new={isNew || undefined} disabled={!to} onClick={to?.go} title={to && `Open ${to.name}`}>
                <ThemeIcon variant="light" color={color} size={32} radius="xl" style={{ flex: 'none' }}><Icon size={17} /></ThemeIcon>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Group gap={6}><Text fz="sm" fw={600}>{x.title}</Text>{isNew && <Badge size="xs" tt="none">new</Badge>}{from && <Badge size="xs" variant="light" color="gray" tt="none">{from}</Badge>}</Group>
                  <Text fz="sm" c="dimmed" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{x.body}</Text>
                  {x.late && <Text fz="xs" c="orange">{late}</Text>}
                </div>
                <Text fz="xs" c="dimmed" style={{ flex: 'none', fontVariantNumeric: 'tabular-nums' }}>{new Date(x.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</Text>
              </UnstyledButton>); })}</Card></div>); })}
    </Stack>
  );
}
