// Troop recruitment planner: pick a tribe, building levels and bonuses, add units, and see how many each building
// trains in 1 hour, 24 hours, 3 days or a week and what that costs (per unit and in total).
import {
  ActionIcon, Alert, Badge, Button, Card, Group, NumberInput, SegmentedControl, Select, SimpleGrid, Stack, Switch, Table, Text, Title,
} from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { Page } from '../../components/Page';
import { setPage } from '../../app/store';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { fmt, hms } from '../../lib/format';
import { bonusText, useAccount } from '../account/account';
import { loadBuilder } from '../builder/state';
import { loadSupply } from './supply';
import {
  ARTIFACTS, HELMETS, PERIODS, PLACE_NAME, RES_NAMES, costMult, normSettings, placesFor, tribeOf, unitTime,
  type Place, type RecruitSettings, type Res4,
} from './model';

const RES_COL = ['#a0703c', '#c0603a', '#8a8f99', '#d8b43a'];
interface Calc { time: number | null; n: number; res: Res4; up: number }
const sum4 = (r: Res4) => r[0] + r[1] + r[2] + r[3];

/** equal time shares for the rows trained in one building */
function rebalance(rows: RecruitSettings['rows'], place: Place) {
  const at = rows.filter(r => r.place === place), each = Math.floor(100 / (at.length || 1));
  let left = 100 - each * at.length;
  return rows.map(r => (r.place === place ? { ...r, share: each + (left-- > 0 ? 1 : 0) } : r));
}

export const TroopsPage = () => (
  <Page title="Troop calculator" note="how many troops a set of buildings trains in a period, and what it costs · kept in this browser only" maw={1500}><Stack gap="md"><Planner /></Stack></Page>
);

