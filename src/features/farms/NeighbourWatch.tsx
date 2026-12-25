// Neighbour watch: what happened around your villages since your last visit. Pick your player once; the villages follow the map.
import { Accordion, Badge, Button, Group, MultiSelect, NumberInput, Select, Text, UnstyledButton } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../app/store';
import { DataTable, type Column, type Sort } from '../../components/DataTable';
import { VillagePicker } from '../../components/VillagePicker';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { dayOf } from '../../lib/days';
import { plural, xyKey } from '../../lib/format';
import type { XY } from '../../lib/xy';
import { CopyBtn, Head, Tag, distCol, markXY, openRow, xyCol } from './shared';
import { KINDS, changesNear, type Change, type Kind } from './watch';

/** pid: your player · on: village ids to watch, empty = all · r: fields around them · since: 'visit' or a number of days
 *  seen: the newest snapshot looked at · prev: the one before it, where "since my last visit" starts · off: hidden kinds */
interface Watch { pid: number | null; on: number[]; r: number; since: string; seen: string; prev: string; off: Kind[] }
const load = (raw: unknown): Watch => ({ pid: null, on: [], r: 15, since: 'visit', seen: '', prev: '', off: [], ...(raw as Partial<Watch> | null) });
const ALL = Object.keys(KINDS) as Kind[];

export function NeighbourWatch({ open }: { open: boolean }) {
  const w = useWorld(), H = w.h, HL = H.dates.length - 1, today = H.dates[HL] ?? '', lastRow = useApp(x => x.lastRow), renVer = useApp(x => x.renVer);
  const [s, setS] = useStored('watch', load), [at, setAt] = useState<XY | null>(null), [sort, setSort] = useState<Sort>({ key: 'day', dir: -1 });
  const own = useMemo(() => (s.pid == null ? [] : w.villages.filter(v => v.pid === s.pid).sort((a, b) => b.pop - a.pop)), [w, s.pid]);
  const on = own.filter(v => s.on.includes(v.id)), mine = on.length ? on : own, ids = mine.map(v => v.id).join();
  // a visit counts once there is something new to see, so a reload on the same day keeps the list
  useEffect(() => { if (open && own.length && today > s.seen) setS(o => (today > o.seen ? { ...o, prev: o.seen, seen: today } : o)); }, [open, own.length, today, s.seen, setS]);

  const visit = s.prev ? H.dates.findLastIndex(d => d <= s.prev) : -1, since = Math.max(0, s.since === 'visit' ? visit : HL - (+s.since || 1));
  const all = useMemo(() => changesNear(w, mine, s.r, since), [w, ids, s.r, since, renVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = all.filter(c => !s.off.includes(c.kind)), count = (k: Kind) => all.filter(c => c.kind === k).length;
  const cols: Column<Change>[] = [
    { key: 'day', title: 'Day', descFirst: true, value: c => c.day, render: c => dayOf(H.dates[c.day]), text: c => dayOf(H.dates[c.day]) },
    { key: 'kind', title: 'What', value: c => KINDS[c.kind][0], render: c => <Tag c={KINDS[c.kind][1]} tip={KINDS[c.kind][2]}>{KINDS[c.kind][0]}</Tag> },
    { key: 'note', title: 'Details' },
    { key: 'player', title: 'Player', cut: true }, { key: 'ally', title: 'Alliance', cut: true },
    { key: 'vname', title: 'Village', cut: true, tip: 'For a change of the player: their village nearest to you', render: c => <>{c.vname}{(c.n ?? 1) > 1 && <Text span fz="xs" c="dimmed"> +{c.n! - 1} more here</Text>}</> },
    xyCol<Change>(w), { ...distCol<Change>('Fields from the nearest of the watched villages') },
    ...(mine.length > 1 ? [{ key: 'near', title: 'Near', cut: true, tip: 'The nearest of the watched villages', value: (c: Change) => c.near.name }] : []),
    { key: 'pop', title: 'Pop', num: true },
  ];
  const from = H.dates[since];

  return <>
    <Head title="Neighbour watch" note="what changed around your villages" right={own.length > 0 && <CopyBtn cols={cols} rows={rows} />} />
    <Accordion.Panel>
      {HL < 1 ? <Text fz="sm" c="dimmed">Day-to-day changes appear after the next nightly update.</Text> : !own.length ? <>
        <Text fz="sm" mb="xs">{s.pid == null ? 'Pick one of your villages, by name or coordinates. All villages of its owner are then watched, new ones included; you can narrow it down afterwards. Kept in this browser only.' : 'Your player has no villages on this map any more. Pick one of your villages again.'}</Text>
        <VillagePicker mode="pick" onPick={setAt} />
        <Button size="xs" mt="sm" disabled={!at || !w.villageAt(at.x, at.y)} onClick={() => { const v = at && w.villageAt(at.x, at.y); if (v) setS(o => ({ ...o, pid: v.pid, on: [] })); }}>Watch this player's villages</Button>
      </> : <>
        <Group gap="sm" align="flex-end" mb="sm">
          <MultiSelect label="Villages" miw={220} maw={520} clearable searchable placeholder={on.length ? undefined : own.length > 1 ? `All ${own.length} villages` : own[0].name} nothingFoundMessage="Nothing found"
            data={own.map(v => ({ value: String(v.id), label: `${v.name} (${v.x}|${v.y})` }))} value={on.map(v => String(v.id))} onChange={v => setS(o => ({ ...o, on: v.map(Number) }))} />
          <NumberInput label="Fields around" w={110} min={1} max={100} allowDecimal={false} value={s.r} onChange={v => { const r = Math.round(+v || 0); if (r > 0) setS(o => ({ ...o, r: Math.min(100, r) })); }} />
          <Select label="Since" w={250} allowDeselect={false} value={s.since} onChange={v => v && setS(o => ({ ...o, since: v }))}
            data={[{ value: 'visit', label: 'my last visit' }, ...Array.from({ length: HL }, (_, i) => ({ value: String(i + 1), label: `end of ${dayOf(H.dates[HL - 1 - i])} (${plural(i + 1, 'day')})` }))]} />
          <Button variant="subtle" size="xs" mb={3} onClick={() => setS(o => ({ ...o, pid: null, on: [] }))}>Change player</Button>
        </Group>
        <Group gap={6} mb="sm">{ALL.map(k => { const shown = !s.off.includes(k); return (
          <UnstyledButton key={k} aria-pressed={shown} title={`${KINDS[k][2]}. Click to ${shown ? 'hide' : 'show'}.`} onClick={() => setS(o => ({ ...o, off: shown ? [...o.off, k] : o.off.filter(x => x !== k) }))}>
            <Badge size="lg" radius="sm" variant={shown ? 'light' : 'outline'} color={shown ? KINDS[k][1] : 'gray'} style={{ cursor: 'pointer', textTransform: 'none', opacity: shown ? 1 : 0.6 }}>{KINDS[k][0]} <b>{count(k)}</b></Badge>
          </UnstyledButton>); })}</Group>
        <Text fz="xs" c="dimmed" mb={6}>From the end of {dayOf(from)} to the end of {dayOf(today)}{s.since === 'visit' && (!s.prev ? ' (your first visit: everything saved)' : visit < 0 ? ' (you were away longer than the saved days)' : '')}. The map data is updated once a day.</Text>
        <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={c => c.key} onRowClick={openRow(w)} onRowMark={markXY} active={c => lastRow === xyKey(c.x, c.y)}
          empty={all.length ? 'Everything that changed is hidden above.' : `Nothing changed within ${plural(s.r, 'field')}.`} />
      </>}
    </Accordion.Panel>
  </>;
}
