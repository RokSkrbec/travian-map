// Attacks: group attack, fake & defence coordinator. 1 targets, 2 sending villages, 3 landing times and a grid of
// travel times where a click plans a send, 4 the schedule with reminders and in-game messages per player.
import {
  ActionIcon, Alert, Anchor, Badge, Box, Button, Card, Checkbox, Code, Group, NumberInput, Paper, SegmentedControl, Select, SimpleGrid, Stack, Stat,
  Switch, Table, Text, TextInput, ThemeIcon, Title, Tooltip, UnstyledButton,
} from '@mantine/core';
import { IconBell, IconBolt, IconCopy, IconLink, IconMap, IconPlus, IconX } from '@tabler/icons-react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { set } from '../../app/store';
import { PlayerLink } from '../player/PlayerLink';
import { VillagePicker } from '../../components/VillagePicker';
import { useWorld, type WorldIndex } from '../../data/worldIndex';
import { askConfirm } from '../../lib/confirm';
import { copyText } from '../../lib/clipboard';
import { hms, xyKey } from '../../lib/format';
import type { XY } from '../../lib/xy';
import { tribeName } from '../../map/colors';
import {
  ARTS, BOOTS, CLASH_S, KIND_COL, LETTERS, atkDefault, atkNorm, b64d, earliest, sendKey, sendRows, timesOf, travelSec, unitTxt, unitsOf, vLabel,
  type AttackPlan, type Kind, type SendRow,
} from './model';
import { testHere } from '../../reminders/local';
import { canNotify } from '../../reminders/push';
import { useSync } from '../../reminders/sync';
import { attackLink, editAtk, editRemind, remId, remLead, replaceAtk, useAttack, useRemind } from './state';

const useNow = (ms = 1000) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
};
const KindBadge = ({ k, onClick, title }: { k: Kind | 'support'; onClick?: () => void; title?: string }) => (
  <Badge size="sm" variant="light" title={title} style={{ cursor: onClick ? 'pointer' : undefined, color: KIND_COL[k], background: KIND_COL[k] + '22' }} onClick={onClick}>{k}</Badge>
);
const Lid = ({ id, kind }: { id: string; kind?: Kind | 'support' }) => (
  <Badge size="xs" radius="sm" variant={kind ? 'filled' : 'outline'} color="gray" style={kind ? { background: KIND_COL[kind], color: '#111' } : undefined}>{id}</Badge>
);
const Two = ({ a, b }: { a: ReactNode; b: ReactNode }) => <><div>{a}</div><Text fz="xs" c="dimmed">{b}</Text></>;
const Step = ({ n, done, title, note }: { n: number; done: boolean; title: string; note?: string }) => (
  <Group gap="sm" mb="sm" align="center">
    <ThemeIcon radius="xl" size="md" variant={done ? 'filled' : 'light'} color={done ? 'green' : 'gray'}>{n}</ThemeIcon>
    <Title order={4}>{title}</Title>{note && <Text fz="xs" c="dimmed">{note}</Text>}
  </Group>
);
function KindCounts({ list, D }: { list: { c: Kind }[]; D: boolean }) {
  if (D) return list.length ? <>{list.length}</> : <Text span c="dimmed">0</Text>;
  const r = list.filter(s => s.c === 'real').length, f = list.length - r;
  if (!list.length) return <Text span c="dimmed">0</Text>;
  return <Group gap={4} justify="flex-end" wrap="nowrap">{r > 0 && <KindBadge k="real" title={`${r} real`} />}{r > 0 && r}{f > 0 && <KindBadge k="fake" title={`${f} fake`} />}{f > 0 && f}</Group>;
}
function message(w: WorldIndex, atk: AttackPlan, rows: SendRow[], player: string) {
  const D = atk.mode === 'defence', mine = rows.filter(r => player === '*' || r.A.player === player), tz = +atk.tz || 0, { srv, parse } = timesOf(tz);
  const out = [`${D ? 'Defence' : 'Attack'} plan${player === '*' ? '' : ' for ' + player} · server time (UTC${tz >= 0 ? '+' : ''}${tz})`];
  for (const x of atk.L) {
    const m = mine.filter(r => r.lid === x.id); if (!m.length) continue;
    const L = parse(x.t);
    out.push('', `${atk.L.length > 1 ? 'Landing ' + x.id + ': ' : ''}${D ? 'arrive by' : 'land at'} ${L != null && L > 0 ? srv(L, true) : '(no time set)'}`);
    for (const r of m) out.push([r.send != null ? 'Send ' + srv(r.send, true) : 'Travel ' + hms(r.tr), D ? 'SUPPORT' : r.kind.toUpperCase(),
      `from ${r.A.name} (${r.a[0]}|${r.a[1]})${player === '*' ? ' [' + r.A.player + ']' : ''}`, `to ${r.T.name} (${r.t[0]}|${r.t[1]}) ${r.T.player}`,
      unitTxt(w, r.a), `${r.d.toFixed(1)} fields`, `travel ${hms(r.tr)}`].join(' · '));
  }
  return out.join('\n');
}

