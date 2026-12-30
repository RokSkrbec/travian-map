// The map's right-hand panels: Players & villages (everything matching the filters) and Alliance plans
// (each plan alliance's share of its regions). One at a time.
import { ActionIcon, Badge, Box, Button, Checkbox, ColorSwatch, Group, ScrollArea, SegmentedControl, Stack, Text, TextInput, Tooltip, UnstyledButton } from '@mantine/core';
import { IconCopy, IconSearch, IconX } from '@tabler/icons-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { CMP, requestView, set, useApp } from '../app/store';
import { DataTable, tableTsv, type Column, type Sort } from '../components/DataTable';
import type { Village } from '../data/world';
import { useWorld } from '../data/worldIndex';
import type { PlanAlliance } from '../features/plans/model';
import { linked } from '../features/player/PlayerLink';
import { copyText } from '../lib/clipboard';
import { fmt, xyKey } from '../lib/format';
import { OV_ST, TRIBES, shadeCss, swatchCss, type OvStatus } from './colors';
import { vType } from './render';
import { useMapContext } from './useMapData';

const TYPE_NAME = { normal: 'Village', capital: 'Capital', city: 'City' };

function PanelShell({ title, onClose, head, children }: { title: string; onClose: () => void; head?: ReactNode; children: ReactNode }) {
  return (
    <Stack gap={0} h="100%">
      <Stack gap={8} p="sm" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
        <Group justify="space-between"><Text fw={600}>{title}</Text>
          <ActionIcon variant="subtle" color="gray" onClick={onClose} aria-label="Close"><IconX size={16} /></ActionIcon></Group>
        {head}
      </Stack>
      <ScrollArea style={{ flex: 1 }} type="auto" px="sm" py={6}>{children}</ScrollArea>
    </Stack>
  );
}

interface PlayerRow { name: string; ally: string; tribes: number[]; tribe: string; n: number; pop: number; vp: number; vs: Village[] }

