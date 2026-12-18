// The map's sidebar: day & changes, regions, the plan overlay, display options and the village filters.
import {
  Accordion, Anchor, Badge, Box, Button, Checkbox, ColorSwatch, Group, NumberInput, ScrollArea, SegmentedControl, Select, SimpleGrid,
  Stack, Switch, Text, TextInput, Tooltip, UnstyledButton,
} from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import {
  CMP, DEFAULTS, DISPLAY, VTYPES, requestView, resetFilters, set, setTab, toggleRegion, useApp, type CmpType, type DisplayKey, type VType,
} from '../app/store';
import { useStored } from '../data/storage';
import { useWorld } from '../data/worldIndex';
import { XYInput } from '../components/XYInput';
import { loadTrade } from '../features/trade/model';
import { dayOf } from '../lib/days';
import { fmt, plural } from '../lib/format';
import { onMap, parseXY } from '../lib/xy';
import { OV_ST, TRIBES, shadeCss, swatchCss } from './colors';
import { useMapContext } from './useMapData';

const PANELS = { day: true, regions: true, overlay: true, display: false, type: true, filters: true, ally: false };

export function Sidebar() {
  const w = useWorld(), data = useMapContext();
  const [open, setOpen] = useStored<Record<string, boolean>>('panels', raw => ({ ...PANELS, ...(raw as object) }));
  const s = useApp(useShallow(x => ({ highlighted: x.highlighted, types: x.types, tribes: x.tribes, who: x.who, minPop: x.minPop, onlyVP: x.onlyVP,
    onlyHighlighted: x.onlyHighlighted, allyOn: x.allyOn, plan: x.plan, ovOff: x.ovOff, day: x.day, cmp: x.cmp })));
  const typeOff = Object.values(s.types).filter(v => !v).length + (Object.keys(TRIBES).length - s.tribes.length);
  const nFilters = [s.who.trim(), s.minPop > 0, s.onlyVP, s.onlyHighlighted && s.highlighted.length].filter(Boolean).length;
  const shown = s.plan.alliances.filter(a => !s.ovOff.includes(a.tag)).length;
  const badge = (t: string | number | false) => t ? <Badge size="xs" variant="light" ml={6}>{t}</Badge> : null;

  return (
    <Stack gap={0} h="100%">
      <Text fz="xs" c="dimmed" px="sm" py={6}>
        {w.names.length ? `${w.names.length} regions · ${w.geo.accuracy.agree}/${w.geo.accuracy.checked} villages match the outlines (${(100 * w.geo.accuracy.agree / w.geo.accuracy.checked).toFixed(1)}%)` : plural(w.villages.length, 'village')}
      </Text>
      <ScrollArea style={{ flex: 1 }} type="auto" offsetScrollbars>
        <Accordion multiple variant="default" chevronPosition="left" value={Object.keys(open).filter(k => open[k])}
          onChange={v => setOpen(Object.fromEntries(Object.keys(PANELS).map(k => [k, v.includes(k)])))}
          styles={{ control: { paddingBlock: 2 }, label: { paddingBlock: 8, fontSize: 'var(--mantine-font-size-sm)', fontWeight: 600 }, content: { paddingBottom: 12 } }}>
          <Accordion.Item value="day">
            <Accordion.Control>Day &amp; changes{badge(data.cmp ? 'comparing' : s.day ? dayOf(s.day) : false)}</Accordion.Control>
            <Accordion.Panel><DayPanel /></Accordion.Panel>
          </Accordion.Item>
          {w.names.length > 0 && <Accordion.Item value="regions">
            <Accordion.Control>Regions{badge(s.highlighted.length && `${s.highlighted.length} highlighted`)}</Accordion.Control>
            <Accordion.Panel><RegionsPanel /></Accordion.Panel>
          </Accordion.Item>}
          {w.plans && <Accordion.Item value="overlay">
            <Accordion.Control>Alliance plans overlay{badge(shown && `${shown} shown`)}</Accordion.Control>
            <Accordion.Panel><OverlayPanel /></Accordion.Panel>
          </Accordion.Item>}
          <Accordion.Item value="display">
            <Accordion.Control>Map display</Accordion.Control>
            <Accordion.Panel><DisplayPanel /></Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value="type">
            <Accordion.Control>Village type &amp; tribe{badge(typeOff > 0 && 'filtered')}</Accordion.Control>
            <Accordion.Panel><TypePanel /></Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value="filters">
            <Accordion.Control>Player &amp; village filters{badge(nFilters && `${nFilters} active`)}</Accordion.Control>
            <Accordion.Panel>
              <Stack gap={8}>
                <TextInput size="xs" placeholder="Player name…" value={s.who} onChange={e => set({ who: e.currentTarget.value })} leftSection={<IconSearch size={14} />} />
                <Group gap={8}><Text fz="xs">Min. population</Text>
                  <NumberInput size="xs" w={110} min={0} step={50} value={s.minPop} onChange={v => set({ minPop: +v || 0 })} /></Group>
                <Checkbox size="xs" label="Only villages with victory points" checked={s.onlyVP} onChange={e => set({ onlyVP: e.currentTarget.checked })} />
                <Checkbox size="xs" label="Only in highlighted regions" checked={s.onlyHighlighted} onChange={e => set({ onlyHighlighted: e.currentTarget.checked })} />
              </Stack>
            </Accordion.Panel>
          </Accordion.Item>
          <Accordion.Item value="ally">
            <Accordion.Control>Alliances{badge(s.allyOn.length && `${s.allyOn.length} selected`)}</Accordion.Control>
            <Accordion.Panel><AlliancesPanel /></Accordion.Panel>
          </Accordion.Item>
        </Accordion>
      </ScrollArea>
      <Group justify="space-between" px="sm" py={8} style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
        <Text fz="xs" c="dimmed">Showing {fmt(data.visible.length)} of {fmt(data.mv.length)} villages</Text>
        <Button size="compact-xs" variant="default" onClick={resetFilters}>Reset filters</Button>
      </Group>
    </Stack>
  );
}

