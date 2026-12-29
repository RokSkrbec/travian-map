// Alliance health: all alliances side by side, or one of them member by member.
import { Accordion, Badge, Button, Group, Select, Text, UnstyledButton } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useApp } from '../../app/store';
import { DataTable, type Column, type Sort } from '../../components/DataTable';
import { readStored, useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { dayOf } from '../../lib/days';
import { fmt, plural, xyKey } from '../../lib/format';
import { FLAGS, IDLE_DAYS, healthOf, type AllyHealth, type Flag, type Member } from './health';
import type { playerIdle } from './model';
import { CopyBtn, Head, Tag, markXY, openRow } from './shared';

/** ally: null = not chosen yet (your own when Neighbour watch knows your player), '' = all alliances · days: how far back, 0 = all saved days */
interface HealthState { ally: string | null; days: number }
const load = (raw: unknown): HealthState => ({ ally: null, days: 0, ...(raw as Partial<HealthState> | null) });
const ALL = Object.keys(FLAGS) as Flag[];
const pct = (n: number | null) => (n == null ? '' : `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(1)}%`);
const Signed = ({ n, text }: { n: number | null; text: string }) => <Text span fz="xs" c={!n ? 'dimmed' : n > 0 ? 'green' : 'red'}>{text}</Text>;
const growth = (m: Member) => (m.was && m.pop ? (100 * (m.pop - m.was)) / m.was : null);
const events = (m: Member) => [m.move, ...m.pun.map(p => `${p.likely ? 'likely punished' : `all ${p.v.length} villages lost population`} on ${dayOf(p.day)} (−${Math.round(100 * p.typ)}% per village)`), m.founded && `founded ${m.founded}`, m.took && `conquered ${m.took}`, m.taken && `lost ${m.taken} to ${m.to.join(', ')}`, m.passed && `passed ${m.passed} to ${m.passedTo.join(', ')} inside the alliance`, m.gone && m.move !== 'account gone' && `${m.gone} vanished`].filter(Boolean).join(' · ');

export function AllianceHealth({ pl }: { pl: ReturnType<typeof playerIdle> }) {
  const w = useWorld(), H = w.h, HL = H.dates.length - 1, lastRow = useApp(x => x.lastRow), renVer = useApp(x => x.renVer);
  const [s, setS] = useStored('health', load), [only, setOnly] = useState<Flag | null>(null);
  const [aSort, setASort] = useState<Sort>({ key: 'pop', dir: -1 }), [mSort, setMSort] = useState<Sort>({ key: 'flags', dir: 1 });
  const since = Math.max(0, s.days ? HL - s.days : 0), h = useMemo(() => (HL < 1 ? null : healthOf(w, pl, since)), [w, pl, since, HL, renVer]); // eslint-disable-line react-hooks/exhaustive-deps
  const mine = useMemo(() => { const pid = readStored<{ pid?: number } | null>('watch', null)?.pid; return pid == null ? '' : w.villages.find(v => v.pid === pid)?.ally ?? ''; }, [w]);
  const want = w.allyCanon(s.ally ?? mine), one = h?.allies.find(a => a.tag === want), members = useMemo(() => (h && one ? h.membersOf(one.tag) : []), [h, one]);
  const pick = (ally: string) => { setOnly(null); setS(o => ({ ...o, ally })); };

  const aCols: Column<AllyHealth>[] = [
    { key: 'tag', title: 'Alliance', cut: true }, { key: 'members', title: 'Players', num: true }, { key: 'villages', title: 'Villages', num: true }, { key: 'pop', title: 'Pop', num: true },
    { key: 'grow', title: 'Growth', num: true, tip: 'Population change of today’s members; players joining or leaving don’t change it', value: a => a.grow ?? -1e9, render: a => <Signed n={a.grow} text={pct(a.grow)} />, text: a => pct(a.grow) },
    { key: 'idle', title: 'Not growing', num: true, tip: `Members without growth for ${IDLE_DAYS} days or more; sorted by their share`, value: a => a.idle / a.members, render: a => `${a.idle} (${Math.round((100 * a.idle) / a.members)}%)`, text: a => String(a.idle) },
    { key: 'joined', title: 'Joined', num: true }, { key: 'left', title: 'Left', num: true, tip: 'Deleted accounts included' },
    { key: 'pun', title: 'Punished', num: true, tip: 'Members, and players who left since, whose villages nearly all lost about the same share of population on one day; see Punishments below', render: a => (a.pun ? <Signed n={-1} text={fmt(a.pun)} /> : 0) },
    { key: 'won', title: 'Conquered', num: true, tip: 'Villages taken from players outside the alliance' }, { key: 'lost', title: 'Lost', num: true, tip: 'Villages conquered by players outside the alliance', render: a => (a.lost ? <Signed n={-1} text={fmt(a.lost)} /> : 0) },
  ];
  const rows = only ? members.filter(m => m.flags.includes(only)) : members;
  const mCols: Column<Member>[] = [
    { key: 'name', title: 'Player', cut: true },
    { key: 'flags', title: 'State', value: m => ALL.indexOf(m.flags[0]), text: m => m.flags.map(f => FLAGS[f][0]).join(', '), render: m => <Group gap={4} wrap="nowrap">{m.flags.map(f => <Tag key={f} c={FLAGS[f][1]} tip={FLAGS[f][2]}>{FLAGS[f][0]}</Tag>)}</Group> },
    { key: 'n', title: 'Villages', num: true }, { key: 'pop', title: 'Pop', num: true },
    { key: 'grow', title: 'Growth', num: true, tip: 'Change of the player’s whole population, conquests and losses included', value: m => growth(m) ?? -1e9, render: m => { const g = growth(m); return <Signed n={g} text={g == null ? '' : `${pct(g)} (${m.pop < m.was! ? '−' : '+'}${fmt(Math.abs(m.pop - m.was!))})`} />; }, text: m => pct(growth(m)) },
    { key: 'idle', title: 'Idle', num: true, tip: 'Days without population growth', value: m => (m.idle ? m.idle.days + (m.idle.atLeast ? 0.5 : 0) : -1), render: m => (m.idle ? `${m.idle.atLeast ? '≥ ' : ''}${m.idle.days} d` : ''), text: m => (m.idle ? (m.idle.atLeast ? '>=' : '') + m.idle.days : '') },
    { key: 'drop', title: 'Pop lost', num: true, tip: 'All day-to-day drops of the player’s present villages added up, small ones from demolishing included', render: m => (m.drop ? <Signed n={-1} text={`−${fmt(m.drop)}`} /> : '') },
    { key: 'ev', title: 'What happened', value: events, render: events },
  ];
  const at = (m: Member) => ({ x: m.big?.x, y: m.big?.y });

  return <>
    <Head title="Alliance health" note="who grows, who stopped, who lost villages" right={h && (one ? <CopyBtn cols={mCols} rows={rows} /> : <CopyBtn cols={aCols} rows={h.allies} />)} />
    <Accordion.Panel>
      {!h ? <Text fz="sm" c="dimmed">This needs at least two days of history. It appears after the next nightly update.</Text> : <>
        <Group gap="sm" align="flex-end" mb="sm">
          <Select label="Alliance" w={240} searchable clearable placeholder="All alliances" nothingFoundMessage="Nothing found" limit={100} value={one?.tag ?? null} onChange={v => pick(v ?? '')} data={h.allies.map(a => a.tag)} />
          <Select label="Since" w={210} allowDeselect={false} value={String(HL - since)} onChange={v => v && setS(o => ({ ...o, days: +v === HL ? 0 : +v }))}
            data={Array.from({ length: HL }, (_, i) => ({ value: String(i + 1), label: `end of ${dayOf(H.dates[HL - 1 - i])} (${plural(i + 1, 'day')})` }))} />
          {one && <Button variant="subtle" size="xs" mb={3} onClick={() => pick('')}>Compare all alliances</Button>}
        </Group>
        {!one ? <>
          {want && <Text fz="sm" c="orange" mb={6}>{want} is no longer on the map.</Text>}
          <Text fz="xs" c="dimmed" mb={6}>{plural(h.allies.length, 'alliance')}. Click one to see its members.</Text>
          <DataTable key="all" rows={h.allies} cols={aCols} sort={aSort} onSort={setASort} rowKey={a => a.tag} onRowClick={a => pick(a.tag)} />
        </> : <>
          <Text fz="sm" mb={6}><b>{plural(one.members, 'player')}</b>, {plural(one.villages, 'village')}, {fmt(one.pop)} population.{one.grow != null && <> Today's members changed by <b>{pct(one.grow)}</b>{h.typical != null && `; the middle of the alliances with 10 or more players is ${pct(h.typical)}`}.</>}
            {' '}<b>{one.idle}</b> not growing ({Math.round((100 * one.idle) / one.members)}%). Conquered {plural(one.won, 'village')} from others, lost {one.lost} to them.</Text>
          <Group gap={6} mb="sm">{ALL.map(f => { const n = members.filter(m => m.flags.includes(f)).length; return (
            <UnstyledButton key={f} aria-pressed={only === f} title={`${FLAGS[f][2]}. Click to ${only === f ? 'show everyone' : 'show only these'}.`} onClick={() => setOnly(only === f ? null : f)}>
              <Badge size="lg" radius="sm" variant={only === f ? 'filled' : 'light'} color={FLAGS[f][1]} style={{ cursor: 'pointer', textTransform: 'none' }}>{FLAGS[f][0]} <b>{n}</b></Badge>
            </UnstyledButton>); })}</Group>
          <Text fz="xs" c="dimmed" mb={6}>Click a player to see their biggest village on the map. A fully built account stops growing too, so ask before you call someone inactive.</Text>
          <DataTable key={one.tag} rows={rows} cols={mCols} sort={mSort} onSort={setMSort} rowKey={m => String(m.pid)} onRowClick={m => openRow(w)(at(m))} onRowMark={m => markXY(at(m))} active={m => !!m.big && lastRow === xyKey(m.big.x, m.big.y)} empty="Nobody." />
        </>}
      </>}
    </Accordion.Panel>
  </>;
}