export function AttacksTab() {
  const w = useWorld(), atk = useAttack(s => s.atk), now = useNow();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const D = atk.mode === 'defence', many = atk.L.length > 1, { srv } = timesOf(atk.tz);
  const rows = useMemo(() => sendRows(w, atk), [w, atk]);
  const landOf = (id: string) => timesOf(atk.tz).parse(atk.L.find(x => x.id === id)?.t ?? '');

  // a plan opened from a link (#attacks=…) replaces the saved one, after asking if that one has content
  useEffect(() => {
    if (!location.hash.startsWith('#attacks=')) return;
    const b = location.hash.slice(9);
    history.replaceState(null, '', location.pathname + location.search + '#attacks');
    (async () => {
      let p: unknown = null; try { p = JSON.parse(b64d(b)); } catch { /* damaged */ }
      if (!p || !Array.isArray((p as AttackPlan).t)) { setMsg({ kind: 'err', text: 'This plan link is damaged; your own plan was kept.' }); return; }
      const theirs = atkNorm(p), mine = useAttack.getState().atk;
      if (JSON.stringify(mine) !== JSON.stringify(theirs) && (mine.t.length || mine.a.length)
        && !await askConfirm('Open the plan from this link? It replaces the plan saved in this browser.', { title: 'Open shared plan?', ok: 'Open it', danger: false })) return;
      replaceAtk(theirs);
      setMsg({ kind: 'ok', text: `Plan loaded from the link: ${theirs.t.length} targets, ${theirs.a.length} sending villages, ${theirs.s.length} sends.` });
    })();
  }, []);

  const addTargets = (list: XY[]) => editAtk(p => { for (const { x, y } of list) if (!p.t.some(t => t[0] === x && t[1] === y)) p.t.push([x, y, 'real']); });
  const addSources = (list: XY[]) => editAtk(p => {
    for (const { x, y } of list) if (!p.a.some(a => a[0] === x && a[1] === y)) {
      const slow = unitsOf(vLabel(w, x, y).tribe).findIndex(u => u[1] === 3);
      p.a.push([x, y, D ? 0 : Math.max(0, slow), 0, 0, 0, 1, 7]);
    }
  });
  const newPlan = async () => {
    if (!await askConfirm('Start a new plan? The current plan in this browser is removed (links you shared keep working).', { title: 'New plan?', ok: 'Start a new plan' })) return;
    const p = atkDefault(); p.mode = atk.mode; p.tz = atk.tz; replaceAtk(p); setMsg(null);
  };
  const showOnMap = () => {
    editAtk(p => { p.map = 1; });
    const keys = [...atk.t, ...atk.a].map(p => xyKey(p[0], p[1]));
    set({ page: 'map', ...(keys.length ? { viewReq: { kind: 'fit', keys } } : {}) });
  };

  const ok = atk.s.length > 0 && [...new Set(atk.s.map(s => s.l))].every(id => (landOf(id) ?? NaN) > 0);
  return (
    <Stack gap="md" p="md" maw={1500} mx="auto">
      <Group justify="space-between" wrap="wrap">
        <Group gap="md">
          <Title order={2}>Attack timing</Title>
          <SegmentedControl size="xs" value={atk.mode} onChange={v => editAtk(p => { p.mode = v === 'defence' ? 'defence' : 'attack'; })}
            data={[{ value: 'attack', label: 'Attack' }, { value: 'defence', label: 'Defence' }]} title="Attack: hits and fakes landing at one time. Defence: support arriving before a time" />
        </Group>
        <Group gap={8} wrap="wrap">
          <Switch size="xs" label="Lines on map" checked={!!atk.map} onChange={e => { const on = e.currentTarget.checked; editAtk(p => { p.map = on ? 1 : 0; }); }} title="Draw this plan's sends as arrows on the map" />
          {many && <Select size="xs" w={170} allowDeselect={false} value={atk.ml || 'all'} title="Which landing's sends to draw on the map"
            data={[{ value: 'all', label: 'all landings' }, ...atk.L.map(x => ({ value: x.id, label: `landing ${x.id} only` }))]}
            onChange={v => editAtk(p => { p.ml = v === 'all' || !v ? '' : v; p.map = 1; })} />}
          <Button size="xs" variant="default" leftSection={<IconMap size={14} />} onClick={showOnMap} title="Open the map zoomed to this plan">Show on map</Button>
          <Button size="xs" leftSection={<IconLink size={14} />} onClick={() => copyText(attackLink(), 'Plan link copied')} title="A link that contains the whole plan: targets, villages, settings, sends and landing time">Copy plan link</Button>
          <Button size="xs" variant="subtle" color="red" onClick={newPlan} title="Start over (plan links you shared keep working)">New plan</Button>
        </Group>
      </Group>
      {msg && <Alert color={msg.kind === 'ok' ? 'green' : 'red'} withCloseButton onClose={() => setMsg(null)} p="xs">{msg.text}</Alert>}

      <Summary atk={atk} rows={rows} now={now} />

      <SimpleGrid cols={{ base: 1, lg: 2 }}>
        <Card withBorder>
          <Step n={1} done={atk.t.length > 0} title={D ? 'Villages to defend' : 'Targets'} note={D ? 'where the support has to arrive' : 'planned real or fake · single sends can differ'} />
          <VillagePicker mode="many" onAdd={addTargets} />
          <Targets atk={atk} />
        </Card>
        <Card withBorder>
          <Step n={2} done={atk.a.length > 0} title={D ? 'Supporting villages' : 'Attacking villages'} note="the unit sets the speed: the slowest one is picked when you add a village" />
          <VillagePicker mode="many" mine onAdd={addSources} />
          <Senders atk={atk} />
        </Card>
      </SimpleGrid>

      <Card withBorder>
        <Step n={3} done={ok} title="Timing & sends" note="one or more landing times · click cells to plan sends" />
        <Group gap="sm" mb="sm">
          <NumberInput size="xs" w={150} label="Server time zone (UTC+)" step={1} min={-12} max={14} value={atk.tz}
            onChange={v => editAtk(p => { p.tz = +v || 0; })} description="all times are server time" title="The game server's time zone (the clock shown in the game). rog.x2 runs on UTC. Stored in the plan link" />
        </Group>
        <Lands atk={atk} rows={rows} now={now} />
        <Grid atk={atk} now={now} />
      </Card>

      <Card withBorder>
        <Step n={4} done={ok} title="Schedule & messages" note="every send in order · copy each player's part for an in-game message" />
        <Schedule atk={atk} rows={rows} now={now} srv={srv} />
      </Card>
    </Stack>
  );
}