export function ResultsPanel() {
  const w = useWorld(), data = useMapContext();
  const resTab = useApp(s => s.resTab), lastRow = useApp(s => s.lastRow);
  const [q, setQ] = useState('');
  const [sorts, setSorts] = useState<Record<string, Sort>>({ players: { key: 'pop', dir: -1 }, villages: { key: 'pop', dir: -1 } });
  const query = q.trim().toLowerCase();

  const players = useMemo(() => {
    const m = new Map<string, PlayerRow>();
    for (const v of data.visible) {
      let p = m.get(v.player);
      if (!p) m.set(v.player, p = { name: v.player, ally: v.ally, tribes: [], tribe: '', n: 0, pop: 0, vp: 0, vs: [] });
      if (!p.tribes.includes(v.tribe)) p.tribes.push(v.tribe);
      p.n++; p.pop += v.pop; p.vp += v.vp; p.vs.push(v);
    }
    for (const p of m.values()) p.tribe = p.tribes.map(t => TRIBES[t]?.[0] ?? '?').join(', ');
    return [...m.values()].filter(p => !query || `${p.name} ${p.ally}`.toLowerCase().includes(query));
  }, [data.visible, query]);
  const villages = useMemo(() => data.visible.filter(v => !query || `${v.name} ${v.player} ${v.ally} ${v.x}|${v.y}`.toLowerCase().includes(query)), [data.visible, query]);

  const pCols: Column<PlayerRow>[] = [
    linked<PlayerRow>({ key: 'name', title: 'Player', cut: true }),
    { key: 'ally', title: 'Alliance', cut: true },
    { key: 'tribe', title: 'Tribe', render: p => <Group gap={3} wrap="nowrap">{p.tribes.map(t => <ColorSwatch key={t} color={TRIBES[t]?.[1] ?? '#fff'} size={8} />)}{p.tribe}</Group> },
    { key: 'n', title: 'Vill.', num: true },
    { key: 'pop', title: 'Pop.', num: true },
    { key: 'vp', title: 'VP', num: true },
  ];
  const vCols: Column<Village>[] = [
    { key: 'name', title: 'Village', cut: true, render: v => <Group gap={4} wrap="nowrap"><ColorSwatch color={data.colorOf(v)} size={8} /><span>{v.name}</span></Group> },
    { key: 'xy', title: 'x|y', value: v => v.x * 1000 + v.y, render: v => `${v.x}|${v.y}`, text: v => `${v.x}|${v.y}` },
    linked<Village>({ key: 'player', title: 'Player', cut: true }),
    { key: 'ally', title: 'Alliance' },
    { key: 'region', title: 'Region', value: v => (v.r >= 0 ? w.names[v.r] : ''), cut: true },
    { key: 'type', title: 'Type', value: v => TYPE_NAME[vType(v)] },
    { key: 'pop', title: 'Pop.', num: true },
    { key: 'vp', title: 'VP', num: true },
  ];
  if (data.cmp) vCols.push({
    key: 'chg', title: 'Change', value: v => { const c = data.cmp!.by.get(v.id); return c ? CMP[c.t][0] + (c.d ? ` ${c.d > 0 ? '+' : ''}${c.d}` : '') : ''; },
    render: v => { const c = data.cmp!.by.get(v.id); return c ? <Text span fz="xs" c={CMP[c.t][1]}>{CMP[c.t][0]}{c.d ? ` ${c.d > 0 ? '+' : '−'}${Math.abs(c.d)}` : ''}</Text> : ''; },
  });

  const isP = resTab === 'players', nPl = isP ? players.length : new Set(villages.map(v => v.player)).size;
  const copy = () => copyText(isP ? tableTsv(pCols, players) : tableTsv(vCols, villages), `Copied ${isP ? players.length : villages.length} rows`);
  return (
    <PanelShell title="Matching filters" onClose={() => set({ panel: '', focus: [] })} head={<>
      <Group justify="space-between">
        <SegmentedControl size="xs" value={resTab} onChange={v => set({ resTab: v as 'players' | 'villages' })} data={[{ value: 'players', label: 'Players' }, { value: 'villages', label: 'Villages' }]} />
        <Tooltip label="Copy this list as tab-separated text (pastes into spreadsheets)"><Button size="xs" variant="default" leftSection={<IconCopy size={14} />} onClick={copy}>Copy list</Button></Tooltip>
      </Group>
      <TextInput size="xs" placeholder="Search this list…" value={q} onChange={e => setQ(e.currentTarget.value)} leftSection={<IconSearch size={14} />} />
      <Text fz="xs" c="dimmed">{isP
        ? `${fmt(players.length)} players · ${fmt(players.reduce((s, p) => s + p.n, 0))} villages · ${fmt(players.reduce((s, p) => s + p.pop, 0))} population. Click a row to show the player's villages on the map, the name for more about them.`
        : `${fmt(villages.length)} villages of ${fmt(nPl)} players. Click a village to jump to it.`}</Text>
    </>}>
      {isP
        ? <DataTable key="p" rows={players} cols={pCols} sort={sorts.players} onSort={s => setSorts(o => ({ ...o, players: s }))} rowKey={p => p.name} limit={300} maxHeight="none"
          onRowClick={p => set({ focus: p.vs, viewReq: { kind: 'fit', keys: p.vs.map(v => xyKey(v.x, v.y)) } })} />
        : <DataTable key="v" rows={villages} cols={vCols} sort={sorts.villages} onSort={s => setSorts(o => ({ ...o, villages: s }))} rowKey={v => String(v.id)} limit={300} maxHeight="none"
          active={v => lastRow === xyKey(v.x, v.y)}
          onRowClick={v => set({ focus: [v], viewReq: { kind: 'center', x: v.x, y: v.y, zoom: 8 } })} />}
    </PanelShell>
  );
}

