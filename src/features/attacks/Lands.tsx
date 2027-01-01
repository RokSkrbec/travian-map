// The landing times of a plan: cards to look at one of them, and the time of each.
import { ActionIcon, Button, Group, Paper, Stack, Text, TextInput, UnstyledButton } from '@mantine/core';
import { IconPlus, IconX } from '@tabler/icons-react';
import { askConfirm } from '../../lib/confirm';
import { hms } from '../../lib/format';
import { LETTERS, earliest, timesOf, type AttackPlan, type SendRow } from './model';
import { Lid } from './parts';
import { editAtk } from './state';

/** how many waves of each kind */
export const countOf = (rows: SendRow[]) => rows.reduce((n, r) => { n[r.kind === 'fake' ? 'fake' : 'real'] += r.waves.length; return n; }, { real: 0, fake: 0 });
export const countTxt = (rows: SendRow[], D: boolean) => { const { real, fake } = countOf(rows); return D ? `${real} support` : `${real} real, ${fake} fake`; };

/** cur: the landing looked at, '' = all */
export function LandCards({ atk, rows, cur, onPick }: { atk: AttackPlan; rows: SendRow[]; cur: string; onPick: (id: string) => void }) {
  const D = atk.mode === 'defence', { srv, parse } = timesOf(atk.tz), many = atk.L.length > 1, word = D ? 'Arrival' : 'Landing';
  const card = (id: string, name: string, time: string, l: SendRow[], title?: string) => (
    <UnstyledButton key={id} className="land" aria-pressed={cur === id} data-on={cur === id || undefined} onClick={() => onPick(id)} title={title}>
      <Text fz="xs" c="dimmed">{name}</Text><Text fz="lg" fw={700} lh={1.25} style={{ fontVariantNumeric: 'tabular-nums' }}>{time}</Text><Text fz="xs">{countTxt(l, D)}</Text>
    </UnstyledButton>);
  const add = () => { const used = new Set(atk.L.map(x => x.id)), id = [...LETTERS].find(c => !used.has(c)); if (!id) return; editAtk(p => { p.L.push({ id, t: '' }); p.b.l = id; }); onPick(id); };
  return (
    <Group gap="sm" align="stretch">
      {many && card('', `All ${word.toLowerCase()}s`, `${atk.L.length} times`, rows)}
      {atk.L.map(x => { const L = parse(x.t); return card(x.id, `${word} ${x.id}${L != null && L > 0 ? `, ${srv(L, true).slice(0, 6)}` : ''}`, L != null && L > 0 ? srv(L) : 'no time yet', rows.filter(r => r.lid === x.id), L != null && L > 0 ? srv(L, true) : undefined); })}
      {atk.L.length < LETTERS.length && <Button variant="default" h="auto" mih={44} leftSection={<IconPlus size={14} />} onClick={add} title={D ? 'Another arrival time in the same plan' : 'Another landing time in the same plan, e.g. a second strike 15 minutes later'}>Add {word.toLowerCase()} time</Button>}
    </Group>
  );
}

/** the time of some landings, with the earliest one possible */
export function Lands({ atk, rows, now, ids, onGone }: { atk: AttackPlan; rows: SendRow[]; now: number; ids: string[]; onGone: () => void }) {
  const D = atk.mode === 'defence', many = atk.L.length > 1, { srv, parse } = timesOf(atk.tz);
  const del = async (id: string) => {
    const n = atk.s.filter(s => s.l === id).length;
    if (n && !await askConfirm(`Remove landing ${id} and its ${n} send${n > 1 ? 's' : ''}?`, { ok: 'Remove' })) return;
    editAtk(p => { p.L = p.L.filter(x => x.id !== id); p.s = p.s.filter(s => s.l !== id); if (p.b.l === id) p.b.l = p.L[0].id; if (p.ml === id) p.ml = ''; });
    onGone();
  };
  return (
    <Stack gap={6}>
      {atk.L.filter(x => ids.includes(x.id)).map(x => {
        const L = parse(x.t), mine = rows.filter(r => r.lid === x.id), E = earliest(rows, x.id);
        const late = L != null && L > 0 ? mine.filter(r => r.send! < now).length : 0;
        return (
          <Paper key={x.id} withBorder p={6} px="sm">
            <Group gap="sm" wrap="wrap">
              <Lid id={x.id} />
              <TextInput size="xs" w={210} aria-label={`${D ? 'Arrive by' : 'Land at'}, ${x.id}`} leftSection={<Text fz={11} c="dimmed" pl={4}>{D ? 'Arrive by' : 'Land at'}</Text>} leftSectionWidth={68}
                placeholder="2026-12-10 22:30:00" value={x.t} error={Number.isNaN(L) ? true : undefined}
                title="In server time. Formats: 2026-12-10 22:30:00 · 10.12.2026 22:30:00 · 22:30:00 (the next time it's 22:30)"
                onChange={e => { const v = e.currentTarget.value; editAtk(p => { p.L.find(y => y.id === x.id)!.t = v.trim(); }); }} />
              <Group gap={4} fz="xs">{mine.length ? <><Text span fz="xs" c="dimmed">{mine.length} send{mine.length > 1 ? 's' : ''}</Text></> : <Text span fz="xs" c="dimmed">no sends yet</Text>}</Group>
              {E && <Group gap={6} title="Now plus the longest travel time among this landing's sends: the soonest they can all arrive together">
                <Text fz="xs">Earliest <b>{srv(E.ms, true)}</b></Text>
                <Text fz="xs" c="dimmed">longest: {E.r.A.name} → {E.r.T.name}, {hms(E.r.tr)}</Text>
                <Button size="compact-xs" variant="light" title="Set this landing to the first full minute after the earliest possible"
                  onClick={() => editAtk(p => { p.L.find(y => y.id === x.id)!.t = srv(Math.ceil(E.ms / 60000) * 60000, true).replace(/^(\d\d)\.(\d\d)\.(\d{4})/, '$3-$2-$1'); })}>Use</Button>
              </Group>}
              {Number.isNaN(L) ? <Text fz="xs" c="red">time not understood</Text> : late > 0 && <Text fz="xs" c="red">{late} send{late > 1 ? 's' : ''} already too late</Text>}
              {many && <ActionIcon size="sm" variant="subtle" color="red" ml="auto" title={`Remove landing ${x.id} and its sends`} onClick={() => del(x.id)}><IconX size={14} /></ActionIcon>}
            </Group>
          </Paper>
        );
      })}
    </Stack>
  );
}

