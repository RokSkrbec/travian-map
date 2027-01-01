// The plan by target: who gets hit at which landing, and for the chosen target every wave in the order it lands.
import { ActionIcon, Box, Button, Card, Checkbox, Group, Menu, MultiSelect, NumberInput, Select, SegmentedControl, Stack, Table, Text, TextInput, Title, UnstyledButton } from '@mantine/core';
import { IconAdjustments, IconPlus, IconTrash, IconX } from '@tabler/icons-react';
import { Fragment, useState } from 'react';
import { useWorld } from '../../data/worldIndex';
import { hms, xyKey } from '../../lib/format';
import { PlayerLink } from '../player/PlayerLink';
import { countOf } from './Lands';
import { AIMS, MAX_WAVES, WHAT, newSend, sendKey, timesOf, travelSec, unitTxt, unitsOf, vLabel, type AttackPlan, type Kind, type Send, type SendRow, type Target } from './model';
import { KindBadge, KindCounts, Lid, Two } from './parts';
import { editAtk } from './state';

const whats = Object.entries(WHAT).map(([value, label]) => ({ value, label }));
const same = (a: Send, b: Send) => a.k === b.k && a.l === b.l;
/** changes one send of the plan */
const edit = (s: Send, f: (x: Send) => void) => editAtk(p => { const x = p.s.find(y => same(y, s)); if (x) f(x); });
const drop = (s: Send) => editAtk(p => { p.s = p.s.filter(x => !same(x, s)); });

/** lid: only this landing, '' = all · tk: the chosen target */
export function TargetView({ atk, rows, now, lid, tk, setTk }: { atk: AttackPlan; rows: SendRow[]; now: number; lid: string; tk: string; setTk: (k: string) => void }) {
  const w = useWorld(), D = atk.mode === 'defence', { srv, parse } = timesOf(atk.tz), cur = atk.t.find(t => xyKey(t[0], t[1]) === tk) ?? atk.t[0];
  const short = (t: string) => { const L = parse(t); return L != null && L > 0 ? srv(L).replace(/:00$/, '') : ''; };
  return (
    <Group align="flex-start" gap="md">
      <Card withBorder style={{ flex: '1 1 280px', minWidth: 0 }}>
        <Title order={3} fz="lg" mb={4}>{D ? 'Villages to defend' : 'Targets'}</Title>
        <Table.ScrollContainer minWidth={140 + atk.L.length * 76}>
          <Table fz="sm" verticalSpacing={6} horizontalSpacing={6}>
            <Table.Thead><Table.Tr><Table.Th>Village</Table.Th>{atk.L.map(x => <Table.Th key={x.id}>{x.id} {short(x.t)}</Table.Th>)}</Table.Tr></Table.Thead>
            <Table.Tbody>{atk.t.map(t => {
              const k = xyKey(t[0], t[1]), T = vLabel(w, t[0], t[1]), on = t === cur;
              return (
                <Table.Tr key={k} bg={on ? 'var(--mantine-primary-color-light)' : undefined}>
                  <Table.Td><UnstyledButton fz="sm" fw={700} aria-pressed={on} onClick={() => setTk(k)}>{T.name}</UnstyledButton><Text fz="xs" c="dimmed">{k}, {T.player ? <PlayerLink name={T.player} /> : 'not on the map'}{t[3] && <><br />{t[3]}</>}</Text></Table.Td>
                  {atk.L.map(x => <Table.Td key={x.id} style={{ cursor: 'pointer', opacity: !lid || lid === x.id ? 1 : 0.45 }} onClick={() => setTk(k)}><KindCounts {...countOf(rows.filter(r => r.t === t && r.lid === x.id))} D={D} /></Table.Td>)}
                </Table.Tr>); })}</Table.Tbody>
          </Table>
        </Table.ScrollContainer>
        <Text fz="xs" c="dimmed" mt={6}>{D ? 'How many villages send support there.' : 'How many waves land there at that time.'}</Text>
      </Card>
      {cur && <Sheet key={xyKey(cur[0], cur[1])} atk={atk} rows={rows.filter(r => r.t === cur)} now={now} lid={lid} t={cur} />}
    </Group>
  );
}

