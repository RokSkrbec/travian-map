// "Going away?" on the Dashboard: enter how long, and see per village what stops or gets lost before you're back.
import { Badge, Button, Collapse, Group, NumberInput, Stack, Table, Text, TextInput } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useStored } from '../../data/storage';
import { useAccount } from '../account/account';
import { useWorld } from '../../data/worldIndex';
import { ago, fmt, hms, pad, plural } from '../../lib/format';
import type { BVillage, Queue } from '../builder/plan';
import { editBuilder, type BState } from '../builder/state';
import { openVillage } from '../village/open';
import { phoneView } from '../../lib/phone';
import { Section } from './Section';
import { RES_NAMES, type Res4 } from '../recruit/model';
import { isPlace, loadSupply, placeVillages } from '../recruit/supply';
import { loadTrade } from '../trade/model';
import { capOf, freshStock, goingAway, loadStocks, type AwayVillage, type Issue, type Stocks } from './away';
import { QUEUE_NAME, parseSpan, queuesOf } from './model';

export const loadAway = (raw: unknown): { h: number } => ({ h: 8, ...(raw as { h?: number } | null) });
const SHOWN = 6;
/** "now", "14:20", "Sat 14:20" */
export const when = (ms: number, now: number) => { if (ms <= now + 6e4) return 'now'; const d = new Date(ms); return `${d.toDateString() === new Date(now).toDateString() ? '' : d.toLocaleString('en', { weekday: 'short' }) + ' '}${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const some = (r: (number | null)[]) => RES_NAMES.flatMap((n, k) => (r[k] ? [`${fmt(r[k]!)} ${n.toLowerCase()}`] : [])).join(', ');
const names = (l: BVillage[]) => [...new Set(l.map(v => v.name))].join(', ');

function Line({ i, now, need }: { i: Issue; now: number; need: Res4 }) {
  const [label, color, text] = i.k === 'queue' ? [QUEUE_NAME[i.place], 'orange', <>{i.at <= now + 6e4 ? 'is empty' : 'runs dry'}. Add <b>{fmt(i.add)} {i.unit}</b> to last</>]
    : i.k === 'fest' ? ['Celebration', 'grape', <>{i.at <= now + 6e4 ? 'none running' : 'the last one ends'}. Start or queue one</>]
      : i.k === 'full' ? [i.res === 3 ? 'Granary' : 'Warehouse', 'blue', <>full of {RES_NAMES[i.res].toLowerCase()}. Use or send <b>{fmt(i.lost)}</b> first, or it is lost{need[i.res] >= i.lost && ' (the troops to add use that much)'}</>]
        : ['Granary', 'red', <>empty: <b>troops start to starve</b>. Send crop</>];
  return (
    <Group gap={8} wrap="nowrap" align="flex-start">
      <Text fz="sm" w={76} ta="right" style={{ flexShrink: 0, fontVariantNumeric: 'tabular-nums' }} c={i.at <= now + 6e4 ? 'red' : 'dimmed'}>{when(i.at, now)}</Text>
      <Text fz="sm"><Badge size="sm" variant="light" color={color} tt="none" mr={6}>{label}</Badge>{text}</Text>
    </Group>
  );
}

/** plain: without the village name, on its own page */
export function VillageIssues({ x, now, plain }: { x: AwayVillage; now: number; plain?: boolean }) {
  const cost = x.need.some(Boolean), known = x.need.every((n, k) => !n || x.have[k] != null), miss = x.need.map((n, k) => Math.max(0, n - (x.have[k] ?? n))) as Res4;
  return (
    <Stack gap={4}>
      {!plain && (phoneView() ? <Text fw={600} fz="sm">{x.v.name}</Text> : <Button variant="transparent" size="compact-sm" px={0} style={{ alignSelf: 'flex-start' }} title="Open this village" onClick={() => openVillage(x.v.id)}>{x.v.name}</Button>)}
      {x.issues.map((i, k) => <Line key={k} i={i} now={now} need={x.need} />)}
      {cost && <Text fz="xs" c="dimmed" pl={84}>The troops cost {some(x.need)}.{miss.some(Boolean) ? <Text span inherit c="red"> You are short of {some(miss)}.</Text> : known ? ' You have that.' : ''}</Text>}
    </Stack>
  );
}

export function GoingAway({ st }: { st: BState }) {
  const w = useWorld(), speed = w.info.speed || 1, [a, setA] = useStored('away', loadAway), [stocks, setStocks] = useStored('stock', loadStocks), [sup] = useStored('supply', loadSupply), [trd] = useStored('trade', loadTrade);
  const [now, setNow] = useState(Date.now), [full, setFull] = useState(false), [fill, setFill] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => { setNow(Date.now()); }, [st, stocks]);   // a number typed just now is never from the future
  const pid = useAccount().pid ?? undefined, where = useMemo(() => placeVillages(st.v, w.villages, trd, pid), [st, w, trd, pid]);
  const until = now + a.h * 36e5, r = useMemo(() => goingAway(st.v, stocks, sup, trd, where, speed, now, until), [st, stocks, sup, trd, where, speed, now, until]);
  const u = r.unknown, gaps = u.queues.length + u.stock.length, fine = r.ok.filter(v => !u.stock.includes(v) && !u.crop.includes(v) && !u.queues.some(q => q.v === v)), n = r.list.reduce((k, x) => k + x.issues.length, 0);
  return (
    <Section id="away" title="Going away?" line={n ? <><b>{plural(r.list.length, 'village')}</b> to look at before you are back ({when(until, now)})</> : 'What stops or gets lost before you are back'}>
      <Group gap={8} align="center"><NumberInput size="xs" w={120} aria-label="Hours away" suffix={a.h === 1 ? ' hour' : ' hours'} min={0.5} max={72} step={1} decimalScale={1} value={a.h} onChange={x => { const h = Math.max(0.5, Math.min(72, +x || 0.5)); setA(o => ({ ...o, h })); }} />
        <Text fz="sm" c="dimmed">back {when(until, now)}</Text></Group>
      <Stack gap="md" mt="sm">
        {n === 0 ? <Text fz="sm" c={gaps ? 'dimmed' : 'green'} fw={gaps ? undefined : 600}>{gaps ? 'Nothing found with what is known so far.' : 'All good, nothing runs out before you are back.'}</Text>
          : (full ? r.list : r.list.slice(0, SHOWN)).map(x => <VillageIssues key={x.v.id} x={x} now={now} />)}
        {r.list.length > SHOWN && <Button size="compact-xs" variant="subtle" style={{ alignSelf: 'flex-start' }} onClick={() => setFull(x => !x)}>{full ? 'Show fewer' : `Show all ${r.list.length} villages`}</Button>}
        {n > 0 && fine.length > 0 && <Text fz="xs" c="dimmed">Nothing to do in: {names(fine)}.</Text>}
      </Stack>
      <Stack gap={2} mt="sm">
        {u.queues.length > 0 && <Text fz="xs" c="dimmed">Queue times not known: {[...new Set(u.queues.map(q => q.v.name))].map(m => `${m} (${u.queues.filter(q => q.v.name === m).map(q => QUEUE_NAME[q.place].toLowerCase()).join(', ')})`).join(', ')}.</Text>}
        {u.stock.length > 0 && <Text fz="xs" c="dimmed">Storage not checked, no stock from the last 12 hours: {names(u.stock)}.</Text>}
        {u.crop.length > 0 && <Text fz="xs" c="dimmed">Granary not checked, type in the crop per hour under Resources, Supply and crop: {names(u.crop)}.</Text>}
        <Button size="compact-xs" variant="subtle" style={{ alignSelf: 'flex-start' }} aria-expanded={fill} onClick={() => setFill(x => !x)}>{fill ? 'Hide the numbers' : 'Enter queue times and stock'}</Button>
      </Stack>
      <Collapse expanded={fill}>{fill && <Fill list={st.v} stocks={stocks} setStocks={setStocks} now={now} />}</Collapse>
    </Section>
  );
}

/** the numbers the check needs: time left per queue that isn't known, and the stock of each village */
export function Fill({ list, stocks, setStocks, now }: { list: BVillage[]; stocks: Stocks; setStocks: (f: (s: Stocks) => Stocks) => void; now: number }) {
  const setRes = (id: string, k: number, x: string | number) => setStocks(o => {
    const old = o[id], keep = old?.at != null && Date.now() - old.at < 30 * 6e4, res = [0, 1, 2, 3].map(i => (keep ? old?.res?.[i] ?? null : null));   // numbers from different times don't mix
    res[k] = x === '' ? null : Math.max(0, Math.round(+x) || 0);
    return { ...o, [id]: { ...old, res, at: keep ? old!.at : Date.now() } };
  });
  const setCap = (v: BVillage, k: number, x: string | number) => setStocks(o => { const cap = [0, 1].map(i => o[v.id]?.cap?.[i] ?? null); cap[k] = x === '' ? null : Math.max(0, Math.round(+x) || 0); return { ...o, [v.id]: { ...o[v.id], cap: cap.some(n => n != null) ? cap : undefined } }; });
  const queues = list.flatMap(v => queuesOf(v).filter(isPlace).map(place => ({ v, place })));
  const num = (label: string, value: number | null | undefined, ph: string, f: (x: string | number) => void) => <NumberInput size="xs" miw={76} hideControls allowNegative={false} allowDecimal={false} thousandSeparator="," aria-label={label} placeholder={ph} value={value ?? ''} onChange={f} styles={{ input: { textAlign: 'right', paddingInline: 6 } }} />;
  return (
    <Stack gap="md" mt="sm">
      {queues.length > 0 && <div><Text fz="sm" fw={600} mb={4}>Time left in the queues</Text><Group gap="sm" align="flex-end">{queues.map(q => <QueueInput key={`${q.v.id}/${q.place}`} v={q.v} place={q.place} now={now} />)}</Group></div>}
      <div><Text fz="sm" fw={600}>In stock now</Text><Text fz="xs" c="dimmed" mb={4}>Production comes from Resources, Supply and crop. Change the storage sizes if you have more than one warehouse or granary.</Text>
        <Table.ScrollContainer minWidth={640}><Table fz="xs" verticalSpacing={3} horizontalSpacing={6}>
          <Table.Thead><Table.Tr><Table.Th>Village</Table.Th>{RES_NAMES.map(n => <Table.Th key={n} ta="right">{n}</Table.Th>)}<Table.Th ta="right">Warehouse</Table.Th><Table.Th ta="right">Granary</Table.Th><Table.Th>From</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{list.map(v => { const s = stocks[v.id], f = freshStock(s, now), cap = capOf(v, undefined); return (
            <Table.Tr key={v.id}><Table.Td>{v.name}</Table.Td>
              {RES_NAMES.map((n, k) => <Table.Td key={n}>{num(`${n} in stock in ${v.name}`, f?.res[k], '–', x => setRes(v.id, k, x))}</Table.Td>)}
              <Table.Td>{num(`Warehouse size in ${v.name}`, s?.cap?.[0], fmt(cap[0]), x => setCap(v, 0, x))}</Table.Td><Table.Td>{num(`Granary size in ${v.name}`, s?.cap?.[1], fmt(cap[3]), x => setCap(v, 1, x))}</Table.Td>
              <Table.Td c="dimmed" style={{ whiteSpace: 'nowrap' }}>{f ? ago(f.at) : s?.at ? 'too old' : ''}</Table.Td></Table.Tr>); })}</Table.Tbody>
        </Table></Table.ScrollContainer></div>
    </Stack>
  );
}

function QueueInput({ v, place, now }: { v: BVillage; place: Queue; now: number }) {
  const [t, setT] = useState(''), empty = /^0+(:00?)*$/.test(t.trim()), ms = empty ? 0 : parseSpan(t), end = v.train?.[place];
  const save = () => { if (ms == null) return; editBuilder(s => { const x = s.v.find(o => o.id === v.id); if (x) x.train = { ...x.train, [place]: ms ? Date.now() + ms : 0 }; }); setT(''); };
  return (
    <form onSubmit={e => { e.preventDefault(); save(); }}><Group gap={4} align="flex-end" wrap="nowrap">
      <TextInput size="xs" w={150} label={`${v.name}: ${QUEUE_NAME[place].toLowerCase()}`} placeholder={end == null ? '7:30:00, 0 = empty' : end > now ? hms((end - now) / 1000) : 'empty'} value={t} onChange={e => setT(e.currentTarget.value)} error={t.trim() !== '' && ms == null} />
      <Button size="xs" type="submit" variant="default" disabled={ms == null}>Save</Button></Group></form>
  );
}
