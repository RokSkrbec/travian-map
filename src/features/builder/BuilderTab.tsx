// Village builder: a build order per village, levels tracked in this browser. A step is done when the village's levels
// reach it; ticking a step raises the levels to it, unticking lowers them back.
import {
  Accordion, Alert, Badge, Button, Card, Checkbox, Group, NumberInput, Progress, SegmentedControl, Select, SimpleGrid, Stack, Table, Text, Textarea, TextInput, Title,
} from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { askConfirm } from '../../lib/confirm';
import { TRIBES } from '../../map/colors';
import {
  APO, BLD, FT, LAYOUTS, NOTE, SLOTS, applyStep, bName, bldParse, bldPlan, cpAt, cpDay, fLv, fieldDigits, isSkip, layoutCounts, maxLv, newVillage, stepDone, stepKey,
  type BVillage, type Role, type Step,
} from './plan';

/** apo: the village where Apollodorus is active (he can only be in one) and his level, which is the same everywhere */
interface BState { cur: string; v: BVillage[]; apo?: { at: string; lvl: number } }
const LAYOUT_NOTE: Record<string, string> = { '1-1-1-15': ' (15c)', '3-3-3-9': ' (9c)' };
const BIDI = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const load = (raw: unknown): BState => {
  const s = (raw ?? {}) as Partial<BState>;
  if (Array.isArray(s.v) && s.v.length) return { cur: s.cur || s.v[0].id, v: s.v, apo: s.apo };
  const v = newVillage(); return { cur: v.id, v: [v] };
};
const StepText = ({ s, tribe }: { s: Step; tribe: number }) => s.k === 'f'
  ? (s.one ? <><b>One {FT[s.t][2]}</b> to level {s.lvl}</> : <><b>All {FT[s.t][1].toLowerCase()}</b> to level {s.lvl}</>)
  : <><b>{bName(s.id, tribe)}</b> to level {s.lvl}</>;

