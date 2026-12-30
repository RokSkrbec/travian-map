// Home, the Dashboard: the planned villages at a glance. Next builds, the queues to keep full and the
// celebration timers. Everything here edits the same saved villages as the builder.
import { Alert, Button, Card, Group, SimpleGrid, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { IconChevronRight, IconConfetti } from '@tabler/icons-react';
import { set } from '../../app/store';
import { readStored, useStored } from '../../data/storage';
import { fmt, hms } from '../../lib/format';
import { useSync } from '../../reminders/sync';
import { useAccount } from '../account/account';
import { cpDay, type BVillage } from '../builder/plan';
import { loadBuilder } from '../builder/state';
import { CheapestCp } from './CheapestCp';
import { loadCp } from './cp';
import { ExampleDashboard, ExampleNote } from './Example';
import { GoingAway } from './GoingAway';
import { extraOf, festEnd } from './model';
import { NextVillage } from './NextVillage';
import { RemindersSection } from './RemindersSection';
import { Cards, Section, SectionLook } from './Section';
import { Settling } from './Settling';
import { Builds, Fest, Name, Queues, Star, useNow, Works } from './VillageParts';

/** a table on wide screens, cards on phones */
function Villages({ list, extra, phone }: { list: BVillage[]; extra: (v: BVillage) => number; phone: boolean }) {
  return <>
    {!phone && <Table verticalSpacing="sm" visibleFrom="md">
      <Table.Thead><Table.Tr><Table.Th w={40} /><Table.Th>Village</Table.Th><Table.Th>Next builds</Table.Th><Table.Th>Keep queued</Table.Th><Table.Th>Celebration</Table.Th><Table.Th ta="right">CP a day</Table.Th></Table.Tr></Table.Thead>
      <Table.Tbody>{list.map(v => (
        <Table.Tr key={v.id} style={{ verticalAlign: 'top' }}>
          <Table.Td><Star v={v} /></Table.Td><Table.Td><Name v={v} /></Table.Td><Table.Td><Works v={v} /><Builds v={v} extra={extra(v)} /></Table.Td>
          <Table.Td maw={300}><Queues v={v} /></Table.Td><Table.Td><Fest v={v} /></Table.Td><Table.Td ta="right">{fmt(cpDay(v))}</Table.Td>
        </Table.Tr>))}</Table.Tbody>
    </Table>}
    <Stack gap="sm" hiddenFrom={phone ? undefined : 'md'}>{list.map(v => (
      <Card key={v.id} withBorder p="sm"><Stack gap="xs">
        <Group justify="space-between" wrap="nowrap" align="flex-start"><Name v={v} plain={phone} /><Group gap={4} wrap="nowrap"><Text fz="xs" c="dimmed">{fmt(cpDay(v))} CP a day</Text><Star v={v} /></Group></Group>
        <Works v={v} /><Builds v={v} extra={extra(v)} />
        <Group gap="xs"><Text fz="xs" c="dimmed" w={80}>Keep queued</Text><Queues v={v} /></Group>
        <Group gap="xs"><Text fz="xs" c="dimmed" w={80}>Celebration</Text><Fest v={v} /></Group>
      </Stack></Card>))}</Stack>
  </>;
}

function Summary({ all }: { all: BVillage[] }) {
  const now = useNow(), [cp] = useStored('cp', loadCp), run = all.filter(v => v.fest && festEnd(v.fest) > now), idle = all.filter(v => !run.includes(v) && (v.fest || +v.b.th > 0));
  const first = run.sort((a, b) => festEnd(a.fest!) - festEnd(b.fest!))[0];
  const box = (label: string, value: string, note: string, color?: string) => <Card withBorder p={{ base: 8, sm: 'sm' }}><Text fz="xs" c="dimmed">{label}</Text><Text fz="lg" fw={700} c={color}>{value}</Text><Text fz="xs" c="dimmed" truncate>{note}</Text></Card>;
  return (
    <SimpleGrid cols={3} spacing={{ base: 6, sm: 'sm' }}>
      {box('Celebrations due', String(idle.length), idle.length ? idle.map(v => v.name).join(', ') : 'nothing waiting', idle.length ? 'red' : undefined)}
      {box('Next one ends', first ? hms((festEnd(first.fest!) - now) / 1000) : '–', first ? `${first.name} · ${run.length} running` : 'none running')}
      {box('Culture points a day', cp.day != null ? fmt(cp.day) : `≈ ${fmt(all.reduce((n, v) => n + cpDay(v), 0))}`, `${cp.day != null ? 'whole account' : all.length === 1 ? '1 village' : all.length + ' villages'}, without celebrations`)}
    </SimpleGrid>
  );
}

/** the phone has nothing to show before it is connected: villages are planned on the computer */
function NoVillagesPhone() {
  const s = useSync();
  return (
    <Alert icon={<IconConfetti size={18} />} title={s ? 'No villages here yet' : 'Connect this phone'}>
      <Text fz="sm" mb="sm">{s ? 'Open TravAtlas once on the computer you connected from; your villages for this world then come here by themselves.' : 'The Dashboard shows the villages you planned in TravAtlas on a computer. There, open Settings, Phone and reminders, Connect a phone, and type the code here.'}</Text>
      <Button component="a" href="./app.html" size="sm">{s ? 'Back to the timers' : 'Enter the code'}</Button>
    </Alert>
  );
}

/** only until the player is picked, for those who added their villages by hand */
const AccountLine = () => (
  <UnstyledButton className="hover-row home-line" onClick={() => set({ page: 'account' })}>
    <Text fw={600} w={210} style={{ flex: 'none' }}>My account</Text><Text fz="sm" style={{ flex: '1 1 240px' }}>Pick your player once, and every tool knows your villages and alliance</Text>
    <Group gap={4} c="dimmed" wrap="nowrap"><Text fz="xs">My account</Text><IconChevronRight size={14} /></Group>
  </UnstyledButton>);

export function DashboardTab({ phone }: { phone: boolean }) {
  const me = useAccount(), sync = useSync(), [st] = useStored('builder', loadBuilder), saved = readStored<unknown>('builder', null) != null;
  const extra = (v: BVillage) => extraOf(st, v), starred = st.v.filter(v => v.star), main = starred.length ? starred : st.v, rest = starred.length ? st.v.filter(v => !v.star) : [];
  const tools = <>
    <GoingAway st={st} />
    <NextVillage list={st.v} />
    <Settling st={st} phone={phone} />
    <CheapestCp st={st} />
    <RemindersSection phone={phone} />
  </>;
  const villages = <>
    <Section id="villages" title={starred.length ? 'Starred villages' : 'Your villages'} line="Next builds, queues to keep full and celebrations">
        <Villages list={main} extra={extra} phone={phone} />
      {!starred.length && st.v.length > 1 && <Text fz="xs" c="dimmed" mt="sm">Star the villages you want to focus on; the others are then folded away.</Text>}
    </Section>
    {rest.length > 0 && <Section id="rest" title={`Other villages (${rest.length})`}><Villages list={rest} extra={extra} phone={phone} /></Section>}
  </>;
  return (
    <Stack gap="md" p={phone ? 'sm' : 'md'} maw={1200} mx="auto">
      <Group gap="sm" align="baseline"><Title order={2}>{phone ? 'Dashboard' : 'Home'}</Title>{!phone && saved && <Text fz="sm" c="dimmed">your villages from the build plans · kept in this browser{sync ? ' and, encrypted, on your connected devices' : ' only'}</Text>}</Group>
      {phone && sync?.err && <Text fz="sm" c="orange">Not up to date: {sync.err}.</Text>}
      {!saved ? <>{phone ? <NoVillagesPhone /> : <ExampleNote />}<ExampleDashboard phone={phone} /></> : <>
        <Summary all={st.v} />
        {/* the phone has no other pages, so everything unfolds here */}
        {phone ? <Cards>{villages}{tools}</Cards> : <>
          <Cards>{villages}</Cards>
          <Card withBorder p={0}><SectionLook look="line">{tools}</SectionLook>{me.pid == null && <AccountLine />}</Card>
        </>}
      </>}
    </Stack>
  );
}