function Summary({ atk, rows, now }: { atk: AttackPlan; rows: SendRow[]; now: number }) {
  const D = atk.mode === 'defence', many = atk.L.length > 1, { srv, parse } = timesOf(atk.tz), tz = +atk.tz || 0;
  const nx = rows.find(r => r.send != null && r.send >= now);
  const real = rows.filter(r => r.kind === 'real').length, fake = rows.filter(r => r.kind === 'fake').length, clash = rows.filter(r => r.clash).length;
  const landOf = (id: string) => parse(atk.L.find(x => x.id === id)?.t ?? '') ?? NaN;
  const tooEarly = atk.L.filter(x => { const L = landOf(x.id), E = earliest(rows, x.id); return L > 0 && E && L < E.ms; }).map(x => x.id);
  const lands = atk.L.map(x => { const L = landOf(x.id); return (many ? x.id + ' ' : '') + (L > 0 ? srv(L) : '—'); }).join(' · ');
  const S = ({ label, value, sub, c, tip, off }: { label: string; value: ReactNode; sub?: string; c?: string; tip?: string; off?: boolean }) => (
    <Paper withBorder p="xs" title={tip} style={{ opacity: off ? 0.55 : 1 }}>
      <Stat size="sm">
        <Stat.Label>{label}</Stat.Label>
        <Stat.Value c={c}>{value}</Stat.Value>
      </Stat>
      {sub && <Text fz="xs" c="dimmed">{sub}</Text>}
    </Paper>
  );
  return (
    <SimpleGrid cols={{ base: 2, sm: 4, lg: clash ? 7 : 6 }} spacing="xs">
      <S label={D ? 'To defend' : 'Targets'} value={atk.t.length} off={!atk.t.length} />
      <S label={D ? 'Supporting' : 'Villages'} value={atk.a.length} off={!atk.a.length} />
      <S label="Sends" value={atk.s.length} sub={!D && atk.s.length ? `${real} real · ${fake} fake` : undefined} off={!atk.s.length} />
      <S label={D ? (many ? 'Arrivals' : 'Arrive by') : many ? 'Landings' : 'Lands at'} value={lands} c={tooEarly.length ? 'red' : undefined} off={!atk.L.some(x => landOf(x.id) > 0)}
        tip={tooEarly.length ? `Earlier than possible (${tooEarly.join(', ')}): some sends would have to leave in the past` : atk.L.map(x => x.id + ': ' + (landOf(x.id) > 0 ? srv(landOf(x.id), true) : 'not set')).join('\n')} />
      {clash > 0 && <S label="Tight sends" value={clash} c="red" tip={`Sends from the same village less than ${CLASH_S} s apart: marked ⚠ in the schedule`} />}
      <S label="Next send in" value={nx ? hms((nx.send! - now) / 1000) : '—'} c={nx ? 'orange' : undefined} off={!nx}
        tip={nx ? `${nx.A.player}: ${nx.A.name} → ${nx.T.name}, at ${srv(nx.send!, true)}` : undefined} />
      <S label="Server time" value={srv(now)} tip={`${srv(now, true)} (UTC${tz >= 0 ? '+' : ''}${tz})`} />
    </SimpleGrid>
  );
}

