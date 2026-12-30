// Oasis farm: free oases with animals around the villages you raid from, from map data you load (HAR) or paste.
import {
  Alert, Anchor, Badge, Button, Card, Checkbox, Collapse, FileButton, Group, Modal, NumberInput, Popover, Select, Stack, Text, Textarea, Title,
} from '@mantine/core';
import { IconChevronDown, IconCopy, IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { markRow, useApp } from '../../app/store';
import { DataTable, tableTsv, type Column, type Sort } from '../../components/DataTable';
import { RegionChecklist } from '../../components/RegionChecklist';
import { VillagePicker } from '../../components/VillagePicker';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { askConfirm } from '../../lib/confirm';
import { ago, fmt, xyKey } from '../../lib/format';
import type { XY } from '../../lib/xy';
import { ANIMALS, RES_NAME, count, parseMapData, upkeep, type OasisSettings, type Tile } from './model';

const loadTiles = (raw: unknown) => (raw && typeof raw === 'object' ? raw as Record<string, Tile> : {});
const loadSet = (raw: unknown): OasisSettings => {
  const o = (raw ?? {}) as Partial<OasisSettings>;
  const pre = Array.isArray(o.pre) ? o.pre.filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y)).map(p => ({ ...p, reg: p.reg ?? [] })) : [];
  return { pre, cur: Math.max(0, Math.min(+(o.cur ?? 0) || 0, pre.length - 1)), min: o.min ?? '', dist: o.dist ?? '', stale: o.stale ?? '', hideStale: !!o.hideStale };
};
interface Row extends Tile { region: string; dist: number | null; up: number; n: number; stale: boolean; bonusTxt: string; anTxt: string }