function Planner() {
  const w = useWorld(), speed = w.info.speed || 1;
  const me = useAccount(), [acc] = useStored('supply', loadSupply), [plans] = useStored('builder', loadBuilder);
  const [saved, setS] = useStored('recruit', raw => normSettings(raw ?? { tribe: me.tribe }));
  const s: RecruitSettings = saved.own ? { ...saved, helmInf: acc.helm.at ? acc.helm.inf : 0, helmCav: acc.helm.at ? acc.helm.cav : 0, art: acc.art, small: acc.small.length > 0, ally: acc.ally } : saved;
  const [pick, setPick] = useState<string | null>(null);
  const set = (p: Partial<RecruitSettings>) => setS(o => ({ ...o, ...p }));
  const setLv = (k: Place, v: number) => setS(o => ({ ...o, lv: { ...o.lv, [k]: v } }));
  const tribe = tribeOf(s.tribe), great = { gb: s.gb, gs: s.gs };

  // a row trained in a great building that is switched off moves back to the normal one
  const rows = s.rows.map(r => ({ ...r, place: (r.place === 'gb' && !s.gb ? 'b' : r.place === 'gs' && !s.gs ? 's' : r.place) as Place }));
  const calc = (r: typeof rows[number], secs: number): Calc => {
    const u = tribe.units[r.unit], time = unitTime(s, u, r.place, speed);
    const n = time ? Math.floor((secs * r.share) / 100 / time) : 0, m = costMult(r.place);
    return { time, n, res: u.c.map(c => c * m * n) as Res4, up: u.u * n };
  };
  const period = PERIODS.find(p => p.v === s.period)!;
  const now = rows.map(r => calc(r, period.s));
  const total = (cs: Calc[]) => cs.reduce((t, c) => ({ n: t.n + c.n, up: t.up + c.up, res: t.res.map((v, i) => v + c.res[i]) as Res4 }), { n: 0, up: 0, res: [0, 0, 0, 0] as Res4 });
  const tot = total(now);
  const usage = new Map<Place, number>(); for (const r of rows) usage.set(r.place, (usage.get(r.place) ?? 0) + r.share);
  const over = [...usage].filter(([, v]) => v !== 100);

  const addUnit = () => {
    if (pick == null) return;
    const unit = +pick, place = tribe.units[unit].b as Place;
    setS(o => ({ ...o, rows: rebalance([...o.rows, { id: crypto.randomUUID(), unit, place, share: 100 }], place) }));
  };
  const editRow = (id: string, p: Partial<RecruitSettings['rows'][number]>) => setS(o => {
    const old = o.rows.find(r => r.id === id)!, next = o.rows.map(r => (r.id === id ? { ...r, ...p } : r));
    return { ...o, rows: p.place && p.place !== old.place ? rebalance(rebalance(next, old.place), p.place) : next };
  });
  const removeRow = (id: string) => setS(o => {
    const old = o.rows.find(r => r.id === id)!;
    return { ...o, rows: rebalance(o.rows.filter(r => r.id !== id), old.place) };
  });

  const lvInput = (k: Place, label: string) => (
    <NumberInput label={label} w={110} min={0} max={20} clampBehavior="strict" allowDecimal={false} value={s.lv[k]}
      onChange={v => setLv(k, Math.max(0, Math.min(20, +v || 0)))} title="0 = not built" />
  );
  const unitOpts = (['b', 's', 'w'] as const).map(b => ({
    group: PLACE_NAME[b], items: tribe.units.map((u, i) => ({ u, i })).filter(x => x.u.b === b).map(x => ({ value: String(x.i), label: x.u.name })),
  }));

  return (
    <>
      <Card withBorder>
        <Group gap="sm" align="flex-end" wrap="wrap">
          <Select label="Tribe" w={150} allowDeselect={false} value={String(s.tribe)} data={TRIBE_OPTS}
            onChange={v => v && set({ tribe: +v, rows: [] })} title="Changing the tribe clears the unit list" />
          <Stack gap={2}>
            <Text fz="xs" fw={500}>Server speed</Text>
            <Badge size="lg" variant="light" radius="sm" tt="none" title="From the game world picked at the top; training is this many times faster">x{speed}</Badge>
          </Stack>
          {lvInput('b', 'Barracks')}{lvInput('s', 'Stable')}{lvInput('w', 'Workshop')}
          <Stack gap={6}>
            <Switch size="xs" label="Great barracks" checked={s.gb} onChange={e => set({ gb: e.currentTarget.checked })} />
            {s.gb && lvInput('gb', 'Great barracks')}
          </Stack>
          <Stack gap={6}>
            <Switch size="xs" label="Great stable" checked={s.gs} onChange={e => set({ gs: e.currentTarget.checked })} />
            {s.gs && lvInput('gs', 'Great stable')}
          </Stack>
        </Group>
        <Group gap="sm" mt="md">
          <Switch size="sm" label="Use the bonuses of my account" checked={s.own} onChange={e => set({ own: e.currentTarget.checked })} title="Off: pick other helmets, artifacts and alliance levels here, to compare" />
          {s.own && <><Text fz="sm">{bonusText(acc, id => plans.v.find(v => v.id === id)?.name)}</Text><Button size="compact-sm" variant="subtle" onClick={() => setPage('account')}>Change in My account</Button></>}
        </Group>
        {!s.own && <Group gap="sm" align="flex-end" wrap="wrap" mt="sm">
            <Select label="Helmet (barracks)" w={170} allowDeselect={false} value={String(s.helmInf)} onChange={v => set({ helmInf: +(v ?? 0) })}
              data={HELMETS.map(h => ({ value: String(h), label: h ? `${h}% faster` : 'None' }))} title="Hero helmet for the barracks: infantry trains 10–30% faster, depending on the helmet" />
            <Select label="Helmet (stable)" w={170} allowDeselect={false} value={String(s.helmCav)} onChange={v => set({ helmCav: +(v ?? 0) })}
              data={HELMETS.map(h => ({ value: String(h), label: h ? `${h}% faster` : 'None' }))} title="Hero helmet for the stable: cavalry trains 10–30% faster, depending on the helmet" />
            <Select label="Trainer's Talent, whole account" w={210} allowDeselect={false} value={String(s.art)} onChange={v => set({ art: +(v ?? 1) })}
              data={ARTIFACTS.map(a => ({ value: String(a.v), label: a.label }))} title="Faster troop training: the large artifact cuts training time to ¾ in all villages, the unique one halves it in all villages" />
            <Select label="Trainer's Talent, this village" w={200} allowDeselect={false} value={s.small ? '1' : '0'} onChange={v => set({ small: v === '1' })}
              data={[{ value: '0', label: 'None' }, { value: '1', label: 'Small −50%' }]} title="The small artifact halves training time in its village. It counts instead of an account-wide one, they don't add up" />
            <Select label="Alliance recruitment" w={170} allowDeselect={false} value={String(s.ally)} onChange={v => set({ ally: +(v ?? 0) })}
              data={[0, 1, 2, 3, 4, 5].map(l => ({ value: String(l), label: l ? `Level ${l} (${2 * l}% faster)` : 'None' }))} title="The alliance's Recruitment bonus, 2% faster training per level" />
          </Group>}
        <Text fz="xs" c="dimmed" mt="sm">
          Training time = base time ÷ server speed × 0.9<sup>level − 1</sup> × helmet × artifact × alliance bonus. The great barracks and great stable train at the speed of their own level, in their own queue, at 3× the cost.
        </Text>
      </Card>

      <Card withBorder>
        <Group justify="space-between" align="flex-end" wrap="wrap" mb="sm">
          <Group gap="sm" align="flex-end">
            <Select label="Add a unit" w={240} placeholder="Pick a unit" searchable data={unitOpts} value={pick} onChange={setPick} />
            <Button leftSection={<IconPlus size={14} />} disabled={pick == null} onClick={addUnit}>Add</Button>
          </Group>
          <SegmentedControl size="xs" value={s.period} onChange={v => set({ period: v as RecruitSettings['period'] })}
            data={PERIODS.map(p => ({ value: p.v, label: p.label }))} />
        </Group>
        {!rows.length ? <Text fz="sm" c="dimmed" ta="center" py="lg">Add the units you want to train. Units in the same building share its time.</Text> : <>
          {over.length > 0 && <Alert p="xs" mb="sm" color="orange">
            {over.map(([p, v]) => `${PLACE_NAME[p]}: ${v}% of its time is planned`).join(' · ')}. Each building's shares should add up to 100%.
          </Alert>}
          <Table.ScrollContainer minWidth={1000}>
            <Table striped highlightOnHover tabularNums fz="xs" verticalSpacing={4}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Unit</Table.Th><Table.Th>Building</Table.Th>
                  <Table.Th ta="right" title="The part of that building's time spent on this unit">Time share</Table.Th>
                  <Table.Th ta="right" title="Training time for one unit with all bonuses">Per unit</Table.Th>
                  <Table.Th ta="right" title={`Units trained in ${period.label}`}>Troops</Table.Th>
                  {RES_NAMES.map((n, i) => <Table.Th key={n} ta="right" style={{ color: RES_COL[i] }}>{n}</Table.Th>)}
                  <Table.Th ta="right">All resources</Table.Th>
                  <Table.Th ta="right" title="Crop these troops eat per hour once trained">Upkeep/h</Table.Th>
                  <Table.Th w={36} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {rows.map((r, i) => {
                  const u = tribe.units[r.unit], c = now[i], places = placesFor(u.b, great);
                  return (
                    <Table.Tr key={r.id}>
                      <Table.Td fw={600}>{u.name}{costMult(r.place) > 1 && <Badge size="xs" variant="light" color="orange" ml={6}>3× cost</Badge>}</Table.Td>
                      <Table.Td>{places.length > 1
                        ? <Select size="xs" w={150} allowDeselect={false} value={r.place} data={places.map(p => ({ value: p, label: PLACE_NAME[p] }))} onChange={v => v && editRow(r.id, { place: v as Place })} />
                        : PLACE_NAME[r.place]}</Table.Td>
                      <Table.Td ta="right"><NumberInput size="xs" w={80} ml="auto" min={0} max={100} suffix="%" allowDecimal={false} value={r.share}
                        onChange={v => editRow(r.id, { share: Math.max(0, Math.min(100, +v || 0)) })} /></Table.Td>
                      <Table.Td ta="right">{c.time == null ? <Text span fz="xs" c="red">not built</Text> : hms(Math.round(c.time))}</Table.Td>
                      <Table.Td ta="right" fw={700}>{fmt(c.n)}</Table.Td>
                      {c.res.map((v, k) => <Table.Td key={k} ta="right">{fmt(v)}</Table.Td>)}
                      <Table.Td ta="right" fw={600}>{fmt(sum4(c.res))}</Table.Td>
                      <Table.Td ta="right">{fmt(c.up)}</Table.Td>
                      <Table.Td><ActionIcon variant="subtle" color="red" size="sm" aria-label={`Remove ${u.name}`} onClick={() => removeRow(r.id)}><IconTrash size={14} /></ActionIcon></Table.Td>
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
              <Table.Tfoot>
                <Table.Tr fw={700}>
                  <Table.Td colSpan={4}>Total in {period.label}</Table.Td>
                  <Table.Td ta="right">{fmt(tot.n)}</Table.Td>
                  {tot.res.map((v, k) => <Table.Td key={k} ta="right">{fmt(v)}</Table.Td>)}
                  <Table.Td ta="right">{fmt(sum4(tot.res))}</Table.Td>
                  <Table.Td ta="right">{fmt(tot.up)}</Table.Td>
                  <Table.Td />
                </Table.Tr>
              </Table.Tfoot>
            </Table>
          </Table.ScrollContainer>
        </>}
      </Card>

      {rows.length > 0 && <Totals rows={rows.map(r => (secs: number) => calc(r, secs))} total={total} />}
    </>
  );
}

const TRIBE_OPTS = [1, 2, 3, 6, 7, 8, 9].map(id => ({ value: String(id), label: tribeOf(id).name }));

/** all four periods side by side: per resource, all resources, troops and upkeep */
function Totals({ rows, total }: { rows: ((secs: number) => Calc)[]; total: (cs: Calc[]) => Omit<Calc, 'time'> }) {
  const per = PERIODS.map(p => ({ p, t: total(rows.map(f => f(p.s))) }));
  const line = (label: string, get: (t: Omit<Calc, 'time'>) => number, color?: string, bold?: boolean) => (
    <Table.Tr key={label} fw={bold ? 700 : undefined}>
      <Table.Td style={{ color }}>{label}</Table.Td>
      {per.map(({ p, t }) => <Table.Td key={p.v} ta="right">{fmt(get(t))}</Table.Td>)}
    </Table.Tr>
  );
  return (
    <Card withBorder>
      <Title order={4} mb="xs">Totals by period</Title>
      <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
        <Table striped tabularNums fz="sm" verticalSpacing={4}>
          <Table.Thead><Table.Tr><Table.Th />{PERIODS.map(p => <Table.Th key={p.v} ta="right">{p.label}</Table.Th>)}</Table.Tr></Table.Thead>
          <Table.Tbody>
            {RES_NAMES.map((n, k) => line(n, t => t.res[k], RES_COL[k]))}
            {line('All resources', t => sum4(t.res), undefined, true)}
            {line('Troops', t => t.n)}
            {line('Crop upkeep per hour', t => t.up)}
          </Table.Tbody>
        </Table>
        <Text fz="xs" c="dimmed">
          Resources needed to keep every building busy for the whole period, with the time shares above. Troops are whole units, so a short period can
          train fewer than its share of a longer one. The upkeep is the crop the trained troops eat each hour once they are all done.
        </Text>
      </SimpleGrid>
    </Card>
  );
}
