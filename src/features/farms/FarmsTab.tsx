// Farms & changes: potential farms (villages whose owner stopped growing), your pasted farm lists with raid advice,
// and the day-to-day changes in the world, all from the daily map.sql snapshots.
import {
  Accordion, Alert, Anchor, Badge, Button, Collapse, Group, NumberInput, Select, Stack, Text, Textarea, TextInput, Title, UnstyledButton,
} from '@mantine/core';
import { IconCopy, IconSearch } from '@tabler/icons-react';
import { useMemo, useState, type ReactNode } from 'react';
import { gotoXY, markRow, useApp } from '../../app/store';
import { DataTable, tableTsv, type Column, type Sort } from '../../components/DataTable';
import { XYInput } from '../../components/XYInput';
import { useStored } from '../../data/storage';
import { historyNote, type History } from '../../data/world';
import { useWorld, type WorldIndex } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { askConfirm } from '../../lib/confirm';
import { dayOf } from '../../lib/days';
import { fmt, xyKey } from '../../lib/format';
import { parseXY } from '../../lib/xy';
import { tribeName } from '../../map/colors';
import { ADV, ST, idleOf, parseFarmLists, playerIdle, raidOf, type Advice, type FarmLists, type Status } from './model';
import { setFarm, useFarmSettings } from './settings';

// rows with coordinates open the village on the map when clicked
interface XYRow { x?: number; y?: number; s?: number[] | null }
const openRow = (w: WorldIndex) => (r: XYRow) => { if (r.x != null && r.y != null) gotoXY(w, r.x, r.y); };
const markXY = (r: XYRow) => { if (r.x != null && r.y != null) markRow(r.x, r.y); };
const dDelta = (s: number[] | null | undefined, k: number) => (s && k > 0 && s[k] >= 0 && s[k - 1] >= 0 ? s[k] - s[k - 1] : null);
/** one column per snapshot day: that day's village population, with the change from the day before in () */
function dayCols<R extends XYRow>(H: History, from: number): Column<R>[] {
  const HL = H.dates.length - 1, out: Column<R>[] = [];
  for (let k = Math.max(0, from); k <= HL; k++) out.push({
    key: 'd' + k, title: dayOf(H.dates[k]), num: true, descFirst: true,
    tip: `Village population at the end of ${dayOf(H.dates[k])}` + (k > 0 ? ' (change during that day)' : ''),
    value: r => dDelta(r.s, k) ?? (r.s && r.s[k] >= 0 ? 0 : -1e9),
    text: r => { if (!r.s || r.s[k] < 0) return ''; const d = dDelta(r.s, k); return r.s[k] + (d != null ? ` (${d > 0 ? '+' : ''}${d})` : ''); },
    render: r => {
      if (!r.s || r.s[k] < 0) return '';
      const d = dDelta(r.s, k);
      return <>{fmt(r.s[k])}{d == null ? (k > 0 && <Text span fz={11} c="dimmed"> (new)</Text>)
        : <Text span fz={11} c={d < 0 ? 'red' : d > 0 ? 'green' : 'dimmed'}> ({d > 0 ? '+' : d < 0 ? '−' : ''}{fmt(Math.abs(d))})</Text>}</>;
    },
  });
  return out;
}
const xyCol = <R extends XYRow>(w: WorldIndex): Column<R> => ({
  key: 'xy', title: 'x|y', tip: 'Opens the village on travian.com in a new tab', value: r => (r.x ?? 0) * 1000 + (r.y ?? 0), text: r => (r.x == null ? '' : xyKey(r.x, r.y!)),
  render: r => (r.x == null ? '' : <Anchor href={`${w.info.url}/position_details.php?x=${r.x}&y=${r.y}`} target="_blank" rel="noopener" fz="xs" onClick={e => e.stopPropagation()}>{r.x}|{r.y} ↗</Anchor>),
});
const distCol = <R extends { dist: number | null }>(tip?: string): Column<R> => ({
  key: 'dist', title: 'Dist.', num: true, tip, value: r => r.dist ?? 1e9, render: r => (r.dist == null ? '' : r.dist.toFixed(1)), text: r => (r.dist == null ? '' : r.dist.toFixed(1)),
});
const Tag = ({ c, children, tip }: { c: string; children: ReactNode; tip?: string }) => <Badge size="xs" variant="light" color={c} title={tip}>{children}</Badge>;
const CopyBtn = <R,>({ cols, rows }: { cols: Column<R>[]; rows: R[] }) => (
  <Button size="xs" variant="default" leftSection={<IconCopy size={14} />} disabled={!rows.length} title="Copy this list as tab-separated text (pastes into spreadsheets)"
    onClick={e => { e.stopPropagation(); copyText(tableTsv(cols, rows), `Copied ${rows.length} rows`); }}>Copy list</Button>
);

