// The culture point forecast on the Dashboard: a few numbers in, the dates of the next villages and a chart out.
import { Button, Card, Group, NumberInput, Select, Stack, Table, Text, Title } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { useEffect, useState, type PointerEvent } from 'react';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { fmt, plural } from '../../lib/format';
import { cpDay, type BVillage } from '../builder/plan';
import { MAX_VILLAGES, cpNeed, festDay, forecast, loadCp, type CpState, type Fests, type Goal } from './cp';

const DAY = 864e5;
const date = (ms: number, now: number) => { const d = new Date(ms); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }); };
const inDays = (ms: number) => { const d = ms / DAY; return d < 1 ? `in ${Math.max(1, Math.round(d * 24))} h` : `in ${d < 10 ? d.toFixed(1) : fmt(Math.round(d))} days`; };
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : fmt(Math.round(n)));

/** culture points over time, with the amount each village needs as a line across */
function Chart({ cp, perDay, goals, now }: { cp: number; perDay: number; goals: Goal[]; now: number }) {
  const { ref, width } = useElementSize(), [hover, setHover] = useState<number | null>(null);
  const last = goals.at(-1)!, end = last.at! + (last.at! - now) * 0.06, H = 210, L = 46, R = 76, T = 10, B = 22, w = Math.max(200, width);
  const top = cp + (perDay * (end - now)) / DAY, X = (t: number) => L + ((t - now) / (end - now)) * (w - L - R), Y = (n: number) => T + (1 - (n - cp) / (top - cp)) * (H - T - B);
  const move = (e: PointerEvent<SVGSVGElement>) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setHover(Math.max(now, Math.min(end, now + ((x - L) / (w - L - R)) * (end - now)))); };
  const at = hover == null ? 0 : cp + (perDay * (hover - now)) / DAY, ticks = w < 480 ? 1 : 4, shown = goals.filter((g, i) => i === goals.length - 1 || Y(g.need) - Y(last.need) > 14);
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {width > 0 && <svg width={w} height={H} role="img" aria-label="Culture points over time; the same dates are in the table" style={{ display: 'block', touchAction: 'pan-y' }} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        <g fontSize={11} fill="var(--mantine-color-dimmed)">
          {goals.map(g => <line key={g.n} x1={L} x2={w - R} y1={Y(g.need)} y2={Y(g.need)} stroke="var(--mantine-color-default-border)" />)}
          {shown.map(g => <g key={g.n}><text x={L - 6} y={Y(g.need) + 4} textAnchor="end">{short(g.need)}</text><text x={w - R + 8} y={Y(g.need) + 4} fill="var(--mantine-color-text)">village {g.n}</text></g>)}
          <line x1={L} x2={w - R} y1={H - B} y2={H - B} stroke="var(--mantine-color-dimmed)" strokeOpacity={0.5} />
          {Array.from({ length: ticks + 1 }, (_, i) => now + ((end - now) * i) / ticks).map((t, i) => <text key={i} x={X(t)} y={H - 6} textAnchor={i ? (i === ticks ? 'end' : 'middle') : 'start'}>{i ? date(t, now) : 'now'}</text>)}
        </g>
        <line x1={X(now)} y1={Y(cp)} x2={X(end)} y2={Y(top)} stroke="var(--mantine-primary-color-filled)" strokeWidth={2} strokeLinecap="round" />
        {goals.map(g => <circle key={g.n} cx={X(g.at!)} cy={Y(g.need)} r={4.5} fill="var(--mantine-primary-color-filled)" stroke="var(--mantine-color-body)" strokeWidth={2} />)}
        {hover != null && <><line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} stroke="var(--mantine-color-dimmed)" /><circle cx={X(hover)} cy={Y(at)} r={4} fill="var(--mantine-color-body)" stroke="var(--mantine-primary-color-filled)" strokeWidth={2} /></>}
      </svg>}
      {hover != null && <Card withBorder p={6} shadow="sm" style={{ position: 'absolute', top: 0, left: Math.min(Math.max(0, X(hover) + 10), w - 150), pointerEvents: 'none' }}>
        <Text fz="xs" fw={600}>{fmt(Math.round(at))} CP</Text><Text fz="xs" c="dimmed">{date(hover, now)}</Text></Card>}
    </div>
  );
}

