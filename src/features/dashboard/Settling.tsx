// "Settling the next village": the four things it needs side by side, when each is ready, the latest moment to start, and the spot.
import { Badge, Button, Card, Group, NumberInput, Select, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconCheck, IconClock, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { gotoXY } from '../../app/store';
import { XYInput } from '../../components/XYInput';
import { readStored, useStored, writeStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { dist, fmt, hms, pad, plural } from '../../lib/format';
import { onMap } from '../../lib/xy';
import type { Res } from '../builder/cost';
import { bName, newVillage } from '../builder/plan';
import { editBuilder, type BState } from '../builder/state';
import { RES_NAMES } from '../recruit/model';
import { estimate, loadSupply, placeVillages } from '../recruit/supply';
import { loadTrade } from '../trade/model';
import { capOf, freshStock, loadStocks } from './away';
import { ahead, cpNeed, loadCp, reach } from './cp';
import { span } from './NextVillage';
import { SETTLERS, loadSettle, prepare, quickest, readyIn, slotsAt, walkHours } from './settle';

const when = (t: number, now: number) => { if (t <= now + 6e4) return 'now'; const d = new Date(t); return `${d.toDateString() === new Date(now).toDateString() ? 'today' : `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}`}, ${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const res = (r: number[]) => RES_NAMES.flatMap((n, k) => (r[k] >= 1 ? [`${fmt(Math.ceil(r[k]))} ${n.toLowerCase()}`] : [])).join(', ');

function Item({ state, title, slow, children }: { state: 'ok' | 'wait' | 'bad'; title: string; slow?: boolean; children: ReactNode }) {
  const [color, Icon] = state === 'ok' ? ['green', IconCheck] as const : state === 'wait' ? ['orange', IconClock] as const : ['red', IconX] as const;
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      <ThemeIcon size={22} radius="xl" variant="light" color={color} aria-label={state === 'ok' ? 'done' : state === 'wait' ? 'not yet' : 'problem'}><Icon size={14} /></ThemeIcon>
      <div style={{ flex: 1, minWidth: 0 }}><Group gap={6}><Text fz="sm" fw={600}>{title}</Text>{slow && <Badge size="xs" color="orange" variant="light" tt="none">holds you back</Badge>}</Group>{children}</div>
    </Group>
  );
}

export function Settling({ st }: { st: BState }) {
  const w = useWorld(), speed = w.info.speed || 1, [s, setS] = useStored('settle', loadSettle), [cp] = useStored('cp', loadCp), [stocks] = useStored('stock', loadStocks), [sup] = useStored('supply', loadSupply), [trd] = useStored('trade', loadTrade);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
  const pid = readStored<{ pid?: number } | null>('watch', null)?.pid, where = useMemo(() => placeVillages(st.v, w.villages, trd, pid), [st, w, trd, pid]);
  const all = useMemo(() => st.v.map(v => {
    const est = estimate(v, speed, sup.gold, where.get(v.id)?.pop ?? 0), make = est.map((n, k) => sup.v[v.id]?.prod?.[k] ?? n), f = freshStock(stocks[v.id], now), cap = capOf(v, stocks[v.id]);
    return prepare(v, s, speed, f && f.res.map((n, k) => (n == null ? null : Math.max(0, Math.min(cap[k], n + (make[k] * (now - f.at)) / 36e5)))), make);
  }), [st, s, speed, sup, stocks, where, now]);
  const p = all.find(x => x.v.id === s.from) ?? quickest(all)!, id = p.v.id, home = where.get(id), name = bName(p.house, +p.v.tribe);

  // villages owned: the builder may not have all of them, the map may be a day behind
  const me = home?.pid ?? pid ?? [...where.values()][0]?.pid, own = Math.max(st.v.length, me == null ? 0 : w.villages.filter(v => v.pid === me).length);
  const a = ahead(cp, st.v, speed, now), need = cpNeed(own + 1, speed), cpAt = cp.total == null || need == null ? null : reach({ ...cp, total: a.cp, at: a.t }, a.day, a.js, need, a.t);
  const work = p.buildMs + p.trainMs, stuck = p.target == null, parts: [string, number][] = [['cp', cpAt == null ? 0 : cpAt - now], ['work', stuck ? 0 : work], ['res', p.resMs ?? 0]];
  const ready = Math.max(0, ...parts.map(x => x[1])), slow = ready > 6e4 ? parts.find(x => x[1] === ready)![0] : '', start = cpAt == null ? null : cpAt - work;
  const spot = s.xy && onMap(s.xy) ? s.xy : null, taken = spot && w.villageAt(spot.x, spot.y), far = spot && home ? dist(spot, home) : null, walk = far == null ? null : walkHours(far, speed) * 36e5;
  const day = w.h.dates.at(-1);

  const put = (k: 'used' | 'settlers', x: string | number, max: number) => { const n = Math.max(0, Math.min(max, Math.round(+x || 0))); setS(o => ({ ...o, [k]: { ...o[k], [id]: n } })); };
  const founded = () => {
    const was = s, v = { ...newVillage(`New village ${own + 1}`), tribe: p.v.tribe, role: 'sup' as const };
    editBuilder(b => { b.v.push(v); });
    setS(o => ({ ...o, from: '', xy: null, used: { ...o.used, [id]: (o.used[id] ?? 0) + 1 }, settlers: { ...o.settlers, [id]: 0 } }));
    notifications.show({ id: 'founded', autoClose: 10000, color: 'green', message: (
      <Group justify="space-between" wrap="nowrap"><Text fz="sm">{v.name} is in the Village builder. Give it its real name there.</Text>
        <Button size="compact-xs" variant="default" onClick={() => { editBuilder(b => { b.v = b.v.filter(x => x.id !== v.id); }); writeStored('settle', was); notifications.hide('founded'); }}>Undo</Button></Group>) });
  };

  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-end" gap="sm">
        <div><Title order={4}>Settling village {own + 1}</Title>
          <Text fz="sm">{stuck ? 'No free slot can open in this village: pick another one.' : <>{ready <= 6e4 ? <b>Everything known is ready</b> : <>Settlers can leave <b>{when(now + ready, now)}</b> at the earliest</>}
            {walk != null && !taken && <>, and arrive {when(now + ready + walk, now)}</>}.</>}</Text></div>
        {st.v.length > 1 && <Select size="xs" w={210} label="Settlers from" clearable placeholder={`Quickest: ${p.v.name}`} data={all.map(x => ({ value: x.v.id, label: x.v.name }))} value={s.from && p.v.id === s.from ? s.from : null} onChange={x => setS(o => ({ ...o, from: x ?? '' }))} />}
      </Group>
      {start != null && !stuck && work > 0 && ready > 6e4 && <Text fz="sm" mt={4} c={start < now ? 'orange' : undefined}>{start < now ? `Start now: building and training take ${span(work)}, longer than the culture points.` : <>Start {p.buildMs ? `the ${name.toLowerCase()}` : 'training'} by <b>{when(start, now)}</b> to be ready when the culture points are.</>}</Text>}
      <Stack gap="sm" mt="sm">
        <Item state={cpAt != null && cpAt <= now + 6e4 ? 'ok' : 'wait'} title="Culture points" slow={slow === 'cp'}>
          <Text fz="sm" c="dimmed">{need == null ? 'No official list for this many villages.' : cp.total == null ? 'Enter your culture points under Next village slots.' : cpAt == null ? 'No date without culture points a day.' : cpAt <= now + 6e4 ? `Enough for village ${own + 1}.` : `${fmt(need)} needed, there ${when(cpAt, now)}.`}</Text></Item>
        <Item state={stuck ? 'bad' : p.buildMs ? 'wait' : 'ok'} title={`${name} in ${p.v.name}`} slow={slow === 'work' && p.buildMs >= p.trainMs}>
          <Text fz="sm" c="dimmed">{stuck ? `All ${slotsAt(p.house, 20)} slots of this ${name.toLowerCase()} are used.` : p.buildMs ? `Level ${p.lvl} now, ${p.target} opens a slot: ${hms(p.buildMs / 1000)} of building, ${res(p.buildCost)}.${(+p.v.b.mb || 0) < 5 && !p.lvl ? ' Needs main building 5 first.' : ''}` : `Level ${p.lvl}, a slot is free.`}</Text>
          <NumberInput mt={4} size="xs" w={190} label="Villages founded from here" min={0} max={3} allowDecimal={false} value={s.used[id] ?? 0} onChange={x => put('used', x, 3)} /></Item>
        <Item state={p.left ? 'wait' : 'ok'} title="Settlers" slow={slow === 'work' && p.trainMs > p.buildMs}>
          <Text fz="sm" c="dimmed">{p.left ? `${plural(p.left, 'more settler')}: ${hms(p.trainMs / 1000)} of training${p.buildMs ? ' after that' : ''}, ${res(p.trainCost)}.` : 'All three are trained.'}</Text>
          <NumberInput mt={4} size="xs" w={190} label="Trained already" min={0} max={SETTLERS} allowDecimal={false} value={s.settlers[id] ?? 0} onChange={x => put('settlers', x, SETTLERS)} /></Item>
        <Item state={p.short.length && !p.short.some(Boolean) ? 'ok' : 'wait'} title="Resources" slow={slow === 'res'}>
          <Text fz="sm" c="dimmed">{res(p.cost as Res)} in all, with 750 of each to found it. {!p.short.length ? `Enter the stock of ${p.v.name} under Going away? to see what is missing.` : !p.short.some(Boolean) ? 'You have that.' : `Missing: ${res(p.short)}${p.resMs == null ? '; this village alone never gets there' : `, there ${when(now + p.resMs, now)} from its own production`}.`}</Text></Item>
        <Item state={!spot ? 'wait' : taken ? 'bad' : 'ok'} title="The spot">
          <Text fz="sm" c="dimmed">{!spot ? 'Enter where you want to settle; it is checked against the map every day.' : taken ? <Text span inherit c="red">Taken: there is a village at {spot.x}|{spot.y}. Pick another spot.</Text>
            : `No village at ${spot.x}|${spot.y} on the latest map${day ? ` (file of ${day})` : ''}${far == null ? '' : `, ${far.toFixed(1)} fields away, ${hms(walk! / 1000)} on foot`}. The map can't tell whether it is an oasis.`}</Text>
          <Group gap="xs" mt={4}><XYInput value={s.xy} onChange={xy => setS(o => ({ ...o, xy }))} />{spot && <Button size="compact-xs" variant="subtle" onClick={() => gotoXY(w, spot.x, spot.y)}>Show on map</Button>}</Group></Item>
      </Stack>
      <Group mt="sm" gap="sm"><Button size="xs" variant="default" disabled={stuck || p.left > 0} onClick={founded}>It is founded</Button><Text fz="xs" c="dimmed" style={{ flex: 1, minWidth: 200 }}>Adds it to the Village builder and starts the next checklist. Times assume you build and train without a break.</Text></Group>
      {readyIn(p) === Infinity && all.length > 1 && all.every(x => x.target == null) && <Text fz="xs" c="dimmed" mt={4}>No village has a slot left.</Text>}
    </Card>
  );
}