export function BuilderTab() {
  const w = useWorld(), [st, setSt] = useStored('builder', load);
  const v = st.v.find(x => x.id === st.cur) ?? st.v[0], tribe = +v.tribe;
  const [hideDone, setHideDone] = useState(false), [text, setText] = useState(''), [msg, setMsg] = useState<ReactNode>(null);
  const edit = (f: (v: BVillage, s: BState) => void) => setSt(s => { const n = structuredClone(s); f(n.v.find(x => x.id === n.cur) ?? n.v[0], n); return n; });

  const apoLv = Math.min(5, Math.max(1, st.apo?.lvl ?? 1)), apoOn = st.apo?.at === v.id, apo = APO[apoLv - 1], extra = apoOn ? apo.extra : 0;
  const apoElse = !apoOn && st.v.find(x => x.id === st.apo?.at);
  const setApo = (at: string, lvl: number) => setSt(s => ({ ...s, apo: { at, lvl } }));
  const steps = useMemo(() => bldPlan(v, extra), [v, extra]);
  const done = steps.map(s => stepDone(v, s)), skip = steps.map((s, i) => !done[i] && isSkip(v, s));
  const nd = done.filter(Boolean).length, nk = skip.filter(Boolean).length, nx = steps.findIndex((_, i) => !done[i] && !skip[i]);
  const slots = new Set(steps.filter(s => s.k === 'b' && !['rp', 'wall'].includes(s.id)).map(s => (s.k === 'b' ? s.id : ''))).size;

  // culture points per day: from the levels now, and once the planned steps (not the skipped ones) are built
  const cpNow = useMemo(() => cpDay(v), [v]);
  const cpEnd = useMemo(() => { const x = structuredClone(v); for (const s of steps) if (!isSkip(v, s)) applyStep(x, s, true); return cpDay(x); }, [v, steps]);

  const tick = (s: Step, on: boolean) => edit(x => applyStep(x, s, on));
  const toggleSkip = (s: Step) => edit(x => { const k = stepKey(s), l = x.skip ?? []; x.skip = l.includes(k) ? l.filter(y => y !== k) : [...l, k]; });

  const readPasted = () => {
    const r = bldParse(text), out: string[] = [], warn: ReactNode[] = [];
    const fd = fieldDigits(text.replace(BIDI, ''), v.cap ? 20 : 10);
    if (fd && 'bad' in fd) warn.push(`The field levels (${fd.bad}) could not be split into 18 fields.`);
    else if (fd) {
      r.f = [[], [], [], []];   // the slot run is the whole truth for fields; ignore a field named in an info box
      const sl = SLOTS[v.layout];
      if (sl) fd.forEach((l, i) => r.f[+sl[i] - 1].push(l));
      else if (fd.every(l => l === fd[0])) layoutCounts(v.layout).forEach((n, t) => { for (let i = 0; i < n; i++) r.f[t].push(fd[0]); });
      else warn.push(<>Read 18 field levels ({fd.join(' ')}), but which slot holds which field is not known here for {v.layout}: set the fields by hand under <b>Current levels</b>.</>);
    }
    for (const [id, l] of Object.entries(r.b)) out.push(bName(id, tribe) + ' ' + l);
    r.f.forEach((a, t) => { if (a.length) out.push(`${FT[t][1]} ${a.join(' ')}`); });
    if (out.length) {
      edit(x => {
        for (const [id, l] of Object.entries(r.b)) x.b[id] = l;
        r.f.forEach((a, t) => { if (!a.length) return; const now = fLv(x, t); a.slice(0, now.length).forEach((l, i) => { now[i] = l; }); x.f[t] = now; });
      });
      setText('');
    }
    setMsg(<>
      {out.length ? `Read: ${out.join(' · ')}` : <><Text span c="orange" inherit>No levels found in this text.</Text> Paste the <b>Resources</b> page for the fields, or a building's own page for that building.</>}
      {r.queue.length > 0 && <Text fz="xs" c="dimmed">Under construction, not counted yet: {r.queue.join(', ')}</Text>}
      {warn.map((x, i) => <Text key={i} fz="sm" c="orange">{x}</Text>)}
    </>);
  };

  const ids = [...new Set(['mb', 'rp', 'wall', ...steps.flatMap(s => (s.k === 'b' ? [s.id] : [])), ...Object.keys(v.b).filter(k => +v.b[k] > 0)])];
  return (
    <Stack gap="md" p="md" maw={1200} mx="auto">
      <Group gap="sm" align="baseline"><Title order={2}>Village builder</Title><Text fz="sm" c="dimmed">a build order for your village · tick what is built · kept in this browser only</Text></Group>

      <Card withBorder>
        <Group gap="sm" align="flex-end" wrap="wrap">
          <Select label="Village" w={200} allowDeselect={false} value={v.id} data={st.v.map(x => ({ value: x.id, label: x.name }))} onChange={id => id && setSt(s => ({ ...s, cur: id }))} />
          <TextInput label="Name" w={200} value={v.name} onChange={e => { const n = e.currentTarget.value; edit(x => { x.name = n; }); }}
            onBlur={() => { if (!v.name.trim()) edit(x => { x.name = 'My village'; }); }} />
          <Button variant="default" leftSection={<IconPlus size={14} />} title="Plan another village"
            onClick={() => setSt(s => { const n = newVillage('Village ' + (s.v.length + 1)); n.tribe = v.tribe; return { ...s, cur: n.id, v: [...s.v, n] }; })}>Village</Button>
          <Button variant="subtle" color="red" title="Delete this village from the builder"
            onClick={async () => {
              if (!await askConfirm(`Delete "${v.name}" and its levels from this browser?`, { ok: 'Delete' })) return;
              setSt(s => { const rest = s.v.filter(x => x.id !== v.id), list = rest.length ? rest : [newVillage()]; return { ...s, cur: list[0].id, v: list }; });
            }}>Delete</Button>
        </Group>
        <Group gap="sm" align="flex-end" mt="sm" wrap="wrap">
          <Select label="Tribe" w={150} allowDeselect={false} value={String(v.tribe)} data={Object.entries(TRIBES).filter(([id]) => id !== '5').map(([id, [n]]) => ({ value: id, label: n }))}
            onChange={t => t && edit(x => { x.tribe = t; })} />
          <Select label="Fields" w={150} allowDeselect={false} value={v.layout} data={LAYOUTS.map(l => ({ value: l, label: l + (LAYOUT_NOTE[l] ?? '') }))}
            onChange={l => l && edit(x => { x.layout = l; })} title="Number of woodcutters - clay pits - iron mines - croplands" />
          <SegmentedControl size="xs" value={v.role} onChange={r => edit(x => { x.role = r as Role; })}
            data={[{ value: 'off', label: 'Offence' }, { value: 'def', label: 'Defence' }, { value: 'sup', label: 'Support' }, { value: 'cp', label: 'CP feeder' }]} />
          <Checkbox size="xs" label="capital" checked={v.cap} onChange={e => { const c = e.currentTarget.checked; edit(x => { x.cap = c; }); }} mb={6}
            title="Capital: main building 20 first, a palace instead of a residence, fields past level 10 (croplands highest), stonemason’s lodge; Teutons also get a brewery in an offence capital" />
        </Group>
        {(w.info.id.startsWith('rog.') || apoOn) && (
          <Group gap="sm" mt="sm" wrap="wrap">
            <Checkbox size="xs" label="Apollodorus active here" checked={apoOn} onChange={e => setApo(e.currentTarget.checked ? v.id : '', apoLv)}
              title="Governor of the Rise of Governors worlds. He can be active in one village at a time." />
            {apoOn && <Select size="xs" w={110} aria-label="Apollodorus level" allowDeselect={false} value={String(apoLv)} data={APO.map((_, i) => ({ value: String(i + 1), label: `Level ${i + 1}` }))}
              onChange={l => l && setApo(v.id, +l)} />}
            <Text fz="xs" c="dimmed">{apoOn
              ? `${apo.extra ? `+${apo.extra} max level: main building, warehouse and granary ${20 + apo.extra}, resource buildings ${5 + apo.extra}` : 'no extra levels before level 3'} · building time −${apo.time}% · ${apo.back}% of the cost back to the hero`
              : apoElse ? `now in ${apoElse.name}; ticking moves him here` : 'governor: extra levels for the main building, storage and resource buildings'}</Text>
          </Group>
        )}
        <Stack gap={4} mt="md">
          <Progress.Root size="lg">
            <Progress.Section value={(100 * nd) / steps.length} color="green" />
            <Progress.Section value={(100 * nk) / steps.length} color="gray" />
          </Progress.Root>
          <Text fz="sm"><b>{nd}</b> of {steps.length} steps done{nk > 0 && <Text span c="dimmed" inherit> · {nk} skipped</Text>}
            {nx >= 0 ? <> · next: <StepText s={steps[nx]} tribe={tribe} /></> : <Text span c="green" inherit> · all done</Text>}
            <Text span c="dimmed" inherit title="Building slots in the village centre, not counting the rally point and wall"> · uses {slots} of 22 building slots</Text></Text>
          <Text fz="sm" title="From the levels of the buildings and fields planned here; celebrations and extra crannies are not included">Culture points: about <b>{cpNow}</b> a day now
            <Text span c="dimmed" inherit> · about {cpEnd} when this plan is built</Text></Text>
        </Stack>
      </Card>

      <Card withBorder>
        <Group gap="sm" align="baseline"><Title order={4}>Paste from the game</Title><Text fz="xs" c="dimmed">select all (Ctrl+A / ⌘A) on a game page, copy, paste here · the text is read in this browser and not kept</Text></Group>
        <Text fz="sm" c="dimmed" mt={4}><b>Fields:</b> paste the <b>Resources</b> page (pick the right field layout first). <b>Buildings:</b> the village centre page has no levels in its text, so open a building and paste its page (it says e.g. "Main Building Level 15"); several building pages can be pasted one after another. Anything else: tick the steps or set it under Current levels.</Text>
        <Textarea mt="xs" autosize minRows={3} maxRows={8} placeholder="Paste the page text here…" value={text} onChange={e => setText(e.currentTarget.value)} />
        <Group mt={6}><Button onClick={readPasted}>Read levels</Button></Group>
        {msg && <Alert mt="sm" p="xs" color="gray" withCloseButton onClose={() => setMsg(null)}>{msg}</Alert>}
      </Card>

      <Card withBorder>
        <Group gap="sm" align="baseline" mb="xs">
          <Title order={4}>Build order</Title><Text fz="xs" c="dimmed">top to bottom · ticking a step sets the levels to it, unticking sets them back</Text>
          <Checkbox size="xs" ml="auto" label="hide done and skipped" checked={hideDone} onChange={e => setHideDone(e.currentTarget.checked)} />
        </Group>
        <Table fz="sm" verticalSpacing={4} striped>
          <Table.Thead><Table.Tr><Table.Th w={30} /><Table.Th w={40} ta="right">#</Table.Th><Table.Th>Step</Table.Th><Table.Th>Why</Table.Th><Table.Th w={80} /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {steps.map((s, i) => (hideDone && (done[i] || skip[i])) ? null : (
              <Table.Tr key={i} style={{ opacity: done[i] || skip[i] ? 0.55 : 1, outline: i === nx ? '2px solid var(--mantine-primary-color-filled)' : undefined }}>
                <Table.Td><Checkbox size="xs" checked={done[i]} title="Built" onChange={e => tick(s, e.currentTarget.checked)} /></Table.Td>
                <Table.Td ta="right" c="dimmed">{i + 1}</Table.Td>
                <Table.Td>
                  {s.k === 'f' && <Badge size="xs" variant="light" color="yellow" mr={6}>fields</Badge>}<StepText s={s} tribe={tribe} /> <Text span fz="xs" c="dimmed">from {s.from}</Text>
                  {s.k === 'b' && s.lvl > BLD[s.id][1] && <Badge size="xs" variant="light" color="violet" tt="none" ml={6}>Apollodorus</Badge>}
                  {done[i] && <Badge size="xs" color="green" variant="light" ml={6}>✓ done</Badge>}{skip[i] && <Badge size="xs" color="gray" variant="light" ml={6}>skipped</Badge>}
                </Table.Td>
                <Table.Td><Text fz="xs" c="dimmed">{[
                  v.role === 'cp' && s.k === 'b' && `+${cpAt(s.id, s.lvl) - cpAt(s.id, s.from)} CP a day`,
                  s.why ? `for ${s.why}` : s.k === 'b' && s.from === 0 && NOTE[s.id],
                ].filter(Boolean).join(' · ')}</Text></Table.Td>
                <Table.Td>{!done[i] && <Button size="compact-xs" variant="subtle" onClick={() => toggleSkip(s)}
                  title={skip[i] ? 'Plan this step again' : 'Leave this step out: it stays in the list as skipped and is not next'}>{skip[i] ? 'Unskip' : 'Skip'}</Button>}</Table.Td>
              </Table.Tr>
            ))}
            {hideDone && steps.every((_, i) => done[i] || skip[i]) && <Table.Tr><Table.Td colSpan={5}><Text c="dimmed" ta="center" py="md">Everything in this plan is built or skipped.</Text></Table.Td></Table.Tr>}
          </Table.Tbody>
        </Table>
      </Card>

      <Accordion variant="contained">
        <Accordion.Item value="lv">
          <Accordion.Control><Group gap="sm" align="baseline"><Text fw={600}>Current levels</Text><Text fz="xs" c="dimmed">set by ticking steps, pasting, or by hand here</Text></Group></Accordion.Control>
          <Accordion.Panel>
            <Stack gap={6}>
              {FT.map(([, n], t) => { const a = fLv(v, t); return a.length ? (
                <Group key={t} gap={4} wrap="wrap"><Text fz="sm" w={110}>{n}</Text>
                  {a.map((x, i) => <NumberInput key={i} size="xs" w={58} min={0} max={20} hideControls value={x}
                    onChange={val => edit(y => { const arr = fLv(y, t); arr[i] = Math.max(0, Math.min(20, Math.round(+val || 0))); y.f[t] = arr; })} />)}
                </Group>) : null; })}
            </Stack>
            <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }} spacing="xs" mt="md">
              {ids.map(id => {
                const top = Math.max(maxLv(id, extra), +v.b[id] || 0);   // levels he added stay after he leaves
                return <Group key={id} gap={6} wrap="nowrap" justify="space-between"><Text fz="sm" truncate>{bName(id, tribe)}</Text>
                  <NumberInput size="xs" w={64} min={0} max={top} value={+v.b[id] || 0}
                    onChange={val => edit(y => { y.b[id] = Math.max(0, Math.min(top, Math.round(+val || 0))); })} /></Group>;
              })}
            </SimpleGrid>
            <Button mt="md" variant="subtle" color="red" onClick={async () => {
              if (await askConfirm('Set every level of this village back to a new village (main building 1, rest 0)?', { ok: 'Reset levels' })) edit(x => { x.f = [[], [], [], []]; x.b = { mb: 1 }; });
            }}>Reset to a new village</Button>
          </Accordion.Panel>
        </Accordion.Item>
      </Accordion>
    </Stack>
  );
}
