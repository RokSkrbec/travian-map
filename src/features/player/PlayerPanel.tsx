// The panel about one player, on the right of whatever page is open: their villages, population over the saved days and what happened.
import { Anchor, Badge, Button, Drawer, Group, Loader, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { IconCopy, IconMap2 } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { gotoXY, openAlliance, openPlayer, set, useApp } from '../../app/store';
import { useWorld } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { dayOf } from '../../lib/days';
import { dist, fmt, plural, xyKey } from '../../lib/format';
import { tribeName } from '../../map/colors';
import { useAccount } from '../account/account';
import { playerIdle } from '../farms/model';
import { HAPPENED, loadPast, playersOf, type PlayerPast } from './data';

const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))}`;
const tone = (n: number) => (n > 0 ? 'green' : n < 0 ? 'red' : 'dimmed');

export const PANEL_W = 460;
export function PlayerPanel() {
  const pid = useApp(s => s.player);
  return (
    <Drawer opened={pid != null} onClose={() => openPlayer(null)} position="right" size={PANEL_W} withOverlay={false} lockScroll={false} trapFocus={false} closeOnClickOutside={false} shadow="xl"
      title={<Text fw={600}>Player</Text>} closeButtonProps={{ 'aria-label': 'Close the player panel' }} aria-label="Player" transitionProps={{ duration: 120 }}
      styles={{ inner: { top: 52 }, content: { height: 'calc(100dvh - 52px)', borderLeft: '1px solid var(--mantine-color-default-border)' } }}>
      {pid != null && <Player key={pid} pid={pid} />}
    </Drawer>
  );
}

function Player({ pid }: { pid: number }) {
  const w = useWorld(), me = useAccount(), H = w.h, HL = H.dates.length - 1, P = playersOf(w), p = P.by.get(pid);
  const [all, setAll] = useState(false), [past, setPast] = useState<PlayerPast | null>(null), [busy, setBusy] = useState(true), [more, setMore] = useState(false);
  useEffect(() => { let live = true; setBusy(true); loadPast(w, pid, all).then(r => { if (live) { setPast(r); setBusy(false); } }); return () => { live = false; }; }, [w, pid, all]);
  const vs = useMemo(() => w.villages.filter(v => v.pid === pid).sort((a, b) => b.pop - a.pop), [w, pid]), idle = useMemo(() => playerIdle(H, vs).idle.get(pid), [H, vs, pid]);
  if (!p) return <Text fz="sm" c="dimmed">This player is not on the map.</Text>;
  const own = pid === me.pid, near = own || !me.villages.length ? null : (v: { x: number; y: number }) => Math.min(...me.villages.map(m => dist(m, v)));
  const known = past?.days.filter(d => d.pop != null) ?? [], change = known.length > 1 && vs.length ? known[known.length - 1].pop! - known[0].pop! : null;
  const older = w.days.indexOf(H.dates[0]) > 0, events = past?.events ?? [], shown = more ? events : events.slice(0, 8);
  const stat = (label: string, value: React.ReactNode, note?: React.ReactNode) => <div><Text fz="xs" c="dimmed">{label}</Text><Text fw={600}>{value}</Text>{note && <Text fz="xs" c="dimmed">{note}</Text>}</div>;
  return (
    <Stack gap="md">
      <div>
        <Group gap={8}><Title order={3} style={{ overflowWrap: 'anywhere' }}>{p.name}</Title>
          {own && <Badge variant="light" tt="none">you</Badge>}{!vs.length && <Badge color="red" variant="light" tt="none">gone from the map</Badge>}
          {vs.length > 0 && idle && HL > 0 && <Badge variant="light" tt="none" color={idle.days >= 2 ? 'orange' : 'green'} title="No village grew for this long; often a sign of an inactive player">{idle.days >= 2 ? `not growing for ${idle.atLeast ? 'at least ' : ''}${idle.days} days` : 'growing'}</Badge>}</Group>
        <Text fz="sm" c="dimmed">{p.ally ? <Anchor component="button" fz="sm" onClick={() => openAlliance(p.ally)} title="Show this alliance's members">{p.ally}</Anchor> : 'no alliance'}{vs.length > 0 && ` · ${[...new Set(vs.map(v => tribeName(v.tribe)))].join(', ')}`}</Text>
      </div>
      {vs.length > 0 && <>
        <SimpleGrid cols={near ? 4 : 3} spacing="xs">
          {stat('Population', fmt(p.pop), change != null ? <Text span inherit c={tone(change)}>{signed(change)} in {plural(known.length - 1, 'day')}</Text> : undefined)}
          {stat('Rank', fmt(p.rank), `of ${fmt(P.list.filter(x => x.n).length)}`)}{stat('Villages', fmt(vs.length), p.vp ? `${fmt(p.vp)} VP` : undefined)}
          {near && stat('Nearest to you', Math.min(...vs.map(near)).toFixed(1), 'fields')}
        </SimpleGrid>
        <Group gap="xs">
          <Button size="xs" variant="light" leftSection={<IconMap2 size={14} />} onClick={() => set({ page: 'map', focus: vs, viewReq: { kind: 'fit', keys: vs.map(v => xyKey(v.x, v.y)) } })}>Show on the map</Button>
          <Button size="xs" variant="default" leftSection={<IconCopy size={14} />} onClick={() => copyText(vs.map(v => `${v.name}\t${v.x}|${v.y}\t${v.pop}`).join('\n'), `Copied ${plural(vs.length, 'village')}`)}>Copy villages</Button>
        </Group>
      </>}

      <div>
        <Group justify="space-between" mb={4}><Title order={4} fz="md">Population</Title>
          <Group gap={6}>{busy && <Loader size="xs" />}{older && <Button size="compact-xs" variant="subtle" onClick={() => setAll(x => !x)}>{all ? `Last ${H.dates.length} days` : `All ${w.days.length} saved days`}</Button>}</Group></Group>
        {past && (known.length > 1 ? <PopChart days={past.days} /> : <Text fz="sm" c="dimmed">Appears once there are two saved days.</Text>)}
        {!!past?.missing && <Text fz="xs" c="orange">{plural(past.missing, 'day')} could not be loaded.</Text>}
      </div>

      <div>
        <Title order={4} fz="md" mb={4}>What happened</Title>
        {!past ? null : !events.length ? <Text fz="sm" c="dimmed">Nothing special in these days.</Text> : <Stack gap={5}>{shown.map((e, i) => (
          <Group key={i} gap={8} wrap="nowrap" align="flex-start"><Text fz="xs" c="dimmed" w={46} pt={2} style={{ flex: 'none' }}>{dayOf(e.day)}</Text>
            <Badge size="sm" variant="light" color={HAPPENED[e.kind][1]} tt="none" miw="max-content">{HAPPENED[e.kind][0]}</Badge>
            <Text fz="sm" style={{ overflowWrap: 'anywhere' }}>{e.text}{e.x != null && <> <Anchor component="button" fz="xs" onClick={() => gotoXY(w, e.x!, e.y!)} title="Show on the map">{e.x}|{e.y}</Anchor></>}</Text></Group>))}
          {events.length > 8 && <Button size="compact-xs" variant="subtle" style={{ alignSelf: 'flex-start' }} onClick={() => setMore(x => !x)}>{more ? 'Show fewer' : `Show all ${events.length}`}</Button>}</Stack>}
        {events.some(e => e.kind === 'punish') && <Text fz="xs" c="dimmed" mt={4}>The game doesn't publish punishments; this is an estimate.</Text>}
      </div>

      {vs.length > 0 && <div>
        <Title order={4} fz="md" mb={4}>Villages</Title>
        <Table fz="xs" tabularNums verticalSpacing={4} horizontalSpacing={6} striped>
          <Table.Thead><Table.Tr><Table.Th>Village</Table.Th><Table.Th>x|y</Table.Th><Table.Th ta="right">Pop</Table.Th><Table.Th ta="right" title={`Since the end of ${dayOf(H.dates[0])}`}>{HL} days</Table.Th>{near && <Table.Th ta="right" title="Fields from your nearest village">Dist.</Table.Th>}</Table.Tr></Table.Thead>
          <Table.Tbody>{vs.map(v => { const s = H.vp[v.idx], c = s && s[0] >= 0 ? v.pop - s[0] : null; return (
            <Table.Tr key={v.id}>
              <Table.Td style={{ overflowWrap: 'anywhere' }}>{v.name}{(v.flags & 1) > 0 && <Badge size="xs" variant="outline" color="gray" ml={4} tt="none">capital</Badge>}{v.r >= 0 && <Text fz="xs" c="dimmed">{w.names[v.r]}</Text>}</Table.Td>
              <Table.Td><Anchor component="button" fz="xs" onClick={() => gotoXY(w, v.x, v.y)} title="Show on the map" style={{ whiteSpace: 'nowrap' }}>{v.x}|{v.y}</Anchor></Table.Td>
              <Table.Td ta="right">{fmt(v.pop)}</Table.Td><Table.Td ta="right"><Text span fz="xs" c={c == null ? 'blue' : tone(c)}>{c == null ? 'new' : c ? signed(c) : '0'}</Text></Table.Td>
              {near && <Table.Td ta="right">{near(v).toFixed(1)}</Table.Td>}
            </Table.Tr>); })}</Table.Tbody>
        </Table>
      </div>}
    </Stack>
  );
}

const W = 420, HT = 110, L = 4, R = 4, T = 8, B = 8;
/** one line over the saved days; pointing at a day shows its number above */
function PopChart({ days }: { days: PlayerPast['days'] }) {
  const [at, setAt] = useState<number | null>(null), nums = days.flatMap(d => (d.pop == null ? [] : [d.pop])), lo = Math.min(...nums), hi = Math.max(...nums), span = hi - lo || 1;
  const x = (i: number) => L + (i * (W - L - R)) / Math.max(1, days.length - 1), y = (n: number) => T + (1 - (n - lo) / span) * (HT - T - B);
  let path = '', pen = false; days.forEach((d, i) => { if (d.pop == null) { pen = false; return; } path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.pop).toFixed(1)}`; pen = true; });
  const last = days.findLastIndex(d => d.pop != null), i = at ?? last, d = days[i], before = days.slice(0, i).findLast(q => q.pop != null);
  return (
    <div>
      <Text fz="xs" mb={2}><b>{dayOf(d.day)}</b>: {d.pop == null ? 'not on the map or not saved' : <>{fmt(d.pop)}{before && <Text span inherit c={tone(d.pop - before.pop!)}> {signed(d.pop - before.pop!) || '±0'}</Text>}</>}</Text>
      <svg viewBox={`0 0 ${W} ${HT}`} width="100%" role="img" aria-label={`Population from ${fmt(nums[0])} on ${dayOf(days[0].day)} to ${fmt(nums[nums.length - 1])} on ${dayOf(days[last].day)}, lowest ${fmt(lo)}, highest ${fmt(hi)}`} style={{ display: 'block', touchAction: 'none' }}
        onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(days.length - 1, Math.round((((e.clientX - r.left) / r.width) * W - L) / ((W - L - R) / Math.max(1, days.length - 1)))))); }} onPointerLeave={() => setAt(null)}>
        {[T, HT - B].map(q => <line key={q} x1={L} x2={W - R} y1={q} y2={q} stroke="var(--mantine-color-default-border)" />)}
        <path d={path} fill="none" stroke="var(--mantine-primary-color-filled)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {at != null && <line x1={x(i)} x2={x(i)} y1={T} y2={HT - B} stroke="var(--mantine-color-dimmed)" strokeDasharray="3 3" />}
        {d.pop != null && <circle cx={x(i)} cy={y(d.pop)} r={4} fill="var(--mantine-primary-color-filled)" stroke="var(--mantine-color-body)" strokeWidth={2} />}
      </svg>
      <Group justify="space-between"><Text fz="xs" c="dimmed">{dayOf(days[0].day)}</Text><Text fz="xs" c="dimmed">{lo === hi ? fmt(lo) : `${fmt(lo)} – ${fmt(hi)}`}</Text><Text fz="xs" c="dimmed">{dayOf(days[days.length - 1].day)}</Text></Group>
    </div>
  );
}
