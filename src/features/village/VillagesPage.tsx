// All villages next to each other: how far their plans are, what they make, and what runs out first. A click opens one.
import { Anchor, Badge, Button, Group, Progress, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { setPage } from '../../app/store';
import { DataTable, type Column, type Sort } from '../../components/DataTable';
import { Page } from '../../components/Page';
import { fmt, plural } from '../../lib/format';
import { cpDay, type BVillage } from '../builder/plan';
import type { BState } from '../builder/state';
import { when } from '../dashboard/GoingAway';
import { WithVillages } from '../dashboard/OwnPages';
import { QUEUE_NAME } from '../dashboard/model';
import type { Issue } from '../dashboard/away';
import { ROLE, Star } from '../dashboard/VillageParts';
import { shortOf } from '../recruit/SupplyPlanner';
import { progress, routesAt, useVillages } from './data';
import { openVillage } from './open';

const HOURS = 24;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(Math.round(n)))}`;
const what = (i: Issue, now: number) => (i.k === 'queue' ? `${QUEUE_NAME[i.place]} empty` : i.k === 'fest' ? (i.at <= now + 6e4 ? 'No celebration' : 'Celebration ends') : i.k === 'full' ? `${i.res === 3 ? 'Granary' : 'Warehouse'} full` : 'Granary empty');

export const VillagesPage = () => <WithVillages title="All villages">{st => <Overview st={st} />}</WithVillages>;

interface Row { v: BVillage; pop: number; xy: string; p: ReturnType<typeof progress>; pay: number; crop: number | null; issues: Issue[]; blind: boolean; in: number; out: number; cp: number }
function Overview({ st }: { st: BState }) {
  const { trd, now, where, plans, away } = useVillages(st, HOURS), [sort, setSort] = useState<Sort>({ key: 'pop', dir: -1 });
  const rows = useMemo(() => st.v.map((v): Row => {
    const at = where.get(v.id), p = plans.get(v.id)!, xy = at ? `${at.x}|${at.y}` : '', r = xy ? routesAt(trd, xy) : { in: [], out: [] }, u = away.unknown;
    return { v, pop: at?.pop ?? 0, xy, p: progress(st, v), pay: !p.queues.length ? 1 : shortOf(p.left).length ? 0 : 2, crop: p.typed[3] ? p.left[3] : null,
      issues: [...(away.list.find(x => x.v.id === v.id)?.issues ?? [])].sort((a, b) => a.at - b.at), blind: u.stock.includes(v) || u.queues.some(q => q.v === v), in: r.in.length, out: r.out.length, cp: cpDay(v) };
  }), [st, trd, where, plans, away]);
  const cols: Column<Row>[] = [
    { key: 'name', title: 'Village', value: r => r.v.name, render: r => <Group gap={6} wrap="nowrap"><Star v={r.v} /><Anchor component="button" fz="sm" fw={600} onClick={e => { e.stopPropagation(); openVillage(r.v.id); }}>{r.v.name}</Anchor><Badge size="xs" variant="light" color={ROLE[r.v.role][1]} tt="none" miw="max-content">{ROLE[r.v.role][0]}</Badge>{r.v.cap && <Badge size="xs" variant="outline" color="gray" tt="none" miw="max-content">capital</Badge>}</Group> },
    { key: 'pop', title: 'Population', num: true, value: r => r.pop, render: r => (r.xy ? fmt(r.pop) : <Text span inherit c="dimmed">not on the map</Text>) },
    { key: 'plan', title: 'Build plan', tip: 'Steps built, without the skipped ones', descFirst: true, value: r => r.p.done / Math.max(1, r.p.all - r.p.skipped), render: r => <Group gap={8} wrap="nowrap"><Progress w={70} value={(100 * r.p.done) / Math.max(1, r.p.all - r.p.skipped)} aria-label="Steps built" /><Text span fz="xs" c="dimmed">{r.p.done}/{r.p.all - r.p.skipped}</Text></Group> },
    { key: 'pay', title: 'Training', tip: 'Whether what the village makes and gets by trade route pays for the queues it should keep full', value: r => r.pay, render: r => (r.pay === 1 ? <Text span fz="xs" c="dimmed">none</Text> : <Badge size="sm" variant="light" tt="none" color={r.pay ? 'green' : 'red'}>{r.pay ? 'Pays for itself' : 'Short'}</Badge>) },
    { key: 'crop', title: 'Crop left', tip: 'Per hour, after training and trade routes. Known once the crop of the village is entered', num: true, value: r => r.crop ?? -Infinity, render: r => (r.crop == null ? <Text span inherit c="dimmed">?</Text> : <Text span inherit c={r.crop <= -1 ? 'red' : undefined}>{signed(r.crop)}</Text>) },
    { key: 'next', title: `Next ${HOURS} hours`, tip: 'What stops or fills up first', value: r => r.issues[0]?.at ?? (r.blind ? 9e15 : Infinity), render: r => (r.issues.length ? <Text span fz="sm"><Text span inherit c={r.issues[0].at <= now + 6e4 ? 'red' : 'orange'} fw={600}>{when(r.issues[0].at, now)}</Text> {what(r.issues[0], now)}{r.issues.length > 1 && <Text span fz="xs" c="dimmed"> +{r.issues.length - 1} more</Text>}</Text> : <Text span fz="xs" c="dimmed">{r.blind ? 'not fully known' : 'nothing'}</Text>) },
    { key: 'routes', title: 'Routes in / out', tip: 'Trade routes that are switched on', num: true, value: r => r.in + r.out, render: r => (r.in + r.out ? `${r.in} / ${r.out}` : <Text span inherit c="dimmed">–</Text>) },
    { key: 'cp', title: 'CP a day', num: true, value: r => r.cp },
  ];
  const lost = rows.filter(r => !r.xy);
  return (
    <Page title="All villages" note={`${plural(st.v.length, 'village')} from the build plans · click one to open it`} right={<Button size="xs" variant="default" onClick={() => setPage('account')}>Add villages</Button>}>
      <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={r => r.v.id} onRowClick={r => openVillage(r.v.id)} />
      {lost.length > 0 && <Text fz="xs" c="dimmed" mt="xs">Not found on the map by name, so without population and trade routes: {lost.map(r => r.v.name).join(', ')}. The name in the build plan has to match the game, and picking your player under My account helps when others use the same name.</Text>}
    </Page>
  );
}
