// My account: your player, the villages to plan, and the bonuses, set once for every tool.
import { Anchor, Badge, Button, Card, Group, MultiSelect, Select, SimpleGrid, Stack, Switch, Table, Text, Title } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useMemo } from 'react';
import { gotoXY, setPage } from '../../app/store';
import { Page } from '../../components/Page';
import { PlayerPicker } from '../../components/PlayerPicker';
import { readStored, useStored, writeStored } from '../../data/storage';
import type { Village } from '../../data/world';
import { useWorld } from '../../data/worldIndex';
import { fmt, plural } from '../../lib/format';
import { tribeName } from '../../map/colors';
import type { Role } from '../builder/plan';
import { editBuilder, loadBuilder, type BState } from '../builder/state';
import { ARTIFACTS, HELMETS, maxSmall } from '../recruit/model';
import { openVillage } from '../village/open';
import { loadSupply, type SupplySettings } from '../recruit/supply';
import { addPlans, guessPlayer, matchPlans, setPlayer, useAccount, type Account } from './account';

export const ROLES: { value: Role; label: string }[] = [{ value: 'off', label: 'Offence' }, { value: 'def', label: 'Defence' }, { value: 'sup', label: 'Support' }, { value: 'cp', label: 'CP feeder' }];
/** the saved plans; none before the first village (the builder itself starts with an empty one) */
const loadPlans = (raw: unknown): BState => (raw == null ? { cur: '', v: [] } : loadBuilder(raw));

export function AccountPage() {
  const me = useAccount(), [st] = useStored('builder', loadPlans);
  return (
    <Page title="My account" note="set once for this game world, used by every tool · kept in this browser" maw={1200}>
      <Stack gap="md">
        <Player me={me} st={st} />
        {me.villages.length > 0 && <Villages me={me} st={st} />}
        <Bonuses st={st} />
      </Stack>
    </Page>
  );
}