export function OasesTab() {
  const w = useWorld(), lastRow = useApp(s => s.lastRow), highlighted = useApp(s => s.highlighted);
  const [tiles, setTiles] = useStored('oases', loadTiles);
  const [os, setOs] = useStored('oasisset', loadSet);
  const [msg, setMsg] = useState(''), [pasteOpen, setPasteOpen] = useState(false), [text, setText] = useState(''), [dlg, setDlg] = useState(false);
  const [sort, setSort] = useState<Sort>({ key: 'dist', dir: 1 });
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 60000); return () => clearInterval(t); }, []);   // keep "x min ago" and stale marks current

  const from = os.pre[os.cur] ?? null, reg = from?.reg ?? [];
  const setReg = (r: string[]) => setOs(s => ({ ...s, pre: s.pre.map((p, i) => (i === s.cur ? { ...p, reg: r } : p)) }));
  const staleMs = (os.stale === '' ? 6 : +os.stale) * 36e5;
  const vName = (x: number, y: number) => w.villageAt(x, y)?.name ?? '?';

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const o of Object.values(tiles)) if (o.oasis && o.free && upkeep(o) > 0) { const r = w.regionAt(o.x, o.y); c.set(r, (c.get(r) || 0) + 1); }
    return c;
  }, [tiles, w]);

  const rows: Row[] = useMemo(() => {
    const min = +os.min || 0, maxD = +os.dist || 0, rs = new Set(reg), out: Row[] = [];
    for (const o of Object.values(tiles)) {
      if (!o.oasis || !o.free) continue;
      const up = upkeep(o); if (!up || up < min) continue;
      const region = w.regionAt(o.x, o.y); if (rs.size && !rs.has(region)) continue;
      const dist = from ? Math.hypot(o.x - from.x, o.y - from.y) : null; if (maxD && dist != null && dist > maxD) continue;
      const stale = staleMs > 0 && Date.now() - o.seen > staleMs; if (stale && os.hideStale) continue;
      out.push({ ...o, region, dist, up, n: count(o), stale,
        bonusTxt: o.bonus.map(([r, p]) => `${RES_NAME[r] || 'r' + r} ${p}%`).join(' + '),
        anTxt: Object.entries(o.animals).sort((a, b) => +a[0] - +b[0]).map(([u, n]) => `${n} ${ANIMALS[u][0].toLowerCase()}`).join(', ') });
    }
    return out;
  }, [tiles, os, reg, from, w, staleMs]);

  const cols: Column<Row>[] = [
    { key: 'dist', title: 'Dist.', num: true, value: r => r.dist ?? 1e9, render: r => (r.dist == null ? '' : r.dist.toFixed(1)), text: r => (r.dist == null ? '' : r.dist.toFixed(1)) },
    { key: 'xy', title: 'x|y', tip: 'Opens the oasis on travian.com in a new tab', value: r => r.x * 1000 + r.y, text: r => xyKey(r.x, r.y),
      render: r => <Anchor href={`${w.info.url}/position_details.php?x=${r.x}&y=${r.y}`} target="_blank" rel="noopener" fz="xs" onClick={e => e.stopPropagation()}>{r.x}|{r.y} ↗</Anchor> },
    { key: 'region', title: 'Region' },
    { key: 'bonusTxt', title: 'Bonus' },
    { key: 'up', title: 'Crop upkeep', num: true, tip: 'Total crop upkeep of the animals = hero XP for killing them all' },
    { key: 'n', title: 'Animals', num: true, tip: 'Number of animals' },
    { key: 'anTxt', title: 'Which', cut: true },
    { key: 'rep', title: 'Last report', descFirst: true, tip: 'Your last report on this oasis, as the map showed it', value: r => r.rep ?? -1,
      render: r => r.repTxt || <Text span c="dimmed" fz="xs">none</Text>, text: r => r.repTxt || '' },
    { key: 'loot', title: 'Loot', num: true, tip: 'The numbers the map shows with your last report on this oasis', value: r => r.loot ?? -1,
      render: r => (r.loot == null ? '' : fmt(r.loot) + (r.loot2 ? ` / ${fmt(r.loot2)}` : '')), text: r => (r.loot == null ? '' : `${r.loot}/${r.loot2}`) },
    { key: 'seen', title: 'Data from', descFirst: true, tip: 'When this tile was loaded; animals change, so load fresh data before raiding', value: r => r.seen,
      render: r => <>{ago(r.seen)}{r.stale && <Badge size="xs" color="orange" variant="light" ml={4}>stale</Badge>}</>, text: r => new Date(r.seen).toISOString() },
  ];

  const load = (t: string, src?: string) => {
    const { tiles: got, blocks, bad, har } = parseMapData(t);
    if (!blocks) {
      setMsg(har ? `No map data in ${src || 'the HAR file'}. Record it with the Network tab open while you move around the map, then save all as HAR.`
        : 'No map data found. Paste the response of the "position" request: it starts with {"tiles":');
      return false;
    }
    setTiles(old => { const n = { ...old }; for (const x of got) n[xyKey(x.x, x.y)] = x; return n; });
    const n = got.filter(x => x.oasis).length, uniq = new Set(got.map(x => xyKey(x.x, x.y))).size;
    setMsg((src ? src + ': ' : '') + `read ${blocks} map response${blocks > 1 ? 's' : ''}, ${fmt(uniq)} tiles, ${fmt(n)} oases.` + (bad ? ` ${bad} response${bad > 1 ? 's' : ''} couldn't be read.` : ''));
    return true;
  };
  const loadFiles = async (files: File[]) => { for (const f of files) load(await f.text(), f.name); };

  const all = Object.values(tiles), oa = all.filter(o => o.oasis), free = oa.filter(o => o.free), wild = free.filter(o => upkeep(o) > 0), nStale = rows.filter(r => r.stale).length;
  const regLabel = reg.length === 0 ? 'all' : reg.length === 1 ? (reg[0] || 'outside') : `${reg.length} regions`;

  return (
    <Stack gap="md" p="md" maw={1500} mx="auto" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (e.dataTransfer.files.length) loadFiles([...e.dataTransfer.files]); }}>
      <Group gap="sm" align="baseline"><Title order={2}>Oasis farm</Title><Text fz="sm" c="dimmed">free oases with animals, from map data you load · kept in this browser only</Text></Group>
      <Card withBorder>
        <Group gap="sm" align="flex-end" wrap="wrap">
          <Button leftSection={<IconPlus size={14} />} onClick={() => setDlg(true)} title="Add a village you raid from, with its regions">Add village</Button>
          <Select label="Village" w={260} placeholder="add a village first" disabled={!os.pre.length} allowDeselect={false}
            value={os.pre.length ? String(os.cur) : null} title="The village you raid from: distances are measured from here. Each village keeps its own regions"
            data={os.pre.map((p, i) => ({ value: String(i), label: `${vName(p.x, p.y)} (${p.x}|${p.y})${p.reg.length ? ` · ${p.reg.length} region${p.reg.length > 1 ? 's' : ''}` : ''}` }))}
            onChange={v => v != null && setOs(s => ({ ...s, cur: +v }))} />
          {from && <Button variant="subtle" color="red" title="Remove this village from the list (its regions are forgotten)" onClick={async () => {
            if (await askConfirm(`Remove ${from.x}|${from.y} and its regions from the list?`, { ok: 'Remove' })) setOs(s => ({ ...s, pre: s.pre.filter((_, i) => i !== s.cur), cur: 0 }));
          }}>Remove</Button>}
          <NumberInput label="Min crop upkeep" w={130} min={0} step={5} placeholder="0" value={os.min} onChange={v => setOs(s => ({ ...s, min: String(v) }))}
            title="Total crop upkeep of the animals (rat, spider, snake, bat 1 · boar, wolf 2 · bear, crocodile, tiger 3 · elephant 5). Your hero gets 1 XP per crop of upkeep killed" />
          <NumberInput label="Max distance" w={120} min={0} step={5} placeholder="any" value={os.dist} onChange={v => setOs(s => ({ ...s, dist: String(v) }))} />
          <Popover width={300} position="bottom-start" shadow="md" withinPortal>
            <Popover.Target>
              <Button variant={reg.length ? 'light' : 'default'} rightSection={<IconChevronDown size={14} />} disabled={!from}
                title={reg.length ? 'Only oases in: ' + reg.map(r => r || 'outside any region').join(', ') : 'Only oases in the regions you pick'}>Regions: {regLabel}</Button>
            </Popover.Target>
            <Popover.Dropdown>
              <Group gap={4} mb={6}>
                <Button size="compact-xs" variant="default" onClick={() => setReg([])}>All</Button>
                <Button size="compact-xs" variant="default" title="Use the regions highlighted on the map" onClick={() => setReg(highlighted.map(r => w.names[r]))}>Map highlights</Button>
              </Group>
              <RegionChecklist value={reg} onChange={setReg} counts={counts} />
            </Popover.Dropdown>
          </Popover>
          <NumberInput label="Stale after (h)" w={110} min={0} step={1} placeholder="6" value={os.stale} onChange={v => setOs(s => ({ ...s, stale: String(v) }))}
            title="Animal counts older than this are marked: other players may have cleared them, and animals respawn. Load fresh map data to update" />
          <Checkbox size="xs" mb={6} label="hide stale" checked={os.hideStale} onChange={e => { const c = e.currentTarget.checked; setOs(s => ({ ...s, hideStale: c })); }} />
        </Group>
        <Group gap={6} mt="sm">
          <FileButton onChange={f => f.length && loadFiles(f)} multiple accept=".har,application/json,text/plain">
            {props => <Button {...props} title="Load a HAR file saved from the browser's Network tab">Load HAR file</Button>}
          </FileButton>
          <Button variant="default" onClick={() => setPasteOpen(o => !o)}>Paste map data</Button>
          <Button variant="default" leftSection={<IconCopy size={14} />} disabled={!rows.length} onClick={() => copyText(tableTsv(cols, rows), `Copied ${rows.length} rows`)}>Copy list</Button>
          <Button variant="subtle" color="red" disabled={!all.length} onClick={async () => {
            if (await askConfirm('Forget all loaded oasis data in this browser?', { ok: 'Forget all' })) { setTiles({}); setMsg(''); }
          }}>Clear</Button>
        </Group>
        <Text fz="xs" c="dimmed" mt="xs">How to get the data: open the map in Travian around your village, open the developer tools (<b>F12</b> or <b>⌥⌘I</b>) → <b>Network</b>, then pan around at <b>50% or 100%</b> zoom (at 10% the game sends no oasis details). Right-click any request → <b>Save all as HAR (sanitized)</b>, and load that file here (or drop it on this page). Only the map's <b>position</b> responses are read; the file stays on your computer and nothing is sent anywhere.</Text>
        <Collapse expanded={pasteOpen}>
          <Text fz="xs" c="dimmed" mt="sm">Or copy single responses: in <b>Network</b> find the <b>position</b> request(s), right-click → <b>Copy response</b>, and paste below. Several responses can be pasted at once; a newer paste replaces older data for the same tile.</Text>
          <Textarea mt={6} autosize minRows={3} maxRows={8} placeholder='{"tiles":[…]}' value={text} onChange={e => setText(e.currentTarget.value)} />
          <Button mt={6} onClick={() => { if (load(text)) { setText(''); setPasteOpen(false); } }}>Read map data</Button>
        </Collapse>
        {msg && <Alert mt="sm" p="xs" color="gray" withCloseButton onClose={() => setMsg('')}>{msg}</Alert>}
      </Card>

      <Card withBorder>
        <Text fz="sm" c="dimmed" mb="xs">
          {all.length ? <>{fmt(rows.length)} oas{rows.length === 1 ? 'is' : 'es'} listed{nStale > 0 && <Text span c="orange" inherit> ({fmt(nStale)} stale)</Text>} · loaded data covers {fmt(all.length)} tiles: {fmt(oa.length)} oases, {fmt(free.length)} free, {fmt(wild.length)} free with animals (empty and occupied oases are left out)
            {!from && <Text span c="orange" inherit> · add the village you raid from to see distances</Text>}</> : 'No map data yet. Load a HAR file or paste map data.'}
        </Text>
        <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={r => xyKey(r.x, r.y)} limit={300}
          active={r => lastRow === xyKey(r.x, r.y)} onRowMark={r => markRow(r.x, r.y)} rowStyle={r => (r.stale ? { opacity: 0.55 } : undefined)} />
      </Card>

      <AddVillageDialog opened={dlg} onClose={() => setDlg(false)} counts={counts} known={os.pre}
        onAdd={(xy, regions) => setOs(s => {
          const i = s.pre.findIndex(p => p.x === xy.x && p.y === xy.y), pre = [...s.pre];
          if (i < 0) { pre.push({ ...xy, reg: regions }); return { ...s, pre, cur: pre.length - 1 }; }
          pre[i] = { ...pre[i], reg: regions }; return { ...s, pre, cur: i };
        })} />
    </Stack>
  );
}