function Sheet({ atk, rows, now, lid, t }: { atk: AttackPlan; rows: SendRow[]; now: number; lid: string; t: Target }) {
  const w = useWorld(), D = atk.mode === 'defence', k = xyKey(t[0], t[1]), T = vLabel(w, t[0], t[1]), { srv, parse } = timesOf(atk.tz), many = atk.L.length > 1;
  const [adding, setAdding] = useState(false), lands = atk.L.filter(x => (!lid || x.id === lid) && rows.some(r => r.lid === x.id));
  const setT = (f: (x: Target) => void) => editAtk(p => { const x = p.t.find(y => y[0] === t[0] && y[1] === t[1]); if (x) f(x); });
  const copyTo = (from: string, to: string) => editAtk(p => { for (const s of p.s.filter(s => s.l === from && s.k.endsWith('>' + k))) if (!p.s.some(x => x.k === s.k && x.l === to)) p.s.push({ ...structuredClone(s), l: to }); });
  return (
    <Card withBorder style={{ flex: '6 1 640px', minWidth: 0 }}>
      <Group justify="space-between" align="flex-end">
        <div><Title order={3} fz="lg">{T.name}</Title><Text fz="sm" c="dimmed">{k} · {T.player || 'not on the map'}{T.ally && `, ${T.ally}`}{T.pop > 0 && `, population ${T.pop}`}</Text></div>
        <Group gap="xs" align="flex-end">
          {!D && <TextInput size="xs" w={190} aria-label="Goal" placeholder="Goal, e.g. conquer" maxLength={60} value={t[3] ?? ''} onChange={e => { const v = e.currentTarget.value; setT(x => { if (v) x[3] = v; else x.length = 3; }); }} />}
          <Button size="xs" leftSection={<IconPlus size={14} />} variant={adding ? 'default' : 'filled'} onClick={() => setAdding(o => !o)}>{adding ? 'Close' : D ? 'Add support' : 'Add attacks'}</Button>
        </Group>
      </Group>
      {adding && <AddAttacks atk={atk} now={now} lid={lid} t={t} onDone={() => setAdding(false)} />}
      {!lands.length && !adding && <Text fz="sm" c="dimmed" ta="center" py="lg">Nothing is planned here{lid && many ? ` for ${D ? 'arrival' : 'landing'} ${lid}` : ''} yet.</Text>}
      {lands.map(x => {
        const L = parse(x.t), others = atk.L.filter(y => y.id !== x.id), mine = rows.filter(r => r.lid === x.id).sort((p, q) => (p.s.o ?? 0) - (q.s.o ?? 0) || p.tr - q.tr);
        return (
          <div key={x.id}>
            <Group gap="xs" mt="lg" mb={2}><Title order={4} fz="md">{D ? 'Arrival' : 'Landing'} {x.id}{L != null && L > 0 ? `, ${srv(L, true)}` : ', no time yet'}</Title>
              {others.length > 0 && <Menu position="bottom-start"><Menu.Target><Button size="compact-xs" variant="subtle">Copy to…</Button></Menu.Target>
                <Menu.Dropdown>{others.map(y => <Menu.Item key={y.id} onClick={() => copyTo(x.id, y.id)}>{D ? 'Arrival' : 'Landing'} {y.id}</Menu.Item>)}</Menu.Dropdown></Menu>}</Group>
            <Table.ScrollContainer minWidth={D ? 440 : 720}>
              <Table fz="sm" verticalSpacing={5} horizontalSpacing={6} tabularNums>
                <Table.Thead><Table.Tr><Table.Th w={72}>{D ? 'Arrives' : 'Lands'}</Table.Th><Table.Th>Player, village</Table.Th>{!D && <><Table.Th w={56}>Kind</Table.Th><Table.Th w={166}>What goes</Table.Th><Table.Th w={190}>Catapults aim at</Table.Th></>}
                  <Table.Th w={72}>Send at</Table.Th><Table.Th w={84} /></Table.Tr></Table.Thead>
                <Table.Tbody>{mine.map(r => <Attack key={r.s.k} r={r} D={D} now={now} srv={srv} />)}</Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </div>); })}
    </Card>
  );
}

