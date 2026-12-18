// Trade routes: paste a village's Marketplace → Trade routes page; see what each village ships and receives,
// every route with its start times (switch single ones off), the next arrival, and the merchants on the map.
import {
  Alert, Badge, Box, Button, Card, Checkbox, ColorSwatch, Group, Paper, SegmentedControl, SimpleGrid, Stack, Stat, Switch, Table, Text, Textarea, Title,
} from '@mantine/core';
import { IconMap } from '@tabler/icons-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { set } from '../../app/store';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { askConfirm } from '../../lib/confirm';
import { fmt, hms, plural, xyKey } from '../../lib/format';
import { RES, active, clockOf, groupKey, hm, loadTrade, nextArrival, parseTrade, startTimes, sum4, trips, type TradeData, type TradeRow } from './model';

const useNow = (ms: number) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
};

export function TradeTab() {
  const w = useWorld();
  const [trd, setTrd] = useStored('trade', loadTrade);
  const [text, setText] = useState(''), [msg, setMsg] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);
  const [sel, setSel] = useState(''), [open, setOpen] = useState<Set<string>>(new Set());
  const now = useNow(1000), { clock } = clockOf(trd.tz);
  const byXY = useMemo(() => new Map(w.villages.map(v => [xyKey(v.x, v.y), v])), [w]);
  const edit = (f: (t: TradeData) => void) => setTrd(t => { const n = structuredClone(t); f(n); return n; });

  const read = (txt: string) => {
    const res = parseTrade(txt);
    if (!res.routes.length) { setMsg({ kind: 'err', text: 'No trade routes found. Open Marketplace → Trade routes in the game, press ⌘A / Ctrl+A, copy and paste the whole page.' }); return; }
    const sk = res.own[res.src];
    if (!sk) { setMsg({ kind: 'err', text: "Couldn't tell which village these routes are from. Copy the whole page, including the village list on the right (⌘A / Ctrl+A)." }); return; }
    const me = byXY.get(sk), lost: string[] = [];
    for (const r of res.routes) {
      r.to = res.own[r.name] || null;
      if (!r.to) {   // not one of your villages: find it on the map by name (yours first)
        const c = w.villages.filter(v => v.name === r.name), mine = me ? c.filter(v => v.player === me.player) : [];
        const v = (mine.length === 1 ? mine : c.length === 1 ? c : [])[0];
        if (v) r.to = xyKey(v.x, v.y); else lost.push(r.name);
      }
    }
    edit(t => {
      if (res.tz != null) t.tz = res.tz;
      const first = !Object.keys(t.v).length, was = new Set<string>();   // keep what was switched off
      for (const r of t.v[sk]?.routes ?? []) for (const row of r.rows) if (row[6]) was.add(r.name + '@' + row[4]);
      for (const r of res.routes) for (const row of r.rows) if (was.has(r.name + '@' + row[4])) row[6] = 1;
      t.v[sk] = { name: res.src, at: Date.now(), routes: res.routes };
      if (first) t.map = 1;
    });
    const n = res.routes.reduce((s, r) => s + r.rows.length, 0);
    setMsg({ kind: lost.length ? 'warn' : 'ok', text: `${res.src} (${sk}): read ${plural(res.routes.length, 'route')} with ${n} deliveries a day.`
      + (lost.length ? ` Not found on the map: ${lost.join(', ')} (no line drawn for ${lost.length > 1 ? 'them' : 'it'}).` : '') });
    setText('');
  };

  const srcs = Object.keys(trd.v), day = trd.per === 'd', F = day ? 1 : 1 / 24, PER = day ? 'per day' : 'per hour';
  const nameOf = (k: string) => {
    if (trd.v[k]) return trd.v[k].name;
    for (const sk in trd.v) for (const r of trd.v[sk].routes) if (r.to === k) return r.name;
    return byXY.get(k)?.name ?? k;
  };

  // per village: what arrives and what leaves
  const { byVil, deliveries, all } = useMemo(() => {
    const byVil = new Map<string, { in: number[]; out: number[]; nIn: number; nOut: number }>();
    const at = (k: string) => { if (!byVil.has(k)) byVil.set(k, { in: [0, 0, 0, 0], out: [0, 0, 0, 0], nIn: 0, nOut: 0 }); return byVil.get(k)!; };
    let deliveries = 0; const all = [0, 0, 0, 0];
    for (const sk of Object.keys(trd.v)) for (const r of trd.v[sk].routes) {
      const on = r.rows.filter(active); if (!on.length) continue;
      const s = sum4(on), a = at(sk), b = at(r.to || '?' + r.name);
      for (let k = 0; k < 4; k++) { a.out[k] += s[k] * F; b.in[k] += s[k] * F; all[k] += s[k] * F; }
      a.nOut++; b.nIn++; deliveries += on.length;
    }
    return { byVil, deliveries, all };
  }, [trd, F]);
  const road = trips(trd, now), merch = road.reduce((s, t) => s + t.row[5], 0);
  const total = (x: number[]) => x[0] + x[1] + x[2] + x[3];
  const keys = [...byVil.keys()].sort((a, b) => { const A = byVil.get(a)!, B = byVil.get(b)!; return total(B.in) - total(A.in) || total(B.out) - total(A.out) || nameOf(a).localeCompare(nameOf(b)); });
  const selOk = !sel || srcs.includes(sel) || srcs.some(sk => trd.v[sk].routes.some(r => (r.to || '?' + r.name) === sel));
  const narrow = selOk ? sel : '';

  const goMap = () => {
    edit(t => { t.map = 1; });
    const pts: string[] = []; for (const sk in trd.v) { pts.push(sk); for (const r of trd.v[sk].routes) if (r.to) pts.push(r.to); }
    set({ tab: 'map', ...(pts.length ? { viewReq: { kind: 'fit', keys: pts } } : {}) });
  };
  const setRows = (sk: string, ri: number, pick: (row: TradeRow) => boolean, on: boolean) => edit(t => {
    for (const x of t.v[sk].routes[ri].rows) if (pick(x)) { if (on) x.length = Math.min(x.length, 6); else x[6] = 1; }
  });

  const ResHead = () => <>{RES.map(([n, c]) => <Table.Th key={n} ta="right"><Group gap={4} justify="flex-end" wrap="nowrap"><ColorSwatch color={c} size={8} />{n}</Group></Table.Th>)}<Table.Th ta="right">Total</Table.Th></>;
  const ResCells = ({ a }: { a: number[] }) => <>{a.map((n, k) => <Table.Td key={k} ta="right" c={n ? undefined : 'dimmed'}>{n ? fmt(Math.round(n)) : '–'}</Table.Td>)}<Table.Td ta="right" fw={600}>{fmt(Math.round(total(a)))}</Table.Td></>;

  return (
    <Stack gap="md" p="md" maw={1500} mx="auto">
      <Group justify="space-between" wrap="wrap">
        <Group gap="sm" align="baseline"><Title order={2}>Trade routes</Title><Text fz="sm" c="dimmed">from the game's Trade routes pages you paste · kept in this browser only</Text></Group>
        <Group gap={8}>
          <SegmentedControl size="xs" value={day ? 'd' : 'h'} onChange={v => edit(t => { t.per = v as 'h' | 'd'; })} data={[{ value: 'h', label: 'Per hour' }, { value: 'd', label: 'Per day' }]} />
          <Switch size="xs" label="Show on map" checked={!!trd.map} onChange={e => { const on = e.currentTarget.checked; edit(t => { t.map = on ? 1 : 0; }); }} title="Draw the routes and the merchants on the road on the Map tab" />
          <Button size="xs" variant="default" leftSection={<IconMap size={14} />} onClick={goMap} title="Open the Map tab zoomed to your routes">Go to map</Button>
          <Button size="xs" variant="subtle" color="red" disabled={!srcs.length} title="Forget all pasted trade routes"
            onClick={async () => { if (await askConfirm('Forget all pasted trade routes in this browser?', { ok: 'Forget all' })) { edit(t => { t.v = {}; }); setSel(''); setMsg(null); } }}>Clear all</Button>
        </Group>
      </Group>

      <Card withBorder>
        <Group gap="sm" align="baseline" mb={4}><Title order={4}>Paste a village's trade routes</Title><Text fz="xs" c="dimmed">one village per paste · pasting a village again replaces its routes</Text></Group>
        <Text fz="sm" c="dimmed">In the game open the <b>Marketplace → Trade routes</b> of a village, select the whole page (<b>⌘A</b> / <b>Ctrl+A</b>), copy it and paste it below. The village list on the right of the page is needed to know where each village is. Nothing is sent anywhere.</Text>
        <Textarea mt="xs" autosize minRows={3} maxRows={8} placeholder={'To: …\nTravel time: 01:12:29h\n…'} value={text} onChange={e => setText(e.currentTarget.value)}
          onPaste={e => { const t = e.clipboardData.getData('text'); if (t) { e.preventDefault(); read(t); } }} />
        <Group mt={6}><Button size="xs" onClick={() => read(text)}>Read trade routes</Button></Group>
        {msg && <Alert mt="sm" p="xs" color={msg.kind === 'ok' ? 'green' : msg.kind === 'warn' ? 'orange' : 'red'} withCloseButton onClose={() => setMsg(null)}>{msg.text}</Alert>}
      </Card>

      {!srcs.length ? <Text c="dimmed" ta="center" py="lg">No trade routes yet. Paste a village's Trade routes page above.</Text> : <>
        <SimpleGrid cols={{ base: 2, sm: 3, lg: 5 }} spacing="xs">
          <Paper withBorder p="xs"><Stat size="sm" label="Active routes" value={srcs.reduce((s, sk) => s + trd.v[sk].routes.filter(r => r.rows.some(active)).length, 0)} />
            <Text fz="xs" c="dimmed">from {plural(srcs.length, 'village')}</Text></Paper>
          <Paper withBorder p="xs"><Stat size="sm" label="Deliveries a day" value={fmt(deliveries)} /></Paper>
          <Paper withBorder p="xs"><Stat size="sm" label={'Shipped ' + PER} value={fmt(Math.round(total(all)))} />
            <Text fz="xs" c="dimmed">{RES.map(([n], k) => (all[k] ? `${n.toLowerCase()} ${fmt(Math.round(all[k]))}` : '')).filter(Boolean).join(' · ')}</Text></Paper>
          <Paper withBorder p="xs"><Stat size="sm" label="Merchants on the road" value={fmt(merch)} />
            <Text fz="xs" c="dimmed">{road.filter(t => t.out).length} loaded · {road.filter(t => !t.out).length} returning</Text></Paper>
          <Paper withBorder p="xs"><Stat size="sm" label="Server time" value={clock(now)} /><Text fz="xs" c="dimmed">UTC{trd.tz >= 0 ? '+' : ''}{+trd.tz || 0}</Text></Paper>
        </SimpleGrid>

        <Card withBorder>
          <Group gap="sm" align="baseline" mb="xs"><Title order={4}>Resources {PER}, by village</Title><Text fz="xs" c="dimmed">click a village to show only its routes</Text></Group>
          <Table.ScrollContainer minWidth={900}>
            <Table fz="xs" striped highlightOnHover tabularNums verticalSpacing={4} withColumnBorders>
              <Table.Thead>
                <Table.Tr><Table.Th rowSpan={2}>Village</Table.Th><Table.Th rowSpan={2}>x|y</Table.Th><Table.Th colSpan={5} ta="center">Arriving {PER}</Table.Th>
                  <Table.Th colSpan={5} ta="center">Leaving {PER}</Table.Th><Table.Th rowSpan={2} ta="right" title="Arriving minus leaving, all resources">Net</Table.Th></Table.Tr>
                <Table.Tr><ResHead /><ResHead /></Table.Tr>
              </Table.Thead>
              <Table.Tbody>{keys.map(k => {
                const o = byVil.get(k)!, net = Math.round(total(o.in)) - Math.round(total(o.out)), unk = k[0] === '?';
                return (
                  <Table.Tr key={k} style={{ cursor: 'pointer' }} bg={narrow === k ? 'var(--mantine-primary-color-light)' : undefined}
                    title={`${o.nIn} route${o.nIn === 1 ? '' : 's'} in · ${o.nOut} out · click to show only these`} onClick={() => setSel(s => (s === k ? '' : k))}>
                    <Table.Td>{unk ? k.slice(1) : nameOf(k)}</Table.Td>
                    <Table.Td>{unk ? <Badge size="xs" color="orange" variant="light">not on map</Badge> : k}</Table.Td>
                    <ResCells a={o.in} /><ResCells a={o.out} />
                    <Table.Td ta="right" fw={600} c={net > 0 ? 'green' : net < 0 ? 'red' : undefined}>{net > 0 ? '+' : ''}{fmt(net)}</Table.Td>
                  </Table.Tr>
                );
              })}</Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>

        {narrow && <Group gap={8}><Text fz="sm" c="dimmed">Showing routes from or to <b>{narrow[0] === '?' ? narrow.slice(1) : nameOf(narrow)}</b></Text>
          <Button size="compact-xs" variant="subtle" onClick={() => setSel('')}>Show all</Button></Group>}

        {srcs.map(sk => {
          const S = trd.v[sk], rs = S.routes.filter(r => !narrow || narrow === sk || (r.to || '?' + r.name) === narrow);
          if (!rs.length) return null;
          return (
            <Card withBorder key={sk}>
              <Group gap="sm" mb="xs">
                <Title order={4}>{S.name} <Text span c="dimmed" fz="sm">({sk})</Text></Title>
                <Text fz="xs" c="dimmed">{plural(S.routes.length, 'route')} · pasted {new Date(S.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</Text>
                <Button size="compact-xs" variant="subtle" color="red" ml="auto" title="Forget this village's routes"
                  onClick={async () => { if (await askConfirm(`Forget the trade routes of ${S.name}?`, { ok: 'Forget' })) edit(t => { delete t.v[sk]; }); }}>Remove</Button>
              </Group>
              <Table.ScrollContainer minWidth={900}>
                <Table fz="xs" tabularNums verticalSpacing={4} withColumnBorders>
                  <Table.Thead><Table.Tr>
                    <Table.Th>To</Table.Th><Table.Th>Travel</Table.Th><Table.Th>Starts (server time)</Table.Th><Table.Th ta="right">Merch.</Table.Th>
                    {RES.map(([n, c]) => <Table.Th key={n} ta="right"><Group gap={4} justify="flex-end" wrap="nowrap"><ColorSwatch color={c} size={8} />{n}</Group></Table.Th>)}
                    <Table.Th ta="right" title={day ? 'Resources per day on this route, all active deliveries' : "Resources per hour on this route: a day's deliveries / 24"}>{day ? 'Per day' : 'Per hour'}</Table.Th>
                    <Table.Th>Next arrival</Table.Th>
                  </Table.Tr></Table.Thead>
                  <Table.Tbody>{rs.map(r => {
                    const ri = S.routes.indexOf(r), on = r.rows.filter(active), groups = new Map<string, TradeRow[]>();   // rows with the same load are shown together
                    for (const row of r.rows) { const g = groupKey(row); if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(row); }
                    const nx = nextArrival(trd, r, now), perAmount = total(sum4(on)) * F, n = groups.size;
                    const span = n + [...groups.keys()].filter(g => open.has(`${sk}#${ri}#${g}`)).length;
                    return [...groups].map(([g, rows], gi) => {
                      const R = rows[0], ga = rows.filter(active), id = `${sk}#${ri}#${g}`, isOpen = open.has(id);
                      return (
                        <Fragment key={id}>
                          <Table.Tr style={{ opacity: ga.length ? 1 : 0.5 }}>
                            {gi === 0 && <>
                              <Table.Td rowSpan={span}>
                                <Checkbox size="xs" checked={on.length > 0} indeterminate={on.length > 0 && on.length < r.rows.length} title="Route active: untick to leave it out of the totals and the map"
                                  onChange={e => setRows(sk, ri, () => true, e.currentTarget.checked)}
                                  label={<>{r.name} {r.to ? <Text span fz="xs" c="dimmed">({r.to})</Text> : <Badge size="xs" color="orange" variant="light">not on map</Badge>}</>} />
                              </Table.Td>
                              <Table.Td rowSpan={span}>{hms(r.travel)}</Table.Td>
                            </>}
                            <Table.Td>
                              <Group gap={6} wrap="nowrap">
                                {n > 1 && <Checkbox size="xs" checked={ga.length > 0} indeterminate={ga.length > 0 && ga.length < rows.length} title="These start times active"
                                  onChange={e => setRows(sk, ri, x => groupKey(x) === g, e.currentTarget.checked)} />}
                                <Text fz="xs">{ga.length ? startTimes(ga.map(x => x[4])) : 'off'} <Text span c="dimmed" inherit>· {ga.length}×/day{ga.length < rows.length && ga.length ? ` · ${rows.length - ga.length} off` : ''}</Text></Text>
                                <Button size="compact-xs" variant="subtle" title="Switch single start times on or off"
                                  onClick={() => setOpen(o => { const s = new Set(o); if (s.has(id)) s.delete(id); else s.add(id); return s; })}>{isOpen ? 'hide' : 'times'} ▾</Button>
                              </Group>
                            </Table.Td>
                            <Table.Td ta="right">{R[5] || '?'}</Table.Td>
                            {R.slice(0, 4).map((v, k) => <Table.Td key={k} ta="right" c={v ? undefined : 'dimmed'}>{v ? fmt(v) : '–'}</Table.Td>)}
                            {gi === 0 && <>
                              <Table.Td rowSpan={span} ta="right" fw={600}>{fmt(Math.round(perAmount))}</Table.Td>
                              <Table.Td rowSpan={span}>{nx ? <>{clock(nx)} <Text span fz="xs" c="dimmed">in {hms((nx - now) / 1000)}</Text></> : '–'}</Table.Td>
                            </>}
                          </Table.Tr>
                          {isOpen && <Table.Tr><Table.Td colSpan={6}>
                            <Group gap={4}>{[...rows].sort((a, b) => a[4] - b[4]).map(x => (
                              <Button key={x[4]} size="compact-xs" variant={active(x) ? 'light' : 'default'} c={active(x) ? undefined : 'dimmed'}
                                title={active(x) ? 'Active: click to switch off' : 'Off: click to switch on'}
                                onClick={() => setRows(sk, ri, y => groupKey(y) === g && y[4] === x[4], !active(x))}>{hm(x[4])}</Button>
                            ))}</Group>
                          </Table.Td></Table.Tr>}
                        </Fragment>
                      );
                    });
                  })}</Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            </Card>
          );
        })}
        <Box />
      </>}
    </Stack>
  );
}
