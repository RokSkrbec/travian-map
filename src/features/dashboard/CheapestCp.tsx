// What to build for culture points with the resources at hand: the cheapest levels of all villages first, and how much sooner
// they bring the next village slots.
import { Button, Card, Checkbox, Group, MultiSelect, NumberInput, Stack, Table, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { useEffect, useMemo, useState } from 'react';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { fmt, plural } from '../../lib/format';
import { addRes, sumRes, type Res } from '../builder/cost';
import { FT, bName } from '../builder/plan';
import { editBuilder, type BState } from '../builder/state';
import { applyPick, raisesOf, spend, type Pick } from './cheap';
import { ahead, loadCp } from './cp';
import { extraOf } from './model';
import { span } from './NextVillage';

/** budget: resources to spend · only: villages to look at, empty = all */
interface Settings { budget: number; only: string[] }
const load = (raw: unknown): Settings => ({ budget: 50000, only: [], ...(raw as Partial<Settings> | null) });
const SHOWN = 10;
const split = (r: Res) => `${fmt(r[0])} lumber · ${fmt(r[1])} clay · ${fmt(r[2])} iron · ${fmt(r[3])} crop`;
const label = (p: Pick) => (typeof p.id === 'number' ? `${p.at.length > 1 ? `${p.at.length} × ` : ''}${FT[p.id][p.at.length > 1 ? 1 : 2].replace(/^./, c => c.toUpperCase())}` : bName(p.id, +p.v.tribe));

export function CheapestCp({ st }: { st: BState }) {
  const speed = useWorld().info.speed || 1, [s, setS] = useStored('cheapcp', load), [cp] = useStored('cp', loadCp), [now, setNow] = useState(Date.now), [full, setFull] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  const only = s.only.filter(id => st.v.some(v => v.id === id));
  const all = useMemo(() => st.v.filter(v => !s.only.length || !st.v.some(x => s.only.includes(x.id)) || s.only.includes(v.id)).flatMap(v => raisesOf(v, extraOf(st, v))), [st, s.only]);
  const picks = useMemo(() => spend(all, s.budget), [all, s.budget]), gain = picks.reduce((n, p) => n + p.cp, 0), cost = picks.reduce<Res>((r, p) => addRes(r, p.cost), [0, 0, 0, 0]);
  const base = ahead(cp, st.v, speed, now), soon = ahead(cp, st.v, speed, now, gain).stops;
  const sooner = gain ? base.stops.filter(x => x.at > base.t).flatMap(x => { const y = soon.find(z => z.slot === x.slot); return y ? [{ slot: x.slot, by: span(x.at - y.at) }] : []; }) : [];
  const built = (p: Pick) => {
    const was = { f: p.v.f, b: p.v.b }, id = `cheap-${p.v.id}`, edit = (f: (v: typeof p.v) => void) => editBuilder(x => { const v = x.v.find(o => o.id === p.v.id); if (v) f(v); });
    edit(v => applyPick(v, p));
    notifications.hide(id);
    notifications.show({ id, autoClose: 6000, color: 'green', message: (
      <Group justify="space-between" wrap="nowrap"><Text fz="sm">{p.v.name}: {label(p)} {p.to} built</Text>
        <Button size="compact-xs" variant="default" onClick={() => { edit(v => { v.f = was.f; v.b = was.b; }); notifications.hide(id); }}>Undo</Button></Group>) });
  };
  return (
    <Card withBorder>
      <Title order={4}>Cheapest culture points</Title>
      <Text fz="sm" c="dimmed">What to build with the resources you have, most culture points for the money first.</Text>
      <Group gap="sm" align="flex-end" mt="sm">
        <NumberInput size="xs" w={160} label="Resources to spend" min={0} step={10000} thousandSeparator="," allowDecimal={false} value={s.budget || ''} onChange={v => { const budget = Math.max(0, Math.round(+v || 0)); setS(o => ({ ...o, budget })); }} />
        {st.v.length > 1 && <MultiSelect size="xs" miw={200} maw={420} label="Villages" placeholder={only.length ? undefined : 'All villages'} clearable data={st.v.map(v => ({ value: v.id, label: v.name }))} value={only} onChange={v => setS(o => ({ ...o, only: v }))} />}
      </Group>
      {!picks.length ? <Text fz="sm" c="dimmed" mt="sm">{!s.budget ? 'Enter how much you want to spend.' : all.length ? `Nothing fits; the cheapest one costs ${fmt(Math.min(...all.map(r => r.sum)))}.` : 'Everything here is at its highest level.'}</Text> : <Stack gap="xs" mt="sm">
        <Text fz="sm"><b>+{fmt(gain)} culture points a day</b> for {fmt(sumRes(cost))} resources{sooner.length > 0 && `. ${sooner.map((x, i) => (i ? `village ${x.slot} ${x.by}` : `Village ${x.slot} comes ${x.by} sooner`)).join(', ')}`}.</Text>
        <Text fz="xs" c="dimmed">{split(cost)}</Text>
          <Table verticalSpacing={6} fz="sm" tabularNums>
            <Table.Thead><Table.Tr><Table.Th>{plural(picks.length, 'build')}</Table.Th><Table.Th ta="right">CP a day</Table.Th><Table.Th ta="right">Cost</Table.Th><Table.Th ta="right" visibleFrom="xs">Per CP</Table.Th></Table.Tr></Table.Thead>
            <Table.Tbody>{(full ? picks : picks.slice(0, SHOWN)).map(p => (
              <Table.Tr key={`${p.v.id}/${p.id}/${p.at[0]}`}>
                <Table.Td><Checkbox size="xs" checked={false} onChange={() => built(p)} title="Tick when it is built" label={<Text span fz="sm">{label(p)} {p.from} → {p.to}{st.v.length > 1 && <Text span display="block" fz="xs" c="dimmed">{p.v.name}</Text>}</Text>} /></Table.Td>
                <Table.Td ta="right">+{fmt(p.cp)}</Table.Td><Table.Td ta="right" title={split(p.cost)}>{fmt(p.sum)}</Table.Td><Table.Td ta="right" c="dimmed" visibleFrom="xs">{fmt(Math.round(p.sum / p.cp))}</Table.Td>
              </Table.Tr>))}</Table.Tbody>
          </Table>
        {picks.length > SHOWN && <Button size="compact-xs" variant="subtle" style={{ alignSelf: 'flex-start' }} onClick={() => setFull(x => !x)}>{full ? 'Show fewer' : `Show all ${picks.length}`}</Button>}
        <Text fz="xs" c="dimmed">From the levels in your Village builder, as if everything were built now: building time and storage size are not counted. Costs are Travian's official ones.</Text>
      </Stack>}
    </Card>
  );
}