/** one village's waves, with its settings below them */
function Attack({ r, D, now, srv }: { r: SendRow; D: boolean; now: number; srv: (ms: number) => string }) {
  const w = useWorld(), [open, setOpen] = useState(false), { s } = r, real = !D && s.c === 'real';
  const setWave = (i: number, f: (x: string[]) => string[]) => edit(s, x => { const l = x.w?.length ? x.w : [['']]; l[i] = f(l[i]); x.w = l; });
  return (
    <Fragment>
      {r.waves.map((x, i) => (
        <Table.Tr key={i} style={{ opacity: r.send != null && r.send + i * 1000 < now ? 0.55 : 1 }}>
          <Table.Td>{r.land != null ? srv(r.land + i * 1000) : `+${(s.o ?? 0) + i} s`}</Table.Td>
          <Table.Td><Two a={<b>{r.A.player ? <PlayerLink name={r.A.player} /> : '?'}</b>} b={r.A.name} /></Table.Td>
          {!D && <><Table.Td>{i === 0 && <KindBadge k={s.c} title={`Make it ${real ? 'a fake' : 'a real attack'}`} onClick={() => edit(s, y => { y.c = real ? 'fake' : 'real'; })} />}</Table.Td>
            {real ? <>
              <Table.Td><Select size="xs" aria-label={`Wave ${i + 1}: what goes`} placeholder="Pick" data={whats} value={x[0] || null} allowDeselect={false} onChange={v => setWave(i, o => [v ?? '', ...(v === 'chief' ? [] : o.slice(1))])} /></Table.Td>
              <Table.Td>{x[0] === 'chief' ? <Text span c="dimmed">None</Text> : <MultiSelect size="xs" aria-label={`Wave ${i + 1}: catapults aim at`} placeholder={x.length > 1 ? undefined : x[0] === 'cat' ? 'Pick a building' : 'None'} error={x[0] === 'cat' && x.length < 2}
                searchable maxValues={2} data={AIMS} value={x.slice(1)} onChange={v => setWave(i, o => [o[0], ...v])} title="Two buildings need the rally point at level 20" />}</Table.Td></>
              : <><Table.Td c="dimmed">Fake</Table.Td><Table.Td c="dimmed">None</Table.Td></>}</>}
          <Table.Td fw={600}>{r.send != null ? srv(r.send + i * 1000) : <Text span fz="xs" c="dimmed">no time</Text>}</Table.Td>
          <Table.Td><Group gap={2} justify="flex-end" wrap="nowrap">
            {real && i === r.waves.length - 1 && i < MAX_WAVES - 1 && <ActionIcon size="sm" variant="subtle" aria-label={`Add a wave from ${r.A.name}`} title="Add a wave, a second later" onClick={() => edit(s, y => { y.w = [...(y.w?.length ? y.w : [['']]), ['cat']]; })}><IconPlus size={14} /></ActionIcon>}
            {i === 0 && <ActionIcon size="sm" variant={open ? 'light' : 'subtle'} color="gray" aria-label={`Settings for ${r.A.name}`} aria-expanded={open} title="Unit and seconds" onClick={() => setOpen(o => !o)}><IconAdjustments size={14} /></ActionIcon>}
            <ActionIcon size="sm" variant="subtle" color="red" aria-label={r.waves.length > 1 ? `Remove wave ${i + 1} from ${r.A.name}` : `Remove the ${D ? 'support' : 'attack'} from ${r.A.name}`} title={r.waves.length > 1 ? 'Remove this wave' : 'Remove'}
              onClick={() => (r.waves.length > 1 ? edit(s, y => { y.w!.splice(i, 1); }) : drop(s))}><IconX size={14} /></ActionIcon></Group></Table.Td>
        </Table.Tr>))}
      {open && <Table.Tr><Table.Td colSpan={D ? 4 : 7}><Group gap="md" align="flex-end" pb={6}>
        <Select size="xs" w={200} label="Unit that sets the speed" allowDeselect={false} value={String(r.a[2])} data={unitsOf(r.A.tribe).map((u, j) => ({ value: String(j), label: `${u[0]} (${u[1]})` }))} onChange={v => edit(s, y => { y.u = +(v ?? 0); })} />
        <NumberInput size="xs" w={170} label="Seconds after the landing time" min={0} max={3600} allowDecimal={false} value={s.o ?? 0} onChange={v => edit(s, y => { if (+v > 0) y.o = Math.min(3600, Math.round(+v)); else delete y.o; })} />
        <Text fz="xs" c="dimmed" pb={6}>{unitTxt(w, r.a)}, {r.d.toFixed(1)} fields, travels {hms(r.tr)}</Text>
        {r.waves.length > 1 && <Button size="xs" variant="subtle" color="red" leftSection={<IconTrash size={14} />} onClick={() => drop(s)}>Remove all {r.waves.length} waves</Button>}</Group></Table.Td></Table.Tr>}
    </Fragment>
  );
}

