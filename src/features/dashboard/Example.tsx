// What Home shows before there are any villages: the Dashboard with made-up villages, clearly marked. Nothing here is
// saved or can be changed, so it never reaches reminders, a phone or a backup.
import { Badge, Box, Button, Card, Group, Paper, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { setPage } from '../../app/store';
import { PAGES, type Page } from '../../app/pages';

const VILLAGES = [
  { name: 'Example capital', role: ['Support', 'teal'], builds: ['Cropland 13', 'Warehouse 18'], queue: [['Barracks', '5:10:00 left']], fest: ['3:20:00 left'], cp: 610 },
  { name: 'Example hammer', role: ['Offence', 'red'], builds: ['Stable 20', 'Smithy 15'], queue: [['Barracks', '1:15:00 left'], ['Stable', 'empty']], fest: ['no town hall yet'], cp: 390 },
  { name: 'Example feeder', role: ['CP feeder', 'grape'], builds: ['Main building 12', 'Town hall 10'], queue: [], fest: ['ended 20 min ago', 'red'], cp: 240 },
] as const;
const LINES: [string, string, Page][] = [
  ['Going away?', '2 villages to look at before you are back', 'away'], ['Next village slots', 'Village 4 in 2 days', 'culture'],
  ['Settling village 4', 'Settlers can leave tomorrow at the earliest', 'culture'], ['Cheapest culture points', 'What to build with the resources you have', 'culture'], ['Reminders', 'Off for the example', 'reminders'],
];

export const ExampleNote = () => (
  <Paper p="md" radius="md" style={{ background: 'color-mix(in srgb, var(--mantine-color-yellow-5) 14%, var(--mantine-color-body))', border: '1px solid var(--mantine-color-yellow-6)' }}>
    <Group justify="space-between" gap="md">
      <Box style={{ flex: '1 1 380px' }}><Title order={3} fz="lg">This is an example, not your account</Title>
        <Text fz="sm" mt={4}>The villages, times and numbers below are made up to show what your dashboard will look like. Pick your player and add your villages, and the example disappears.</Text></Box>
      <Group gap="xs"><Button size="sm" onClick={() => setPage('account')}>Set up my account</Button><Button size="sm" variant="default" onClick={() => setPage('map')}>Open the map</Button></Group>
    </Group>
  </Paper>
);

export function ExampleDashboard({ phone }: { phone: boolean }) {
  const box = (label: string, value: string, note: string, color?: string) => <Card withBorder p={{ base: 8, sm: 'sm' }}><Text fz="xs" c="dimmed">{label}</Text><Text fz="lg" fw={700} c={color}>{value}</Text><Text fz="xs" c="dimmed" truncate>{note}</Text></Card>;
  type V = typeof VILLAGES[number];
  const name = (v: V) => <Stack gap={2} align="flex-start"><Text fz="sm" fw={600}>{v.name}</Text><Badge size="xs" variant="light" color={v.role[1]} tt="none">{v.role[0]}</Badge></Stack>;
  const queue = (v: V) => (v.queue.length ? <Stack gap={2}>{v.queue.map(([q, t]) => <Group key={q} gap={6}><Badge variant="light" color="gray" tt="none" size="sm">{q}</Badge><Text fz="xs" c={t === 'empty' ? 'red' : undefined} fw={t === 'empty' ? 600 : undefined}>{t}</Text></Group>)}</Stack> : <Text fz="sm" c="dimmed">none</Text>);
  const fest = (v: V) => <Text fz="sm" c={v.fest[1]} fw={v.fest[1] ? 600 : undefined}>{v.fest[0]}</Text>;
  return (
    <Box pos="relative" p={phone ? 'xs' : 'md'} pt="xl" mt="xs" style={{ border: '2px dashed var(--mantine-color-yellow-6)', borderRadius: 'var(--mantine-radius-md)' }} component="section" aria-label="Example dashboard with made-up data">
      <Badge pos="absolute" top={-13} left={16} size="lg" radius="sm" color="yellow.4" c="dark.9" autoContrast tt="none">Example data</Badge>
      <Stack gap="md">
        <SimpleGrid cols={3} spacing={{ base: 6, sm: 'sm' }}>
          {box('Celebrations due', '1', 'Example feeder', 'red')}{box('Next one ends', '3:20:00', 'Example capital · 1 running')}{box('Culture points a day', '1,240', '3 villages, without celebrations')}
        </SimpleGrid>
        <Card withBorder>
          <Title order={4}>Your villages</Title><Text fz="sm">Next builds, queues to keep full and celebrations</Text>
          {!phone && <Table verticalSpacing="sm" mt="xs" visibleFrom="md">
            <Table.Thead><Table.Tr><Table.Th>Village</Table.Th><Table.Th>Next builds</Table.Th><Table.Th>Keep queued</Table.Th><Table.Th>Celebration</Table.Th><Table.Th ta="right">CP a day</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{VILLAGES.map(v => (
              <Table.Tr key={v.name} style={{ verticalAlign: 'top' }}><Table.Td>{name(v)}</Table.Td><Table.Td>{v.builds.map(b => <Text key={b} fz="sm">{b}</Text>)}</Table.Td><Table.Td>{queue(v)}</Table.Td><Table.Td>{fest(v)}</Table.Td><Table.Td ta="right">{v.cp}</Table.Td></Table.Tr>))}</Table.Tbody>
          </Table>}
          <Stack gap="sm" mt="sm" hiddenFrom={phone ? undefined : 'md'}>{VILLAGES.map(v => (
            <Card key={v.name} withBorder p="sm"><Stack gap="xs">
              <Group justify="space-between" align="flex-start">{name(v)}<Text fz="xs" c="dimmed">{v.cp} CP a day</Text></Group>
              {([['Next builds', <Text fz="sm">{v.builds.join(', ')}</Text>], ['Keep queued', queue(v)], ['Celebration', fest(v)]] as const).map(([t, x]) => <Group key={t} gap="xs" wrap="nowrap" align="flex-start"><Text fz="xs" c="dimmed" w={80} style={{ flex: 'none' }}>{t}</Text>{x}</Group>)}</Stack></Card>))}</Stack>
        </Card>
        <Card withBorder p={0}>{LINES.map(([t, x, p]) => (
          <div key={t} className="home-line"><Text fw={600} w={210} style={{ flex: 'none' }}>{t}</Text><Text fz="sm" style={{ flex: '1 1 240px' }}>{x}</Text>{!phone && <Text fz="xs" c="dimmed">{PAGES[p]}</Text>}</div>))}</Card>
      </Stack>
    </Box>
  );
}
