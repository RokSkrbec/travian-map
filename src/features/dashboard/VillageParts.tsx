// What the Dashboard and a village's own page show of one village: next builds, building timers, queues, the celebration.
// Everything edits the saved village right away.
import { ActionIcon, Badge, Button, Checkbox, CloseButton, Group, NumberInput, Popover, Select, Stack, Text, TextInput, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconPencil, IconStar, IconStarFilled } from '@tabler/icons-react';
import { useEffect, useMemo, useState } from 'react';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import { ago, fmt, hms, pad } from '../../lib/format';
import { applyStep, cpDay, type BVillage, type Queue, type Role, type Step } from '../builder/plan';
import { editBuilder, loadBuilder } from '../builder/state';
import { StepText } from '../builder/StepText';
import { openVillage } from '../village/open';
import { GREAT_FROM, festOf, loadCp, type FestKind } from './cp';
import { fieldsLeft, festEnd, nextSteps, parseSpan, QUEUE_NAME, queuesOf, setFest, shownQueues, toHeal } from './model';

export const ROLE: Record<Role, [string, string]> = { off: ['Offence', 'red'], def: ['Defence', 'blue'], sup: ['Support', 'teal'], cp: ['CP feeder', 'grape'] };
const QUEUES = Object.keys(QUEUE_NAME) as Queue[];
const edit = (id: string, f: (v: BVillage) => void) => editBuilder(s => { const v = s.v.find(x => x.id === id); if (v) f(v); });
const clock = (ms: number) => { const d = new Date(ms); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** "14:20" today, "26 Dec 14:20" on another day */
export const dayClock = (ms: number, now: number) => { const d = new Date(ms); return (d.toDateString() === new Date(now).toDateString() ? '' : `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} `) + clock(ms); };
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return now;
}

export function Builds({ v, extra }: { v: BVillage; extra: number }) {
  const { next, left } = useMemo(() => nextSteps(v, extra), [v, extra]);
  const built = (s: Step) => {
    const was = { f: v.f, b: v.b }, id = `built-${v.id}`;
    edit(v.id, x => applyStep(x, s, true));
    notifications.hide(id);
    notifications.show({ id, autoClose: 6000, color: 'green', message: (
      <Group justify="space-between" wrap="nowrap"><Text fz="sm">{v.name}: <StepText s={s} tribe={+v.tribe} /> built</Text>
        <Button size="compact-xs" variant="default" onClick={() => { edit(v.id, x => { x.f = was.f; x.b = was.b; }); notifications.hide(id); }}>Undo</Button></Group>) });
  };
  if (!next.length) return <Text fz="sm" c="green">plan finished</Text>;
  return (
    <Stack gap={4}>
      {next.map((s, i) => { const f = fieldsLeft(v, s); return (
        <Checkbox key={i} size="xs" checked={false} onChange={() => built(s)} title="Tick when it is built"
          label={<Text span fz="sm" c={i ? 'dimmed' : undefined}><StepText s={s} tribe={+v.tribe} />{f && f.left < f.of && <Text span fz="xs" c="dimmed"> ({f.left} of {f.of} to go)</Text>}</Text>} />); })}
      {left > next.length && <Text fz="xs" c="dimmed">{left - next.length} more in the plan</Text>}
    </Stack>
  );
}

/** what is left in a queue and when it runs out */
function QueueTime({ end, now }: { end: number; now: number }) {
  if (end <= now) return <Text span fz="xs" c="red" fw={600}>{end ? `ran out ${ago(end)}` : 'empty'}</Text>;
  return <Text span fz="xs" c={end - now < 2 * 36e5 ? 'orange' : undefined} style={{ fontVariantNumeric: 'tabular-nums' }}>{hms((end - now) / 1000)} <Text span c="dimmed" inherit>until {dayClock(end, now)}</Text></Text>;
}

