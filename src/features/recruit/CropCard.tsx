// Crop forecast card: what the balance becomes when the queues are done, and how long training can go on.
import { Card, Group, NumberInput, Table, Text, Title } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useStored } from '../../data/storage';
import { fmt, plural } from '../../lib/format';
import { capOf, freshStock, loadStocks } from '../dashboard/away';
import { forecastCrop } from './crop';
import type { SupplySettings, VPlan } from './supply';

const signed = (n: number) => { const r = Math.round(n); return `${r > 0 ? '+' : r < 0 ? '−' : ''}${fmt(Math.abs(r))}`; };
const Num = ({ n }: { n: number }) => <Text span inherit c={n <= -1 ? 'red' : undefined} fw={n <= -1 ? 600 : undefined}>{signed(n)}</Text>;

export function CropCard({ plans, s, speed, setDays }: { plans: VPlan[]; s: SupplySettings; speed: number; setDays: (n: number) => void }) {
  const [stocks] = useStored('stock', loadStocks), [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const f = useMemo(() => forecastCrop(plans, s, speed, now, s.days, v => { const x = freshStock(stocks[v.id], now)?.res[3]; return x == null ? null : { crop: x, cap: capOf(v, stocks[v.id])[3] }; }), [plans, s, speed, now, stocks]);
  const when = (t: number | null) => {
    if (t == null) return 'not in 60 days'; if (t <= now + 6e4) return 'now';
    const d = new Date(t), h = (t - now) / 36e5;
    return h < 48 ? `in ${plural(Math.max(1, Math.round(h)), 'hour')}` : `in ${Math.round(h / 24)} days (${d.getDate()} ${d.toLocaleString('en', { month: 'short' })})`;
  };
  const rows = f.list.filter(x => x.p.queues.length || x.now < 0 || x.done < 0), stock = rows.some(x => x.stock), blind = rows.filter(x => x.blind);
  const head = f.zero == null ? 'Your crop keeps up with training' : f.zero <= now + 6e4 ? 'You already eat more crop than you make' : `With full queues you go below zero ${when(f.zero)}`;
  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-end" gap="sm">
        <div><Title order={4}>Crop forecast</Title><Text fz="sm" c="dimmed">New troops eat too: what is left per hour once the queues are done, and if you keep them full.</Text></div>
        <NumberInput size="xs" w={130} label="Look ahead" suffix={s.days === 1 ? ' day' : ' days'} min={1} max={60} allowDecimal={false} value={s.days} onChange={x => setDays(Math.max(1, Math.min(60, Math.round(+x || 1))))} />
      </Group>
      {!f.list.length ? <Text fz="sm" mt="sm">Type in the crop a village makes per hour below, as the game shows it, to see its forecast.</Text> : <>
        <Text fz="sm" mt="sm"><b>{head}.</b> {f.unknown.length ? 'The villages below together' : 'All villages together'}: <Num n={f.now} /> an hour now, <Num n={f.later} /> after {plural(s.days, 'day')} of full queues.</Text>
        {rows.length > 0 && <Table.ScrollContainer minWidth={stock ? 640 : 540}><Table fz="sm" tabularNums verticalSpacing={6} mt="xs">
          <Table.Thead><Table.Tr><Table.Th>Crop per hour</Table.Th><Table.Th ta="right">Now</Table.Th><Table.Th ta="right">Queues done</Table.Th><Table.Th ta="right">{plural(s.days, 'day')} of full queues</Table.Th><Table.Th ta="right">Below zero</Table.Th>{stock && <Table.Th ta="right" title="With full queues, their crop cost included">Granary empty</Table.Th>}</Table.Tr></Table.Thead>
          <Table.Tbody>{rows.map(x => (
            <Table.Tr key={x.p.v.id}><Table.Td>{x.p.v.name}</Table.Td><Table.Td ta="right"><Num n={x.now} /></Table.Td><Table.Td ta="right"><Num n={x.done} />{x.blind && ' *'}</Table.Td><Table.Td ta="right"><Num n={x.later} /></Table.Td>
              <Table.Td ta="right">{when(x.zero)}</Table.Td>{stock && <Table.Td ta="right">{x.stock ? when(x.empty) : '–'}</Table.Td>}</Table.Tr>))}</Table.Tbody>
        </Table></Table.ScrollContainer>}
        {blind.length > 0 && <Text fz="xs" c="dimmed" mt={4}>* Some queue times here are not known and count as empty. Enter them on the Dashboard under Going away?</Text>}
        {f.unknown.length > 0 && <Text fz="xs" c="dimmed" mt={4}>Left out, crop not typed in: {f.unknown.map(p => p.v.name).join(', ')}.</Text>}
        <Text fz="xs" c="dimmed" mt={4}>{s.routes && plans.some(p => Math.abs(p.route[3]) >= 1) ? 'Your trade routes are counted, the suggested sends are not. ' : ''}Each unit counts from the moment it is trained, and a queue is taken to hold the unit picked below. {stock ? 'The granary can be empty before the balance is below zero, because training costs crop too. ' : ''}A Diet Control artifact is not counted.</Text>
      </>}
    </Card>
  );
}
