// The way to the next village slots: a bar for the nearest one (points now, queued celebrations, what daily points still have to
// bring) and a timeline with the next three.
import { ActionIcon, Box, Button, Card, Group, NumberInput, Popover, Select, Stack, Text, Timeline, Title, Tooltip } from '@mantine/core';
import { useElementSize } from '@mantine/hooks';
import { IconPencil } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { ago, fmt, pad, plural } from '../../lib/format';
import { cpDay, type BVillage } from '../builder/plan';
import { CP_HELMETS, MAX_VILLAGES, cpNeed, cpTime, helmDay, jumps, loadCp, reach, takeSeen, type CpState, type Jump } from './cp';

const HAVE = 'var(--mantine-primary-color-filled)', QUEUED = 'var(--mantine-color-grape-filled)', TRACK = 'var(--mantine-color-default-border)';
const when = (ms: number, now: number, time = true) => { const d = new Date(ms); return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) }) + (time ? `, ${pad(d.getHours())}:${pad(d.getMinutes())}` : ''); };
const inTime = (ms: number) => { const h = ms / 36e5; return h < 1 ? `in ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `in ${Math.round(h)} h` : `in ${h < 240 ? (h / 24).toFixed(1) : fmt(Math.round(h / 24))} days`; };
const span = (ms: number) => { const m = Math.round(ms / 6e4); return m < 90 ? `${m} min` : m < 2880 ? `${+(m / 60).toFixed(1)} h` : `${+(m / 1440).toFixed(1)} days`; };
const short = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : n >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : fmt(Math.round(n)));

interface Stop { slot: number; need: number; at: number }
const plusCp = (l: Jump[]) => `${plural(l.length, 'queued celebration')} start${l.length === 1 ? 's' : ''}, +${fmt(l.reduce((n, j) => n + j.cp, 0))} CP`;

/** now, the queued celebrations and the next villages: to scale from left to right, or as a list where it is narrow */
function Way({ stops, js, now }: { stops: Stop[]; js: Jump[]; now: number }) {
  const { ref, width: w } = useElementSize(), LABEL = 150, PAD = 8, end = stops.at(-1)!.at, ahead = js.filter(j => j.at > now && j.at <= end);
  const X = (t: number) => PAD + ((t - now) / Math.max(1, end - now)) * (w - 2 * PAD);
  const groups: Jump[][] = [];   // celebrations too close to tell apart share a mark
  for (const j of ahead) { const g = groups.at(-1); if (g && X(j.at) - X(g[0].at) < 10) g.push(j); else groups.push([j]); }
  // labels sit under their mark; from the right, each one makes room for the next
  const left: number[] = [];
  for (let i = stops.length - 1; i >= 0; i--) left[i] = Math.min(X(stops[i].at) - LABEL / 2, (left[i + 1] ?? w) - LABEL);
  for (let i = 0; i < left.length; i++) left[i] = Math.max(left[i], i ? left[i - 1] + LABEL : 0);
  const dot = (x: number, size: number, color: string) => ({ position: 'absolute', left: x - size / 2, top: 16 - size / 2, width: size, height: size, borderRadius: size, background: color, border: '2px solid var(--mantine-color-body)' }) as const;
  const label = (x: Stop, i: number) => <><Text fz="sm" fw={600}>Village {x.slot}</Text><Text fz="sm">{when(x.at, now, !i)}</Text><Text fz="xs" c="dimmed">{x.at <= now ? 'now' : inTime(x.at - now)} · {short(x.need)} CP</Text></>;
  return (
    <div ref={ref}>
      {w >= LABEL * stops.length + 60 ? (
        <div style={{ position: 'relative', height: 108 }}>
          <div style={{ position: 'absolute', left: PAD, right: PAD, top: 15, height: 2, background: TRACK }} />
          <div style={dot(X(now), 12, 'var(--mantine-color-dimmed)')} title="now" />
          {groups.map(g => <Tooltip key={g[0].at} label={`${when(g[0].at, now)}: ${plusCp(g)}`} events={{ hover: true, focus: true, touch: true }}><div tabIndex={0} aria-label={`${when(g[0].at, now)}: ${plusCp(g)}`} style={{ position: 'absolute', left: X(g[0].at) - 6, top: 4, width: 12, height: 24, display: 'flex', justifyContent: 'center' }}><div style={{ width: 4, borderRadius: 2, background: QUEUED }} /></div></Tooltip>)}
          <svg width={w} height={44} aria-hidden style={{ position: 'absolute', left: 0, top: 0, pointerEvents: 'none' }}>{stops.map((x, i) => <polyline key={x.slot} points={`${X(x.at)},22 ${X(x.at)},30 ${left[i] + LABEL / 2},42`} fill="none" stroke={TRACK} strokeWidth={1.5} />)}</svg>
          {stops.map((x, i) => <div key={x.slot}><div style={dot(X(x.at), 16, HAVE)} /><Box ta="center" style={{ position: 'absolute', left: left[i], top: 44, width: LABEL }}>{label(x, i)}</Box></div>)}
        </div>
      ) : w > 0 && (
        <Timeline bulletSize={14} lineWidth={2} active={-1}>
          <Timeline.Item title={<Text fz="sm" fw={600}>Now</Text>} />
          {stops.flatMap((x, i) => { const g = ahead.filter(j => j.at > (stops[i - 1]?.at ?? now) && j.at <= x.at); return [
            ...(g.length ? [<Timeline.Item key={`q${x.slot}`} bullet={<Box w={8} h={8} bg={QUEUED} style={{ borderRadius: 8 }} />}><Text fz="sm">{plusCp(g)}</Text><Text fz="xs" c="dimmed">{when(g[0].at, now)}{g.length > 1 ? ` – ${when(g.at(-1)!.at, now)}` : ''}</Text></Timeline.Item>] : []),
            <Timeline.Item key={x.slot} bullet={<Box w={10} h={10} bg={HAVE} style={{ borderRadius: 10 }} />}>{label(x, i)}</Timeline.Item>]; })}
        </Timeline>
      )}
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

  const guess = list.reduce((n, v) => n + cpDay(v), 0), own = s.day ?? guess, helm = s.helm ?? 0, worn = s.worn ?? 24, day = own + helmDay(s), slots = s.slots ?? Math.max(1, list.length), js = jumps(list), t = Math.max(now, s.at);
  const known = s.total != null, cp = cpTime(s, day, js, t), num = (v: string | number) => (v === '' ? null : Math.max(0, Math.round(+v || 0)));
  let slot = slots + 1; while ((cpNeed(slot, speed) ?? Infinity) <= cp) slot++;   // reached since the last reading
  const need = cpNeed(slot, speed), prev = cpNeed(slot - 1, speed) ?? 0, end = known && need != null ? reach(s, day, js, need, t) : null;
  const ahead = js.filter(j => j.at > t && (end == null || j.at <= end)), queued = need == null ? 0 : Math.min(need - cp, ahead.reduce((n, j) => n + j.cp, 0)), rest = need == null ? 0 : Math.max(0, need - cp - queued);
  const stops: Stop[] = known ? [slot, slot + 1, slot + 2].flatMap(n => { const x = cpNeed(n, speed), at = x == null ? null : reach(s, day, js, x, t); return x == null || at == null ? [] : [{ slot: n, need: x, at }]; }) : [];
  // how much sooner the helmet brings the next village, as worn and if it never came off
  const sooner = (rate: number) => {
    if (!known || !helm || need == null) return 0;
    const from = { ...s, total: cp, at: t }, a = reach(from, own, js, need, t), b = reach(from, rate, js, need, t);
    return a == null || b == null ? 0 : Math.max(0, a - b);
  };
  const part = (n: number) => `${need == null ? 0 : Math.max(0, Math.min(100, (n / (need - prev)) * 100))}%`;
  /** other figures count from now on */
  const change = (c: Partial<CpState>) => { const at = Date.now(); setNow(at); setS(o => ({ ...o, ...(o.total != null ? { total: Math.round(cpTime(o, day, js, at)), at } : {}), ...c })); };
  const fields = <Group gap="sm" align="flex-start">
    <NumberInput size="xs" w={150} label="Culture points now" min={0} thousandSeparator="," hideControls value={known ? Math.round(cp) : ''} onChange={v => { const total = num(v); if (total !== (known ? Math.round(cp) : null)) { const at = Date.now(); setNow(at); setS(o => ({ ...o, total, at })); } }} />
    <NumberInput size="xs" w={110} label="Village slots" min={1} max={MAX_VILLAGES} value={slots} onChange={v => { const n = num(v); if (n && n !== slots) change({ slots: Math.min(n, MAX_VILLAGES) }); }} />
    <NumberInput size="xs" w={150} label="Villages' points a day" min={0} thousandSeparator="," hideControls placeholder={fmt(guess)} description={s.day == null ? 'builder estimate' : undefined} inputWrapperOrder={['label', 'input', 'description']} value={s.day ?? ''} onChange={v => { const d = num(v); if (d !== s.day) change({ day: d }); }} />
    <Select size="xs" w={150} label="Hero's culture helmet" allowDeselect={false} comboboxProps={{ withinPortal: false }} value={String(helm)} onChange={v => change({ helm: +(v ?? 0) })}
      data={[{ value: '0', label: 'None' }, ...CP_HELMETS.map(n => ({ value: String(n), label: `+${fmt(n)} a day` }))]} />
    {helm > 0 && <NumberInput size="xs" w={110} label="Hours worn a day" min={0} max={24} clampBehavior="strict" allowDecimal={false} value={worn} onChange={v => { const h = num(v); if (h != null && h !== worn) change({ worn: Math.min(24, h) }); }} />}
  </Group>;
  const key = (color: string, label: string, value: string) => <Group gap={6} wrap="nowrap" align="flex-start"><Box w={10} h={10} mt={4} bg={color} style={{ borderRadius: 2, flexShrink: 0 }} /><Text fz="xs"><b>{value}</b> <Text span c="dimmed" inherit>{label}</Text></Text></Group>;
  return (
    <Card withBorder>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <Stack gap={0}><Title order={4}>Next village slots</Title>
          <Text fz="sm">{!known ? 'Enter your culture points to see when it opens.' : need == null ? `The official list ends at ${MAX_VILLAGES} villages.` : end == null ? `Village ${slot}: no date without culture points per day.`
            : <>Village {slot} <b>{inTime(end - t)}</b>, {when(end, t)}</>}</Text></Stack>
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
        <Group gap="md">{key(HAVE, 'culture points now', fmt(Math.round(cp)))}{key(QUEUED, ahead.length ? `from ${plural(ahead.length, 'queued celebration')}` : js.some(j => j.at > t) ? 'no queued celebration before then' : 'no celebrations queued', `+${fmt(Math.round(queued))}`)}{key(TRACK, `still to come at ${fmt(day)} a day`, fmt(Math.ceil(rest)))}</Group>
        {stops.length > 0 && <Way stops={stops} js={js} now={t} />}
        {helm > 0 && <Text fz="xs"><b>Helmet:</b> +{fmt(Math.round(helmDay(s)))} a day on average ({worn} h of +{fmt(helm)}){end != null && end > t && worn > 0 && <>, village {slot} comes {span(sooner(day))} sooner</>}{end != null && end > t && worn < 24 && <>. Worn all day it would be {span(sooner(own + helm))}{worn ? '' : ' sooner'}</>}.</Text>}
        <Text fz="xs" c="dimmed">From {fmt(s.total!)} culture points {t - s.at < 60000 ? 'just now' : ago(s.at)}. A celebration pays when it starts, so running ones are already in. Artworks and new buildings are not, so the later dates tend to be too late.</Text>
      </Stack>}
    </Card>
  );
}