export function Queues({ v }: { v: BVillage }) {
  const now = useNow(), q = queuesOf(v), shown = shownQueues(v, now), timed = shown.some(p => v.train?.[p] != null);
  return (
    <Group gap={4} wrap="wrap">
      {timed ? <Stack gap={2}>{shown.map(p => <Group key={p} gap={6} wrap="nowrap"><Badge variant="light" color="gray" tt="none" size="sm" style={{ flexShrink: 0 }}>{QUEUE_NAME[p]}</Badge>
        {v.train?.[p] != null && <QueueTime end={v.train[p]} now={now} />}{p === 'h' && toHeal(v) && <Text span fz="xs" c="dimmed">{fmt(v.wounded!)} wounded</Text>}</Group>)}</Stack>
        : shown.map(p => <Badge key={p} variant="light" color="gray" tt="none" size="sm">{QUEUE_NAME[p]}</Badge>)}
      {!shown.length && <Text fz="sm" c="dimmed">none</Text>}
      <Popover position="bottom-start" withArrow shadow="md">
        <Popover.Target><ActionIcon size="sm" variant="subtle" color="gray" aria-label={`Choose the queues for ${v.name}`}><IconPencil size={13} /></ActionIcon></Popover.Target>
        <Popover.Dropdown>
          <Checkbox.Group label="Keep these queues full" value={q} onChange={a => edit(v.id, x => { x.queue = QUEUES.filter(p => a.includes(p)); })}>
            <Stack gap={6} mt={6}>{QUEUES.map(p => <Checkbox key={p} size="xs" value={p} label={QUEUE_NAME[p]} />)}</Stack>
          </Checkbox.Group>
          {(+v.b.hos > 0 || v.train?.h != null || v.wounded != null || q.includes('h')) && <NumberInput size="xs" w={190} mt="sm" label="Troops to heal in the hospital" description="It only shows while there are any" min={0} allowDecimal={false} thousandSeparator="," value={v.wounded ?? ''}
            onChange={n => edit(v.id, x => { if (n === '') delete x.wounded; else x.wounded = Math.max(0, Math.round(+n) || 0); })} />}
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}

export function Fest({ v }: { v: BVillage }) {
  const now = useNow(), [open, setOpen] = useState(false), [txt, setTxt] = useState(''), ms = parseSpan(txt);
  const speed = useWorld().info.speed || 1, [st] = useStored('builder', loadBuilder), [cp] = useStored('cp', loadCp), [next, setNext] = useState<FestKind | 'no' | 'same'>('no');
  // left and end count until the last queued one is over; the text field is about the running one
  const f = v.fest, end = f ? festEnd(f) : 0, run = end > now, left = end - now, cur = f ? [f, ...(f.q ?? [])].find(x => x.end > now) : undefined, queued = (f?.q ?? []).filter(x => x.at > now);
  const calm = run || (!f && !(+v.b.th > 0));   // only a village that could start one now gets a coloured button
  const show = () => { setTxt(f ? hms((cur ? cur.end - now : f.len) / 1000) : ''); setNext(queued.length ? 'same' : 'no'); setOpen(o => !o); };
  const save = () => {
    if (ms == null) return;
    const day = cp.day ?? st.v.reduce((n, x) => n + cpDay(x), 0), q = queued[0];
    edit(v.id, x => setFest(x, ms, Date.now(), next === 'no' ? undefined : next === 'same' ? { cp: q.cp, len: q.end - q.at } : festOf(next, v, day, speed)));
    setOpen(false);
  };
  return (
    <Group gap={6} wrap="nowrap">
      {run ? <Text fz="sm" c={left < 36e5 ? 'orange' : undefined} style={{ fontVariantNumeric: 'tabular-nums' }}>{hms(left / 1000)} <Text span fz="xs" c="dimmed">until {dayClock(end, now)}{queued.length ? ` · ${queued.length} queued` : ''}</Text></Text>
        : f ? <Text fz="sm" c="red" fw={600}>ended {ago(end)}</Text>
          : <Text fz="sm" c="dimmed">{+v.b.th > 0 ? 'none running' : 'no town hall yet'}</Text>}
      <Popover opened={open} onChange={setOpen} position="bottom-end" withArrow shadow="md" trapFocus>
        <Popover.Target><Button size="compact-xs" variant={calm ? 'subtle' : 'light'} color={calm ? 'gray' : undefined} onClick={show}>{run ? 'Change' : 'Start'}</Button></Popover.Target>
        <Popover.Dropdown>
          <form onSubmit={e => { e.preventDefault(); save(); }}>
            <TextInput size="xs" w={210} label="Time left in the game" placeholder="7:30:00" description="h:mm:ss, h:mm or 7h 30m" data-autofocus onFocus={e => e.currentTarget.select()} value={txt} onChange={e => setTxt(e.currentTarget.value)}
              error={txt.trim() && ms == null ? "can't read this time" : undefined} />
            <Select size="xs" w={210} mt="xs" label="Queued behind it" allowDeselect={false} comboboxProps={{ withinPortal: false }} value={next} onChange={x => setNext(x as typeof next)}
              data={[...(queued.length ? [{ value: 'same', label: `As set (+${fmt(queued[0].cp)} CP)` }] : []), { value: 'no', label: 'Nothing' }, { value: 'small', label: 'Small celebration' }, ...(+v.b.th >= GREAT_FROM ? [{ value: 'great', label: 'Great celebration' }] : [])]} />
            <Group gap={6} mt="xs"><Button size="compact-sm" type="submit" disabled={ms == null}>Save</Button>
              {f && <Button size="compact-sm" variant="subtle" color="red" onClick={() => { edit(v.id, x => { delete x.fest; }); setOpen(false); }}>Remove</Button>}</Group>
          </form>
        </Popover.Dropdown>
      </Popover>
    </Group>
  );
}

export const Star = ({ v }: { v: BVillage }) => (
  <Tooltip label={v.star ? 'Remove the star' : 'Star: keep in focus'}><ActionIcon variant="subtle" color={v.star ? 'yellow' : 'gray'} aria-label={`${v.star ? 'Unstar' : 'Star'} ${v.name}`} aria-pressed={!!v.star}
    onClick={() => edit(v.id, x => { if (x.star) delete x.star; else x.star = true; })}>{v.star ? <IconStarFilled size={16} /> : <IconStar size={16} />}</ActionIcon></Tooltip>
);
export const Name = ({ v, plain }: { v: BVillage; plain?: boolean }) => (
  <Stack gap={2} align="flex-start">
    {plain ? <Text fw={600}>{v.name}</Text> : <Button variant="transparent" size="compact-sm" px={0} title="Open this village" onClick={() => openVillage(v.id)}>{v.name}</Button>}
    <Group gap={4}><Badge size="xs" variant="light" color={ROLE[v.role][1]} tt="none">{ROLE[v.role][0]}</Badge>{v.cap && <Badge size="xs" variant="outline" color="gray" tt="none">capital</Badge>}</Group>
  </Stack>
);

/** what is being built now, where known; typed in here or on the phone */
export function Works({ v }: { v: BVillage }) {
  const now = useNow(), [open, setOpen] = useState(false), [n, setN] = useState(''), [txt, setTxt] = useState(''), ms = parseSpan(txt), l = [...(v.work ?? [])].sort((a, b) => a.end - b.end);
  const put = (work: NonNullable<BVillage['work']>) => edit(v.id, x => { if (work.length) x.work = work; else delete x.work; });
  return (
    <Stack gap={2} mb={6}>
      {l.map((x, i) => <Group key={i} gap={4} wrap="nowrap"><Text fz="sm">{x.n || 'Building'} {x.end > now ? <Text span fz="xs" c="dimmed" style={{ fontVariantNumeric: 'tabular-nums' }}>{hms((x.end - now) / 1000)} until {dayClock(x.end, now)}</Text> : <Text span fz="xs" c="green">done {ago(x.end)}</Text>}</Text>
        <CloseButton size="xs" aria-label={`Remove ${x.n || 'the building'} from ${v.name}`} onClick={() => put(l.filter(y => y !== x))} /></Group>)}
      <Popover opened={open} onChange={setOpen} position="bottom-start" withArrow shadow="md" trapFocus>
        <Popover.Target><Button size="compact-xs" variant="subtle" color="gray" style={{ alignSelf: 'flex-start' }} onClick={() => { setN(''); setTxt(''); setOpen(o => !o); }}>+ building timer</Button></Popover.Target>
        <Popover.Dropdown><form onSubmit={e => { e.preventDefault(); if (ms == null) return; put([...l.filter(x => x.end > Date.now()), { n: n.trim(), end: Date.now() + ms }]); setOpen(false); }}>
          <TextInput size="xs" w={210} label="What" placeholder="Main building 12 (optional)" maxLength={40} value={n} onChange={e => setN(e.currentTarget.value)} />
          <TextInput size="xs" w={210} mt="xs" label="Time left in the game" placeholder="1:20:00" value={txt} onChange={e => setTxt(e.currentTarget.value)} error={txt.trim() && ms == null ? "can't read this time" : undefined} />
          <Button size="compact-sm" mt="xs" type="submit" disabled={ms == null}>Save</Button></form></Popover.Dropdown>
      </Popover>
    </Stack>
  );
}