function Targets({ atk }: { atk: AttackPlan }) {
  const w = useWorld(), D = atk.mode === 'defence';
  if (!atk.t.length) return <Text component="div" fz="sm" c="dimmed" ta="center" py="lg">
    {D ? 'Pick the villages that need support: alliance → player → village, or type x|y.'
      : <>Pick enemy villages: alliance → player → village, or type x|y.<br />Each target is planned as <KindBadge k="real" /> or <KindBadge k="fake" /> (click to switch); single sends can still differ, so one target can get both.</>}
  </Text>;
  return (
    <Table fz="sm" mt="sm" verticalSpacing={4} striped>
      <Table.Thead><Table.Tr>
        {!D && <Table.Th title="Planned kind: what a click in the grid adds when 'As target' is picked">Plan</Table.Th>}
        <Table.Th>Village</Table.Th><Table.Th>Player</Table.Th><Table.Th ta="right">Pop</Table.Th>
        <Table.Th ta="right" title={D ? 'Planned support' : 'Real attacks and fakes planned'}>Sends</Table.Th><Table.Th />
      </Table.Tr></Table.Thead>
      <Table.Tbody>{atk.t.map((t, i) => {
        const L = vLabel(w, t[0], t[1]), k = xyKey(t[0], t[1]), ss = atk.s.filter(s => s.k.endsWith('>' + k));
        return (
          <Table.Tr key={k}>
            {!D && <Table.Td><KindBadge k={t[2]} title="Planned kind for new sends: click to switch" onClick={() => editAtk(p => { p.t[i][2] = p.t[i][2] === 'real' ? 'fake' : 'real'; })} /></Table.Td>}
            <Table.Td><Two a={L.name} b={<Anchor href={`${w.info.url}/position_details.php?x=${t[0]}&y=${t[1]}`} target="_blank" rel="noopener" fz="xs">{t[0]}|{t[1]} ↗</Anchor>} /></Table.Td>
            <Table.Td><Two a={L.player ? <PlayerLink name={L.player} /> : '—'} b={L.ally || 'no alliance'} /></Table.Td>
            <Table.Td ta="right">{L.pop || ''}</Table.Td>
            <Table.Td ta="right"><KindCounts list={ss} D={D} /></Table.Td>
            <Table.Td><ActionIcon size="sm" variant="subtle" color="red" title="Remove this target and its sends"
              onClick={() => editAtk(p => { p.s = p.s.filter(s => !s.k.endsWith('>' + k)); p.t.splice(i, 1); })}><IconX size={14} /></ActionIcon></Table.Td>
          </Table.Tr>
        );
      })}</Table.Tbody>
    </Table>
  );
}

function Senders({ atk }: { atk: AttackPlan }) {
  const w = useWorld(), D = atk.mode === 'defence';
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (!atk.a.length) return <Text fz="sm" c="dimmed" ta="center" py="lg">{D ? 'Add the villages that send support.' : 'Add the villages that attack. Each gets a unit (the slowest by default) and its own speed bonuses.'}</Text>;
  const speedSum = (a: number[]) => {
    const p: string[] = []; if (+a[3]) p.push('TS ' + a[3]); if (a[4]) p.push('hero' + (+a[5] ? ` +${a[5]}% boots` : '')); if (+a[6] > 1) p.push('artifact ×' + a[6]);
    return p.join(' · ') || 'no speed bonus';
  };
  const setF = (i: number, f: number, v: number) => editAtk(p => { p.a[i][f] = v; });
  return (
    <Table fz="sm" mt="sm" verticalSpacing={4} striped>
      <Table.Thead><Table.Tr>
        <Table.Th>Village</Table.Th><Table.Th>Player</Table.Th>
        <Table.Th title="The unit sent from this village: it sets the travel speed. The slowest one is picked when you add a village">Unit</Table.Th>
        <Table.Th>Speed bonuses</Table.Th><Table.Th ta="right">Sends</Table.Th><Table.Th />
      </Table.Tr></Table.Thead>
      <Table.Tbody>{atk.a.map((a, i) => {
        const L = vLabel(w, a[0], a[1]), key = xyKey(a[0], a[1]), ss = atk.s.filter(s => s.k.startsWith(key + '>')), isOpen = open.has(key);
        const toggle = () => setOpen(o => { const n = new Set(o); if (n.has(key)) n.delete(key); else n.add(key); return n; });
        return (
          <Fragment key={key}>
            <Table.Tr>
              <Table.Td><Two a={L.name} b={`${a[0]}|${a[1]}`} /></Table.Td>
              <Table.Td><Two a={<PlayerLink name={L.player} />} b={tribeName(L.tribe)} /></Table.Td>
              <Table.Td><Select size="xs" w={190} allowDeselect={false} value={String(a[2])} comboboxProps={{ withinPortal: true }}
                data={unitsOf(L.tribe).map((u, j) => ({ value: String(j), label: `${u[0]} (${u[1]})` }))} onChange={v => setF(i, 2, +(v ?? 0))} /></Table.Td>
              <Table.Td><UnstyledButton onClick={toggle} title={isOpen ? 'Close' : 'Set Tournament Square, hero, boots and artifact'}>
                <Group gap={4} wrap="nowrap"><IconBolt size={14} /><Text fz="xs">{speedSum(a)}</Text><Text fz="xs" c="dimmed">{isOpen ? 'Close ▴' : 'Edit ▾'}</Text></Group>
              </UnstyledButton></Table.Td>
              <Table.Td ta="right"><KindCounts list={ss} D={D} /></Table.Td>
              <Table.Td><ActionIcon size="sm" variant="subtle" color="red" title="Remove this village and its sends"
                onClick={() => editAtk(p => { p.s = p.s.filter(s => !s.k.startsWith(key + '>')); p.a.splice(i, 1); })}><IconX size={14} /></ActionIcon></Table.Td>
            </Table.Tr>
            {isOpen && <Table.Tr><Table.Td colSpan={6}>
              <Group gap="md" py={4} wrap="wrap" align="flex-end">
                <NumberInput size="xs" w={140} label="Tournament Square" min={0} max={20} value={a[3]} onChange={v => setF(i, 3, +v || 0)} title="Tournament Square level: +20% per level beyond 20 fields" />
                <Checkbox size="xs" label="Hero goes" checked={!!a[4]} onChange={e => setF(i, 4, e.currentTarget.checked ? 1 : 0)} title="Sends from this village take the hero along; boots only count then" mb={6} />
                <NumberInput size="xs" w={100} label="Hero speed" min={1} step={1} value={a[7]} onChange={v => setF(i, 7, +v || 7)} title="Hero's own speed in fields/hour (base, with horse more)" />
                <Select size="xs" w={110} label="Boots" allowDeselect={false} value={String(a[5])} data={BOOTS.map(b => ({ value: String(b), label: b ? `+${b}%` : 'none' }))}
                  onChange={v => setF(i, 5, +(v ?? 0))} title="Hero boots: extra speed beyond 20 fields, only when the hero goes" />
                <Select size="xs" w={210} label="Artifact" allowDeselect={false} value={String(a[6])} data={ARTS.map(([m, l]) => ({ value: String(m), label: l }))}
                  onChange={v => setF(i, 6, +(v ?? 1))} title="Titan boots artifact: multiplies the speed" />
              </Group>
            </Table.Td></Table.Tr>}
          </Fragment>
        );
      })}</Table.Tbody>
    </Table>
  );
}