/** the village you raid from and its regions; its own region starts ticked */
function AddVillageDialog({ opened, onClose, onAdd, counts, known }: {
  opened: boolean; onClose: () => void; onAdd: (xy: XY, regions: string[]) => void; counts: Map<string, number>; known: XY[];
}) {
  const w = useWorld(), [xy, setXY] = useState<XY | null>(null), [reg, setReg] = useState<string[]>([]), [auto, setAuto] = useState('');
  useEffect(() => { if (opened) { setReg([]); setAuto(''); } }, [opened]);
  useEffect(() => {
    const own = xy ? w.regionAt(xy.x, xy.y) : '';
    if (own === auto) return;
    setReg(r => { const n = r.filter(x => x !== auto); return own && !n.includes(own) ? [...n, own] : n; });
    setAuto(own);
  }, [xy]); // eslint-disable-line react-hooks/exhaustive-deps
  const isKnown = xy && known.some(p => p.x === xy.x && p.y === xy.y), own = xy ? w.regionAt(xy.x, xy.y) : '';
  return (
    <Modal opened={opened} onClose={onClose} title="Add a village" size="lg">
      <Text fw={600} fz="sm" mb={6}>1. Village you raid from</Text>
      <VillagePicker mode="pick" mine onPick={setXY} />
      <Text fz="xs" mt={6} c={xy ? undefined : 'orange'}>{xy ? <>Chosen: <b>{w.villageAt(xy.x, xy.y)?.name ?? '?'}</b> ({xy.x}|{xy.y}){own && ` in ${own}`}
        {isKnown && <Text span c="orange" inherit> · already in your list: its regions will be replaced</Text>}</> : 'Pick a village or type x|y'}</Text>
      <Text fw={600} fz="sm" mt="md" mb={6}>2. Its regions <Text span fz="xs" c="dimmed" fw={400}>only oases in these are listed · none = all · its own region is ticked for you</Text></Text>
      <RegionChecklist value={reg} onChange={setReg} counts={counts} />
      <Group justify="flex-end" mt="md">
        <Button variant="default" onClick={onClose}>Cancel</Button>
        <Button disabled={!xy} onClick={() => { if (xy) { onAdd(xy, reg); onClose(); } }}>{isKnown ? 'Save village' : 'Add village'}</Button>
      </Group>
    </Modal>
  );
}