function Player({ me, st }: { me: Account; st: BState }) {
  const w = useWorld(), guess = useMemo(() => (me.pid == null ? guessPlayer(w.villages, st.v) : null), [w, me.pid, st]);
  if (me.villages.length) return (
    <Card withBorder>
      <Group justify="space-between">
        <Title order={3} fz="lg">{me.name}</Title>
        <Button variant="subtle" size="xs" onClick={() => setPlayer(null)}>Change player</Button>
      </Group>
      <SimpleGrid cols={{ base: 2, sm: 4 }} mt="xs">
        {[['Alliance', me.ally || 'none'], ['Tribe', tribeName(me.tribe)], ['Villages', fmt(me.villages.length)], ['Population', fmt(me.villages.reduce((n, v) => n + v.pop, 0))]].map(([l, v]) => (
          <div key={l}><Text fz="xs" c="dimmed">{l}</Text><Text fw={600}>{v}</Text></div>))}
      </SimpleGrid>
      <Text fz="xs" c="dimmed" mt="sm">From the map, updated once a day. A new alliance or village shows up here on its own.</Text>
    </Card>
  );
  return (
    <Card withBorder>
      <Title order={3} fz="lg">Who are you?</Title>
      <Text fz="sm" mt={4} mb="sm">{me.pid == null ? 'Pick your player. Your alliance, tribe and villages then come from the map.' : 'Your player has no villages on this map any more. Pick your player again.'}</Text>
      {guess && <Group gap="xs" mb="sm"><Text fz="sm">Your build plans look like the villages of <b>{guess.player}</b>.</Text><Button size="compact-sm" onClick={() => setPlayer(guess.pid)}>That's me</Button></Group>}
      <PlayerPicker onPick={setPlayer} />
    </Card>
  );
}

function Villages({ me, st }: { me: Account; st: BState }) {
  const w = useWorld(), { at, rest } = useMemo(() => matchPlans(me.villages, st.v), [me, st]), missing = me.villages.filter(v => !at.has(v.id));
  const add = (list: Village[]) => {
    if (readStored<unknown>('builder', null) != null) return editBuilder(s => addPlans(s, list, me.tribe));
    const s: BState = { cur: '', v: [] }; addPlans(s, list, me.tribe); writeStored('builder', s);
  };
  return (
    <Card withBorder>
      <Group justify="space-between" align="flex-start">
        <div><Title order={3} fz="lg">Villages</Title>
          <Text fz="sm">{missing.length ? `${plural(missing.length, 'village')} without a build plan. Home, Training supply and the other pages work with the villages that have one.` : 'All your villages have a build plan.'}</Text></div>
        {missing.length > 0 && <Button size="sm" leftSection={<IconPlus size={16} />} onClick={() => add(missing)}>{missing.length === me.villages.length ? 'Add all villages' : `Add the ${missing.length} missing`}</Button>}
      </Group>
      <Table.ScrollContainer minWidth={560} mt="xs">
        <Table verticalSpacing={6} tabularNums>
          <Table.Thead><Table.Tr><Table.Th>Village</Table.Th><Table.Th>Coordinates</Table.Th><Table.Th ta="right">Population</Table.Th><Table.Th>Role</Table.Th><Table.Th>Plans</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{me.villages.map(v => { const p = at.get(v.id); return (
            <Table.Tr key={v.id}>
              <Table.Td fw={600}>{v.name}{(v.flags & 1) > 0 && <Badge size="xs" variant="light" ml={6} tt="none">capital</Badge>}</Table.Td>
              <Table.Td><Anchor component="button" fz="sm" onClick={() => gotoXY(w, v.x, v.y)} title="Show on the map">{v.x}|{v.y}</Anchor></Table.Td>
              <Table.Td ta="right">{fmt(v.pop)}</Table.Td>
              <Table.Td>{p ? <Select size="xs" w={120} allowDeselect={false} aria-label={`Role of ${v.name}`} data={ROLES} value={p.role} onChange={r => r && editBuilder(s => { const x = s.v.find(y => y.id === p.id); if (x) x.role = r as Role; })} /> : <Text fz="sm" c="dimmed">–</Text>}</Table.Td>
              <Table.Td>{p ? <Button size="compact-sm" variant="subtle" onClick={() => openVillage(p.id)}>Open</Button>
                : <Button size="compact-sm" variant="light" onClick={() => add([v])} aria-label={`Add ${v.name}`}>Add</Button>}</Table.Td>
            </Table.Tr>); })}</Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Text fz="xs" c="dimmed" mt="xs">The map knows names, tribes and the capital, but no building levels: a new plan starts empty as a Support village with 4-4-4-6 fields. Set its role here, its fields and levels under Build plans.</Text>
      {rest.length > 0 && <Text fz="xs" c="dimmed" mt={4}>Build plans without a village of that name on the map: {rest.map(p => p.name).join(', ')}. A village founded or renamed today shows up tomorrow.</Text>}
    </Card>
  );
}

const helmets = HELMETS.map(h => ({ value: String(h), label: h ? `${h}% faster` : 'None' }));
function Bonuses({ st }: { st: BState }) {
  const [s, setS] = useStored('supply', loadSupply), names = st.v.map(v => ({ value: v.id, label: v.name })), small = s.small.filter(id => names.some(n => n.value === id));
  const up = (p: Partial<SupplySettings>) => setS(o => ({ ...o, ...p })), helm = (p: Partial<SupplySettings['helm']>) => setS(o => ({ ...o, helm: { ...o.helm, ...p } }));
  return (
    <Card withBorder>
      <Title order={3} fz="lg">Bonuses</Title>
      <Text fz="sm" mb="sm">Used for training times and production in Training supply, Crop forecast, Going away and the Troop calculator.</Text>
      <Switch size="sm" label="+25% production bonus is on" checked={s.gold} onChange={e => up({ gold: e.currentTarget.checked })} title="The gold bonus, for all four resources. Only changes the estimates, not what you typed in" />
      <Group gap="sm" align="flex-end" mt="md">
        <Select size="xs" w={200} label="Hero with training helmet in" clearable placeholder={names.length ? 'Nowhere' : 'Add a village first'} disabled={!names.length} data={names} value={s.helm.at || null} onChange={at => helm({ at: at ?? '' })} />
        {s.helm.at && <>
          <Select size="xs" w={140} label="Barracks helmet" allowDeselect={false} data={helmets} value={String(s.helm.inf)} onChange={x => helm({ inf: +(x ?? 0) })} />
          <Select size="xs" w={140} label="Stable helmet" allowDeselect={false} data={helmets} value={String(s.helm.cav)} onChange={x => helm({ cav: +(x ?? 0) })} />
        </>}
      </Group>
      <Group gap="sm" align="flex-end" mt="sm">
        <Select size="xs" w={210} label="Trainer's Talent, whole account" allowDeselect={false} data={ARTIFACTS.map(a => ({ value: String(a.v), label: a.label }))} value={String(s.art)} onChange={x => up({ art: +(x ?? 1), small: small.slice(0, maxSmall(+(x ?? 1))) })} />
        <MultiSelect size="xs" miw={260} maw={420} label="Small Trainer's Talent (−50%) in" clearable maxValues={maxSmall(s.art)} data={names} disabled={!names.length} title="Three artifacts can be active at once: one for the whole account and two small ones, or three small ones. In its village the small one counts instead of the account-wide one"
          placeholder={!names.length ? 'Add a village first' : small.length ? undefined : `Up to ${maxSmall(s.art)} villages`} value={small} onChange={x => up({ small: x })} />
        <Select size="xs" w={180} label="Alliance recruitment" allowDeselect={false} data={[0, 1, 2, 3, 4, 5].map(l => ({ value: String(l), label: l ? `Level ${l} (${2 * l}% faster)` : 'None' }))} value={String(s.ally)} onChange={x => up({ ally: +(x ?? 0) })} />
      </Group>
      <Text fz="xs" c="dimmed" mt="sm">The hero's culture helmet is set under <Anchor component="button" fz="xs" onClick={() => setPage('culture')}>Culture and settling</Anchor>.</Text>
    </Card>
  );
}
