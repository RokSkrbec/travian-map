// The way to the next village slot: a bar (points now, queued celebrations, what daily points still have to bring) and a graph.
import { ActionIcon, Box, Button, Card, Group, NumberInput, Popover, Stack, Text, Title } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { IconPencil } from '@tabler/icons-react';
import { useEffect, useState, type PointerEvent } from 'react';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { ago, fmt, pad, plural } from '../../lib/format';
import { cpDay, type BVillage } from '../builder/plan';
import { MAX_VILLAGES, cpNeed, cpTime, jumps, loadCp, reach, takeSeen, type CpState, type Jump } from './cp';

const DAY = 864e5, HAVE = 'var(--mantine-primary-color-filled)', QUEUED = 'var(--mantine-color-grape-filled)', TRACK = 'var(--mantine-color-default-border)';
const when = (ms: number, now: number, time = true) => { const d = new Date(ms); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }) + (time ? `, ${pad(d.getHours())}:${pad(d.getMinutes())}` : ''); };
const inTime = (ms: number) => { const h = ms / 36e5; return h < 1 ? `in ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `in ${Math.round(h)} h` : `in ${h < 240 ? (h / 24).toFixed(1) : fmt(Math.round(h / 24))} days`; };
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : fmt(Math.round(n)));

/** culture points until the next slot: a steady climb with a step at every queued celebration */
function Graph({ s, day, js, need, slot, end, now }: { s: CpState; day: number; js: Jump[]; need: number; slot: number; end: number; now: number }) {
  const { ref, width } = useElementSize(), [hover, setHover] = useState<number | null>(null);
  const H = 180, L = 48, R = 16, T = 22, B = 22, w = Math.max(200, width), last = end + (end - now) * 0.05, cp = (t: number) => cpTime(s, day, js, t);
  const lo = cp(now), hi = Math.max(cp(last), need), X = (t: number) => L + ((t - now) / (last - now)) * (w - L - R), Y = (n: number) => T + (1 - (n - lo) / (hi - lo)) * (H - T - B);
  const steps = js.filter(j => j.at > now && j.at < last);
  const path = `M${X(now)},${Y(lo)}` + steps.map(j => `L${X(j.at)},${Y(cp(j.at) - j.cp)}L${X(j.at)},${Y(cp(j.at))}`).join('') + `L${X(last)},${Y(cp(last))}`;
  const move = (e: PointerEvent<SVGSVGElement>) => { const x = e.clientX - e.currentTarget.getBoundingClientRect().left; setHover(Math.max(now, Math.min(last, now + ((x - L) / (w - L - R)) * (last - now)))); };
  const near = hover == null ? undefined : steps.filter(j => Math.abs(X(j.at) - X(hover)) < 6), ticks = w < 480 ? 1 : 3, days = last - now > 3 * DAY;
  return (
    <div ref={ref} style={{ position: 'relative' }}>
      {width > 0 && <svg width={w} height={H} role="img" aria-label={`Culture points until village slot ${slot}`} style={{ display: 'block', touchAction: 'pan-y' }} onPointerMove={move} onPointerDown={move} onPointerLeave={() => setHover(null)}>
        <g fontSize={11} fill="var(--mantine-color-dimmed)">
          <line x1={L} x2={w - R} y1={Y(need)} y2={Y(need)} stroke="var(--mantine-color-dimmed)" strokeDasharray="4 4" />
          <text x={L - 6} y={Y(need) + 4} textAnchor="end">{short(need)}</text><text x={L + 4} y={Y(need) - 6} fill="var(--mantine-color-text)">needed for village {slot}</text>
          <text x={L - 6} y={H - B + 2} textAnchor="end">{short(lo)}</text><line x1={L} x2={w - R} y1={H - B} y2={H - B} stroke={TRACK} />
          {Array.from({ length: ticks + 1 }, (_, i) => now + ((last - now) * i) / ticks).map((t, i) => <text key={i} x={X(t)} y={H - 6} textAnchor={i ? (i === ticks ? 'end' : 'middle') : 'start'}>{i ? when(t, now, !days) : 'now'}</text>)}
        </g>
        <path d={path} fill="none" stroke={HAVE} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {steps.map((j, i) => <line key={i} x1={X(j.at)} x2={X(j.at)} y1={Y(cp(j.at) - j.cp)} y2={Y(cp(j.at))} stroke={QUEUED} strokeWidth={3} strokeLinecap="round" />)}
        <circle cx={X(end)} cy={Y(cp(end))} r={5} fill={HAVE} stroke="var(--mantine-color-body)" strokeWidth={2} />
        {hover != null && <><line x1={X(hover)} x2={X(hover)} y1={T} y2={H - B} stroke="var(--mantine-color-dimmed)" /><circle cx={X(hover)} cy={Y(cp(hover))} r={4} fill="var(--mantine-color-body)" stroke={HAVE} strokeWidth={2} /></>}
      </svg>}
      {hover != null && <Card withBorder p={6} shadow="sm" style={{ position: 'absolute', top: 30, left: Math.min(Math.max(0, X(hover) + 10), w - 170), pointerEvents: 'none' }}>
        <Text fz="xs" fw={600}>{fmt(Math.round(cp(hover)))} CP</Text><Text fz="xs" c="dimmed">{when(hover, now)}</Text>
        {!!near?.length && <Text fz="xs">{plural(near.length, 'celebration')} start{near.length === 1 ? 's' : ''}: +{fmt(near.reduce((n, j) => n + j.cp, 0))}</Text>}</Card>}
    </div>
  );
}

export function NextVillage({ list }: { list: BVillage[] }) {
  const speed = useWorld().info.speed || 1, [s, setS] = useStored('cp', loadCp), [now, setNow] = useState(Date.now), [edit, setEdit] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if (!s.seen?.length) return;
    setNow(Date.now());
    setS(o => { const { seen = [], ...rest } = o; return [...seen].sort((a, b) => a.at - b.at).reduce((x, r) => takeSeen(x, r, speed, -new Date(r.at).getTimezoneOffset() / 60), rest as CpState); });
  }, [s.seen, setS, speed]);
  if (cpNeed(2, speed) == null) return null;   // no official list for this speed

  const guess = list.reduce((n, v) => n + cpDay(v), 0), day = s.day ?? guess, slots = s.slots ?? Math.max(1, list.length), js = jumps(list), t = Math.max(now, s.at);
  const known = s.total != null, cp = cpTime(s, day, js, t), num = (v: string | number) => (v === '' ? null : Math.max(0, Math.round(+v || 0)));
  let slot = slots + 1; while ((cpNeed(slot, speed) ?? Infinity) <= cp) slot++;   // reached since the last reading
  const need = cpNeed(slot, speed), prev = cpNeed(slot - 1, speed) ?? 0, end = known && need != null ? reach(s, day, js, need, t) : null;
  const ahead = js.filter(j => j.at > t && (end == null || j.at <= end)), queued = need == null ? 0 : Math.min(need - cp, ahead.reduce((n, j) => n + j.cp, 0)), rest = need == null ? 0 : Math.max(0, need - cp - queued);
  const later = known && need != null ? [slot + 1, slot + 2].flatMap(n => { const x = cpNeed(n, speed), at = x == null ? null : reach(s, day, js, x, t); return at == null ? [] : [`${n} on ${when(at, t, false)}`]; }) : [];
  const part = (n: number) => `${need == null ? 0 : Math.max(0, Math.min(100, (n / (need - prev)) * 100))}%`;
  /** other figures count from now on */
  const change = (c: Partial<CpState>) => { const at = Date.now(); setNow(at); setS(o => ({ ...o, ...(o.total != null ? { total: Math.round(cpTime(o, day, js, at)), at } : {}), ...c })); };
  const fields = <Group gap="sm" align="flex-start">
    <NumberInput size="xs" w={150} label="Culture points now" min={0} thousandSeparator="," hideControls value={known ? Math.round(cp) : ''} onChange={v => { const total = num(v); if (total !== (known ? Math.round(cp) : null)) { const at = Date.now(); setNow(at); setS(o => ({ ...o, total, at })); } }} />
    <NumberInput size="xs" w={110} label="Village slots" min={1} max={MAX_VILLAGES} value={slots} onChange={v => { const n = num(v); if (n && n !== slots) change({ slots: Math.min(n, MAX_VILLAGES) }); }} />
    <NumberInput size="xs" w={150} label="Culture points a day" min={0} thousandSeparator="," hideControls placeholder={fmt(guess)} description={s.day == null ? 'builder estimate' : undefined} inputWrapperOrder={['label', 'input', 'description']} value={s.day ?? ''} onChange={v => { const d = num(v); if (d !== s.day) change({ day: d }); }} />
  </Group>;
  const key = (color: string, label: string, value: string) => <Group gap={6} wrap="nowrap" align="flex-start"><Box w={10} h={10} mt={4} bg={color} style={{ borderRadius: 2, flexShrink: 0 }} /><Text fz="xs"><b>{value}</b> <Text span c="dimmed" inherit>{label}</Text></Text></Group>;
  return (
    <Card withBorder>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Stack gap={0}><Title order={4}>Next village slot</Title>
          <Text fz="sm">{!known ? 'Enter your culture points to see when it opens.' : need == null ? `The official list ends at ${MAX_VILLAGES} villages.` : end == null ? `Village ${slot}: no date without culture points per day.`
            : <>Village {slot} <b>{inTime(end - t)}</b>, {when(end, t)}{later.length ? <Text span c="dimmed" inherit> · then {later.join(', ')}</Text> : null}</>}</Text></Stack>
        {known && <Popover opened={edit} onChange={setEdit} position="bottom-end" withArrow shadow="md"><Popover.Target><ActionIcon variant="subtle" color="gray" aria-label="Correct the culture points" onClick={() => setEdit(o => !o)}><IconPencil size={16} /></ActionIcon></Popover.Target>
          <Popover.Dropdown maw={360}>{fields}{s.day != null && <Button size="compact-xs" variant="subtle" mt="xs" onClick={() => change({ day: null })}>Use the builder's {fmt(guess)} a day</Button>}</Popover.Dropdown></Popover>}
      </Group>
      {!known ? <Box mt="sm">{fields}</Box> : need != null && <Stack gap="xs" mt="sm">
        <Box role="img" aria-label={`${fmt(Math.round(cp))} of ${fmt(need)} culture points, ${fmt(Math.round(queued))} more from queued celebrations`}>
          <Group gap={2} wrap="nowrap" h={16} style={{ borderRadius: 4, overflow: 'hidden', background: TRACK }}>
            <Box h="100%" w={part(cp - prev)} bg={HAVE} style={{ flexShrink: 0 }} />{queued > 0 && <Box h="100%" w={part(queued)} miw={3} bg={QUEUED} style={{ flexShrink: 0 }} />}
          </Group>
          <Group justify="space-between" mt={2}><Text fz="xs" c="dimmed">{fmt(prev)} (village {slot - 1})</Text><Text fz="xs" c="dimmed">{fmt(need)} (village {slot})</Text></Group>
        </Box>
        <Group gap="md">{key(HAVE, 'culture points now', fmt(Math.round(cp)))}{key(QUEUED, ahead.length ? `from ${plural(ahead.length, 'queued celebration')}` : 'no celebrations queued', `+${fmt(Math.round(queued))}`)}{key(TRACK, `still to come at ${fmt(day)} a day`, fmt(Math.ceil(rest)))}</Group>
        {end != null && end > t && <Graph s={s} day={day} js={js} need={need} slot={slot} end={end} now={t} />}
        <Text fz="xs" c="dimmed">From {fmt(s.total!)} culture points {t - s.at < 60000 ? 'just now' : ago(s.at)}. A celebration pays when it starts, so running ones are already in. Artworks and new buildings are not.</Text>
      </Stack>}
    </Card>
  );
}