function Lands({ atk, rows, now }: { atk: AttackPlan; rows: SendRow[]; now: number }) {
  const D = atk.mode === 'defence', many = atk.L.length > 1, { srv, parse } = timesOf(atk.tz);
  const addLanding = () => editAtk(p => {
    const used = new Set(p.L.map(x => x.id)), nid = [...LETTERS].find(c => !used.has(c)); if (!nid) return;
    p.L.push({ id: nid, t: '' }); p.b.l = nid;
  });
  const del = async (id: string) => {
    const n = atk.s.filter(s => s.l === id).length;
    if (n && !await askConfirm(`Remove landing ${id} and its ${n} send${n > 1 ? 's' : ''}?`, { ok: 'Remove' })) return;
    editAtk(p => { p.L = p.L.filter(x => x.id !== id); p.s = p.s.filter(s => s.l !== id); if (p.b.l === id) p.b.l = p.L[0].id; if (p.ml === id) p.ml = ''; });
  };
  return (
    <Stack gap={6} mb="sm">
      {atk.L.map(x => {
        const L = parse(x.t), mine = rows.filter(r => r.lid === x.id), E = earliest(rows, x.id);
        const late = L != null && L > 0 ? mine.filter(r => r.send! < now).length : 0;
        return (
          <Paper key={x.id} withBorder p={6} px="sm" bg={atk.b.l === x.id && many ? 'var(--mantine-primary-color-light)' : undefined}>
            <Group gap="sm" wrap="wrap">
              <Lid id={x.id} />
              <TextInput size="xs" w={210} leftSection={<Text fz={11} c="dimmed" pl={4}>{D ? 'Arrive by' : 'Land at'}</Text>} leftSectionWidth={68}
                placeholder="2026-12-10 22:30:00" value={x.t} error={Number.isNaN(L) ? true : undefined}
                title="In server time. Formats: 2026-12-10 22:30:00 · 10.12.2026 22:30:00 · 22:30:00 (the next time it's 22:30)"
                onChange={e => { const v = e.currentTarget.value; editAtk(p => { p.L.find(y => y.id === x.id)!.t = v.trim(); }); }} />
              <Group gap={4} fz="xs">{mine.length ? <><KindCounts list={mine.map(r => r.s)} D={D} /><Text span fz="xs" c="dimmed">send{mine.length > 1 ? 's' : ''}</Text></> : <Text span fz="xs" c="dimmed">no sends yet</Text>}</Group>
              {E && <Group gap={6} title="Now plus the longest travel time among this landing's sends: the soonest they can all arrive together">
                <Text fz="xs">Earliest <b>{srv(E.ms, true)}</b></Text>
                <Text fz="xs" c="dimmed">longest: {E.r.A.name} → {E.r.T.name}, {hms(E.r.tr)}</Text>
                <Button size="compact-xs" variant="light" title="Set this landing to the first full minute after the earliest possible"
                  onClick={() => editAtk(p => { p.L.find(y => y.id === x.id)!.t = srv(Math.ceil(E.ms / 60000) * 60000, true).replace(/^(\d\d)\.(\d\d)\.(\d{4})/, '$3-$2-$1'); })}>Use</Button>
              </Group>}
              {Number.isNaN(L) ? <Text fz="xs" c="red">time not understood</Text> : late > 0 && <Text fz="xs" c="red">{late} send{late > 1 ? 's' : ''} already too late</Text>}
              {many && <ActionIcon size="sm" variant="subtle" color="red" ml="auto" title={`Remove landing ${x.id} and its sends`} onClick={() => del(x.id)}><IconX size={14} /></ActionIcon>}
            </Group>
          </Paper>
        );
      })}
      {atk.L.length < LETTERS.length && <Box><Button size="xs" variant="subtle" leftSection={<IconPlus size={14} />} onClick={addLanding}
        title="Another landing time in the same plan, e.g. a second strike 15 minutes later">Add landing time</Button></Box>}
    </Stack>
  );
}

