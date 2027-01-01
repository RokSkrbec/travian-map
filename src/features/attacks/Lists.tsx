// The targets and the sending villages of a plan, each with a way to add many at once.
import { ActionIcon, Anchor, Button, Checkbox, Group, NumberInput, Select, Stack, Table, Text, Textarea, UnstyledButton } from '@mantine/core';
import { IconBolt, IconX } from '@tabler/icons-react';
import { Fragment, useState } from 'react';
import { VillagePicker } from '../../components/VillagePicker';
import { useWorld } from '../../data/worldIndex';
import { cleanGameText, xyKey } from '../../lib/format';
import type { XY } from '../../lib/xy';
import { tribeName } from '../../map/colors';
import { PlayerLink } from '../player/PlayerLink';
import { ARTS, BOOTS, unitsOf, vLabel, type AttackPlan } from './model';
import { KindBadge, Two } from './parts';
import { editAtk } from './state';

/** picks villages, or takes a pasted list with coordinates in it */
function AddMany({ mine, onAdd }: { mine?: boolean; onAdd: (l: XY[]) => void }) {
  const w = useWorld(), [txt, setTxt] = useState('');
  const all = [...cleanGameText(txt).matchAll(/(-?\d{1,3})\s*[|/]\s*(-?\d{1,3})/g)].map(m => ({ x: +m[1], y: +m[2] })), found = all.filter(p => w.villageAt(p.x, p.y));
  return (
    <Stack gap="xs">
      <VillagePicker mode="many" mine={mine} onAdd={onAdd} />
      <Group gap="xs" align="flex-end" wrap="nowrap">
        <Textarea size="xs" style={{ flex: 1 }} autosize minRows={1} maxRows={5} label="Or paste a list" placeholder="Any text with coordinates like 12|-34" value={txt} onChange={e => setTxt(e.currentTarget.value)} />
        <Button size="xs" variant="light" disabled={!found.length} onClick={() => { onAdd(found); setTxt(''); }}>{found.length ? `Add ${found.length}` : 'Add'}</Button>
      </Group>
      {all.length > found.length && <Text fz="xs" c="orange">{all.length - found.length} of {all.length} coordinates have no village on today's map.</Text>}
    </Stack>
  );
}
export function AddTargets({ atk }: { atk: AttackPlan }) {
  return <><AddMany onAdd={list => editAtk(p => { for (const { x, y } of list) if (!p.t.some(t => t[0] === x && t[1] === y)) p.t.push([x, y, 'real']); })} /><Targets atk={atk} /></>;
}
export function AddSenders({ atk }: { atk: AttackPlan }) {
  const w = useWorld();
  return <><AddMany mine onAdd={list => editAtk(p => {
    for (const { x, y } of list) if (!p.a.some(a => a[0] === x && a[1] === y)) {
      const slow = unitsOf(vLabel(w, x, y).tribe).findIndex(u => u[1] === 3);
      p.a.push([x, y, p.mode === 'defence' ? 0 : Math.max(0, slow), 0, 0, 0, 1, 7]);
    }
  })} /><Senders atk={atk} /></>;
}

export function Targets({ atk }: { atk: AttackPlan }) {
  const w = useWorld(), D = atk.mode === 'defence';
  if (!atk.t.length) return <Text component="div" fz="sm" c="dimmed" ta="center" py="lg">
    {D ? 'Pick the villages that need support: alliance → player → village, or type x|y.'
      : <>Pick enemy villages: alliance → player → village, or type x|y.<br />Each target is planned as <KindBadge k="real" /> or <KindBadge k="fake" /> (click to switch); single sends can still differ, so one target can get both.</>}
  </Text>;
  return (
    <Table fz="sm" mt="sm" verticalSpacing={4} striped>
      <Table.Thead><Table.Tr>
        {!D && <Table.Th title="What new attacks on it start as">Plan</Table.Th>}
        <Table.Th>Village</Table.Th><Table.Th>Player</Table.Th><Table.Th ta="right">Pop</Table.Th>
        <Table.Th ta="right" title="Villages sending there">Sends</Table.Th><Table.Th />
      </Table.Tr></Table.Thead>
      <Table.Tbody>{atk.t.map((t, i) => {
        const L = vLabel(w, t[0], t[1]), k = xyKey(t[0], t[1]), ss = atk.s.filter(s => s.k.endsWith('>' + k));
        return (
          <Table.Tr key={k}>
            {!D && <Table.Td><KindBadge k={t[2]} title="Planned kind for new sends: click to switch" onClick={() => editAtk(p => { p.t[i][2] = p.t[i][2] === 'real' ? 'fake' : 'real'; })} /></Table.Td>}
            <Table.Td><Two a={L.name} b={<Anchor href={`${w.info.url}/position_details.php?x=${t[0]}&y=${t[1]}`} target="_blank" rel="noopener" fz="xs">{t[0]}|{t[1]} ↗</Anchor>} /></Table.Td>
            <Table.Td><Two a={L.player ? <PlayerLink name={L.player} /> : '—'} b={L.ally || 'no alliance'} /></Table.Td>
            <Table.Td ta="right">{L.pop || ''}</Table.Td>
            <Table.Td ta="right">{ss.length || <Text span c="dimmed">0</Text>}</Table.Td>
            <Table.Td><ActionIcon size="sm" variant="subtle" color="red" title="Remove this target and its sends"
              onClick={() => editAtk(p => { p.s = p.s.filter(s => !s.k.endsWith('>' + k)); p.t.splice(i, 1); })}><IconX size={14} /></ActionIcon></Table.Td>
          </Table.Tr>
        );
      })}</Table.Tbody>
    </Table>
  );
}

export function Senders({ atk }: { atk: AttackPlan }) {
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
              <Table.Td ta="right">{ss.length || <Text span c="dimmed">0</Text>}</Table.Td>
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