export function FarmsTab() {
  const w = useWorld(), H = w.h, HL = H.dates.length - 1, s = useFarmSettings();
  const [lists, setLists] = useStored<FarmLists | null>('farmlists', raw => (raw && typeof raw === 'object' && Array.isArray((raw as FarmLists).lists) ? raw as FarmLists : null));
  const [closed, setClosed] = useStored<string[]>('farmcards', raw => (Array.isArray(raw) ? raw : []));
  const from = parseXY(s.fFrom);
  const pl = useMemo(() => playerIdle(H, w.villages), [H, w]);
  const flAt = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const L of lists?.lists ?? []) for (const e of L.e) if (e.x != null) { const k = xyKey(e.x, e.y!), a = m.get(k) ?? []; if (!a.includes(L.name)) a.push(L.name); m.set(k, a); }
    return m;
  }, [lists]);
  const ctx = { w, H, HL, s, from, pl, flAt };

  return (
    <Stack gap="md" p="md" maw={1600} mx="auto">
      <Group gap="sm" align="baseline"><Title order={2}>Farms &amp; changes</Title>
        <Text fz="sm" c="dimmed">{H.dates.length ? historyNote(w) + ` (map.sql is made at midnight UTC; downloaded ${w.updated})` : ''}</Text></Group>
      <Accordion multiple variant="separated" value={['farms', 'mine', 'changes'].filter(k => !closed.includes(k))}
        onChange={v => setClosed(['farms', 'mine', 'changes'].filter(k => !v.includes(k)))}>
        <Accordion.Item value="farms"><PotentialFarms {...ctx} /></Accordion.Item>
        <Accordion.Item value="mine"><MyFarms {...ctx} lists={lists} setLists={setLists} /></Accordion.Item>
        <Accordion.Item value="changes"><Changes {...ctx} /></Accordion.Item>
      </Accordion>
    </Stack>
  );
}
type Ctx = { w: WorldIndex; H: History; HL: number; s: ReturnType<typeof useFarmSettings.getState>; from: ReturnType<typeof parseXY>; pl: ReturnType<typeof playerIdle>; flAt: Map<string, string[]> };
const Head = ({ title, note, right }: { title: string; note?: string; right?: ReactNode }) => (
  // the actions sit beside the control, not in it: a button can't hold other buttons or inputs
  <Group gap={0} wrap="nowrap">
    <Accordion.Control style={{ flex: 1 }}>
      <Group gap="sm" align="baseline"><Title order={4}>{title}</Title>{note && <Text fz="xs" c="dimmed">{note}</Text>}</Group>
    </Accordion.Control>
    {right && <Group gap={6} px="sm" wrap="nowrap">{right}</Group>}
  </Group>
);