function Grid({ atk, now }: { atk: AttackPlan; now: number }) {
  const w = useWorld(), D = atk.mode === 'defence', many = atk.L.length > 1, { srv, parse } = timesOf(atk.tz);
  const landTxt = (id: string) => { const L = parse(atk.L.find(x => x.id === id)?.t ?? ''); return L != null && L > 0 ? srv(L) : 'no time'; };
  if (!atk.t.length || !atk.a.length) return <Text fz="sm" c="dimmed" ta="center" py="lg">Add at least one {D ? 'village to defend' : 'target'} (1) and one {D ? 'supporting' : 'attacking'} village (2).<br />A grid of travel times appears here; click a cell to plan that send.</Text>;
  const bl = atk.b.l, L = parse(atk.L.find(x => x.id === bl)?.t ?? ''), hasL = L != null && L > 0;
  const brushKind = (t: (string | number)[]): Kind => atk.b.k === 'auto' ? (t[2] === 'fake' ? 'fake' : 'real') : atk.b.k;
  const by = new Map<string, AttackPlan['s']>(); for (const s of atk.s) { if (!by.has(s.k)) by.set(s.k, []); by.get(s.k)!.push(s); }
  const click = (k: string, t: (string | number)[]) => editAtk(p => {
    const bk = brushKind(t), i = p.s.findIndex(s => s.k === k && s.l === bl);
    if (i < 0) p.s.push({ k, l: bl, c: bk }); else if (D || p.s[i].c === bk) p.s.splice(i, 1); else p.s[i].c = bk;
  });
  return <>
    <Group gap="sm" mb="xs" wrap="wrap">
      <Text fz="sm" fw={600}>Click a cell to add</Text>
      {many && <SegmentedControl size="xs" value={bl} onChange={v => editAtk(p => { p.b.l = v; })}
        data={atk.L.map(x => ({ value: x.id, label: `${x.id} · ${landTxt(x.id)}` }))} />}
      {!D && <SegmentedControl size="xs" value={atk.b.k} onChange={v => editAtk(p => { p.b.k = v as AttackPlan['b']['k']; })}
        data={[{ value: 'auto', label: 'As target' }, { value: 'real', label: 'Real' }, { value: 'fake', label: 'Fake' }]} />}
      <Text fz="xs" c="dimmed">{D ? 'support' : atk.b.k === 'auto' ? 'a send as planned for the target' : `a ${atk.b.k} send`}{many ? ` landing at ${landTxt(bl)} (${bl})` : ''} · click again to remove{D ? '' : ', or with the other kind to switch it'}</Text>
    </Group>
    <Text fz="xs" c="dimmed" mb={6}>Travel time with the village's unit · distance in fields{hasL ? ` · when to send for ${many ? 'landing ' + bl : 'the set time'}` : ' · set a time to see when to send'}{hasL ? ' · greyed: too late' : ''}</Text>
    <Box style={{ overflow: 'auto', maxHeight: '70vh' }}>
      <Table fz="xs" withColumnBorders withTableBorder stickyHeader verticalSpacing={4} style={{ whiteSpace: 'nowrap' }}>
        <Table.Thead><Table.Tr>
          <Table.Th />
          {atk.t.map(t => { const T = vLabel(w, t[0], t[1]); return (
            <Table.Th key={xyKey(t[0], t[1])} ta="center">{!D && <><KindBadge k={t[2]} /><br /></>}<b>{T.name}</b><br /><Text span fz="xs" c="dimmed">{t[0]}|{t[1]} · {T.player}</Text></Table.Th>
          ); })}
        </Table.Tr></Table.Thead>
        <Table.Tbody>{atk.a.map(a => {
          const A = vLabel(w, a[0], a[1]);
          return (
            <Table.Tr key={xyKey(a[0], a[1])}>
              <Table.Td><b>{A.name}</b> <Text span fz="xs" c="dimmed">{a[0]}|{a[1]}</Text><br /><Text span fz="xs" c="dimmed">{A.player} · {unitTxt(w, a)}</Text></Table.Td>
              {atk.t.map(t => {
                const tr = travelSec(w, a, t, !!a[4]), k = sendKey(a, t), send = hasL ? L! - tr * 1000 : null, late = send != null && send < now;
                const ss = by.get(k) ?? [], cur = ss.find(s => s.l === bl), bk = brushKind(t), kind = cur ? (D ? 'support' : cur.c) : null;
                const tip = cur ? (D || cur.c === bk ? 'click to remove' : `click to make it ${bk}`) : `click to add a ${D ? 'support' : bk} send${many ? ' for landing ' + bl : ''}`;
                return (
                  <Table.Td key={k} onClick={() => click(k, t)} title={`${A.name} → ${vLabel(w, t[0], t[1]).name}: ${tip}`} ta="center"
                    style={{ cursor: 'pointer', opacity: late ? 0.45 : 1, background: kind ? KIND_COL[kind] + '33' : ss.length ? 'var(--mantine-color-default-hover)' : undefined,
                      boxShadow: kind ? `inset 0 0 0 2px ${KIND_COL[kind]}` : undefined }}>
                    <b>{hms(tr)}</b>{many && ss.length > 0 && <> {atk.L.filter(x => ss.some(s => s.l === x.id)).map(x => <Lid key={x.id} id={x.id} kind={D ? 'support' : ss.find(s => s.l === x.id)!.c} />)}</>}
                    <br /><Text span fz={11} c="dimmed">{Math.hypot(a[0] - t[0], a[1] - t[1]).toFixed(1)} f{send != null ? ' · send ' + srv(send, srv(send, true).slice(0, 10) !== srv(L!, true).slice(0, 10)) : ''}</Text>
                  </Table.Td>
                );
              })}
            </Table.Tr>
          );
        })}</Table.Tbody>
      </Table>
    </Box>
  </>;
}