export function PlansPanel() {
  const w = useWorld();
  const { plan, ovOff } = useApp(useShallow(s => ({ plan: s.plan, ovOff: s.ovOff })));
  useApp(s => s.renVer);   // re-render when renamed plan alliances are found
  const center = (rn: string) => { const r = w.nameIdx.get(rn), a = r != null ? w.geo.anchor[r] : null; if (a) requestView({ kind: 'center', x: a.col - 200, y: 200 - a.row, zoom: 4 }); };
  const order = [...plan.alliances].sort((a, b) => +(a.kind === 'enemy') - +(b.kind === 'enemy'));

  const Row = ({ a, st, rn, label }: { a: PlanAlliance; st: OvStatus; rn: string; label: ReactNode }) => {
    const r = w.nameIdx.get(rn); if (r == null) return null;
    const now = w.allyCanon(a.tag), s = w.regStats[r], me = s.by.get(now) ?? { n: 0, pop: 0, vp: 0 }, sh = s.pop ? Math.round((100 * me.pop) / s.pop) : 0;
    let rv: { tag: string; n: number; pop: number } | null = null;
    for (const [t, x] of s.by) if (t && t !== now && (!rv || x.pop > rv.pop)) rv = { tag: t, ...x };
    const tip = `${rn}: ${now} has ${me.n} of ${s.n} villages, ${fmt(me.pop)} of ${fmt(s.pop)} pop (${sh}%)${me.vp ? `, ${fmt(me.vp)} VP` : ''}` + (rv ? `\nStrongest other alliance: ${rv.tag} (${rv.n} villages, ${fmt(rv.pop)} pop)` : '');
    return (
      <UnstyledButton onClick={() => center(rn)} title={tip} w="100%" py={3} px={4} style={{ borderRadius: 4 }} className="hover-row">
        <Group gap={6} wrap="nowrap">
          <Box w={10} h={10} style={{ background: st === 'enemy' ? swatchCss(a.color, 'enemy') : shadeCss(a.color, st), borderRadius: 2, flex: 'none' }} />
          <Text fz="xs" style={{ flex: 1 }} truncate>{label}</Text>
          <Text fz="xs" c="dimmed">{sh}% · {me.n}/{s.n} vill.</Text>
        </Group>
      </UnstyledButton>
    );
  };
  const Sec = ({ children }: { children: ReactNode }) => <Text fz={10} tt="uppercase" c="dimmed" fw={600} mt={8} mb={2}>{children}</Text>;

  let lastKind = '';
  return (
    <PanelShell title="Alliance plans" onClose={() => set({ panel: '' })}
      head={<Text fz="xs" c="dimmed">Ticked alliances are coloured on the map. Click a region to go to it. Edit plans under Alliance, Region plans.</Text>}>
      {!plan.alliances.length && <Text fz="sm" c="dimmed" mt="sm">No alliance plans yet. Add them under Alliance, Region plans.</Text>}
      <Stack gap="sm">
        {order.map(a => {
          const now = w.allyCanon(a.tag), fate = w.fates.get(a.tag), info = w.allyByTag.get(now), en = a.kind === 'enemy', head = a.kind !== lastKind; lastKind = a.kind;
          const settling = a.teams.filter(t => t.region);
          return (
            <Box key={a.tag}>
              {head && <Text fw={600} fz="sm" mb={4}>{en ? 'Enemy alliances' : 'Friendly alliances'}</Text>}
              <Checkbox size="xs" checked={!ovOff.includes(a.tag)} onChange={e => set({ ovOff: e.currentTarget.checked ? ovOff.filter(t => t !== a.tag) : [...ovOff, a.tag] })}
                label={<Group gap={6} wrap="nowrap">
                  <Group gap={1}>{en ? <Box w={30} h={10} style={{ background: swatchCss(a.color, 'enemy'), borderRadius: 2 }} />
                    : OV_ST.map(st => <Box key={st} w={10} h={10} style={{ background: shadeCss(a.color, st), borderRadius: 2 }} />)}</Group>
                  <Text fw={700} fz="sm">{a.tag}</Text>{now !== a.tag && <Badge size="xs" variant="light" color="blue" tt="none">now {now}</Badge>}{en && <Badge size="xs" color="red" variant="light">enemy</Badge>}
                </Group>} />
              <Text fz="xs" c="dimmed" ml={28}>{info ? `${info.players.size} players · ${info.n} villages · ${fmt(info.pop)} pop · ${fmt(w.allyVP.get(now) || 0)} VP` : fate?.kind === 'merge' ? `merged into ${w.allyCanon(fate.to)}` : "not in today's map.sql"}</Text>
              {en ? <>
                <Sec>Holds ({a.taken.length})</Sec>
                {a.taken.length ? a.taken.map(rn => <Row key={rn} a={a} st="enemy" rn={rn} label={rn} />) : <Text fz="xs" c="dimmed">None listed.</Text>}
              </> : <>
                {settling.length > 0 && <><Sec>Settling now</Sec>{settling.map((t, i) => <Row key={i} a={a} st="settling" rn={t.region} label={<>{t.region} <Text span fz="xs" c="dimmed">· {t.name}</Text></>} />)}</>}
                {a.taken.length > 0 && <><Sec>Taken ({a.taken.length})</Sec>{a.taken.map(rn => <Row key={rn} a={a} st="taken" rn={rn} label={rn} />)}</>}
                {a.planned.length > 0 && <><Sec>Planned next</Sec>{a.planned.map((p, i) => <Row key={i} a={a} st="planned" rn={p.region} label={<>{i + 1}. {p.region}{p.team && <Text span fz="xs" c="dimmed"> · {p.team}</Text>}</>} />)}</>}
                {!settling.length && !a.taken.length && !a.planned.length && <Text fz="xs" c="dimmed" mt={6}>No regions in this plan yet.</Text>}
              </>}
              {a.notes && <><Sec>Notes</Sec><Text fz="xs" style={{ whiteSpace: 'pre-wrap' }}>{a.notes}</Text></>}
            </Box>
          );
        })}
      </Stack>
      {plan.alliances.length > 0 && <Text fz="xs" c="dimmed" mt="sm">Numbers: this alliance's share of the region's population · its villages / all villages there.</Text>}
    </PanelShell>
  );
}
