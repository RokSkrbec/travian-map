// Crop forecast: what the crop balance becomes when the queues are done, and how long training can go on.
import { Button, Card, Group, NumberInput, SimpleGrid, Stack, Table, Text, Title } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { set } from '../../app/store';
import { Page } from '../../components/Page';
import { useStored } from '../../data/storage';
import { fmt, plural } from '../../lib/format';
import { capOf, freshStock, loadStocks } from '../dashboard/away';
import { forecastCrop } from './crop';
import type { SupplySettings, VPlan, VSupply } from './supply';
import { Counted, NoVillages, useSupply, withProd } from './SupplyPlanner';

const signed = (n: number) => { const r = Math.round(n); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmt(Math.abs(r))}`; };
const Num = ({ n }: { n: number }) => <Text span inherit c={n <= -1 ? 'red' : undefined} fw={n <= -1 ? 600 : undefined}>{signed(n)}</Text>;

export function CropPage() {
  const { s, up, edit, plan, speed, st, hasRoutes, none } = useSupply();
  return (
    <Page title="Crop forecast" note="will you run out of crop once the new troops eat too? · kept in this browser only" maw={1500} right={<Button size="xs" variant="default" onClick={() => set({ page: 'supply' })}>Training supply</Button>}>
      {none ? <NoVillages /> : <Stack gap="md">
        <Forecast plans={plan.list} s={s} speed={speed} setDays={days => up({ days })} />
        <CropMade plans={plan.list} s={s} edit={edit} />
        <Counted s={s} up={up} st={st} hasRoutes={hasRoutes} />
      </Stack>}
    </Page>
  );
}

/** the one number the forecast needs from the game, for each village */
function CropMade({ plans, s, edit }: { plans: VPlan[]; s: SupplySettings; edit: (id: string, f: (v: VSupply) => VSupply) => void }) {
  return (
    <Card withBorder>
      <Title order={4}>Crop per hour now</Title>
      <Text fz="sm" c="dimmed" mb="sm">As the game shows it, below zero included. Only villages with a number are in the forecast; the grey ones are what the fields make, without what your troops eat.</Text>
      <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="sm">{plans.map(p => (
        <NumberInput key={p.v.id} size="xs" hideControls thousandSeparator="," allowDecimal={false} label={p.v.name} aria-label={`Crop made per hour in ${p.v.name}`} placeholder={fmt(p.make[3])} value={s.v[p.v.id]?.prod?.[3] ?? ''} onChange={x => edit(p.v.id, withProd(3, x))} />))}</SimpleGrid>
    </Card>
  );
}

function Forecast({ plans, s, speed, setDays }: { plans: VPlan[]; s: SupplySettings; speed: number; setDays: (n: number) => void }) {
  const [stocks] = useStored('stock', loadStocks), [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const f = useMemo(() => forecastCrop(plans, s, speed, now, s.days, v => { const x = freshStock(stocks[v.id], now)?.res[3]; return x == null ? null : { crop: x, cap: capOf(v, stocks[v.id])[3] }; }), [plans, s, speed, now, stocks]);
  const when = (t: number | null) => {
    if (t == null) return 'not in 60 days'; if (t <= now + 6e4) return 'now';
    const d = new Date(t), h = (t - now) / 36e5;
    return h < 48 ? `in ${plural(Math.max(1, Math.round(h)), 'hour')}` : `in ${Math.round(h / 24)} days (${d.getDate()} ${d.toLocaleString('en', { month: 'short' })})`;
  };
  const rows = f.list.filter(x => x.p.queues.length || x.now < 0 || x.done < 0), stock = rows.some(x => x.stock), blind = rows.filter(x => x.blind);
  const head = !f.list.length ? 'Type in your crop to see the forecast' : f.zero == null ? 'Your crop keeps up with training' : f.zero <= now + 6e4 ? 'You already eat more crop than you make' : `With full queues you go below zero ${when(f.zero)}`;
  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-end" gap="sm">
        <div><Title order={4}>{head}</Title><Text fz="sm" c="dimmed">New troops eat too, so the crop left per hour falls while you train.</Text></div>
        <NumberInput size="xs" w={130} label="Look ahead" suffix={s.days === 1 ? ' day' : ' days'} min={1} max={60} allowDecimal={false} value={s.days} onChange={x => setDays(Math.max(1, Math.min(60, Math.round(+x || 1))))} />
      </Group>
      {!f.list.length ? <Text fz="sm" mt="sm">It needs one number per village, the crop per hour from the game. Enter it below.</Text> : <>
        <Text fz="sm" mt="sm">{f.unknown.length ? 'The villages below together' : 'All villages together'}: <Num n={f.now} /> an hour now, <Num n={f.later} /> after {plural(s.days, 'day')} of training without a break.</Text>
        {rows.length > 0 && <Table.ScrollContainer minWidth={stock ? 640 : 540}><Table fz="sm" tabularNums verticalSpacing={6} mt="xs">
          <Table.Thead><Table.Tr><Table.Th>Crop per hour</Table.Th><Table.Th ta="right">Now</Table.Th><Table.Th ta="right" title="If you add nothing to the queues">When the queues end</Table.Th><Table.Th ta="right" title="If you keep the queues full all the time">After {plural(s.days, 'day')} of training</Table.Th><Table.Th ta="right" title="If you keep the queues full all the time">Goes below zero</Table.Th>{stock && <Table.Th ta="right" title="With full queues, their crop cost included">Granary empty</Table.Th>}</Table.Tr></Table.Thead>
          <Table.Tbody>{rows.map(x => (
            <Table.Tr key={x.p.v.id}><Table.Td>{x.p.v.name}</Table.Td><Table.Td ta="right"><Num n={x.now} /></Table.Td><Table.Td ta="right"><Num n={x.done} />{x.blind && ' *'}</Table.Td><Table.Td ta="right"><Num n={x.later} /></Table.Td>
              <Table.Td ta="right">{when(x.zero)}</Table.Td>{stock && <Table.Td ta="right">{x.stock ? when(x.empty) : '–'}</Table.Td>}</Table.Tr>))}</Table.Tbody>
        </Table></Table.ScrollContainer>}
        {blind.length > 0 && <Text fz="xs" c="dimmed" mt={4}>* Some queue times here are not known and count as empty. Enter them under Going away.</Text>}
        {f.unknown.length > 0 && <Text fz="xs" c="dimmed" mt={4}>Left out, crop not typed in: {f.unknown.map(p => p.v.name).join(', ')}.</Text>}
        <Text fz="xs" c="dimmed" mt={4}>{s.routes && plans.some(p => Math.abs(p.route[3]) >= 1) ? 'Your trade routes are counted, the suggested sends are not. ' : ''}Each unit counts from the moment it is trained, and a queue is taken to hold the unit picked under Training supply. {stock ? 'The granary can be empty before the balance is below zero, because training costs crop too. ' : ''}A Diet Control artifact is not counted.</Text>
      </>}
    </Card>
  );
}