function Schedule({ atk, rows, now, srv }: { atk: AttackPlan; rows: SendRow[]; now: number; srv: (ms: number, d?: boolean) => string }) {
  const w = useWorld(), rem = useRemind(), D = atk.mode === 'defence', many = atk.L.length > 1, { local, parse } = timesOf(atk.tz);
  const [preview, setPreview] = useState(''), [testOut, setTestOut] = useState('');
  const [, force] = useState(0), phone = !!useSync();
  const on = new Set(rem.on), lead = remLead(rem), nx = rows.find(r => r.send != null && r.send >= now);
  const landTxt = (id: string) => { const L = parse(atk.L.find(x => x.id === id)?.t ?? ''); return L != null && L > 0 ? srv(L) : 'no time'; };
  if (!rows.length) return <Text fz="sm" c="dimmed" ta="center" py="lg">No sends yet. Click cells in the grid (3) to plan them.</Text>;
  const ask = () => { if (canNotify() && Notification.permission === 'default') Notification.requestPermission().then(() => force(x => x + 1)).catch(() => {}); };
  const tick = (ids: string[], v: boolean) => { editRemind(r => { const s = new Set(r.on); ids.forEach(id => (v ? s.add(id) : s.delete(id))); return { on: [...s] }; }); if (v) ask(); };
  const perm = canNotify() ? Notification.permission : 'none', n = rows.filter(r => on.has(remId(r))).length, players = [...new Set(rows.map(r => r.A.player))].sort();
  const mineNext = rows.filter(r => r.send != null && on.has(remId(r)) && r.send > now)[0];
  return <>
    <Paper withBorder p="xs" mb="sm">
      <Group gap="md" wrap="wrap">
        <Group gap={6}><IconBell size={16} /><Text fz="sm">Remind me</Text>
          <NumberInput size="xs" w={70} min={1} max={120} value={lead} onChange={v => editRemind(() => ({ lead: Math.max(1, Math.min(120, +v || 10)) }))} />
          <Text fz="sm">min before the sends I tick</Text></Group>
        {perm === 'granted' ? <Text fz="xs" c="green">✓ notifications on</Text>
          : perm === 'denied' ? <Text fz="xs" c="orange" title="Allow notifications for this site in the browser's site settings (the icon left of the address)">⚠ notifications blocked in this browser</Text>
            : perm === 'none' ? <Text fz="xs" c="orange">this browser has no notifications: a banner in the page is used</Text>
              : <Button size="xs" onClick={() => Notification.requestPermission().then(() => force(x => x + 1)).catch(() => {})}>Turn on notifications</Button>}
        <Text fz="xs" c="dimmed">{n ? `${n} ticked` : 'none ticked'} · {phone ? 'also sent to your connected devices' : 'keep this page open in a tab, or connect a phone in Settings'}</Text>
        <Text fz="xs">{mineNext ? (mineNext.send! - lead * 60000 <= now
          ? <Text span c="orange" fw={600} inherit>🔔 reminding now: send at {srv(mineNext.send!, true).slice(11)}</Text>
          : <><b>next reminder {srv(mineNext.send! - lead * 60000, true).slice(11)}</b> <Text span c="dimmed" inherit>in {hms((mineNext.send! - lead * 60000 - now) / 1000)} · for the send at {srv(mineNext.send!, true).slice(11)}</Text></>)
          : on.size ? <Text span c="orange" inherit>no ticked send ahead</Text> : ''}</Text>
        {players.length > 1 && <Select size="xs" w={200} placeholder="tick all of a player…" value={null} comboboxProps={{ withinPortal: true }}
          data={players.map(p => ({ value: p, label: `${p} (${rows.filter(r => r.A.player === p).length})` }))}
          onChange={p => p && tick(rows.filter(r => r.A.player === p).map(remId), true)} />}
        <Button size="xs" variant="subtle" title="Show a test reminder now: banner, sound and system notification"
          onClick={() => { setTestOut('Sending a test…'); testHere().then(setTestOut); }}>Test</Button>
      </Group>
      {testOut && <Text fz="xs" c="dimmed" mt={4}>{testOut}</Text>}
    </Paper>

    <Box style={{ overflow: 'auto', maxHeight: '70vh' }}>
      <Table fz="xs" striped stickyHeader verticalSpacing={4} tabularNums style={{ whiteSpace: 'nowrap' }}>
        <Table.Thead><Table.Tr>
          <Table.Th title={`Tick your own sends: a notification comes ${lead} min before each one`}>
            <Group gap={4} wrap="nowrap"><Checkbox size="xs" checked={rows.every(r => on.has(remId(r)))} onChange={e => tick(rows.map(remId), e.currentTarget.checked)} title="Tick or untick all" />🔔</Group>
          </Table.Th>
          <Table.Th>Send at</Table.Th>{many && <Table.Th>Landing</Table.Th>}<Table.Th>From</Table.Th><Table.Th>Unit</Table.Th>{!D && <Table.Th>Kind</Table.Th>}
          <Table.Th>To</Table.Th><Table.Th ta="right" title="Distance in fields">Dist.</Table.Th><Table.Th>Travel</Table.Th><Table.Th>{D ? 'Arrives' : 'Lands'}</Table.Th><Table.Th />
        </Table.Tr></Table.Thead>
        <Table.Tbody>{rows.map(r => {
          const past = r.send != null && r.send < now, mine = on.has(remId(r));
          return (
            <Table.Tr key={remId(r)} style={{ opacity: past ? 0.5 : 1, outline: r === nx ? '2px solid var(--mantine-color-orange-6)' : undefined }}
              bg={mine ? 'var(--mantine-primary-color-light)' : undefined}>
              <Table.Td><Checkbox size="xs" checked={mine} onChange={e => tick([remId(r)], e.currentTarget.checked)}
                title={r.send != null ? `Reminder at ${srv(r.send - lead * 60000, true)} (server time)` : `Notify me ${lead} min before this send`} /></Table.Td>
              <Table.Td>{r.send != null ? <Two
                a={<><b>{srv(r.send, true)}</b> <Text span fz="xs" c="dimmed" title="Your local time (this computer's clock)">({local(r.send)} local)</Text>
                  {r.clash && <Tooltip label={`This village also sends at ${srv(r.clash.send!)} (to ${r.clash.T.name}): less than ${CLASH_S} s apart`}><Text span c="orange"> ⚠</Text></Tooltip>}</>}
                b={past ? 'missed' : 'in ' + hms((r.send - now) / 1000)} /> : <Text span c="dimmed" fz="xs">set a time</Text>}</Table.Td>
              {many && <Table.Td><Lid id={r.lid} /> <Text span fz="xs" c="dimmed">{landTxt(r.lid)}</Text></Table.Td>}
              <Table.Td><Two a={<>{r.A.name} <Text span fz="xs" c="dimmed">{r.a[0]}|{r.a[1]}</Text></>} b={r.A.player} /></Table.Td>
              <Table.Td>{unitTxt(w, r.a)}</Table.Td>
              {!D && <Table.Td><KindBadge k={r.kind} /></Table.Td>}
              <Table.Td><Two a={<>{r.T.name} <Text span fz="xs" c="dimmed">{r.t[0]}|{r.t[1]}</Text></>} b={r.T.player} /></Table.Td>
              <Table.Td ta="right">{r.d.toFixed(1)}</Table.Td>
              <Table.Td>{hms(r.tr)}</Table.Td>
              <Table.Td>{r.land != null ? srv(r.land) : ''}</Table.Td>
              <Table.Td><ActionIcon size="sm" variant="subtle" color="red" title="Remove this send" onClick={() => editAtk(p => { p.s.splice(r.idx, 1); })}><IconX size={14} /></ActionIcon></Table.Td>
            </Table.Tr>
          );
        })}</Table.Tbody>
      </Table>
    </Box>

    <Title order={5} mt="md" mb={6}>In-game messages</Title>
    <Group gap={6} wrap="wrap">
      {['*', ...players].map(p => (
        <Button key={p} size="xs" variant={p === '*' ? 'filled' : 'default'} leftSection={<IconCopy size={14} />}
          onClick={() => { const m = message(w, atk, rows, p); copyText(m, 'Message copied'); setPreview(m); }}>
          {p === '*' ? `Copy all (${rows.length})` : `${p} (${rows.filter(r => r.A.player === p).length})`}
        </Button>
      ))}
    </Group>
    {preview && <Code block mt="sm" fz="xs">{preview}</Code>}
  </>;
}
