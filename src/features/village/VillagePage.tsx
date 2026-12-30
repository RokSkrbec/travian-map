// One village: everything the tools know about it on one page. What is changed here changes in the tools too.
import { ActionIcon, Anchor, Badge, Button, Card, Group, Progress, Select, SimpleGrid, Stack, Table, Text, Title, Tooltip } from '@mantine/core';
import { IconChevronLeft, IconChevronRight } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { gotoXY, setPage } from '../../app/store';
import { useStored } from '../../data/storage';
import { fmt, hms, xyKey } from '../../lib/format';
import { cpDay, type BVillage } from '../builder/plan';
import type { BState } from '../builder/state';
import { Fill, loadAway, VillageIssues, when } from '../dashboard/GoingAway';
import { extraOf } from '../dashboard/model';
import { WithVillages } from '../dashboard/OwnPages';
import { Builds, Fest, Queues, ROLE, Star, Works } from '../dashboard/VillageParts';
import { VillageCard } from '../recruit/SupplyPlanner';
import { RES, active, nextArrival, startTimes, type TradeData } from '../trade/model';
import { perDay, progress, routesAt, useVillages, type RouteLine } from './data';
import { currentVillage, pickVillage } from './open';

const Box = ({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) => (
  <Card withBorder><Group justify="space-between" mb="xs"><Title order={4}>{title}</Title>{right}</Group>{children}</Card>
);
const More = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <Button size="compact-xs" variant="subtle" onClick={onClick}>{children}</Button>;

export const VillagePage = () => <WithVillages title="Village">{st => <One st={st} v={st.v.find(x => x.id === currentVillage(st))!} />}</WithVillages>;

function One({ st, v }: { st: BState; v: BVillage }) {
  const [a] = useStored('away', loadAway), { w, sup, setSup, trd, stocks, setStocks, now, where, plans, away } = useVillages(st, a.h);
  const at = where.get(v.id), xy = at ? xyKey(at.x, at.y) : '', p = progress(st, v), todo = p.all - p.skipped, i = st.v.indexOf(v), go = (d: number) => pickVillage(st.v[(i + d + st.v.length) % st.v.length].id);
  const x = away.list.find(y => y.v.id === v.id), u = away.unknown, blind = u.stock.includes(v) || u.crop.includes(v) || u.queues.some(q => q.v === v);
  return (
    <Stack gap="md" p="md" maw={1300} mx="auto">
      <Group justify="space-between">
        <Group gap="sm">
          <Title order={2}>{v.name}</Title>
          <Badge variant="light" color={ROLE[v.role][1]} tt="none">{ROLE[v.role][0]}</Badge>{v.cap && <Badge variant="outline" color="gray" tt="none">capital</Badge>}<Star v={v} />
          {at ? <Text fz="sm" c="dimmed"><Anchor component="button" fz="sm" onClick={() => gotoXY(w, at.x, at.y)} title="Show on the map">{xy}</Anchor> · {fmt(at.pop)} population{at.r >= 0 && ` · ${w.names[at.r]}`}</Text>
            : <Text fz="sm" c="dimmed">not found on the map by name</Text>}
        </Group>
        {st.v.length > 1 && <Group gap={4} wrap="nowrap">
          <Tooltip label="Village before"><ActionIcon variant="default" size="lg" aria-label="Village before" onClick={() => go(-1)}><IconChevronLeft size={16} /></ActionIcon></Tooltip>
          <Select w={200} searchable allowDeselect={false} aria-label="Open another village" value={v.id} data={st.v.map(y => ({ value: y.id, label: y.name }))} onChange={id => id && pickVillage(id)} />
          <Tooltip label="Next village"><ActionIcon variant="default" size="lg" aria-label="Next village" onClick={() => go(1)}><IconChevronRight size={16} /></ActionIcon></Tooltip>
        </Group>}
      </Group>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md" style={{ alignItems: 'start' }}>
        <Stack gap="md">
          <Box title="Building" right={<More onClick={() => setPage('build')}>Open the build plan</More>}>
            <Works v={v} /><Builds v={v} extra={extraOf(st, v)} />
            <Group gap="sm" mt="sm" wrap="nowrap"><Progress flex={1} value={(100 * p.done) / Math.max(1, todo)} aria-label="Steps built" /><Text fz="xs" c="dimmed">{p.done} of {todo} steps{p.skipped > 0 && ` · ${p.skipped} skipped`}</Text></Group>
          </Box>
          <Box title="Queues and celebration">
            <Stack gap="xs"><Group gap="xs" align="flex-start" wrap="nowrap"><Text fz="sm" c="dimmed" w={90} style={{ flex: 'none' }}>Keep queued</Text><Queues v={v} /></Group>
              <Group gap="xs" wrap="nowrap"><Text fz="sm" c="dimmed" w={90} style={{ flex: 'none' }}>Celebration</Text><Fest v={v} /></Group>
              <Group gap="xs" wrap="nowrap"><Text fz="sm" c="dimmed" w={90} style={{ flex: 'none' }}>Culture</Text><Text fz="sm">about {fmt(cpDay(v))} points a day</Text></Group></Stack>
          </Box>
        </Stack>
        <VillageCard own p={plans.get(v.id)!} s={sup.v[v.id] ?? {}} edit={f => setSup(o => ({ ...o, v: { ...o.v, [v.id]: f(o.v[v.id] ?? {}) } }))} />
      </SimpleGrid>
      <Box title={`The next ${a.h === 1 ? 'hour' : `${a.h} hours`}`} right={<More onClick={() => setPage('away')}>Change the hours</More>}>
        {x ? <VillageIssues x={x} now={now} plain /> : <Text fz="sm" c={blind ? 'dimmed' : 'green'}>{blind ? 'Nothing found with what is known so far. Enter the numbers below for a full check.' : 'All good, nothing runs out.'}</Text>}
        <Fill key={v.id} list={[v]} stocks={stocks} setStocks={setStocks} now={now} />
      </Box>
      <Routes trd={trd} xy={xy} now={now} />
    </Stack>
  );
}

function Routes({ trd, xy, now }: { trd: TradeData; xy: string; now: number }) {
  const r = xy ? routesAt(trd, xy) : { in: [], out: [] }, none = !r.in.length && !r.out.length;
  const line = (x: RouteLine, out: boolean) => { const t = nextArrival(trd, x.r, now); return (
    <Table.Tr key={`${out}/${x.src}/${x.r.name}`}><Table.Td>{out ? 'to' : 'from'} <b>{out ? x.r.name : x.from}</b></Table.Td><Table.Td>{startTimes(x.r.rows.filter(active).map(y => y[4]))}</Table.Td><Table.Td>{hms(x.r.travel)}</Table.Td>
      {perDay(x.r).map((n, k) => <Table.Td key={k} ta="right" c={n ? undefined : 'dimmed'}>{n ? `${out ? '−' : '+'}${fmt(n)}` : '–'}</Table.Td>)}<Table.Td>{t ? when(t, now) : '–'}</Table.Td></Table.Tr>); };
  return (
    <Box title="Trade routes" right={<More onClick={() => setPage('trade')}>Open trade routes</More>}>
      {none ? <Text fz="sm" c="dimmed">{xy ? 'No trade routes that are switched on reach or leave this village.' : 'Shown once the village is found on the map: its name in the build plan has to match the game.'}</Text>
        : <Table.ScrollContainer minWidth={720}><Table fz="sm" tabularNums verticalSpacing={5}>
          <Table.Thead><Table.Tr><Table.Th>Route</Table.Th><Table.Th>Starts (server time)</Table.Th><Table.Th>One way</Table.Th>{RES.map(([n]) => <Table.Th key={n} ta="right">{n} a day</Table.Th>)}<Table.Th>Next arrival</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{r.in.map(x => line(x, false))}{r.out.map(x => line(x, true))}</Table.Tbody>
        </Table></Table.ScrollContainer>}
    </Box>
  );
}
