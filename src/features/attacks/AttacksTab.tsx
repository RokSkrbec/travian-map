// The attack planner: targets, players with their villages, and landing times, looked at by target, by player, over time or as a grid
// of travel times. What looks like a mistake is listed on top. Defence plans work the same with support instead of attacks.
import { Alert, Anchor, Button, Card, Drawer, Group, NumberInput, SegmentedControl, Select, Stack, Switch, Text } from '@mantine/core';
import { IconLink, IconMap, IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { set } from '../../app/store';
import { Page } from '../../components/Page';
import { useWorld } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { askConfirm } from '../../lib/confirm';
import { hms, plural, xyKey } from '../../lib/format';
import { useAccount } from '../account/account';
import { AddSenders, AddTargets } from './Lists';
import { LandCards, Lands, countTxt } from './Lands';
import { atkDefault, atkNorm, b64d, problemsOf, sendRows, timesOf, type AttackPlan } from './model';
import { useNow } from './parts';
import { PlayerView } from './PlayerView';
import { attackLink, editAtk, replaceAtk, useAttack } from './state';
import { TargetView } from './TargetView';
import { Timeline } from './Timeline';
import { TravelGrid } from './TravelGrid';

type View = 'targets' | 'players' | 'time' | 'grid';
const SHOWN = 5;   // mistakes listed before "more"

export function AttacksTab() {
  const w = useWorld(), me = useAccount(), atk = useAttack(s => s.atk), now = useNow();
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null), [view, setView] = useState<View>('targets'), [pickL, setLid] = useState(''), [tk, setTk] = useState(''), [whoPick, setWho] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<'t' | 'a' | null>(null), [more, setMore] = useState(false);
  const D = atk.mode === 'defence', many = atk.L.length > 1, { srv, parse } = timesOf(atk.tz), lid = many && atk.L.some(x => x.id === pickL) ? pickL : '';
  const rows = useMemo(() => sendRows(w, atk), [w, atk]), shown = useMemo(() => (lid ? rows.filter(r => r.lid === lid) : rows), [rows, lid]), bad = useMemo(() => problemsOf(atk, rows), [atk, rows]);
  const players = new Set(atk.a.map(a => w.villageAt(a[0], a[1])?.player ?? '')), next = rows.find(r => r.send != null && r.send >= now);
  const who = whoPick != null && (!whoPick || shown.some(r => r.A.player === whoPick)) ? whoPick : shown.some(r => r.A.player === me.name) ? me.name : '';
  const openTarget = (k?: string, l?: string) => { if (k) { setTk(k); setView('targets'); } if (l != null) setLid(l); };
  const pickLand = (id: string) => { setLid(id); if (id) editAtk(p => { p.b.l = id; }); };
  // the times to edit: the landing looked at, and those that have none yet
  const edit = atk.L.filter(x => !many || x.id === lid || !((parse(x.t) ?? NaN) > 0)).map(x => x.id), empty = !atk.t.length || !atk.a.length;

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
      replaceAtk(theirs); setLid(''); setTk('');
      setMsg({ kind: 'ok', text: `Plan loaded from the link: ${theirs.t.length} targets, ${theirs.a.length} sending villages, ${theirs.s.length} sends.` });
    })();
  }, []);

  const newPlan = async () => {
    if (!await askConfirm('Start a new plan? The current plan in this browser is removed (links you shared keep working).', { title: 'New plan?', ok: 'Start a new plan' })) return;
    const p = atkDefault(); p.mode = atk.mode; p.tz = atk.tz; replaceAtk(p); setMsg(null); setLid(''); setTk('');
  };
  const showOnMap = () => {
    editAtk(p => { p.map = 1; });
    const keys = [...atk.t, ...atk.a].map(p => xyKey(p[0], p[1]));
    set({ page: 'map', ...(keys.length ? { viewReq: { kind: 'fit', keys } } : {}) });
  };

  return (
    <Page maw={1700} title="Attack planner" note={`server time ${srv(now)}`} right={<>
      <SegmentedControl size="xs" value={atk.mode} onChange={v => editAtk(p => { p.mode = v === 'defence' ? 'defence' : 'attack'; })} data={[{ value: 'attack', label: 'Attack' }, { value: 'defence', label: 'Defence' }]} title="Attack: hits and fakes landing at a set time. Defence: support arriving before a time" />
      <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} onClick={() => setDrawer('t')}>{D ? 'Villages to defend' : 'Targets'} ({atk.t.length})</Button>
      <Button size="xs" variant="default" leftSection={<IconPlus size={14} />} onClick={() => setDrawer('a')}>Players and villages ({atk.a.length})</Button>
      <Button size="xs" variant="default" leftSection={<IconMap size={14} />} onClick={showOnMap} title="Open the map zoomed to this plan">Show on map</Button>
      <Button size="xs" leftSection={<IconLink size={14} />} onClick={() => copyText(attackLink(), 'Plan link copied')} title="A link that contains the whole plan">Copy plan link</Button>
      <Button size="xs" variant="subtle" color="red" onClick={newPlan} title="Start over (plan links you shared keep working)">New plan</Button></>}>
      <Stack gap="md">
        {msg && <Alert color={msg.kind === 'ok' ? 'green' : 'red'} withCloseButton onClose={() => setMsg(null)} p="xs">{msg.text}</Alert>}
        <Text fz="sm">{plural(players.size, 'player')}, {plural(atk.a.length, 'village')}, {plural(atk.t.length, 'target')}, {countTxt(rows, D)}
          {next && <> · next send in <b style={{ fontVariantNumeric: 'tabular-nums' }}>{hms((next.send! - now) / 1000)}</b>: {next.A.player}, {next.A.name} to {next.T.name}</>}</Text>
        <LandCards atk={atk} rows={rows} cur={many ? lid : atk.L[0].id} onPick={pickLand} />
        {edit.length > 0 && <Lands atk={atk} rows={rows} now={now} ids={edit} onGone={() => setLid('')} />}
        {many && !lid && <Text fz="xs" c="dimmed" mt={-8}>Click {D ? 'an arrival' : 'a landing'} to see only its sends and to change its time.</Text>}
        {bad.length > 0 && <Alert color="orange" p="sm" title={`${bad.length} to fix`}><Stack gap={4} align="flex-start">
          {(more ? bad : bad.slice(0, SHOWN)).map((x, i) => (x.tk || x.lid ? <Anchor key={i} component="button" type="button" fz="sm" ta="left" c="inherit" underline="always" onClick={() => openTarget(x.tk, x.lid)}>{x.text}</Anchor> : <Text key={i} fz="sm">{x.text}</Text>))}
          {bad.length > SHOWN && <Anchor component="button" type="button" fz="sm" c="inherit" onClick={() => setMore(o => !o)}>{more ? 'Show fewer' : `${bad.length - SHOWN} more`}</Anchor>}</Stack></Alert>}
        {empty ? <Card withBorder><Stack align="center" gap="sm" py="xl"><Text fw={600}>{D ? 'Plan support that arrives in time' : 'Plan an attack for one player or a whole alliance'}</Text>
          <Text fz="sm" c="dimmed" ta="center" maw={520}>Add the {D ? 'villages to defend' : 'targets'} and the villages that send. Then set {D ? 'an arrival' : 'a landing'} time and the planner tells everyone when to send.</Text>
          <Group gap="sm"><Button variant={atk.t.length ? 'default' : 'filled'} onClick={() => setDrawer('t')}>1. Add {D ? 'villages to defend' : 'targets'}{atk.t.length > 0 && ` (${atk.t.length})`}</Button><Button variant={atk.t.length ? 'filled' : 'default'} onClick={() => setDrawer('a')}>2. Add players and villages{atk.a.length > 0 && ` (${atk.a.length})`}</Button></Group></Stack></Card>
          : <>
            <Group justify="space-between">
              <SegmentedControl value={view} onChange={v => setView(v as View)} data={[{ value: 'targets', label: 'By target' }, { value: 'players', label: 'By player' }, { value: 'time', label: 'Timeline' }, { value: 'grid', label: 'Travel times' }]} />
              <Group gap="sm"><Switch size="xs" label="Lines on map" checked={!!atk.map} onChange={e => { const on = e.currentTarget.checked; editAtk(p => { p.map = on ? 1 : 0; }); }} title="Draw this plan's sends as arrows on the map" />
                {many && <Select size="xs" w={150} allowDeselect={false} value={atk.ml || 'all'} aria-label="Landing drawn on the map" data={[{ value: 'all', label: 'all landings' }, ...atk.L.map(x => ({ value: x.id, label: `landing ${x.id} only` }))]} onChange={v => editAtk(p => { p.ml = v === 'all' || !v ? '' : v; p.map = 1; })} />}
                <NumberInput size="xs" w={130} aria-label="Server time zone" leftSection={<Text fz={11} c="dimmed" pl={4}>UTC+</Text>} leftSectionWidth={44} min={-12} max={14} value={atk.tz} onChange={v => editAtk(p => { p.tz = +v || 0; })} title="The game server's time zone. rog.x2 runs on UTC (0). Stored in the plan link" /></Group>
            </Group>
            {view === 'targets' && <TargetView atk={atk} rows={rows} now={now} lid={lid} tk={tk} setTk={setTk} />}
            {view === 'players' && <PlayerView atk={atk} rows={shown} now={now} who={who} setWho={setWho} />}
            {view === 'time' && <Timeline atk={atk} rows={shown} now={now} onPick={k => openTarget(k)} />}
            {view === 'grid' && <Card withBorder><TravelGrid atk={atk} now={now} /></Card>}</>}
      </Stack>
      <Drawer opened={!!drawer} onClose={() => setDrawer(null)} position="right" size="min(820px, 100%)" title={drawer === 'a' ? 'Players and villages that send' : D ? 'Villages to defend' : 'Targets'}>
        {drawer === 'a' ? <AddSenders atk={atk} /> : <AddTargets atk={atk} />}</Drawer>
    </Page>
  );
}