// ----- potential farms -----
interface FarmRow extends XYRow { dist: number | null; vname: string; x: number; y: number; region: string; player: string; ally: string; tribe: string; pop: number; idle: number; atLeast: boolean; pn: number; ppop: number; fl: string; id: number }
function PotentialFarms({ w, H, HL, s, from, pl, flAt }: Ctx) {
  const plan = useApp(x => x.plan), lastRow = useApp(x => x.lastRow);
  const [sort, setSort] = useState<Sort>({ key: 'dist', dir: 1 });
  const minIdle = +s.fIdle || 2;
  const rows = useMemo(() => {
    if (HL < 1) return [];
    const maxD = +s.fDist || 0, mn = +s.fMin || 0, mx = +s.fMax || 0, q = s.fQ.trim().toLowerCase();
    const friends = new Set(plan.alliances.filter(a => a.kind !== 'enemy').map(a => a.tag)), enemies = new Set(plan.alliances.filter(a => a.kind === 'enemy').map(a => a.tag));
    const out: FarmRow[] = [];
    w.villages.forEach((v, i) => {
      if (v.pid === 1 || v.tribe === 5) return;   // Natars
      if (s.fAlly === 'nofriend' && friends.has(v.ally)) return;
      if (s.fAlly === 'none' && v.ally) return;
      if (s.fAlly === 'enemy' && !enemies.has(v.ally)) return;
      if ((mn && v.pop < mn) || (mx && v.pop > mx)) return;
      const fl = (flAt.get(xyKey(v.x, v.y)) ?? []).join(', ');
      if ((s.fIn === 'in' && !fl) || (s.fIn === 'out' && fl)) return;
      const id = s.fJudge === 'village' ? idleOf(H, H.vp[i]) : pl.idle.get(v.pid);
      if (!id || id.days < minIdle) return;
      const dist = from ? Math.hypot(v.x - from.x, v.y - from.y) : null; if (maxD && dist != null && dist > maxD) return;
      const p = pl.info.get(v.pid)!, region = v.r >= 0 ? w.names[v.r] : '';
      if (q && !`${v.name} ${v.player} ${v.ally} ${region} ${v.x}|${v.y}`.toLowerCase().includes(q)) return;
      out.push({ dist, vname: v.name, x: v.x, y: v.y, region, player: v.player, ally: v.ally, tribe: tribeName(v.tribe), pop: v.pop, idle: id.days, atLeast: id.atLeast, s: H.vp[i], pn: p.n, ppop: p.pop, fl, id: v.id });
    });
    return out;
  }, [w, H, HL, s, from, pl, flAt, plan, minIdle]);
  const cols: Column<FarmRow>[] = [
    distCol(), { key: 'vname', title: 'Village', cut: true }, xyCol(w),
    { key: 'fl', title: 'Farm list', tip: 'Which of your pasted farm lists has this village', render: r => (r.fl ? <Tag c="green">{r.fl}</Tag> : '') },
    { key: 'region', title: 'Region', cut: true }, { key: 'player', title: 'Player', cut: true }, { key: 'ally', title: 'Alliance', cut: true }, { key: 'tribe', title: 'Tribe' },
    { key: 'pop', title: 'Pop', num: true },
    { key: 'idle', title: 'Idle', tip: 'Days without population growth', num: true, value: r => r.idle + (r.atLeast ? 0.5 : 0), render: r => `${r.atLeast ? '≥ ' : ''}${r.idle} d`, text: r => (r.atLeast ? '>=' : '') + r.idle },
    ...dayCols<FarmRow>(H, HL - minIdle),
    { key: 'pn', title: 'Vill.', tip: "Player's villages", num: true }, { key: 'ppop', title: 'Pl. pop', tip: 'Player population', num: true },
  ];
  const sel = (label: string, key: keyof Ctx['s'], data: { value: string; label: string }[], width: number, tip?: string) => (
    <Select label={label} w={width} allowDeselect={false} value={s[key]} data={data} onChange={v => v && setFarm({ [key]: v })} title={tip} comboboxProps={{ withinPortal: true }} />
  );
  return <>
    <Head title="Potential farms" note="players whose population hasn't grown" right={<CopyBtn cols={cols} rows={rows} />} />
    <Accordion.Panel>
      <Group gap="sm" align="flex-end" wrap="wrap" mb="sm">
        <Stack gap={2}><Text fz="xs" fw={500}>From</Text><XYInput value={from} onChange={xy => setFarm({ fFrom: xy ? xyKey(xy.x, xy.y) : '' })} /></Stack>
        {sel('No growth for', 'fIdle', [1, 2, 3, 4, 5, 7].map(n => ({ value: String(n), label: `${n}+ day${n > 1 ? 's' : ''}` })), 110)}
        {sel('Judged by', 'fJudge', [{ value: 'player', label: 'player (any village grew)' }, { value: 'village', label: 'village pop' }], 200,
          "Player: the player counts as growing when any of their villages grew, or they founded or conquered a village (losses from catapults or conquest don't hide that). Village: just that village's population.")}
        <NumberInput label="Max distance" w={110} min={0} step={5} placeholder="any" value={s.fDist} onChange={v => setFarm({ fDist: String(v) })} />
        <NumberInput label="Village pop min" w={120} min={0} step={50} placeholder="min" value={s.fMin} onChange={v => setFarm({ fMin: String(v) })} />
        <NumberInput label="max" w={100} min={0} step={50} placeholder="max" value={s.fMax} onChange={v => setFarm({ fMax: String(v) })} />
        {sel('Alliances', 'fAlly', [{ value: 'nofriend', label: 'all except friendly (plans)' }, { value: 'all', label: 'all' }, { value: 'none', label: 'players without alliance' }, { value: 'enemy', label: 'enemy alliances (plans)' }], 220)}
        {sel('Farm lists', 'fIn', [{ value: 'all', label: 'all' }, { value: 'out', label: 'not in my farm lists' }, { value: 'in', label: 'already in my farm lists' }], 190, 'Compare with the farm lists you pasted under My farms')}
        <TextInput w={240} placeholder="Search player, alliance, region…" leftSection={<IconSearch size={14} />} value={s.fQ} onChange={e => setFarm({ fQ: e.currentTarget.value })} />
      </Group>
      {HL < 1 ? <Text fz="sm" c="dimmed">Tracking started with the world at the end of <b>{dayOf(H.dates[0] ?? new Date().toISOString().slice(0, 10))}</b>. Each night's map.sql is saved, so players who stop growing show up here once there are at least two days of history.</Text> : <>
        <Text fz="xs" c="dimmed" mb={6}>{fmt(rows.length)} villages of {fmt(new Set(rows.map(r => r.player)).size)} players
          {HL + 1 <= minIdle && <Text span c="orange" inherit> · only {HL + 1} days of history so far, so nobody can show {minIdle}+ days yet</Text>}
          {!from && <> · enter your coordinates in <b>From</b> to sort by distance</>} · click a row to see it on the map</Text>
        <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={r => String(r.id)} onRowClick={openRow(w)} onRowMark={markXY} active={r => lastRow === xyKey(r.x, r.y)} />
      </>}
    </Accordion.Panel>
  </>;
}