function DayPanel() {
  const w = useWorld(), data = useMapContext();
  const { day, cmp, cmpOn } = useApp(useShallow(x => ({ day: x.day, cmp: x.cmp, cmpOn: x.cmpOn })));
  const latest = w.days[w.days.length - 1], cur = day || latest;
  const days = [...w.days].reverse();
  const note = data.error || (data.loading ? 'Loading…' : data.cmp
    ? `Changes from the end of ${dayOf(cmp)} to the end of ${dayOf(cur)}. Villages are coloured by change; untick a kind to hide it. Gone villages are drawn as ×.`
    : day ? `The map shows the villages at the end of ${dayOf(cur)}. Village type and victory points are today's. The alliance list shows this day's alliances under today's names (renamed ones say what they were called).`
      : `Tracking started with the world at the end of ${dayOf(w.days[0])}.`);
  return (
    <Stack gap={8}>
      <Group justify="space-between" wrap="nowrap"><Text fz="xs">Map at the end of</Text>
        <Select size="xs" w={170} allowDeselect={false} value={day || 'latest'} comboboxProps={{ withinPortal: true }}
          data={days.map(d => ({ value: d === latest ? 'latest' : d, label: dayOf(d) + (d === latest ? ' (latest)' : '') }))}
          onChange={v => { const d = v === 'latest' || !v ? '' : v; set({ day: d, cmp: cmp && cmp < (d || latest) ? cmp : '' }); }} /></Group>
      <Group justify="space-between" wrap="nowrap"><Text fz="xs">Compare with</Text>
        <Select size="xs" w={170} allowDeselect={false} value={cmp || 'none'} comboboxProps={{ withinPortal: true }}
          data={[{ value: 'none', label: '— nothing —' }, ...days.filter(d => d < cur).map(d => ({ value: d, label: dayOf(d) }))]}
          onChange={v => set({ cmp: v === 'none' || !v ? '' : v })} /></Group>
      {data.cmp && (
        <SimpleGrid cols={2} spacing={4} verticalSpacing={4}>
          {(Object.keys(CMP) as CmpType[]).map(k => (
            <Tooltip key={k} label={CMP[k][2]} multiline maw={260} openDelay={400}>
              <Checkbox size="xs" checked={cmpOn.includes(k)}
                onChange={e => set({ cmpOn: e.currentTarget.checked ? [...cmpOn, k] : cmpOn.filter(x => x !== k) })}
                label={<Group gap={4} wrap="nowrap"><ColorSwatch color={CMP[k][1]} size={10} />{CMP[k][0]}<Text span fz="xs" c="dimmed">{fmt(data.cmp!.n[k])}</Text></Group>} />
            </Tooltip>
          ))}
        </SimpleGrid>
      )}
      <Text fz="xs" c={data.error ? 'red' : 'dimmed'}>{note}</Text>
    </Stack>
  );
}