/** several villages at once onto one target */
function AddAttacks({ atk, now, lid, t, onDone }: { atk: AttackPlan; now: number; lid: string; t: Target; onDone: () => void }) {
  const w = useWorld(), D = atk.mode === 'defence', { srv, parse } = timesOf(atk.tz), [l, setL] = useState(lid || atk.L[0].id), [c, setC] = useState<Kind>(t[2]), [n, setN] = useState(1), [pick, setPick] = useState<Set<string>>(new Set());
  const at = atk.L.some(x => x.id === (lid || l)) ? lid || l : atk.L[0].id, L = parse(atk.L.find(x => x.id === at)?.t ?? '');
  const list = atk.a.map(a => ({ a, k: sendKey(a, t), A: vLabel(w, a[0], a[1]), tr: travelSec(w, a, t, !!a[4]) })).sort((x, y) => x.tr - y.tr), has = (k: string) => atk.s.some(s => s.k === k && s.l === at), todo = list.filter(x => pick.has(x.k) && !has(x.k));
  const add = () => { editAtk(p => { for (const x of todo) p.s.push(newSend(p, x.k, at, c, n)); }); onDone(); };
  return (
    <Box mt="md" p="sm" bd="1px solid var(--mantine-color-default-border)" style={{ borderRadius: 'var(--mantine-radius-sm)' }}>
      {!list.length ? <Text fz="sm" c="dimmed">Add players and villages to the plan first, with the button at the top.</Text> : <Stack gap="sm">
        <Group gap="md" align="flex-end">
          {atk.L.length > 1 && !lid && <div><Text fz="xs" fw={500} mb={2}>{D ? 'Arrival' : 'Landing'}</Text><SegmentedControl size="xs" value={at} onChange={setL} data={atk.L.map(x => x.id)} /></div>}
          {!D && <div><Text fz="xs" fw={500} mb={2}>Kind</Text><SegmentedControl size="xs" value={c} onChange={v => setC(v as Kind)} data={[{ value: 'real', label: 'Real' }, { value: 'fake', label: 'Fake' }]} /></div>}
          {!D && c === 'real' && <NumberInput size="xs" w={130} label="Waves per village" min={1} max={MAX_WAVES} allowDecimal={false} value={n} onChange={v => setN(Math.max(1, Math.min(MAX_WAVES, +v || 1)))} title="The first is the whole army, the others are catapults; change them afterwards" />}
        </Group>
        <Box style={{ maxHeight: 320, overflow: 'auto' }}><Table fz="sm" verticalSpacing={4} tabularNums><Table.Thead><Table.Tr><Table.Th>Village</Table.Th><Table.Th>Unit</Table.Th><Table.Th>Travels</Table.Th><Table.Th>Send at</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{list.map(x => { const send = L != null && L > 0 ? L - x.tr * 1000 : null, late = send != null && send < now, used = atk.s.filter(s => s.k.startsWith(xyKey(x.a[0], x.a[1]) + '>')); return (
            <Table.Tr key={x.k}>
              <Table.Td><Checkbox size="xs" disabled={has(x.k)} checked={has(x.k) || pick.has(x.k)} onChange={e => { const on = e.currentTarget.checked; setPick(o => { const q = new Set(o); if (on) q.add(x.k); else q.delete(x.k); return q; }); }}
                label={<><b>{x.A.player}</b>, {x.A.name} {used.map(s => <Fragment key={s.k + s.l}><Lid id={s.l} kind={D ? 'support' : s.c} /> </Fragment>)}</>} /></Table.Td>
              <Table.Td>{unitTxt(w, x.a)}</Table.Td><Table.Td>{hms(x.tr)}</Table.Td><Table.Td c={late ? 'orange' : undefined}>{has(x.k) ? 'already planned' : send == null ? 'no time yet' : srv(send) + (late ? ', too late' : '')}</Table.Td>
            </Table.Tr>); })}</Table.Tbody></Table></Box>
        <Group gap="sm"><Button size="xs" disabled={!todo.length} onClick={add}>{todo.length ? `Add ${todo.length} ${D ? 'support' : todo.length === 1 ? 'attack' : 'attacks'}` : 'Tick villages to add'}</Button><Text fz="xs" c="dimmed">The letters show what a village already has planned.</Text></Group></Stack>}
    </Box>
  );
}