// ----- my farms -----
interface MyRow extends XYRow { key: string; list: string; st: Status; vname: string; region: string; player: string; ally: string; pop: number; dist: number; idle: number; atLeast?: boolean; ppop: number;
  u?: number; a?: number; t?: string; fill: number | null; adv: Advice; sug: number | null }
function MyFarms({ w, H, HL, s, from, pl, lists, setLists }: Ctx & { lists: FarmLists | null; setLists: (v: FarmLists | null) => void }) {
  const lastRow = useApp(x => x.lastRow);
  const [paste, setPaste] = useState(false), [text, setText] = useState(''), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [f, setF] = useState({ list: 'all', status: 'all', adv: 'all', q: '', cap: '' });
  const [sort, setSort] = useState<Sort>({ key: 'st', dir: 1 });
  const carry = +f.cap || lists?.cap || 0, minIdle = +s.fIdle || 2, ls = lists?.lists ?? [];
  const allRows = useMemo(() => {
    const out: MyRow[] = [];
    ls.forEach((L, li) => L.e.forEach((e, ei) => {
      const v = e.x != null ? w.villageAt(e.x, e.y!) : undefined, i = v ? v.idx : -1;
      let st: Status, id = null;
      if (e.x == null) st = 'notfound'; else if (!v) st = 'gone'; else if (v.pid !== e.u) st = 'owner';
      else if (v.pid === 1 || v.tribe === 5) st = 'natars';
      else { id = s.fJudge === 'village' ? idleOf(H, H.vp[i]) : pl.idle.get(v.pid); st = id && id.days >= minIdle ? 'inactive' : 'growing'; }
      out.push({ key: `${li}-${ei}`, list: L.name, st, vname: v ? v.name : e.n, x: e.x, y: e.y, region: e.x != null ? w.regionAt(e.x, e.y!) : '',
        player: v?.player ?? '', ally: v?.ally ?? '', pop: v ? v.pop : e.p, dist: e.d, idle: id ? id.days : -1, atLeast: id?.atLeast, s: i >= 0 ? H.vp[i] : null,
        ppop: v ? pl.info.get(v.pid)?.pop ?? 0 : 0, ...raidOf(e, st, carry) });
    }));
    return out;
  }, [ls, w, H, s.fJudge, pl, minIdle, carry]);
  const q = f.q.trim().toLowerCase();
  const rows = allRows.filter(r => (f.list === 'all' || r.list === ls[+f.list]?.name)
    && (f.status === 'all' || r.st === f.status || (f.status === 'check' && ['growing', 'owner', 'gone', 'notfound'].includes(r.st)))
    && (f.adv === 'all' || r.adv === f.adv)
    && (!q || `${r.vname} ${r.player} ${r.ally} ${r.region} ${r.x ?? ''}|${r.y ?? ''} ${r.list}`.toLowerCase().includes(q)));
  const cols: Column<MyRow>[] = [
    { key: 'list', title: 'Farm list', cut: true },
    { key: 'st', title: 'Status', value: r => Object.keys(ST).indexOf(r.st), text: r => ST[r.st][0], render: r => <Tag c={ST[r.st][1]} tip={ST[r.st][2]}>{ST[r.st][0]}</Tag> },
    { key: 'vname', title: 'Village', cut: true }, xyCol(w), { key: 'player', title: 'Player', cut: true }, { key: 'ally', title: 'Alliance', cut: true },
    { key: 'dist', title: 'Dist.', num: true, tip: "Distance from the farm list's village, as Travian shows it", render: r => r.dist.toFixed(1) },
    { key: 'pop', title: 'Pop', num: true },
    { key: 't', title: 'Raided', tip: 'Time of the last raid (server time) when you pasted the list', value: r => r.t ?? '' },
    { key: 'u', title: 'Troops', num: true, value: r => r.u ?? -1, render: r => r.u ?? '' },
    { key: 'a', title: 'Loot', num: true, value: r => r.a ?? -1, render: r => (r.a == null ? '' : fmt(r.a)) },
    { key: 'fill', title: 'Full', num: true, tip: 'Loot ÷ (troops × carry per unit)', value: r => r.fill ?? -1, text: r => (r.fill == null ? '' : Math.round(100 * r.fill) + '%'),
      render: r => (r.fill == null ? '' : <Text span fz="xs" c={r.fill >= 0.95 ? 'green' : r.fill < 0.3 ? 'red' : undefined}>{Math.round(100 * r.fill)}%</Text>) },
    { key: 'adv', title: 'Advice', value: r => ['remove', 'empty', 'fewer', 'more', 'ok', ''].indexOf(r.adv), text: r => (r.adv ? ADV[r.adv][0] : ''),
      render: r => (r.adv ? <Tag c={ADV[r.adv][1]} tip={ADV[r.adv][2]}>{ADV[r.adv][0]}</Tag> : '') },
    { key: 'sug', title: 'Send', num: true, tip: 'Suggested troops for the next raid', value: r => r.sug ?? -1, render: r => (r.sug == null || r.sug === r.u ? '' : <b>{r.sug}</b>) },
    { key: 'idle', title: 'Idle', tip: 'Days without population growth', num: true, render: r => (r.idle < 0 ? '' : `${r.atLeast ? '≥ ' : ''}${r.idle} d`), text: r => (r.idle < 0 ? '' : (r.atLeast ? '>=' : '') + r.idle) },
    ...dayCols<MyRow>(H, HL - 2),   // last 3 days only: this table is about raids
    { key: 'ppop', title: 'Pl. pop', tip: 'Player population', num: true, render: r => (r.ppop ? fmt(r.ppop) : '') },
  ];
  const read = () => {
    const res = parseFarmLists(text, w.villages, from), n = res.lists.reduce((t, L) => t + L.e.length, 0);
    if (!res.lists.length || !n) { setMsg({ ok: false, text: 'No farm list rows found. In the rally point, open Farm List, press Ctrl/⌘+A, Ctrl/⌘+C and paste the whole page here.' }); return; }
    if (!res.own && !from) { setMsg({ ok: false, text: "Couldn't find your villages' coordinates in the text. Copy the whole page (including the village list on the right), or enter your village in From first." }); return; }
    setLists(res); setText(''); setPaste(false);
    const found = res.lists.reduce((t, L) => t + L.e.filter(e => e.x != null).length, 0), src = res.lists.find(L => L.src)?.src;
    if (src && !s.fFrom.trim()) setFarm({ fFrom: xyKey(src.x, src.y) });
    setMsg({ ok: true, text: `Read ${res.lists.length} farm lists with ${n} targets; found ${found} on the map` + (n > found ? `, ${n - found} not found (oases or renamed)` : '') + '.' });
  };
  // the last raids per list
  const raidSum = () => {
    const R = allRows.filter(r => r.u && r.fill != null);
    if (!R.length) return ls.length ? <><br />No raid results in this paste. Paste the Farm List page again (with the lists unfolded) to see loot and advice.</> : null;
    const by = new Map<string, { u: number; a: number; empty: number }>();
    for (const r of R) { const g = by.get(r.list) ?? { u: 0, a: 0, empty: 0 }; g.u += r.u!; g.a += r.a ?? 0; if (r.adv === 'empty') g.empty++; by.set(r.list, g); }
    const tot = { u: 0, a: 0 }; for (const g of by.values()) { tot.u += g.u; tot.a += g.a; }
    const pct = (g: { u: number; a: number }) => Math.round((100 * g.a) / (g.u * carry));
    return <><br />Last raids: <b>{fmt(tot.a)}</b> loot with {fmt(tot.u)} troops, <b>{pct(tot)}% full</b> ({carry} per unit) · {[...by].map(([n, g], i) => (
      <span key={n}>{i ? ' · ' : ''}{n} <Text span fw={700} c={pct(g) < 30 ? 'red' : undefined} inherit>{pct(g)}%</Text>{g.empty > 0 && <Text span c="dimmed" inherit> {g.empty} empty</Text>}</span>))}</>;
  };
  const cnt: Partial<Record<Status, number>> = {}; for (const r of allRows) cnt[r.st] = (cnt[r.st] ?? 0) + 1;
  return <>
    <Head title="My farms" note="from your Travian farm lists · kept in this browser only" right={<>
      <Button size="xs" onClick={() => setPaste(p => !p)}>Paste farm lists</Button>
      <CopyBtn cols={cols} rows={rows} />
      <Button size="xs" variant="subtle" color="red" disabled={!ls.length} onClick={async () => { if (await askConfirm('Forget the pasted farm lists in this browser?', { ok: 'Forget' })) { setLists(null); setMsg(null); } }}>Clear</Button>
    </>} />
    <Accordion.Panel>
      <Collapse expanded={paste || !ls.length}>
        <Text fz="sm" c="dimmed">In Travian open <b>Rally point → Farm List</b>, press <b>Ctrl/⌘+A</b> then <b>Ctrl/⌘+C</b>, and paste the whole page below. All lists on the page are read. Paste again whenever your lists change; the text itself isn't kept, and nothing is sent anywhere.</Text>
        <Textarea mt={6} autosize minRows={3} maxRows={8} placeholder="Paste the farm list page here…" value={text} onChange={e => setText(e.currentTarget.value)} />
        <Button mt={6} mb="sm" onClick={read}>Read farm lists</Button>
      </Collapse>
      {msg && <Alert p="xs" mb="sm" color={msg.ok ? 'green' : 'red'} withCloseButton onClose={() => setMsg(null)}>{msg.text}</Alert>}
      {ls.length > 0 && <>
        <Group gap="sm" align="flex-end" wrap="wrap" mb="sm">
          <Select label="List" w={180} allowDeselect={false} value={f.list} data={[{ value: 'all', label: 'all lists' }, ...ls.map((L, i) => ({ value: String(i), label: L.name }))]} onChange={v => setF(o => ({ ...o, list: v ?? 'all' }))} />
          <Select label="Status" w={290} allowDeselect={false} value={f.status} onChange={v => setF(o => ({ ...o, status: v ?? 'all' }))}
            data={[{ value: 'all', label: 'all' }, { value: 'check', label: 'needs a look (growing, new owner, gone, not found)' }, ...Object.entries(ST).map(([k, v]) => ({ value: k, label: v[0].toLowerCase() }))]} />
          <Select label="Advice" w={140} allowDeselect={false} value={f.adv} onChange={v => setF(o => ({ ...o, adv: v ?? 'all' }))}
            data={[{ value: 'all', label: 'all' }, { value: 'more', label: 'more troops' }, { value: 'fewer', label: 'fewer troops' }, { value: 'empty', label: 'empty' }, { value: 'remove', label: 'remove' }, { value: 'ok', label: 'OK' }]} />
          <NumberInput label="Carry/unit" w={110} min={1} placeholder={String(lists?.cap || '')} value={f.cap} onChange={v => setF(o => ({ ...o, cap: String(v) }))}
            title="How much one of your raiding units carries. Read from the paste (the best loot per unit); change it if no raid came back full" />
          <TextInput w={220} placeholder="Search…" leftSection={<IconSearch size={14} />} value={f.q} onChange={e => { const v = e.currentTarget.value; setF(o => ({ ...o, q: v })); }} />
        </Group>
        <Text component="div" fz="xs" c="dimmed" mb={6}>{ls.length} lists · {fmt(ls.reduce((n, L) => n + L.e.length, 0))} targets · pasted {new Date(lists!.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} ·{' '}
          {(Object.keys(ST) as Status[]).filter(k => cnt[k]).map(k => <span key={k}><Tag c={ST[k][1]} tip={ST[k][2]}>{ST[k][0]}</Tag> {cnt[k]} &nbsp;</span>)}{raidSum()}</Text>
        <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={r => r.key} onRowClick={openRow(w)} onRowMark={markXY} active={r => r.x != null && lastRow === xyKey(r.x, r.y!)} />
      </>}
    </Accordion.Panel>
  </>;
}

// ----- changes -----
const CTYPES = { new: 'New villages', conq: 'Conquered', gone: 'Gone', quit: 'Deleted accounts', drop: 'Pop drops', ally: 'Alliance changes' } as const;
type CType = keyof typeof CTYPES;
const CNOTE: Partial<Record<CType, string>> = {
  gone: 'Villages that are no longer on the map (destroyed or deleted).',
  conq: 'Villages that changed owner.',
  drop: 'Villages whose population went down (catapults, conquest, or the owner demolishing). Lost = all the day-to-day drops added up; % = of its highest population in that time.',
  ally: 'Players who joined, left or switched alliance.',
};
interface CRow extends XYRow { key: string; type: CType; date: string; day: number; region: string; vname: string; player: string; ally: string; pop: number; tribe: string;
  extra: string | number; fl: string; dist: number | null; pct?: number; nv?: number; vl?: string[] }
function Changes({ w, H, HL, s, from, flAt }: Ctx) {
  const lastRow = useApp(x => x.lastRow);
  const [type, setType] = useState<CType>('new'), [sort, setSort] = useState<Sort>({ key: 'date', dir: -1 });
  const since = Math.min(+s.cSince || 1, Math.max(1, HL));
  const all = useMemo(() => {
    const q = s.cQ.trim().toLowerCase(), out: Record<CType, CRow[]> = { new: [], conq: [], gone: [], quit: [], drop: [], ally: [] };
    const dOf = (x: number, y: number) => (from ? Math.hypot(x - from.x, y - from.y) : null), fl = (x: number, y: number) => (flAt.get(xyKey(x, y)) ?? []).join(', ');
    const st = Math.max(0, HL - since);
    w.villages.forEach((v, i) => {   // population drops: every day-to-day decrease in the window, added up per village
      const sv = H.vp[i]; if (!sv) return;
      let drop = 0, last = -1;
      for (let k = st; k <= HL; k++) { if (sv[k] < 0) continue; if (k > st && sv[k - 1] >= 0 && sv[k] < sv[k - 1]) { drop += sv[k - 1] - sv[k]; last = k; } }
      if (!drop) return;
      const region = v.r >= 0 ? w.names[v.r] : '';
      if (q && !`${v.name} ${v.player} ${v.ally} ${region} ${v.x}|${v.y}`.toLowerCase().includes(q)) return;
      out.drop.push({ key: 'd' + v.id, type: 'drop', date: dayOf(H.dates[last]), day: last, x: v.x, y: v.y, region, vname: v.name, player: v.player, ally: v.ally, tribe: '',
        pop: v.pop, fl: fl(v.x, v.y), dist: dOf(v.x, v.y), extra: drop, pct: Math.min(100, Math.round((100 * drop) / Math.max(...sv.slice(st)))), s: sv });
    });
    H.ev.forEach((e, j) => {
      if (e[1] <= HL - since) return;
      const isAlly = e[0] === 'ally', region = isAlly ? '' : w.regionAt(e[2], e[3]);
      const r: CRow = { key: 'e' + j, type: e[0] as CType, date: dayOf(H.dates[e[1]]), day: e[1], x: isAlly ? undefined : e[2], y: isAlly ? undefined : e[3], region,
        vname: e[4], player: e[5], ally: e[6], pop: e[7], tribe: tribeName(e[8]), extra: e[9], fl: isAlly ? '' : fl(e[2], e[3]), dist: isAlly ? null : dOf(e[2], e[3]) };
      if (q && !`${r.vname} ${r.player} ${r.ally} ${r.region} ${isAlly ? '' : `${e[2]}|${e[3]}`} ${r.extra}`.toLowerCase().includes(q)) return;
      out[r.type]?.push(r);
    });
    // deleted accounts: players whose villages all vanished (the player is gone from the map the next day, not conquered out)
    const qm = new Map<string, CRow & { big: number }>();
    for (const e of H.ev) {
      if (e[0] !== 'gone' || !e[9] || e[1] <= HL - since) continue;
      const k = e[1] + '|' + e[5]; let r = qm.get(k);
      if (!r) { r = { key: 'q' + k, type: 'quit', date: dayOf(H.dates[e[1]]), day: e[1], player: e[5], ally: e[6], tribe: tribeName(e[8]), nv: 0, pop: 0, big: -1, dist: null, vl: [], region: '', vname: '', extra: '', fl: '' }; qm.set(k, r); }
      r.nv!++; r.pop += e[7]; r.vl!.push(`${e[4]} ${e[2]}|${e[3]}`);
      const d = dOf(e[2], e[3]); if (d != null && (r.dist == null || d < r.dist)) r.dist = d;
      if (e[7] > r.big) { r.big = e[7]; r.x = e[2]; r.y = e[3]; r.vname = e[4]; r.region = w.regionAt(e[2], e[3]); }
    }
    for (const r of qm.values()) if (!q || `${r.player} ${r.ally} ${r.vl!.join(' ')}`.toLowerCase().includes(q)) out.quit.push(r);
    return out;
  }, [w, H, HL, since, s.cQ, from, flAt]);

  const xy = xyCol<CRow>(w), dc = distCol<CRow>('Fields from your village (From, under Potential farms)');
  const flc: Column<CRow> = { key: 'fl', title: 'Farm list', tip: 'Which of your pasted farm lists has this village', render: r => (r.fl ? <Tag c="green">{r.fl}</Tag> : '') };
  const date = (title = 'Day'): Column<CRow> => ({ key: 'date', title, value: r => r.day, render: r => r.date, text: r => r.date, descFirst: true });
  const c = (key: string, title: string, more: Partial<Column<CRow>> = {}): Column<CRow> => ({ key, title, cut: ['vname', 'player', 'ally', 'region'].includes(key), ...more });
  const allyTxt = (t: string | number) => (t ? `[${t}]` : <Text span fz="xs" c="dimmed">none</Text>);
  const COLS: Record<CType, Column<CRow>[]> = {
    new: [date(), c('vname', 'Village', { render: r => <>{r.vname}{r.extra ? <> <Tag c="green">new player</Tag></> : null}</> }), xy, dc, flc, c('region', 'Region'), c('player', 'Player'), c('ally', 'Alliance'), c('tribe', 'Tribe'), c('pop', 'Pop', { num: true })],
    conq: [date(), c('vname', 'Village'), xy, dc, flc, c('region', 'Region'), c('extra', 'From'), c('player', 'To'), c('ally', 'Alliance'), c('pop', 'Pop', { num: true })],
    gone: [date(), c('vname', 'Village', { render: r => <>{r.vname}{r.extra ? <> <Tag c="gray">player gone</Tag></> : null}</> }), xy, dc, flc, c('region', 'Region'), c('player', 'Player'), c('ally', 'Alliance'), c('pop', 'Last pop', { num: true })],
    drop: [date('Last drop'), c('vname', 'Village'), xy, dc, flc, c('region', 'Region'), c('player', 'Player'), c('ally', 'Alliance'), c('pop', 'Pop', { num: true }),
      c('extra', 'Lost', { num: true, render: r => <Text span fz="xs" c="red">−{fmt(+r.extra)}</Text> }), c('pct', '%', { num: true, render: r => `${r.pct}%` }), ...dayCols<CRow>(H, HL - since)],
    quit: [date(), c('player', 'Player'), c('ally', 'Alliance', { render: r => allyTxt(r.ally) }), c('tribe', 'Tribe'), c('nv', 'Villages', { num: true, tip: 'Villages that disappeared with the account' }),
      c('pop', 'Last pop', { num: true, tip: 'Population of those villages the day before' }),
      { ...xy, title: 'Biggest', tip: 'Their biggest village (opens on travian.com); the row opens it on the map', render: r => <>{r.vname} {xy.render!(r)}</> },
      c('region', 'Region'), distCol<CRow>('Fields from your village (From, under Potential farms) to their nearest village')],
    ally: [date(), c('player', 'Player'), c('extra', 'From', { render: r => allyTxt(r.extra) }), c('ally', 'To', { render: r => allyTxt(r.ally) }), c('pop', 'Player pop', { num: true })],
  };
  const cols = COLS[type], rows = all[type];
  const note = type === 'new' ? `${new Set(all.new.filter(r => r.extra).map(r => r.player)).size} new players.`
    : type === 'quit' ? `${fmt(all.quit.reduce((n, r) => n + (r.nv ?? 0), 0))} villages. Players whose villages all disappeared from the map and who are gone from it themselves: the account was deleted (or banned). Players conquered out of their last village are not counted. Click a row to see their biggest village on the map.`
      : CNOTE[type];
  return <>
    <Head title="Changes" right={<>
      <Select size="xs" w={210} allowDeselect={false} value={String(since)} comboboxProps={{ withinPortal: true }} onChange={v => v && setFarm({ cSince: v })}
        data={Array.from({ length: Math.max(1, HL) }, (_, i) => i + 1).map(n => ({ value: String(n), label: `since ${H.dates[HL - n] ? `end of ${dayOf(H.dates[HL - n])} ` : ''}(${n} day${n > 1 ? 's' : ''})` }))} />
      <TextInput size="xs" w={200} placeholder="Search…" leftSection={<IconSearch size={14} />} value={s.cQ} onChange={e => setFarm({ cQ: e.currentTarget.value })} />
      <CopyBtn cols={cols} rows={rows} />
    </>} />
    <Accordion.Panel>
      {HL < 1 ? <Text fz="sm" c="dimmed">Day-to-day changes appear after the next nightly update.</Text> : <>
        <Group gap={6} mb="sm">
          {(Object.keys(CTYPES) as CType[]).map(k => (
            <UnstyledButton key={k} onClick={() => { setType(k); setSort(k === 'drop' ? { key: 'extra', dir: -1 } : { key: 'date', dir: -1 }); }}>
              <Badge size="lg" radius="sm" variant={k === type ? 'filled' : 'light'} color={k === type ? undefined : 'gray'} style={{ cursor: 'pointer', textTransform: 'none' }}>
                {CTYPES[k]} <b>{fmt(all[k].length)}</b>
              </Badge>
            </UnstyledButton>
          ))}
        </Group>
        {note && <Text fz="xs" c="dimmed" mb={6}>{note}</Text>}
        <DataTable key={type} rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={r => r.key} onRowClick={openRow(w)} onRowMark={markXY}
          active={r => r.x != null && lastRow === xyKey(r.x, r.y!)} />
      </>}
    </Accordion.Panel>
  </>;
}