function RegionsPanel() {
  const w = useWorld();
  const highlighted = useApp(x => x.highlighted);
  const [q, setQ] = useState(''), [go, setGo] = useState<{ x: number; y: number } | null>(null);
  const hl = new Set(highlighted), vil = highlighted.reduce((n, r) => n + w.geo.counts[r], 0);
  const sorted = useMemo(() => [...w.names.keys()].sort((a, b) => w.names[a].localeCompare(w.names[b])), [w]);
  const list = sorted.filter(r => w.names[r].toLowerCase().includes(q.trim().toLowerCase()));
  const center = (r: number) => { const a = w.geo.anchor[r]; if (a) requestView({ kind: 'center', x: a.col - 200, y: 200 - a.row, zoom: 4 }); };
  const goto = (p: { x: number; y: number } | null) => { if (p && onMap(p)) requestView({ kind: 'center', x: p.x, y: p.y, zoom: 4 }); };
  return (
    <Stack gap={8}>
      <TextInput size="xs" placeholder="Filter regions or go to x|y…" value={q} leftSection={<IconSearch size={14} />}
        onChange={e => { const v = e.currentTarget.value, p = parseXY(v); if (p) goto(p); else setQ(v); }} />
      <Group gap={6}><Text fz="xs" c="dimmed">Go to</Text><XYInput value={go} onChange={setGo} onEnter={goto} />
        <Button size="compact-xs" variant="light" onClick={() => goto(go)}>Go</Button></Group>
      <Group justify="space-between">
        <Text fz="xs">{highlighted.length ? `${highlighted.length} highlighted · ${fmt(vil)} villages` : 'No regions highlighted'}</Text>
        <Button size="compact-xs" variant="default" disabled={!highlighted.length} onClick={() => set({ highlighted: [] })}>Clear</Button>
      </Group>
      <Box mah={260} style={{ overflow: 'auto' }}>
        {list.map(r => (
          <Group key={r} gap={6} wrap="nowrap" py={2} px={4} style={{ borderRadius: 4 }} bg={hl.has(r) ? 'var(--mantine-primary-color-light)' : undefined}>
            <Checkbox size="xs" checked={hl.has(r)} onChange={() => toggleRegion(r)} aria-label={w.names[r]} />
            <ColorSwatch color={w.geo.colors[r]} size={10} />
            <UnstyledButton fz="xs" style={{ flex: 1 }} onClick={() => center(r)} title="Zoom to this region">{w.names[r]}</UnstyledButton>
            <Text fz="xs" c="dimmed">{w.geo.counts[r]}</Text>
          </Group>
        ))}
      </Box>
    </Stack>
  );
}

