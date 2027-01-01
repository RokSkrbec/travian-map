// The plan by player: when each one has to send, what to copy into an in-game message, and reminders for your own sends.
import { ActionIcon, Box, Button, Card, Checkbox, Code, Group, NumberInput, Paper, Stack, Table, Text, Title, Tooltip, UnstyledButton } from '@mantine/core';
import { IconBell, IconCopy, IconLink, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { useWorld, type WorldIndex } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { hms, plural } from '../../lib/format';
import { testHere } from '../../reminders/local';
import { canNotify } from '../../reminders/push';
import { useSync } from '../../reminders/sync';
import { CLASH_S, planOf, timesOf, unitTxt, waveTxt, type AttackPlan, type SendRow } from './model';
import { KindBadge, Lid, Two } from './parts';
import { attackLink, editAtk, editRemind, remId, remLead, useRemind } from './state';

export function message(w: WorldIndex, atk: AttackPlan, rows: SendRow[], player: string) {
  const D = atk.mode === 'defence', mine = rows.filter(r => player === '*' || r.A.player === player), tz = +atk.tz || 0, { srv, parse } = timesOf(tz);
  const out = [`${D ? 'Defence' : 'Attack'} plan${player === '*' ? '' : ' for ' + player} · server time (UTC${tz >= 0 ? '+' : ''}${tz})`];
  for (const x of atk.L) {
    const m = mine.filter(r => r.lid === x.id); if (!m.length) continue;
    const L = parse(x.t);
    out.push('', `${atk.L.length > 1 ? 'Landing ' + x.id + ': ' : ''}${D ? 'arrive by' : 'land at'} ${L != null && L > 0 ? srv(L, true) : '(no time set)'}`);
    for (const r of m) out.push([r.send != null ? 'Send ' + srv(r.send, true) : 'Travel ' + hms(r.tr), D ? 'SUPPORT' : r.kind.toUpperCase(),
      `from ${r.A.name} (${r.a[0]}|${r.a[1]})${player === '*' ? ' [' + r.A.player + ']' : ''}`, `to ${r.T.name} (${r.t[0]}|${r.t[1]}) ${r.T.player}`,
      unitTxt(w, r.a), `${r.d.toFixed(1)} fields`, `travel ${hms(r.tr)}`].join(' · '), ...(r.s.w && r.kind === 'real' ? r.waves.map((x, i) => `   ${i + 1}. ${waveTxt(x)}${r.send != null ? `, send ${srv(r.send + i * 1000)}` : ''}`) : []));
  }
  return out.join('\n');
}

/** reminders and the sends of one player ('' = everyone) in order */
export function PlayerView({ atk, rows, now, who, setWho }: { atk: AttackPlan; rows: SendRow[]; now: number; who: string; setWho: (p: string) => void }) {
  const w = useWorld(), rem = useRemind(), D = atk.mode === 'defence', many = atk.L.length > 1, { srv, local } = timesOf(atk.tz);
  const [copied, setCopied] = useState(false), [testOut, setTestOut] = useState('');
  const [, force] = useState(0), phone = !!useSync();
  const on = new Set(rem.on), lead = remLead(rem), nx = rows.find(r => r.send != null && r.send >= now);
  if (!rows.length) return <Card withBorder><Text fz="sm" c="dimmed" ta="center" py="lg">No sends yet. Add them under By target.</Text></Card>;
  const ask = () => { if (canNotify() && Notification.permission === 'default') Notification.requestPermission().then(() => force(x => x + 1)).catch(() => {}); };
  const tick = (ids: string[], v: boolean) => { editRemind(r => { const s = new Set(r.on); ids.forEach(id => (v ? s.add(id) : s.delete(id))); return { on: [...s] }; }); if (v) ask(); };
  const perm = canNotify() ? Notification.permission : 'none', n = rows.filter(r => on.has(remId(r))).length, players = [...new Set(rows.map(r => r.A.player))].sort();
  const mineNext = rows.filter(r => r.send != null && on.has(remId(r)) && r.send > now)[0];
  const shown = who ? rows.filter(r => r.A.player === who) : rows, text = message(w, atk, rows, who || '*');
  const line = (p: string) => {
    const l = p ? rows.filter(r => r.A.player === p) : rows, t = l.filter(r => r.send != null), gaps = t.slice(1).map((r, i) => (r.send! - t[i].send!) / 1000 - t[i].waves.length + 1), sel = p === who;
    return (
      <Table.Tr key={p} bg={sel ? 'var(--mantine-primary-color-light)' : undefined}>
        <Table.Td><UnstyledButton fz="sm" fw={700} aria-pressed={sel} onClick={() => setWho(p)}>{p || 'Everyone'}</UnstyledButton><Text fz="xs" c="dimmed">{p ? [...new Set(l.map(r => r.A.name))].join(', ') : plural(players.length, 'player')}</Text></Table.Td>
        <Table.Td>{l.length}</Table.Td><Table.Td>{t[0] ? srv(t[0].send!) : ''}</Table.Td><Table.Td>{t[0] ? srv(t.at(-1)!.send!) : ''}</Table.Td>
        <Table.Td c={p && gaps.some(g => g < CLASH_S) ? 'orange' : undefined}>{p && gaps.length ? hms(Math.min(...gaps)) : ''}</Table.Td>
      </Table.Tr>); };
  return <Stack gap="md">
    <Paper withBorder p="xs">
      <Group gap="md" wrap="wrap">
        <Group gap={6}><IconBell size={16} /><Text fz="sm">Remind me</Text>
          <NumberInput size="xs" w={70} min={1} max={120} value={lead} onChange={v => editRemind(() => ({ lead: Math.max(1, Math.min(120, +v || 10)) }))} />
          <Text fz="sm">min before the sends I tick</Text></Group>
        {perm === 'granted' ? <Text fz="xs" c="green">✓ notifications on</Text>
          : perm === 'denied' ? <Text fz="xs" c="orange" title="Allow notifications for this site in the browser's site settings (the icon left of the address)">⚠ notifications blocked in this browser</Text>
            : perm === 'none' ? <Text fz="xs" c="orange">this browser has no notifications: a popup in the page is used</Text>
              : <Button size="xs" onClick={() => Notification.requestPermission().then(() => force(x => x + 1)).catch(() => {})}>Turn on notifications</Button>}
        <Text fz="xs" c="dimmed">{n ? `${n} ticked` : 'none ticked'} · {phone ? 'also sent to your connected devices' : 'keep this page open in a tab, or connect a phone in Settings'}</Text>
        <Text fz="xs">{mineNext ? (mineNext.send! - lead * 60000 <= now
          ? <Text span c="orange" fw={600} inherit>🔔 reminding now: send at {srv(mineNext.send!, true).slice(11)}</Text>
          : <><b>next reminder {srv(mineNext.send! - lead * 60000, true).slice(11)}</b> <Text span c="dimmed" inherit>in {hms((mineNext.send! - lead * 60000 - now) / 1000)} · for the send at {srv(mineNext.send!, true).slice(11)}</Text></>)
          : on.size ? <Text span c="orange" inherit>no ticked send ahead</Text> : ''}</Text>
        <Button size="xs" variant="subtle" title="Show a test reminder now: system notification and sound"
          onClick={() => { setTestOut('Sending a test…'); testHere().then(setTestOut); }}>Test</Button>
      </Group>
      {testOut && <Text fz="xs" c="dimmed" mt={4}>{testOut}</Text>}
    </Paper>

    <Group align="flex-start" gap="md">
      <Card withBorder style={{ flex: '1 1 330px', minWidth: 0 }}>
        <Title order={3} fz="lg" mb={4}>Players</Title>
        <Table.ScrollContainer minWidth={310}><Table fz="xs" verticalSpacing={6} horizontalSpacing={6} tabularNums>
          <Table.Thead><Table.Tr><Table.Th>Player</Table.Th><Table.Th>Sends</Table.Th><Table.Th>First</Table.Th><Table.Th>Last</Table.Th><Table.Th title="The shortest time between two sends of that player">Tightest</Table.Th></Table.Tr></Table.Thead>
          <Table.Tbody>{['', ...players].map(line)}</Table.Tbody></Table></Table.ScrollContainer>
      </Card>
      <Card withBorder style={{ flex: '4 1 640px', minWidth: 0 }}>
        <Group justify="space-between" mb="xs"><Title order={3} fz="lg">{who ? `${who} sends` : 'All sends'}</Title><Group gap="xs">
          {who && <Button size="xs" variant="default" leftSection={<IconLink size={14} />} onClick={() => copyText(attackLink(planOf(w, atk, who)), `Link with only ${who}'s sends copied`)} title="A plan link that contains only this player's sends and their targets">Copy link to this list</Button>}
          <Button size="xs" leftSection={<IconCopy size={14} />} onClick={() => { copyText(text, 'Message copied'); setCopied(true); }}>Copy in-game message</Button></Group></Group>
    <Box style={{ overflow: 'auto', maxHeight: '70vh' }}>
      <Table fz="xs" striped stickyHeader verticalSpacing={4} tabularNums style={{ whiteSpace: 'nowrap' }}>
        <Table.Thead><Table.Tr>
          <Table.Th title={`Tick your own sends: a notification comes ${lead} min before each one`}>
            <Group gap={4} wrap="nowrap"><Checkbox size="xs" checked={shown.every(r => on.has(remId(r)))} onChange={e => tick(shown.map(remId), e.currentTarget.checked)} title="Tick or untick all" />🔔</Group>
          </Table.Th>
          <Table.Th>Send at</Table.Th><Table.Th>From</Table.Th>{!D && <Table.Th>Kind</Table.Th>}
          <Table.Th>To</Table.Th><Table.Th>Travel</Table.Th><Table.Th>{D ? 'Arrives' : 'Lands'}</Table.Th><Table.Th />
        </Table.Tr></Table.Thead>
        <Table.Tbody>{shown.map(r => {
          const past = r.send != null && r.send < now, mine = on.has(remId(r));
          return (
            <Table.Tr key={remId(r)} style={{ opacity: past ? 0.5 : 1, outline: r === nx ? '2px solid var(--mantine-color-orange-6)' : undefined }}
              bg={mine ? 'var(--mantine-primary-color-light)' : undefined}>
              <Table.Td><Checkbox size="xs" checked={mine} onChange={e => tick([remId(r)], e.currentTarget.checked)}
                title={r.send != null ? `Reminder at ${srv(r.send - lead * 60000, true)} (server time)` : `Notify me ${lead} min before this send`} /></Table.Td>
              <Table.Td>{r.send != null ? <Two
                a={<><b>{srv(r.send, true)}</b>
                  {r.clash && <Tooltip label={`This village also sends at ${srv(r.clash.send!)} (to ${r.clash.T.name}): less than ${CLASH_S} s apart`}><Text span c="orange"> ⚠</Text></Tooltip>}</>}
                b={<span title="Your local time (this computer's clock)">{past ? 'missed' : 'in ' + hms((r.send - now) / 1000)}, {local(r.send)} local</span>} /> : <Text span c="dimmed" fz="xs">set a time</Text>}</Table.Td>
              <Table.Td><Two a={<>{r.A.name} <Text span fz="xs" c="dimmed">{r.a[0]}|{r.a[1]}</Text></>} b={who ? unitTxt(w, r.a) : r.A.player} /></Table.Td>
                            {!D && <Table.Td title={r.s.w ? r.waves.map((x, i) => `${i + 1}. ${waveTxt(x)}`).join('\n') : undefined}><Two a={<KindBadge k={r.kind} />} b={r.waves.length > 1 ? `${r.waves.length} waves` : ''} /></Table.Td>}
              <Table.Td><Two a={<>{r.T.name} <Text span fz="xs" c="dimmed">{r.t[0]}|{r.t[1]}</Text></>} b={r.T.player} /></Table.Td>
              <Table.Td><Two a={hms(r.tr)} b={`${r.d.toFixed(1)} fields`} /></Table.Td>
              <Table.Td><Two a={r.land != null ? srv(r.land) : ''} b={many ? <Lid id={r.lid} /> : ''} /></Table.Td>
              <Table.Td><ActionIcon size="sm" variant="subtle" color="red" title="Remove this send" onClick={() => editAtk(p => { p.s.splice(r.idx, 1); })}><IconX size={14} /></ActionIcon></Table.Td>
            </Table.Tr>
          );
        })}</Table.Tbody>
      </Table>
    </Box>
        {copied && <Code block mt="sm" fz="xs">{text}</Code>}
      </Card>
    </Group>
  </Stack>;
}
