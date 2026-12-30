// Supply planner screen: can the account keep its training queues running, which village is short of what, and what to send.
import { ActionIcon, Alert, Badge, Button, Card, Checkbox, Collapse, Group, NumberInput, Popover, Select, SimpleGrid, Stack, Switch, Table, Text, Title } from '@mantine/core';
import { IconPencil, IconTruckDelivery } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { set } from '../../app/store';
import { Page } from '../../components/Page';
import { readStored, useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { fmt, hms } from '../../lib/format';
import type { Queue } from '../builder/plan';
import { editBuilder, loadBuilder } from '../builder/state';
import { queuesOf } from '../dashboard/model';
import { loadTrade } from '../trade/model';
import { ARTIFACTS, HELMETS, PLACE_NAME, RES_NAMES, tribeOf, type Place, type Res4 } from './model';
import { CropCard } from './CropCard';
import { covered, isPlace, kindOf, planSupply, type QueueCost, type Send, loadSupply, type SupplySettings, type VPlan, type VSupply } from './supply';

const RES_COL = ['#a0703c', '#c0603a', '#8a8f99', '#d8b43a'];
const PLACES = Object.keys(PLACE_NAME) as Place[];
const sum = (r: Res4) => r[0] + r[1] + r[2] + r[3], n0 = (n: number) => fmt(Math.round(n) || 0);
const signed = (n: number) => `${Math.round(n) > 0 ? '+' : Math.round(n) < 0 ? '−' : ''}${fmt(Math.abs(Math.round(n)))}`;
const pct = (x: number) => `${Math.floor(x * 100 + 1e-9)}%`;
const helmets = HELMETS.map(h => ({ value: String(h), label: h ? `${h}% faster` : 'None' }));
const shortOf = (r: Res4) => RES_NAMES.flatMap((n, k) => (r[k] <= -1 ? [`${n0(-r[k])} ${n.toLowerCase()}`] : []));

export function SupplyPage() {
  const [s, setS] = useStored('supply', loadSupply);
  return (
    <Page title="Supply and crop" note="can your villages pay for training without a break, and what to send where · kept in this browser only" maw={1500}>
      <Stack gap="md"><SupplyPlanner s={s} setS={setS} /></Stack>
    </Page>
  );
}

function SupplyPlanner({ s, setS }: { s: SupplySettings; setS: (f: (o: SupplySettings) => SupplySettings) => void }) {
  const w = useWorld(), speed = w.info.speed || 1, [st] = useStored('builder', loadBuilder), [trd] = useStored('trade', loadTrade), [more, setMore] = useState(false);
  const pid = readStored<{ pid?: number } | null>('watch', null)?.pid;
  const plan = useMemo(() => planSupply(st.v, s, w.villages, trd, speed, pid), [st, s, w, trd, speed, pid]);
  const up = (p: Partial<SupplySettings>) => setS(o => ({ ...o, ...p }));
  const edit = (id: string, f: (v: VSupply) => VSupply) => setS(o => ({ ...o, v: { ...o.v, [id]: f(o.v[id] ?? {}) } }));

  if (readStored<unknown>('builder', null) == null) return (
    <Alert title="No villages yet">
      <Text fz="sm" mb="sm">This view works with the villages in the build plans: their role, military buildings and resource fields. Add them there first.</Text>
      <Button size="xs" onClick={() => set({ page: 'build' })}>Open the build plans</Button>
    </Alert>
  );
  const training = plan.list.filter(p => p.queues.length), rest = plan.list.filter(p => !p.queues.length), names = st.v.map(v => ({ value: v.id, label: v.name }));
  const hasRoutes = Object.keys(trd.v).length > 0;
  return <>
    <Card withBorder>
      <Group gap="lg" wrap="wrap">
        <Switch size="sm" label="+25% production bonus is on" checked={s.gold} onChange={e => up({ gold: e.currentTarget.checked })} title="The gold bonus, for all four resources. Only changes the estimates, not what you typed in" />
        <Switch size="sm" label="Count my trade routes" checked={s.routes && hasRoutes} disabled={!hasRoutes} onChange={e => up({ routes: e.currentTarget.checked })} title={hasRoutes ? 'The routes saved under Trade routes that are switched on' : 'No routes are saved under Trade routes'} />
        <Button size="compact-sm" variant="subtle" onClick={() => setMore(x => !x)} aria-expanded={more}>{more ? 'Hide' : 'Helmet, artifact, alliance bonus'}</Button>
      </Group>
      <Collapse expanded={more}>
        <Group gap="sm" align="flex-end" mt="sm">
          <Select size="xs" w={180} label="Hero with helmet in" clearable placeholder="Nowhere" data={names} value={s.helm.at || null} onChange={at => up({ helm: { ...s.helm, at: at ?? '' } })} />
          {s.helm.at && <>
            <Select size="xs" w={130} label="Barracks helmet" allowDeselect={false} data={helmets} value={String(s.helm.inf)} onChange={x => up({ helm: { ...s.helm, inf: +(x ?? 0) } })} />
            <Select size="xs" w={130} label="Stable helmet" allowDeselect={false} data={helmets} value={String(s.helm.cav)} onChange={x => up({ helm: { ...s.helm, cav: +(x ?? 0) } })} />
          </>}
          <Select size="xs" w={240} label="Trainer's Talent artifact" allowDeselect={false} data={ARTIFACTS.map(a => ({ value: String(a.v), label: a.label }))} value={String(s.art)} onChange={x => up({ art: +(x ?? 1) })} />
          {s.art < 1 && <Select size="xs" w={180} label="Artifact works in" clearable placeholder="All villages" data={names} value={s.artAt || null} onChange={x => up({ artAt: x ?? '' })} />}
          <Select size="xs" w={170} label="Alliance recruitment" allowDeselect={false} data={[0, 1, 2, 3, 4, 5].map(l => ({ value: String(l), label: l ? `Level ${l} (${2 * l}% faster)` : 'None' }))} value={String(s.ally)} onChange={x => up({ ally: +(x ?? 0) })} />
        </Group>
      </Collapse>
    </Card>

    {!training.length ? <Alert title="No queues to keep full">Pick them with the pencil on a village below. Offence and defence villages get theirs on their own once their military buildings are set in the build plans.</Alert> : <>
      <Account plan={plan} />
      <Sends plan={plan} training={training} hasRoutes={hasRoutes && s.routes} />
    </>}
    <CropCard plans={plan.list} s={s} speed={speed} setDays={days => up({ days })} />
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">{[...training, ...rest].map(p => <VillageCard key={p.v.id} p={p} s={s.v[p.v.id] ?? {}} edit={f => edit(p.v.id, f)} />)}</SimpleGrid>
    <Text fz="xs" c="dimmed">
      Grey production numbers are estimates from the levels in the build plans; they leave out oases and the hero, and the crop your troops eat. Type in the numbers from the game to replace them, crop as the game shows it.
      A village with only an estimate for crop is never asked to send crop. Buildings, celebrations and the hospital are not counted, so leave something over for them.
    </Text>
  </>;
}

function Account({ plan }: { plan: ReturnType<typeof planSupply> }) {
  const c = covered(plan), have = plan.make.map((n, k) => n + plan.route[k]) as Res4, over = have.map((n, k) => n - plan.cost[k]) as Res4;
  const spare = c.cropKnown ? over : over.slice(0, 3), most = spare.indexOf(Math.max(...spare)), least = over.indexOf(Math.min(...over)), row = (label: string, r: Res4, f = n0, bold = false) => (
    <Table.Tr fw={bold ? 700 : undefined}><Table.Td>{label}</Table.Td>{r.map((n, k) => <Table.Td key={k} ta="right" c={bold && n <= -1 ? 'red' : undefined}>{f(n)}</Table.Td>)}<Table.Td ta="right" visibleFrom="xs">{f(sum(r))}</Table.Td></Table.Tr>);
  return (
    <Card withBorder>
      <Title order={4}>{c.asIs >= 1 ? 'You can keep every queue running' : `Your resources keep the queues running ${pct(c.asIs)} of the time`}</Title>
      <Text fz="sm" c="dimmed">
        {c.asIs >= 1 ? 'All villages together make enough of every resource.'
          : c.swapped > c.asIs + 0.01 && over[most] > 0 ? `${RES_NAMES[least]} is what holds you back. Swapping what you have over at the NPC merchant (${RES_NAMES[most].toLowerCase()} most of all) brings it to ${pct(c.swapped)}.`
            : c.cropKnown ? 'Swapping resources would not help. Fewer queues or cheaper units would.'
              : `${RES_NAMES[least]} is what holds you back. Type in the crop of every village below to see how far swapping spare crop at the NPC merchant gets you.`}
      </Text>
      <Table mt="xs" fz={{ base: 'xs', sm: 'sm' }} tabularNums verticalSpacing={4} horizontalSpacing={6} maw={720}>
        <Table.Thead><Table.Tr><Table.Th>Per hour</Table.Th>{RES_NAMES.map((n, k) => <Table.Th key={n} ta="right" style={{ color: RES_COL[k] }}>{n}</Table.Th>)}<Table.Th ta="right" visibleFrom="xs">All</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{row('Made', plan.make)}{plan.route.some(n => Math.abs(n) >= 1) && row('From and to others', plan.route, signed)}{row('Troops cost', plan.cost)}{row('Left', over, signed, true)}</Table.Tbody>
      </Table>
    </Card>
  );
}

function Sends({ plan, training, hasRoutes }: { plan: ReturnType<typeof planSupply>; training: VPlan[]; hasRoutes: boolean }) {
  const short = training.filter(p => shortOf(p.left).length), still = training.filter(p => sum(p.after.map(n => Math.min(0, n)) as Res4) <= -10);
  return (
    <Card withBorder>
      <Title order={4}>What to send every hour</Title>
      <Text fz="sm" c="dimmed">{!short.length ? `No village is short${hasRoutes ? ' with the trade routes you have' : ''}: nothing to send.`
        : plan.sends.length ? `${hasRoutes ? 'On top of the trade routes you have. ' : ''}From villages with something over to the nearest ones that are short.` : 'No village has anything over that would help.'}</Text>
      {plan.sends.length > 0 && <Table.ScrollContainer minWidth={620}><Table fz="sm" tabularNums verticalSpacing={6}>
        <Table.Thead><Table.Tr><Table.Th>From</Table.Th><Table.Th>To</Table.Th>{RES_NAMES.map((n, k) => <Table.Th key={n} ta="right" style={{ color: RES_COL[k] }}>{n}</Table.Th>)}<Table.Th ta="right">One way</Table.Th><Table.Th ta="right" title="Merchants this keeps busy when it leaves every hour, the way back included">Merchants</Table.Th></Table.Tr></Table.Thead>
        <Table.Tbody>{plan.sends.map((x: Send) => (
          <Table.Tr key={`${x.from.v.id}/${x.to.v.id}`}><Table.Td>{x.from.v.name}</Table.Td><Table.Td>{x.to.v.name}</Table.Td>{x.res.map((n, k) => <Table.Td key={k} ta="right" c={n ? undefined : 'dimmed'}>{n ? fmt(n) : '–'}</Table.Td>)}
            <Table.Td ta="right" title={`${x.dist.toFixed(1)} fields`}>{hms(x.t * 3600)}</Table.Td><Table.Td ta="right" title={`${fmt(x.from.cap)} per merchant`}>{x.merchants} of {x.from.merchants}</Table.Td></Table.Tr>))}</Table.Tbody>
      </Table></Table.ScrollContainer>}
      {still.length > 0 && <Text fz="sm" mt="xs"><Text span inherit fw={600} c="red">Still short per hour: </Text>{still.map(p => `${p.v.name} (${shortOf(p.after).join(', ')})`).join(' · ')}.{plan.noRoom ? ' Some villages have more to give, but not enough free merchants: a higher marketplace or trade office helps.' : ''}</Text>}
      {plan.lost.length > 0 && <Text fz="sm" c="dimmed" mt="xs">Not found on the map by name, so left out of the sends: {plan.lost.join(', ')}. The name in the build plan has to match the game; pasting the village under Trade routes also works.</Text>}
    </Card>
  );
}

function VillageCard({ p, s, edit }: { p: VPlan; s: VSupply; edit: (f: (v: VSupply) => VSupply) => void }) {
  const q = queuesOf(p.v), short = shortOf(p.left), fixed = short.length > 0 && !shortOf(p.after).length;
  const setProd = (k: number, x: string | number) => edit(o => { const prod = [0, 1, 2, 3].map(i => o.prod?.[i] ?? null); prod[k] = x === '' || !Number.isFinite(+x) ? null : Math.round(+x); return { ...o, prod: prod.some(n => n != null) ? prod : undefined, at: k === 3 ? (prod[3] == null ? undefined : Date.now()) : o.at }; });
  const pick = (a: string[]) => editBuilder(st => { const v = st.v.find(x => x.id === p.v.id); if (v) v.queue = [...PLACES.filter(x => a.includes(x)), ...(queuesOf(v).includes('h') ? ['h' as Queue] : [])]; });
  const row = (label: string, r: Res4, f: (n: number) => string, bold = false) => <Table.Tr fw={bold ? 700 : undefined}><Table.Td>{label}</Table.Td>{r.map((n, k) => <Table.Td key={k} ta="right" c={bold && n <= -1 ? 'red' : undefined}>{f(n)}</Table.Td>)}</Table.Tr>;
  return (
    <Card withBorder p="sm">
      <Group justify="space-between" wrap="nowrap" mb={6}>
        <Text fw={600} truncate>{p.v.name}</Text>
        <Group gap={6} wrap="nowrap">
          {p.queues.length > 0 && <Badge variant="light" tt="none" miw="max-content" color={!short.length ? 'green' : fixed ? 'blue' : 'red'} leftSection={fixed ? <IconTruckDelivery size={12} /> : undefined}>{!short.length ? 'Pays for itself' : fixed ? 'Fine with the sends' : 'Short'}</Badge>}
          <Popover position="bottom-end" withArrow shadow="md">
            <Popover.Target><ActionIcon size="sm" variant="subtle" color="gray" aria-label={`Choose the queues for ${p.v.name}`}><IconPencil size={14} /></ActionIcon></Popover.Target>
            <Popover.Dropdown><Checkbox.Group label="Keep these queues full" description="Also changes Home" value={q.filter(isPlace)} onChange={pick}>
              <Stack gap={6} mt={6}>{PLACES.map(x => <Checkbox key={x} size="xs" value={x} label={PLACE_NAME[x]} />)}</Stack></Checkbox.Group></Popover.Dropdown>
          </Popover>
        </Group>
      </Group>
      <Stack gap={4} mb={6}>
        {!p.queues.length && <Text fz="sm" c="dimmed">No troops trained here</Text>}
        {p.queues.map((c: QueueCost) => (
          <Group key={c.place} gap={6} wrap="wrap">
            <Text fz="xs" c="dimmed" w={90}>{PLACE_NAME[c.place]}</Text>
            <Select size="xs" w={170} allowDeselect={false} aria-label={`Unit in the ${PLACE_NAME[c.place].toLowerCase()} of ${p.v.name}`} value={c.unit} data={tribeOf(+p.v.tribe).units.filter(u => u.b === kindOf(c.place)).map(u => u.name)}
              onChange={x => x && edit(o => ({ ...o, units: { ...o.units, [c.place]: x } }))} />
            {(c.place === 'gb' || c.place === 'gs') ? <NumberInput size="xs" w={92} prefix="level " min={1} max={20} clampBehavior="strict" allowDecimal={false} aria-label={`Level of the ${PLACE_NAME[c.place].toLowerCase()} in ${p.v.name}`} value={c.lvl}
              onChange={x => { const l = Math.max(1, Math.min(20, +x || 1)), k = c.place as 'gb' | 'gs'; edit(o => ({ ...o, great: { ...o.great, [k]: l } })); }} />
              : <Text fz="xs" c={c.lvl ? 'dimmed' : 'red'}>{c.lvl ? `level ${c.lvl}` : 'not built'}</Text>}
            {c.lvl > 0 && <Text fz="xs">{n0(c.perDay)} a day</Text>}
          </Group>))}
      </Stack>
      <Table fz="xs" tabularNums verticalSpacing={3} horizontalSpacing={4} layout="fixed">
        <Table.Thead><Table.Tr><Table.Th w="24%">Per hour</Table.Th>{RES_NAMES.map((n, k) => <Table.Th key={n} ta="right" style={{ color: RES_COL[k] }}>{n}</Table.Th>)}</Table.Tr></Table.Thead>
        <Table.Tbody>
          <Table.Tr><Table.Td>Made</Table.Td>{p.make.map((n, k) => <Table.Td key={k}><NumberInput size="xs" hideControls thousandSeparator="," allowDecimal={false} allowNegative={k === 3} placeholder={fmt(n)} value={s.prod?.[k] ?? ''}
            aria-label={`${RES_NAMES[k]} made per hour in ${p.v.name}`} title={p.typed[k] ? 'Clear it to go back to the estimate' : 'Estimate. Type the number from the game'} onChange={x => setProd(k, x)} styles={{ input: { textAlign: 'right', paddingInline: 6 } }} /></Table.Td>)}</Table.Tr>
          {p.route.some(n => Math.abs(n) >= 1) && row('Trade routes', p.route, signed)}
          {p.queues.length > 0 && row('Troops cost', p.cost, n0)}
          {row('Left', p.left, signed, true)}
        </Table.Tbody>
      </Table>
    </Card>
  );
}