function OverlayPanel() {
  const { plan, ovOff } = useApp(useShallow(x => ({ plan: x.plan, ovOff: x.ovOff })));
  if (!plan.alliances.length) return <Text fz="xs">No alliance plans yet. Add them in the <Anchor fz="xs" onClick={() => setTab('plans')}>Alliance plans</Anchor> tab.</Text>;
  const toggle = (tag: string, on: boolean) => set({ ovOff: on ? ovOff.filter(t => t !== tag) : [...ovOff, tag] });
  const group = (kind: 'friend' | 'enemy') => plan.alliances.filter(a => a.kind === kind);
  return (
    <Stack gap={6}>
      {(['friend', 'enemy'] as const).map(kind => group(kind).length > 0 && (
        <Stack key={kind} gap={4}>
          <Group justify="space-between"><Text fz={10} tt="uppercase" c="dimmed" fw={600}>{kind === 'friend' ? 'Friendly' : 'Enemy'}</Text>
            {kind === 'friend' && <Text fz={10} c="dimmed">taken · settling · planned</Text>}</Group>
          {group(kind).map(a => (
            <Checkbox key={a.tag} size="xs" checked={!ovOff.includes(a.tag)} onChange={e => toggle(a.tag, e.currentTarget.checked)}
              styles={{ body: { alignItems: 'center' }, labelWrapper: { flex: 1 } }}
              label={<Group gap={6} wrap="nowrap" justify="space-between">
                <Group gap={6} wrap="nowrap">
                  <Group gap={1} wrap="nowrap">{kind === 'enemy' ? <Box w={30} h={10} style={{ background: swatchCss(a.color, 'enemy'), borderRadius: 2 }} />
                    : OV_ST.map(st => <Box key={st} w={10} h={10} style={{ background: shadeCss(a.color, st), borderRadius: 2 }} />)}</Group>
                  <Text fz="xs" fw={600}>{a.tag}</Text>
                </Group>
                <Text fz="xs" c="dimmed" title={kind === 'enemy' ? 'regions held' : 'taken · settling · planned'}>
                  {kind === 'enemy' ? `${a.taken.length} held` : `${a.taken.length} · ${a.teams.filter(t => t.region).length} · ${a.planned.length}`}</Text>
              </Group>} />
          ))}
        </Stack>
      ))}
      <Group gap={4} justify="flex-end">
        <Button size="compact-xs" variant="default" onClick={() => set({ ovOff: [] })}>All</Button>
        <Button size="compact-xs" variant="default" onClick={() => set({ ovOff: plan.alliances.map(a => a.tag) })}>None</Button>
      </Group>
      <Text fz="xs" c="dimmed">Each alliance has its own colour (set in the Alliance plans tab): taken = its colour, settling now = darker, planned next = lighter. Enemy regions are in the enemy's colour, hatched. Wide stripes = a region in several shown plans. Other regions turn grey.</Text>
    </Stack>
  );
}

function DisplayPanel() {
  const { display, colorBy } = useApp(useShallow(x => ({ display: x.display, colorBy: x.colorBy })));
  const [trade, setTrade] = useStored('trade', loadTrade);
  return (
    <Stack gap={6}>
      {(Object.keys(DISPLAY) as DisplayKey[]).map(k => (
        <Switch key={k} size="xs" label={DISPLAY[k]} checked={display[k]} onChange={e => set({ display: { ...display, [k]: e.currentTarget.checked } })} />
      ))}
      <Switch size="xs" label="Trade routes & merchants" checked={!!trade.map} onChange={e => { const on = e.currentTarget.checked; setTrade(t => ({ ...t, map: on ? 1 : 0 })); }}
        title="Routes pasted in the Trade routes tab, with the merchants on the road now. Hover a merchant for its load and arrival" />
      <Group gap={8} mt={4}><Text fz="xs">Colour villages by</Text>
        <SegmentedControl size="xs" value={colorBy} onChange={v => set({ colorBy: v as 'tribe' | 'ally' })} data={[{ value: 'tribe', label: 'Tribe' }, { value: 'ally', label: 'Alliance' }]} /></Group>
    </Stack>
  );
}

