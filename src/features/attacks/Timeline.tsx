// The plan over time: a bar per send, from leaving to landing, by player and village.
import { Box, Card, Group, Text } from '@mantine/core';
import { xyKey } from '../../lib/format';
import { timesOf, type AttackPlan, type SendRow } from './model';
import { COLOR, KindBadge } from './parts';

const H = 36e5, STEPS = [0.25, 0.5, 1, 2, 3, 6, 12, 24].map(h => h * H);
export function Timeline({ atk, rows, now, onPick }: { atk: AttackPlan; rows: SendRow[]; now: number; onPick: (tk: string) => void }) {
  const D = atk.mode === 'defence', { srv, parse } = timesOf(atk.tz), l = rows.filter(r => r.send != null && r.land != null), none = rows.length - l.length;
  if (!l.length) return <Card withBorder><Text fz="sm" c="dimmed" ta="center" py="lg">{rows.length ? `Set ${D ? 'an arrival' : 'a landing'} time to see the sends over time.` : 'No sends yet. Add them under By target.'}</Text></Card>;
  const first = Math.min(...l.map(r => r.send!)), last = Math.max(...l.map(r => r.land!)), from = now > first - 6 * H && now < first ? now : first, room = Math.max((last - from) * 0.05, 6e5), a = from - room, b = last + room, x = (t: number) => `${((t - a) / (b - a)) * 100}%`;
  const step = STEPS.find(s => (b - a) / s <= 10) ?? 24 * H, tz = atk.tz * H, ticks: number[] = []; for (let t = Math.ceil((a + tz) / step) * step - tz; t < b; t += step) ticks.push(t);
  const long = b - a > 20 * H, used = new Set(l.map(r => r.lid)), lines = atk.L.filter(y => used.has(y.id)).map(y => ({ id: y.id, t: parse(y.t)! }));
  // landings close together share one label
  const names: { id: string; t: number; end: number }[] = []; for (const y of [...lines].sort((p, q) => p.t - q.t)) { const q = names.at(-1); if (q && y.t - q.end < (b - a) * 0.03) { q.id += `, ${y.id}`; q.end = y.t; } else names.push({ ...y, end: y.t }); }
  const by = new Map<string, SendRow[]>(); for (const r of l) { const k = xyKey(r.a[0], r.a[1]); by.set(k, [...(by.get(k) ?? []), r]); }
  const vils = [...by].sort(([, p], [, q]) => p[0].A.player.localeCompare(q[0].A.player) || p[0].A.name.localeCompare(q[0].A.name));
  const line = (t: number, c: string, w = 2) => <div key={`${t}${c}`} aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: x(t), width: w, background: c }} />;
  return (
    <Card withBorder>
      <Box style={{ overflowX: 'auto' }}><Box miw={900}>
        <Group gap={0} wrap="nowrap" align="stretch"><Text w={170} fz="xs" c="dimmed" style={{ flex: 'none' }}>Player, village</Text>
          <div style={{ position: 'relative', flex: 1, height: 42 }}>
            {ticks.map(t => <Text key={t} fz="xs" c="dimmed" style={{ position: 'absolute', left: x(t), transform: 'translateX(-50%)', whiteSpace: 'nowrap' }}>{long ? srv(t, true).replace(/^(\d+\.\d+)\.\d+ (\d+:\d+).*/, '$1. $2') : srv(t).slice(0, 5)}</Text>)}
            {names.map(y => <Text key={y.id} fz="sm" fw={700} style={{ position: 'absolute', top: 20, left: x(y.t), transform: 'translateX(-50%)', whiteSpace: 'nowrap' }}>{y.id}</Text>)}
            {now > a && now < b && <Text fz="xs" fw={600} c="orange" style={{ position: 'absolute', top: 21, left: x(now), transform: 'translateX(-50%)' }}>now</Text>}
          </div></Group>
        {vils.map(([k, list]) => (
          <Group key={k} gap={0} wrap="nowrap" align="stretch" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
            <div style={{ flex: 'none', width: 170, padding: '6px 8px 6px 0', overflowWrap: 'anywhere' }}><Text fz="sm" fw={700}>{list[0].A.player || '?'}</Text><Text fz="xs" c="dimmed">{list[0].A.name}</Text></div>
            <div style={{ position: 'relative', flex: 1, minWidth: 0, height: list.length * 32 + 12, minHeight: 48 }}>
              {ticks.map(t => line(t, 'var(--mantine-color-default-border)', 1))}{lines.map(y => line(y.t, 'var(--mantine-color-text)'))}{now > a && now < b && line(now, 'var(--mantine-color-orange-6)')}
              {list.map((r, i) => { const c = COLOR[r.kind], n = r.waves.length, txt = `${r.T.name}${n > 1 ? `, ${n} waves` : ''}`; return (
                <button key={r.s.k + r.lid} type="button" className="atk-bar" title={`${srv(r.send!, true)}: ${r.A.name} to ${txt}, lands ${srv(r.land!, true)}${r.clash ? '. Less than 20 s from another send of this player' : ''}`} onClick={() => onPick(xyKey(r.t[0], r.t[1]))}
                  style={{ top: 6 + i * 32, left: x(r.send!), width: `${((r.land! - r.send!) / (b - a)) * 100}%`, border: `1px ${r.kind === 'fake' ? 'dashed' : 'solid'} var(--mantine-color-${c}-6)`, background: `color-mix(in srgb, var(--mantine-color-${c}-6) 16%, var(--mantine-color-body))` }}>
                  <b>{srv(r.send!)}</b> {txt}{r.clash && ' ⚠'}</button>); })}
            </div></Group>))}
      </Box></Box>
      <Group gap="sm" mt="sm"><Text fz="xs" c="dimmed">A bar starts when the village sends and ends when it lands. Click one to open its target.{none > 0 && ` ${none} without a time ${none === 1 ? 'is' : 'are'} not shown.`}</Text>{D ? <KindBadge k="support" /> : <><KindBadge k="real" /><KindBadge k="fake" /></>}</Group>
    </Card>
  );
}
