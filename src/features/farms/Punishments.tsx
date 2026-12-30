// Punishments: players of the whole world whose villages all lost population between two snapshots.
import { Button, Group, Loader, Select, Switch, Text } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../app/store';
import { Page } from '../../components/Page';
import { DataTable, type Column, type Sort } from '../../components/DataTable';
import { punishedOn, type Punish } from '../../data/punish';
import { useStored } from '../../data/storage';
import { useWorld, type WorldIndex } from '../../data/worldIndex';
import { dayOf } from '../../lib/days';
import { fmt, plural, xyKey } from '../../lib/format';
import { linked } from '../player/PlayerLink';
import { CopyBtn, Tag, markXY, openRow } from './shared';

/** ally: '' = all · all: every saved day, not only the ones the app loads anyway · even: only the likely ones */
interface PunishState { ally: string; all: boolean; even: boolean }
const load = (raw: unknown): PunishState => ({ ally: '', all: false, even: false, ...(raw as Partial<PunishState> | null) });
const pc = (n: number) => Math.round(100 * n);
const lost = (n: number) => `${n < 0 ? '+' : n > 0 ? '−' : ''}${Math.abs(pc(n))}%`;
const each = (p: Punish) => p.v.map(v => lost(v.loss)).join(' ');
const place = (p: Punish) => p.v.reduce((a, b) => (b.now > a.now ? b : a));
const KIND = {
  likely: ['Likely', 'violet', 'Nearly all villages lost about the same share: that is what a punishment looks like'],
  maybe: ['Possible', 'gray', 'Every village lost population, but unevenly or only a little: could also be attacks or demolishing'],
} as const;
const kind = (p: Punish) => KIND[p.likely ? 'likely' : 'maybe'];

/** the days before the ones that are loaded already; missing ones are skipped */
async function olderDays(w: WorldIndex): Promise<{ list: Punish[]; missing: number }> {
  const days = w.days.slice(0, w.days.indexOf(w.h.dates[0]) + 1), rows = await Promise.all(days.map(d => w.loadDay(d).catch(() => null))), list: Punish[] = [];
  let prev: Awaited<ReturnType<WorldIndex['loadDay']>> | null = null;
  rows.forEach((r, i) => { if (!r) return; if (prev) list.push(...punishedOn(prev, r, days[i])); prev = r; });
  return { list, missing: rows.filter(r => !r).length };
}

export function Punishments() {
  const w = useWorld(), H = w.h, lastRow = useApp(x => x.lastRow), renVer = useApp(x => x.renVer);
  const [s, setS] = useStored('punish', load), [sort, setSort] = useState<Sort>({ key: 'day', dir: -1 });
  const [old, setOld] = useState<Awaited<ReturnType<typeof olderDays>> | null>(null), more = w.days.indexOf(H.dates[0]);
  const want = s.all && more > 0;
  useEffect(() => { if (!want) return; let live = true; olderDays(w).then(r => { if (live) setOld(r); }); return () => { live = false; }; }, [want, w]);
  const list = useMemo(() => [...(s.all ? old?.list ?? [] : []), ...H.pun].map(p => ({ ...p, ally: p.ally ? w.allyCanon(p.ally) : '' })), [H, old, s.all, w, renVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = list.filter(p => (!s.ally || p.ally === s.ally) && (!s.even || p.likely)), sure = rows.filter(p => p.likely);
  const allies = useMemo(() => [...new Set([...list.map(p => p.ally), s.ally])].filter(Boolean).sort((a, b) => a.localeCompare(b)), [list, s.ally]);
  const from = s.all && old ? w.days[0] : H.dates[0];

  const cols: Column<Punish>[] = [
    { key: 'day', title: 'Day', descFirst: true, tip: 'The loss happened during this day', render: p => dayOf(p.day) },
    linked<Punish>({ key: 'name', title: 'Player', cut: true }), { key: 'ally', title: 'Alliance', cut: true, tip: 'On the day before' },
    { key: 'likely', title: 'Punished?', value: p => (p.likely ? 0 : 1), text: p => kind(p)[0], render: p => <Tag c={kind(p)[1]} tip={kind(p)[2]}>{kind(p)[0]}</Tag> },
    { key: 'typ', title: 'Loss per village', num: true, tip: 'The middle of the villages’ losses. A little rebuilding before midnight makes it smaller than the punishment was', render: p => lost(p.typ), text: p => lost(p.typ) },
    { key: 'n', title: 'Villages', num: true, tip: 'Villages that lost population, of those held on both days', value: p => p.v.length, render: p => { const d = p.v.filter(v => v.loss > 0).length; return d === p.v.length ? `all ${d}` : `${d} of ${p.v.length}`; }, text: p => `${p.v.filter(v => v.loss > 0).length}/${p.v.length}` },
    { key: 'was', title: 'Pop before', num: true }, { key: 'now', title: 'Pop after', num: true },
    { key: 'each', title: 'Each village', value: each, render: p => <Text span fz="xs" c="dimmed" title={p.v.map(v => `${v.name} (${v.x}|${v.y}): ${fmt(v.was)} → ${fmt(v.now)}`).join('\n')}>{each(p)}</Text> },
  ];
  return (
    <Page title="Punishments" note="players whose villages all lost population on the same day" right={H.dates.length > 1 && <CopyBtn cols={cols} rows={rows} />}>
      {H.dates.length < 2 ? <Text fz="sm" c="dimmed">This needs at least two days of history. It appears after the next nightly update.</Text> : <>
        <Group gap="md" align="flex-end" mb="sm">
          <Select label="Alliance" w={220} searchable clearable placeholder="Whole server" nothingFoundMessage="Nobody there" limit={100} value={s.ally || null} onChange={v => setS(o => ({ ...o, ally: v ?? '' }))} data={allies} />
          <Switch mb={8} label="Only likely ones" checked={s.even} onChange={e => { const even = e.currentTarget.checked; setS(o => ({ ...o, even })); }} />
          {more > 0 && <Button variant="default" size="xs" mb={3} onClick={() => setS(o => ({ ...o, all: !o.all }))}>{s.all ? `Only the last ${plural(H.dates.length - 1, 'day')}` : `Search all ${w.days.length} saved days`}</Button>}
          {want && !old && <Group gap={6} mb={8}><Loader size="xs" /><Text fz="xs" c="dimmed">Loading older days …</Text></Group>}
        </Group>
        <Text fz="sm" mb={4}>Since the end of {dayOf(from)}: <b>{sure.length}</b> likely{!s.even && <>, {rows.length - sure.length} possible</>}{s.ally && <> in {s.ally}</>}.
          {s.all && !!old?.missing && <Text span c="orange" inherit> {plural(old.missing, 'day')} could not be loaded.</Text>}</Text>
        <Text fz="xs" c="dimmed" mb={6}>The game doesn’t publish punishments, so this is an estimate. <b>Likely</b>: nearly all villages lost about the same share. <b>Possible</b>: all lost something, but unevenly or little. Players with one village are left out. Click a row to see the player’s biggest village on the map.</Text>
        <DataTable rows={rows} cols={cols} sort={sort} onSort={setSort} rowKey={p => `${p.day}-${p.pid}`} onRowClick={p => openRow(w)(place(p))} onRowMark={p => markXY(place(p))} active={p => lastRow === xyKey(place(p).x, place(p).y)} empty="Nobody in this time." />
      </>}
    </Page>
  );
}
