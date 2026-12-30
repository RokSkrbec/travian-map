// Pick villages: alliance → player → village, or type x|y. "many" adds one village or all of a player's,
// "pick" reports the chosen village on every change (for dialogs).
import { Button, Group, Select, Text } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import type { Village } from '../data/world';
import { useWorld } from '../data/worldIndex';
import { useAccount } from '../features/account/account';
import type { XY } from '../lib/xy';
import { XYInput } from './XYInput';

/** mine: starts at your own player (from My account) */
type Props = { mine?: boolean } & (
  | { mode: 'many'; onAdd: (list: XY[]) => void }
  | { mode: 'pick'; onPick: (xy: XY | null) => void });

const ANY = '*', NONE = '-';

export function VillagePicker(props: Props) {
  const w = useWorld(), acc = useAccount(), me = props.mine ? acc.name : '';
  const players = useMemo(() => {
    const m = new Map<string, { ally: string; vs: Village[] }>();
    for (const v of w.villages) { let p = m.get(v.player); if (!p) m.set(v.player, p = { ally: v.ally, vs: [] }); p.vs.push(v); }
    for (const p of m.values()) p.vs.sort((a, b) => b.pop - a.pop);
    return m;
  }, [w]);
  const [ally, setAlly] = useState<string>(ANY), [player, setPlayer] = useState<string | null>(null);
  const [vil, setVil] = useState<string | null>(null), [xy, setXY] = useState<XY | null>(null);

  const allyData = useMemo(() => [{ value: ANY, label: 'Any alliance' }, { value: NONE, label: 'No alliance' },
    ...w.allies.filter(a => a.tag).map(a => ({ value: a.tag, label: `${a.tag} (${a.players.size})` }))], [w]);
  const playerData = useMemo(() => [...players.entries()]
    .filter(([, p]) => ally === ANY || p.ally === (ally === NONE ? '' : ally))
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([n, p]) => ({ value: n, label: `${n} (${p.vs.length})` })), [players, ally]);
  const vilData = useMemo(() => (player ? players.get(player)?.vs ?? [] : [])
    .map(v => ({ value: `${v.x}|${v.y}`, label: `${v.name} (${v.x}|${v.y}) ${v.pop}` })), [players, player]);

  // a new alliance picks its first player (or you), a new player their biggest village
  useEffect(() => { setPlayer((playerData.find(p => p.value === me) ?? playerData[0])?.value ?? null); }, [playerData, me]);
  useEffect(() => { setVil(vilData[0]?.value ?? null); }, [vilData]);

  const chosen = (): XY | null => xy ?? (vil ? { x: +vil.split('|')[0], y: +vil.split('|')[1] } : null);
  const pick = props.mode === 'pick' ? props.onPick : null;
  useEffect(() => { pick?.(chosen()); }, [vil, xy]); // eslint-disable-line react-hooks/exhaustive-deps

  const sel = { size: 'xs' as const, searchable: true, comboboxProps: { withinPortal: true }, limit: 300, nothingFoundMessage: 'Nothing found' };
  return (
    <Group gap={6} wrap="wrap" align="center">
      <Select {...sel} w={150} data={allyData} value={ally} onChange={v => setAlly(v ?? ANY)} aria-label="Alliance" allowDeselect={false} />
      <Select {...sel} w={180} data={playerData} value={player} onChange={setPlayer} aria-label="Player" placeholder="Player" allowDeselect={false} />
      <Select {...sel} w={220} data={vilData} value={vil} onChange={setVil} aria-label="Village" placeholder="Village" allowDeselect={false} />
      {props.mode === 'many' && <>
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} disabled={!vil}
          onClick={() => vil && props.onAdd([{ x: +vil.split('|')[0], y: +vil.split('|')[1] }])}>Village</Button>
        <Button size="xs" variant="light" leftSection={<IconPlus size={14} />} disabled={!player} title="Add every village of the chosen player"
          onClick={() => player && props.onAdd(players.get(player)!.vs.map(v => ({ x: v.x, y: v.y })))}>All of player</Button>
      </>}
      <Text fz="xs" c="dimmed">or</Text>
      <XYInput value={xy} onChange={setXY} onEnter={p => { if (p && props.mode === 'many') { props.onAdd([p]); setXY(null); } }} />
      {props.mode === 'many' && <Button size="xs" variant="light" disabled={!xy} onClick={() => { if (xy) { props.onAdd([xy]); setXY(null); } }}>Add</Button>}
    </Group>
  );
}