function TypePanel() {
  const w = useWorld();
  const { types, tribes } = useApp(useShallow(x => ({ types: x.types, tribes: x.tribes })));
  const tc = useMemo(() => { const c: Record<number, number> = {}; for (const v of w.villages) c[v.tribe] = (c[v.tribe] || 0) + 1; return c; }, [w]);
  return (
    <Stack gap={8}>
      <Group gap="md">
        {(Object.keys(VTYPES) as VType[]).map(k => (
          <Checkbox key={k} size="xs" label={VTYPES[k]} checked={types[k]} onChange={e => set({ types: { ...types, [k]: e.currentTarget.checked } })} />
        ))}
      </Group>
      <SimpleGrid cols={2} spacing={4} verticalSpacing={6}>
        {Object.entries(TRIBES).map(([id, [name, col]]) => (
          <Checkbox key={id} size="xs" checked={tribes.includes(+id)}
            onChange={e => set({ tribes: e.currentTarget.checked ? [...tribes, +id] : tribes.filter(t => t !== +id) })}
            label={<Group gap={4} wrap="nowrap"><ColorSwatch color={col} size={10} />{name}<Text span fz="xs" c="dimmed">{fmt(tc[+id] || 0)}</Text></Group>} />
        ))}
      </SimpleGrid>
    </Stack>
  );
}

function AlliancesPanel() {
  const w = useWorld(), data = useMapContext();
  const { allyOn, colorBy, day } = useApp(useShallow(x => ({ allyOn: x.allyOn, colorBy: x.colorBy, day: x.day })));
  const [q, setQ] = useState('');
  const query = q.trim().toLowerCase(), old = !!day;
  const list = data.dayAllies.filter(a => !query || a.tag.toLowerCase().includes(query) || [...a.was].some(x => x.toLowerCase().includes(query)));
  return (
    <Stack gap={8}>
      <Group gap={6} wrap="nowrap">
        <TextInput size="xs" style={{ flex: 1 }} placeholder="Find alliance…" value={q} onChange={e => setQ(e.currentTarget.value)} leftSection={<IconSearch size={14} />} />
        <Button size="compact-xs" variant="default" disabled={!allyOn.length} onClick={() => set({ allyOn: [] })}>Clear</Button>
      </Group>
      <Box mah={280} style={{ overflow: 'auto' }}>
        {list.map(a => {
          const gone = old && a.tag && !w.allyByTag.has(a.tag);
          return (
            <Group key={a.tag} gap={6} wrap="nowrap" py={2} px={4} style={{ borderRadius: 4 }} bg={allyOn.includes(a.tag) ? 'var(--mantine-primary-color-light)' : undefined}
              title={`${a.players.size} players · ${a.n} villages · ${a.pop} population${old ? ' on this day' : ''}` + (a.was.size ? `\nCalled ${[...a.was].join(', ')} on this day, renamed since` : '') + (gone ? '\nThis alliance name no longer exists today' : '')}>
              <Checkbox size="xs" checked={allyOn.includes(a.tag)} aria-label={a.tag || 'no alliance'}
                onChange={e => set({ allyOn: e.currentTarget.checked ? [...allyOn, a.tag] : allyOn.filter(t => t !== a.tag) })} />
              {colorBy === 'ally' && <ColorSwatch color={data.allyColor(a.tag)} size={10} />}
              <Text fz="xs" style={{ flex: 1 }} truncate>{a.tag || <i>(no alliance)</i>}
                {a.was.size > 0 && <Text span fz={10} c="dimmed"> was {[...a.was].join(', ')}</Text>}{gone && <Text span fz={10} c="dimmed"> old</Text>}</Text>
              <Text fz="xs" c="dimmed">{a.n} · {fmt(a.pop)}</Text>
            </Group>
          );
        })}
      </Box>
      <Text fz="xs" c="dimmed">Tick alliances to show only their villages. Sorted by villages · population.</Text>
    </Stack>
  );
}

export { DEFAULTS };
