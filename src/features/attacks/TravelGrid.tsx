// Travel times of every village to every target; a click on a cell plans a send.
import { Box, Group, SegmentedControl, Table, Text } from '@mantine/core';
import { useWorld } from '../../data/worldIndex';
import { hms, xyKey } from '../../lib/format';
import { newSend, sendKey, timesOf, travelSec, unitTxt, vLabel, type AttackPlan, type Kind, type Target } from './model';
import { COLOR, KindBadge, Lid } from './parts';
import { editAtk } from './state';

/** every village against every target: a click plans a send */
export function TravelGrid({ atk, now }: { atk: AttackPlan; now: number }) {
  const w = useWorld(), D = atk.mode === 'defence', many = atk.L.length > 1, { srv, parse } = timesOf(atk.tz);
  const landTxt = (id: string) => { const L = parse(atk.L.find(x => x.id === id)?.t ?? ''); return L != null && L > 0 ? srv(L) : 'no time'; };
  if (!atk.t.length || !atk.a.length) return <Text fz="sm" c="dimmed" ta="center" py="lg">Add at least one {D ? 'village to defend' : 'target'} and one {D ? 'supporting' : 'attacking'} village.<br />A grid of travel times appears here; click a cell to plan that send.</Text>;
  const bl = atk.b.l, L = parse(atk.L.find(x => x.id === bl)?.t ?? ''), hasL = L != null && L > 0;
  const brushKind = (t: Target): Kind => atk.b.k === 'auto' ? (t[2] === 'fake' ? 'fake' : 'real') : atk.b.k;
  const by = new Map<string, AttackPlan['s']>(); for (const s of atk.s) { if (!by.has(s.k)) by.set(s.k, []); by.get(s.k)!.push(s); }
  const click = (k: string, t: Target) => editAtk(p => {
    const bk = brushKind(t), i = p.s.findIndex(s => s.k === k && s.l === bl);
    if (i < 0) p.s.push(newSend(p, k, bl, bk, 1)); else if (D || p.s[i].c === bk) p.s.splice(i, 1); else p.s[i].c = bk;
  });
  return <>
    <Group gap="sm" mb="xs" wrap="wrap">
      <Text fz="sm" fw={600}>Click a cell to add</Text>
      {many && <SegmentedControl size="xs" value={bl} onChange={v => editAtk(p => { p.b.l = v; })}
        data={atk.L.map(x => ({ value: x.id, label: `${x.id} · ${landTxt(x.id)}` }))} />}
      {!D && <SegmentedControl size="xs" value={atk.b.k} onChange={v => editAtk(p => { p.b.k = v as AttackPlan['b']['k']; })}
        data={[{ value: 'auto', label: 'As target' }, { value: 'real', label: 'Real' }, { value: 'fake', label: 'Fake' }]} />}
      <Text fz="xs" c="dimmed">{D ? 'support' : atk.b.k === 'auto' ? 'a send as planned for the target' : `a ${atk.b.k} send`}{many ? ` landing at ${landTxt(bl)} (${bl})` : ''} · click again to remove{D ? '' : ', or with the other kind to switch it'}</Text>
    </Group>
    <Text fz="xs" c="dimmed" mb={6}>Travel time with the village's unit · distance in fields{hasL ? ` · when to send for ${many ? 'landing ' + bl : 'the set time'}` : ' · set a time to see when to send'}{hasL ? ' · greyed: too late' : ''}</Text>
    <Box style={{ overflow: 'auto', maxHeight: '70vh' }}>
      <Table fz="xs" withColumnBorders withTableBorder stickyHeader verticalSpacing={4} style={{ whiteSpace: 'nowrap' }}>
        <Table.Thead><Table.Tr>
          <Table.Th />
          {atk.t.map(t => { const T = vLabel(w, t[0], t[1]); return (
            <Table.Th key={xyKey(t[0], t[1])} ta="center">{!D && <><KindBadge k={t[2]} /><br /></>}<b>{T.name}</b><br /><Text span fz="xs" c="dimmed">{t[0]}|{t[1]} · {T.player}</Text></Table.Th>
          ); })}
        </Table.Tr></Table.Thead>
        <Table.Tbody>{atk.a.map(a => {
          const A = vLabel(w, a[0], a[1]);
          return (
            <Table.Tr key={xyKey(a[0], a[1])}>
              <Table.Td><b>{A.name}</b> <Text span fz="xs" c="dimmed">{a[0]}|{a[1]}</Text><br /><Text span fz="xs" c="dimmed">{A.player} · {unitTxt(w, a)}</Text></Table.Td>
              {atk.t.map(t => {
                const k = sendKey(a, t), ss = by.get(k) ?? [], cur = ss.find(s => s.l === bl), tr = travelSec(w, cur?.u == null ? a : a.with(2, cur.u), t, !!a[4]);
                const send = hasL ? L! + (cur?.o ?? 0) * 1000 - tr * 1000 : null, late = send != null && send < now, bk = brushKind(t), kind = cur ? (D ? 'support' : cur.c) : null;
                const tip = cur ? (D || cur.c === bk ? 'click to remove' : `click to make it ${bk}`) : `click to add a ${D ? 'support' : bk} send${many ? ' for landing ' + bl : ''}`;
                return (
                  <Table.Td key={k} onClick={() => click(k, t)} title={`${A.name} → ${vLabel(w, t[0], t[1]).name}: ${tip}`} ta="center"
                    style={{ cursor: 'pointer', opacity: late ? 0.45 : 1, background: kind ? `var(--mantine-color-${COLOR[kind]}-light)` : ss.length ? 'var(--mantine-color-default-hover)' : undefined,
                      boxShadow: kind ? `inset 0 0 0 2px var(--mantine-color-${COLOR[kind]}-6)` : undefined }}>
                    <b>{hms(tr)}</b>{many && ss.length > 0 && <> {atk.L.filter(x => ss.some(s => s.l === x.id)).map(x => <Lid key={x.id} id={x.id} kind={D ? 'support' : ss.find(s => s.l === x.id)!.c} />)}</>}
                    <br /><Text span fz={11} c="dimmed">{Math.hypot(a[0] - t[0], a[1] - t[1]).toFixed(1)} f{send != null ? ' · send ' + srv(send, srv(send, true).slice(0, 10) !== srv(L!, true).slice(0, 10)) : ''}</Text>
                  </Table.Td>
                );
              })}
            </Table.Tr>
          );
        })}</Table.Tbody>
      </Table>
    </Box>
  </>;
}