export function CpForecast({ list }: { list: BVillage[] }) {
  const speed = useWorld().info.speed || 1, [s, setS] = useStored('cp', loadCp), [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const own = Math.max(1, s.n ?? list.length), guess = list.reduce((n, v) => n + cpDay(v), 0), day = s.day ?? guess, fest = festDay(list, day, s.fest, speed), perDay = day + fest;
  const { cp, goals } = forecast(s.total ?? 0, s.at, perDay, own, speed, Math.max(now, s.at));
  const soon = goals.filter(g => g.miss > 0), next = goals[0], halls = list.filter(v => +v.b.th > 0).length;
  /** a changed rate counts from now on: what was gathered until now stays */
  const change = (c: Partial<CpState>) => { const t = Date.now(); setNow(t); setS(o => ({ ...o, ...(o.total != null ? { total: Math.round(forecast(o.total, o.at, perDay, own, speed, t).cp), at: t } : {}), ...c })); };
  useEffect(() => {
    if (!s.seen) return;
    const { day, n } = s.seen; change({ day, n, seen: undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.seen]);
  if (cpNeed(2, speed) == null) return null;   // no official list for this speed
  const num = (v: string | number) => (v === '' ? null : Math.max(0, Math.round(+v || 0)));
  return (
    <Card withBorder>
      <Group gap="sm" align="baseline" mb="xs"><Title order={4}>Next villages</Title><Text fz="xs" c="dimmed">culture point forecast for a x{speed} server</Text></Group>
      <Group gap="sm" align="flex-start">
        <NumberInput size="xs" w={150} label="Culture points now" placeholder="from the game" min={0} thousandSeparator="," hideControls value={s.total == null ? '' : Math.round(cp)} description="counts on by itself"
          onChange={v => { const total = num(v), t = Date.now(); if (total !== (s.total == null ? null : Math.round(cp))) { setNow(t); setS(o => ({ ...o, total, at: t })); } }} />
        <NumberInput size="xs" w={110} label="Villages" min={1} max={MAX_VILLAGES} value={own} description="you own now" onChange={v => { const n = num(v); change({ n: n ? Math.min(n, MAX_VILLAGES) : null }); }} />
        <NumberInput size="xs" w={150} label="Culture points a day" min={0} thousandSeparator="," hideControls placeholder={fmt(guess)} value={s.day ?? ''}
          description={s.day == null ? 'estimate from the builder' : <Text span inherit>builder says {fmt(guess)}</Text>} onChange={v => { const d = num(v); if (d !== s.day) change({ day: d }); }} />
        <Select size="xs" w={200} label="Celebrations" allowDeselect={false} value={s.fest} onChange={v => change({ fest: v as Fests })} data={[{ value: 'no', label: 'Not counted' }, { value: 'small', label: 'Small, non-stop' }, { value: 'large', label: 'Large where possible' }]}
          description={s.fest === 'no' ? 'dates without them' : halls ? `≈ ${fmt(Math.round(fest))} a day from ${plural(halls, 'town hall')}` : 'no town hall in the builder'} />
        {s.day != null && <Button size="compact-xs" variant="subtle" mt={26} onClick={() => change({ day: null })}>Use the estimate</Button>}
      </Group>
      {s.total == null ? <Text fz="sm" c="dimmed" mt="sm">Enter your culture points to see when you can settle. The game shows them in the Residence, Palace or Command center, under Culture points.</Text>
        : !next ? <Text fz="sm" c="dimmed" mt="sm">The official list ends at {MAX_VILLAGES} villages.</Text> : (
          <Stack gap="sm" mt="sm">
            <Text fz="sm">{!next.miss ? <><b>You have enough for village {next.n} now.</b>{soon[0]?.at ? ` Village ${soon[0].n} follows ${inDays(soon[0].at - now)}.` : ''}</>
              : next.at ? <>Village {next.n} <b>{inDays(next.at - now)}</b>, on {date(next.at, now)}.</> : 'Without culture points per day there is no date. Set your buildings in the Village builder or type the amount.'}</Text>
            {perDay > 0 && soon.length > 0 && <Chart cp={cp} perDay={perDay} goals={soon} now={now} />}
            <Table fz="sm" tabularNums verticalSpacing={4}>
              <Table.Thead><Table.Tr><Table.Th>Village</Table.Th><Table.Th ta="right">CP needed</Table.Th><Table.Th ta="right">Still missing</Table.Th><Table.Th ta="right">Ready</Table.Th></Table.Tr></Table.Thead>
              <Table.Tbody>{goals.map(g => <Table.Tr key={g.n}><Table.Td>{g.n}</Table.Td><Table.Td ta="right">{fmt(g.need)}</Table.Td><Table.Td ta="right">{g.miss ? fmt(Math.ceil(g.miss)) : '–'}</Table.Td>
                <Table.Td ta="right">{!g.miss ? <Text span inherit c="green" fw={600}>now</Text> : g.at ? <>{date(g.at, now)} <Text span fz="xs" c="dimmed">{inDays(g.at - now)}</Text></> : '–'}</Table.Td></Table.Tr>)}</Table.Tbody>
            </Table>
            <Text fz="xs" c="dimmed">Counts on at today's rate, {fmt(Math.round(perDay))} a day; every building you add makes it sooner. Artworks, alliance bonuses and new villages are not counted, and celebrations are spread evenly over the day.</Text>
          </Stack>)}
    </Card>
  );
}
