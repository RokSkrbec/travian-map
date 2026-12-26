// Front line: the regions friendly alliances hold, the easiest to lose first, with the enemies in and around each.
import { Accordion, Badge, Box, Group, SegmentedControl, Table, Text } from '@mantine/core';
import { IconChevronDown, IconChevronRight } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useApp } from '../../app/store';
import { DataTable, type Column, type Sort } from '../../components/DataTable';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { fmt, plural } from '../../lib/format';
import { Section } from '../dashboard/Section';
import { CopyBtn, Tag } from '../farms/shared';
import { frontLine, NEAR, RISK, THIN, type Foe, type FrontRow, type Risk } from './front';
import { RLink } from './RLink';

const ORDER = Object.keys(RISK) as Risk[];
const pct = (n: number) => `${Math.round(n * 100)}%`;
const foeText = (l: Foe[]) => l.map(f => `${f.tag} ${fmt(f.pop)}`).join(', ');
const vpText = (r: FrontRow) => (r.vp == null ? '?' : (r.vpGuess ? '≈ ' : '') + fmt(r.vp));
const lossText = (r: FrontRow) => (r.breakAt === 0 ? 'already gone' : r.breakAt == null ? 'never' : plural(r.breakAt, 'village'));

export function FrontLine() {
  const w = useWorld(), plan = useApp(s => s.plan), renVer = useApp(s => s.renVer);
  const all = useMemo(() => frontLine(w, plan), [w, plan, renVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tag, setTag] = useState(''), [open, setOpen] = useState(''), [sort, setSort] = useState<Sort>({ key: 'risk', dir: 1 });
  const [folded, setFolded] = useStored<boolean>('front-folded', raw => raw === true);
  const tags = [...new Set(all.map(r => r.tag))], pick = tags.includes(tag) ? tag : '', rows = pick ? all.filter(r => r.tag === pick) : all;
  const high = rows.filter(r => r.risk === 'high' || r.risk === 'lost'), vpOf = (l: FrontRow[]) => l.reduce((s, r) => s + (r.vp ?? 0), 0);

  const cols: Column<FrontRow>[] = [
    { key: 'region', title: 'Region', render: r => <Group gap={4} wrap="nowrap">{open === r.region ? <IconChevronDown size={12} /> : <IconChevronRight size={12} />}<RLink rn={r.region} /></Group> },
    { key: 'tag', title: 'Held by' },
    { key: 'risk', title: 'Risk', value: r => ORDER.indexOf(r.risk) * 1e5 - (r.vp ?? 0), text: r => RISK[r.risk][0], render: r => <Tag c={RISK[r.risk][1]}>{RISK[r.risk][0]}</Tag>,
      tip: `High: ${THIN} conquered villages or fewer end the majority, and enemies nearby have at least ${NEAR}× our population. Medium: one of the two. Within a level, the most victory points first.` },
    { key: 'vp', title: 'VP / day', num: true, value: r => r.vp ?? -1, render: vpText, text: vpText, tip: 'Victory points the region gives per day, measured from 17 to 26 Dec. ≈ is a guess for regions that changed hands then; ? could not be measured.' },
    { key: 'share', title: 'Our share', num: true, render: r => <Text span fz="xs" c={r.share < 0.6 ? 'red' : undefined}>{pct(r.share)}</Text>, text: r => pct(r.share), tip: "Share of the population of the region's five biggest alliances, the way the game counts it. At 50% or less the region is lost." },
    { key: 'breakAt', title: 'Lost after', num: true, value: r => r.breakAt ?? 1e4, render: r => <Text span fz="xs" fw={r.thin ? 700 : undefined}>{lossText(r)}</Text>, text: lossText,
      tip: 'How many of our villages the strongest enemy there has to conquer until our majority is gone, if they take the biggest ones first. Capitals are left out.' },
    { key: 'enemyRegions', title: 'Enemy regions', num: true, render: r => `${r.enemyRegions} of ${r.around.length}`, text: r => String(r.enemyRegions), tip: 'Bordering regions held by an enemy, of all bordering regions' },
    { key: 'enemyRegionPop', title: 'Their pop', num: true, tip: 'Population the holders have in those enemy regions' },
    { key: 'palPop', title: 'Friends inside', num: true, tip: 'Population of all friendly alliances in the region, the holder included', render: r => <span title={foeText(r.pals)}>{fmt(r.palPop)}</span> },
    { key: 'insidePop', title: 'Enemies inside', num: true, tip: 'Enemy population in the region itself', render: r => <span title={foeText(r.inside)}>{fmt(r.insidePop)}</span> },
    { key: 'nextPals', title: 'Friends next door', num: true, tip: 'Population of all friendly alliances in all bordering regions, whoever holds those' },
    { key: 'nextPop', title: 'Enemies next door', num: true, tip: 'Enemy population in all bordering regions, whoever holds those' },
    { key: 'pressure', title: 'Pressure', num: true, tip: "Enemies inside + enemies next door, divided by the holder's own population in the region. 4× means four enemies nearby for each of ours. Friends next door are not counted.", render: r => <Text span fz="xs" fw={r.exposed ? 700 : undefined}>{r.pressure.toFixed(1)}×</Text>, text: r => r.pressure.toFixed(1) },
  ];

  return (
    <Accordion multiple variant="separated" value={folded ? [] : ['front']} onChange={v => setFolded(!v.includes('front'))}>
      <Section id="front" title="Front line" right={<>
        {tags.length > 1 && <SegmentedControl size="xs" value={pick} onChange={setTag} data={[{ value: '', label: 'All' }, ...tags]} />}
        <CopyBtn cols={cols} rows={rows} />
      </>} line={<><b>{plural(rows.length, 'region')}</b> held, worth about {fmt(vpOf(rows))} victory points a day. {high.length
        ? <><b>{high.length} at high risk</b> ({fmt(vpOf(high))} a day).</> : 'None at high risk.'}</>}>
      <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={r => r.region} maxHeight="none" onRowClick={r => setOpen(o => (o === r.region ? '' : r.region))}
        detail={r => open === r.region && <Around r={r} />} />
      <Text fz="xs" c="dimmed" mt={6}>Click a row for its neighbours. map.sql only shows population: troops, artefacts and who is really active are not in here. Regions come from the plans below.</Text>
      </Section>
    </Accordion>
  );
}

function Around({ r }: { r: FrontRow }) {
  const plan = useApp(s => s.plan), w = useWorld();
  const color = (tag: string) => plan.alliances.find(a => w.allyCanon(a.tag) === tag)?.color;
  return (
    <Box px="sm" py={6}>
      <Text fz="xs" mb={4}>Enemies inside {r.region}: {r.inside.length ? r.inside.map(f => `${f.tag} (${plural(f.n, 'village')}, ${fmt(f.pop)} pop)`).join(', ') : 'none'}</Text>
      <Table fz="xs" verticalSpacing={3} withTableBorder tabularNums w="auto">
        <Table.Thead><Table.Tr><Table.Th>Borders</Table.Th><Table.Th>Held by</Table.Th><Table.Th ta="right">Villages</Table.Th><Table.Th ta="right">Pop</Table.Th><Table.Th ta="right">Share</Table.Th><Table.Th>All friends there</Table.Th><Table.Th>All enemies there</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{r.around.map(o => (
          <Table.Tr key={o.name}>
            <Table.Td><RLink rn={o.name} /></Table.Td>
            <Table.Td>{o.holder ? <Group gap={6} wrap="nowrap"><Box w={10} h={10} bd="1px solid var(--mantine-color-default-border)" style={{ background: color(o.holder), borderRadius: 2 }} />{o.holder}<Badge size="xs" variant="light" color={o.side === 'enemy' ? 'red' : 'green'}>{o.side}</Badge></Group>
              : <Text span c="dimmed" fz="xs">not in the plans</Text>}</Table.Td>
            <Table.Td ta="right">{o.holder ? o.n : ''}</Table.Td><Table.Td ta="right">{o.holder ? fmt(o.pop) : ''}</Table.Td><Table.Td ta="right">{o.holder ? pct(o.share) : ''}</Table.Td>
            <Table.Td>{foeText(o.pals) || <Text span c="dimmed" fz="xs">none</Text>}</Table.Td>
            <Table.Td>{foeText(o.foes) || <Text span c="dimmed" fz="xs">none</Text>}</Table.Td>
          </Table.Tr>
        ))}</Table.Tbody>
      </Table>
    </Box>
  );
}
