// The phone app: what needs you now, what comes next, and a way to type in a new time. It loads no map; the list comes from the computer
// (src/reminders/) and changes made here go back to it.
import { ActionIcon, Alert, Badge, Box, Button, Card, Drawer, Group, Indicator, Select, Stack, Switch, Text, TextInput, Title } from '@mantine/core';
import { IconArrowsExchange, IconBell, IconBellRinging, IconChevronLeft, IconConfetti, IconFirstAidKit, IconHammer, IconHorse, IconLayoutDashboard, IconPlus, IconSettings, IconSwords, IconWheel, type Icon } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import { BrandPicker } from '../components/BrandPicker';
import { ago, hms, pad } from '../lib/format';
import { SERVICE } from '../reminders/config';
import { readCode, showCode } from '../reminders/crypto';
import { dueNow, itemsOf, PLACES, SET0, festOver, healTxt, keyOf, parseSpan, partsOf, setOf, valOf, type AtkV, type Doc, type FestV, type Place, type RemSet, type Work } from '../reminders/doc';
import { clearAll, forget, pastOf, remember, tapped, unreadOf, useHistory } from '../reminders/history';
import { NoteList } from '../reminders/NoteList';
import { canPush, disablePush, enablePush, installed, isApple, keepHome, permission, pushOn, testPush, worker } from '../reminders/push';
import { change, disconnect, startSync, sync, useCode as connectCode, useSync } from '../reminders/sync';

const clock = (t: number, now: number) => { const d = new Date(t); return (d.toDateString() === new Date(now).toDateString() ? '' : `${d.toLocaleString('en', { weekday: 'short' })} `) + `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
type RowKind = 'fest' | 'work' | 'train' | 'atk';
const ICON: Record<Exclude<RowKind, 'train'>, Icon> = { fest: IconConfetti, work: IconHammer, atk: IconArrowsExchange };
const PLACE_ICON: Record<Place, Icon> = { b: IconSwords, gb: IconSwords, s: IconHorse, gs: IconHorse, w: IconWheel, h: IconFirstAidKit };
/** one timer · end 0 = has run out, nobody knows when */
interface Row { id: string; kind: RowKind; key: string; end: number; what: string; where: string; world: string; place?: Place; work?: Work; fest?: FestV; hurt?: number }

/** the hospital is only listed while it heals or somebody is waiting */
function rowsOf(d: Doc, now: number): Row[] {
  const out: Row[] = [];
  for (const [key, e] of Object.entries(d)) {
    if (e.v == null) continue; const { world, kind, vid } = partsOf(key), vil = valOf(d, world, 'vil', vid), base = { key, world, where: vil?.name ?? '' };
    if (kind === 'atk') for (const a of e.v as AtkV[]) out.push({ ...base, id: key + a.id, kind, end: a.send, what: a.title, where: a.body });
    if (!vil) continue;
    if (kind === 'fest') { const f = e.v as FestV; out.push({ ...base, id: key, kind, end: festOver(f), what: 'Celebration', fest: f }); }
    if (kind === 'work') (e.v as Work[]).forEach((x, i) => out.push({ ...base, id: key + i, kind, end: x.end, what: x.n || 'Building', work: x }));
    if (kind === 'train') for (const [p, end] of Object.entries(e.v as Record<Place, number>)) if (p === 'h' ? end > now || !!vil.hurt : end || vil.q.includes(p as Place)) out.push({ ...base, id: key + p, kind, end, what: PLACES[p as Place], place: p as Place, hurt: p === 'h' ? vil.hurt : undefined });
  }
  return out.sort((a, b) => a.end - b.end);
}
/** the Dashboard of the world looked at last, else of the first one */
const dashOf = (worlds: string[]) => { let last: string | null = null; try { last = localStorage.getItem('travatlas-world'); } catch { /* blocked */ } return `./?w=${encodeURIComponent(last && worlds.includes(last) ? last : worlds[0])}#dashboard`; };
const val = (d: Doc, k: string) => d[k]?.v ?? null;
/** writes a new time for a timer (from now), or removes it */
function setRow(d: Doc, r: Pick<Row, 'kind' | 'key' | 'place' | 'work' | 'fest'>, ms: number | null, name = r.work?.n ?? '') {
  const now = Date.now();
  if (r.kind === 'fest') change({ [r.key]: ms == null ? null : { end: now + ms, len: ms } });
  if (r.kind === 'work') { const rest = ((val(d, r.key) as Work[] | null) ?? []).filter(x => !(r.work && x.end === r.work.end && x.n === r.work.n)); const l = ms == null ? rest : [...rest, { n: name, end: now + ms }]; change({ [r.key]: l.length ? l : null }); }
  if (r.kind === 'train') { const t = { ...(val(d, r.key) as Record<string, number> | null) }; if (ms == null) delete t[r.place!]; else t[r.place!] = now + ms; change({ [r.key]: Object.keys(t).length ? t : null }); }
}

/** the history is a place of its own in the address, so the phone's Back leads from it to the timers */
const HISTORY = '#notifications', atHistory = () => location.hash === HISTORY;

export function Companion() {
  const s = useSync(), [now, setNow] = useState(Date.now), [past, setPast] = useState(atHistory), kept = useRef(new Set<string>());
  useEffect(() => { const go = () => { setPast(atHistory()); scrollTo(0, 0); }; window.addEventListener('hashchange', go); return () => window.removeEventListener('hashchange', go); }, []);
  // the service worker adds what it announces; this adds what came due without it
  const doc = s?.doc, slot = Math.floor(now / 5000);
  useEffect(() => {
    if (!doc) return; const t = Date.now(), items = itemsOf(doc), fresh = pastOf(items, dueNow(items, t), t).filter(x => !kept.current.has(x.id)); if (!fresh.length) return;
    for (const x of fresh) kept.current.add(x.id); remember(fresh).catch(() => { /* no storage: no history */ });
  }, [doc, slot]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => {
    if ('serviceWorker' in navigator) worker().catch(() => {});
    if (installed() || !matchMedia('(min-width: 900px)').matches) keepHome('app').catch(() => {});
    const on = (e: MessageEvent) => { const ta = (e.data as { ta?: string })?.ta; if (ta) sync().catch(() => {}); if (ta === 'open') { location.hash = HISTORY; tapped().catch(() => {}); } };
    // the message can get lost while the app sleeps, so it also looks itself when it comes to the front; twice, the note may come a moment later
    const look = () => { if (!document.hidden) tapped().then(yes => { if (yes) location.hash = HISTORY; }).catch(() => {}); }, wake = () => { look(); setTimeout(look, 1200); };
    wake(); document.addEventListener('visibilitychange', wake); window.addEventListener('pageshow', wake); window.addEventListener('focus', wake); navigator.serviceWorker?.addEventListener('message', on);
    const stop = startSync(); return () => { stop(); navigator.serviceWorker?.removeEventListener('message', on); document.removeEventListener('visibilitychange', wake); window.removeEventListener('pageshow', wake); window.removeEventListener('focus', wake); };
  }, []);
  return (
    <Box maw={560} mx="auto" px="md" style={{ paddingTop: 'max(12px, env(safe-area-inset-top))', paddingBottom: 'max(24px, env(safe-area-inset-bottom))' }}>
      {s && past ? <Past doc={s.doc} /> : s ? <Timers doc={s.doc} now={now} ok={s.ok} err={s.err} main={s.main} /> : <Connect />}
    </Box>
  );
}

function Past({ doc }: { doc: Doc }) {
  const all = useHistory(), n = all.filter(x => !x.gone).length, many = new Set(Object.keys(doc).filter(k => partsOf(k).kind === 'world').map(k => partsOf(k).world)).size > 1, [sure, setSure] = useState(false);
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap"><Group gap="xs" wrap="nowrap"><ActionIcon size={40} variant="default" aria-label="Back to the timers" onClick={() => { location.hash = ''; }}><IconChevronLeft size={22} /></ActionIcon><Title order={2} fz={24}>Notifications</Title></Group>
        {n > 0 && !sure && <Button size="sm" variant="subtle" color="gray" px="xs" onClick={() => setSure(true)}>Clear</Button>}</Group>
      {sure && n > 0 && <Card withBorder p="sm"><Text fz="sm" mb="xs">Clear all {n} from the history? Your timers stay.</Text><Group gap="xs"><Button size="sm" color="red" onClick={() => { clearAll().catch(() => {}); setSure(false); }}>Clear</Button><Button size="sm" variant="default" onClick={() => setSure(false)}>Keep</Button></Group></Card>}
      <NoteList all={all} worldOf={x => (many && x.world ? valOf(doc, x.world, 'world') ?? x.world : undefined)} late="Not announced on this phone" />
      {n > 0 && <Text fz="xs" c="dimmed">The last 30 days, kept on this phone only.</Text>}
    </Stack>
  );
}

function Connect() {
  const [t, setT] = useState(() => showCode(readCode(/^#code=(.+)$/.exec(location.hash)?.[1] ?? '') ?? '')), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), code = readCode(t), first = isApple() && !installed();
  const go = async () => { if (!code) return; setBusy(true); setMsg(''); try { await connectCode(code); history.replaceState(null, '', location.pathname); } catch (e) { setMsg(e instanceof TypeError ? 'No connection to the service. Try again.' : (e as Error).message); } setBusy(false); };
  return (
    <Stack gap="md" pt="lg">
      <Title order={2}>TravAtlas timers</Title>
      <Text>Reminds you when a building is done, a celebration ends, a troop queue runs dry or an attack has to be sent.</Text>
      {!SERVICE ? <Alert color="orange">The reminder service is not set up yet.</Alert> : first ? <Card withBorder>
        <Text fw={600}>First add it to your Home Screen</Text>
        <Text mt={4}>An iPhone only allows notifications from there. Tap Share, then Add to Home Screen, open TravAtlas from the new icon and type the code{code ? ':' : ' from your computer.'}</Text>
        {code && <Text fz={24} fw={700} mt="xs" style={{ letterSpacing: 1 }}>{showCode(code)}</Text>}
      </Card> : <form onSubmit={e => { e.preventDefault(); void go(); }}><Stack gap="sm">
        <Text fz="sm" c="dimmed">On your computer open TravAtlas, Settings, Phone and reminders, and choose Connect a phone.</Text>
        <TextInput size="lg" label="Code from the computer" placeholder="ABCD-EFGH-JKLM" autoCapitalize="characters" autoCorrect="off" autoComplete="off" spellCheck={false} value={t} onChange={e => setT(e.currentTarget.value)} error={msg || undefined} />
        <Button size="lg" type="submit" loading={busy} disabled={!code}>Connect</Button></Stack></form>}
    </Stack>
  );
}

function Timers({ doc, now, ok, err, main }: { doc: Doc; now: number; ok: number; err: string; main: boolean }) {
  const news = unreadOf(useHistory()), rows = rowsOf(doc, now), [edit, setEdit] = useState<Row | 'new' | null>(null), [cog, setCog] = useState(false), [push, setPush] = useState<boolean | null>(null), [msg, setMsg] = useState('');
  useEffect(() => { enablePush(false).then(r => setPush(r === 'on')).catch(() => { pushOn().then(setPush).catch(() => setPush(false)); }); }, []);
  const worlds = [...new Set(Object.keys(doc).map(k => partsOf(k).world))].filter(w => Object.keys(doc).some(k => k.startsWith(w + '|vil|') && doc[k].v)), many = worlds.length > 1;
  const due = rows.filter(r => r.end <= now && !(r.kind === 'atk' && r.end < now - 30 * 60000)), next = rows.filter(r => r.end > now), slots = worlds.map(w => [w, valOf(doc, w, 'slot')] as const).filter(x => x[1]);
  const turnOn = async () => { setMsg(''); try { const r = await enablePush(true); setPush(r === 'on'); if (r === 'denied') setMsg(isApple() ? 'Notifications are blocked. Allow them under Settings → Notifications → TravAtlas.' : 'Notifications are blocked. Allow them in the browser’s settings for this site.'); } catch (e) { setMsg(e instanceof TypeError ? 'No connection to the service. Try again.' : (e as Error).message); } };
  const line = (r: Row) => { const I = r.kind === 'train' ? PLACE_ICON[r.place!] : ICON[r.kind], over = r.end <= now; return (
    <Card key={r.id} withBorder p="sm">
      <Group wrap="nowrap" gap="sm" align="flex-start">
        <Box c={over ? 'orange' : 'dimmed'} mt={2}><I size={20} /></Box>
        <div style={{ flex: 1, minWidth: 0 }}><Text fw={600} style={{ overflowWrap: 'anywhere' }}>{over && r.hurt ? healTxt(r.hurt) : r.what}{over && !r.hurt && { fest: ' ended', work: ' is done', train: ' is empty', atk: '' }[r.kind]}</Text>
          <Text fz="sm" c="dimmed" style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{r.where}{many && <> · {valOf(doc, r.world, 'world') ?? r.world}</>}{!over && !!r.hurt && <> · {healTxt(r.hurt)}</>}</Text></div>
        <div style={{ textAlign: 'right', flexShrink: 0 }}>{over ? <Text fz="sm" c="orange">{r.end ? ago(r.end) : r.hurt ? 'waiting' : 'empty'}</Text> : <><Text fw={600} style={{ fontVariantNumeric: 'tabular-nums' }}>{hms((r.end - now) / 1000)}</Text><Text fz="xs" c="dimmed">{clock(r.end, now)}</Text></>}</div>
      </Group>
      {r.kind !== 'atk' && (over ? <Group gap={6} mt="sm" ml={32}>
        {r.kind === 'fest' && <Button size="compact-md" variant="light" onClick={() => setRow(doc, r, r.fest!.len)}>Started again ({hms(r.fest!.len / 1000).replace(/:\d\d$/, '')})</Button>}
        {r.kind !== 'work' && <Button size="compact-md" variant="default" onClick={() => setEdit(r)}>Set time</Button>}
        <Button size="compact-md" variant="subtle" color="gray" onClick={() => setRow(doc, r, null)}>{r.kind === 'work' ? 'OK' : 'Hide'}</Button></Group>
        : <Button size="compact-sm" variant="subtle" color="gray" ml={24} mt={4} style={{ alignSelf: 'flex-start' }} onClick={() => setEdit(r)}>Change</Button>)}
    </Card>); };
  return (
    <Stack gap="md">
      <Group justify="space-between" wrap="nowrap"><Title order={2}>Timers</Title><Group gap="xs" wrap="nowrap">
        <Indicator label={news > 99 ? '99+' : news} size={18} disabled={!news} color="red" offset={4}><ActionIcon size={40} variant="default" aria-label={news ? `Notifications, ${news} new` : 'Notifications'} onClick={() => { location.hash = HISTORY; }}><IconBell size={20} /></ActionIcon></Indicator>
        <ActionIcon size={40} variant="light" aria-label="Add a timer" onClick={() => setEdit('new')}><IconPlus size={22} /></ActionIcon>
        <ActionIcon size={40} variant="default" aria-label="Settings" onClick={() => setCog(true)}><IconSettings size={20} /></ActionIcon></Group></Group>
      {worlds.length > 0 && <Button component="a" href={dashOf(worlds)} size="md" h={40} variant="default" leftSection={<IconLayoutDashboard size={18} />}>Dashboard</Button>}
      {push === false && <Alert color="orange" icon={<IconBellRinging size={18} />} title="Notifications are off">
        {canPush() ? <><Text fz="sm" mb="xs">Turn them on so this phone reminds you while the app is closed.</Text><Button size="sm" onClick={() => { void turnOn(); }}>Turn on notifications</Button></> : <Text fz="sm">{isApple() && !installed() ? 'Open TravAtlas from its icon on the Home Screen; an iPhone only allows them there.' : 'This browser can’t receive them.'}</Text>}
        {msg && <Text fz="sm" mt="xs">{msg}</Text>}</Alert>}
      {err && <Text fz="sm" c="orange">Not up to date: {err}.{ok ? ` Last updated ${ago(ok)}.` : ''}</Text>}
      {due.length > 0 && <section><Title order={4} mb="xs">Needs you now <Badge color="orange" variant="light">{due.length}</Badge></Title><Stack gap="xs">{due.map(line)}</Stack></section>}
      <section><Title order={4} mb="xs">Coming up</Title>{next.length ? <Stack gap="xs">{next.map(line)}</Stack> : <Text c="dimmed">{worlds.length ? 'No timer is running. Add one with +, or on the computer.' : 'No villages yet. Open TravAtlas on the computer you connected from, with your villages in the build plans.'}</Text>}</section>
      {slots.map(([w, x]) => <Text key={w} fz="sm" c="dimmed">Village {x!.slot} can be founded {x!.at <= now ? 'now' : `from ${new Date(x!.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${clock(x!.at, x!.at)}`}{many && ` · ${valOf(doc, w, 'world') ?? w}`}</Text>)}
      <Edit key={edit === 'new' ? 'new' : edit?.id ?? ''} doc={doc} row={edit} now={now} onClose={() => setEdit(null)} />
      <Drawer opened={cog} onClose={() => setCog(false)} position="bottom" size="auto" title="Settings"><Settings doc={doc} worlds={worlds} push={!!push} setPush={setPush} main={main} many={many} /></Drawer>
    </Stack>
  );
}

function Edit({ doc, row, now, onClose }: { doc: Doc; row: Row | 'new' | null; now: number; onClose: () => void }) {
  const old = row && row !== 'new' ? row : null, vils = Object.entries(doc).filter(([k, e]) => partsOf(k).kind === 'vil' && e.v).map(([k, e]) => ({ value: k, label: (e.v as { name: string }).name }));
  const [vil, setVil] = useState<string | null>(vils.length === 1 ? vils[0].value : null), [what, setWhat] = useState('work'), [n, setN] = useState(old?.work?.n ?? ''), [t, setT] = useState(old && old.end > now ? hms((old.end - now) / 1000) : ''), ms = parseSpan(t);
  const save = () => {
    if (ms == null) return;
    if (old) setRow(doc, old, ms, n.trim());
    else if (vil) { const { world, vid } = partsOf(vil), kind = what === 'work' || what === 'fest' ? what : 'train'; setRow(doc, { kind, key: keyOf(world, kind, vid), place: kind === 'train' ? what as Place : undefined }, ms, n.trim()); }
    onClose();
  };
  return (
    <Drawer opened={!!row} onClose={onClose} position="bottom" size="auto" title={old ? `${old.what}, ${old.where}` : 'New timer'}>
      <form onSubmit={e => { e.preventDefault(); save(); }}><Stack gap="sm" pb="md">
        {!old && <><Select size="md" label="Village" data={vils} value={vil} onChange={setVil} allowDeselect={false} placeholder="Choose" />
          <Select size="md" label="What" allowDeselect={false} value={what} onChange={x => setWhat(x ?? 'work')} data={[{ value: 'work', label: 'Building' }, { value: 'fest', label: 'Celebration' }, ...Object.entries(PLACES).map(([value, l]) => ({ value, label: `${l} queue` }))]} /></>}
        {(old ? old.kind === 'work' : what === 'work') && <TextInput size="md" label="Name (optional)" placeholder="Main building 12" maxLength={40} value={n} onChange={e => setN(e.currentTarget.value)} />}
        <TextInput size="md" label="Time left in the game" placeholder="7:30:00" description="h:mm:ss, h:mm or 7h 30m" autoComplete="off" value={t} onChange={e => setT(e.currentTarget.value)} error={t.trim() && ms == null ? "can't read this time" : undefined} />
        <Group><Button size="md" type="submit" disabled={ms == null || (!old && !vil)}>Save</Button>{old && <Button size="md" variant="subtle" color="red" onClick={() => { setRow(doc, old, null); onClose(); }}>Remove</Button>}</Group>
      </Stack></form>
    </Drawer>
  );
}

function Settings({ doc, worlds, push, setPush, main, many }: { doc: Doc; worlds: string[]; push: boolean; setPush: (x: boolean) => void; main: boolean; many: boolean }) {
  const [msg, setMsg] = useState(''), run = (f: () => Promise<string>) => () => { setMsg(''); f().then(setMsg).catch(e => setMsg(e instanceof TypeError ? 'No connection to the service. Try again.' : (e as Error).message)); };
  const put = (w: string, p: Partial<RemSet>) => change({ [keyOf(w, 'set')]: { ...SET0, ...setOf(doc, w), ...p } });
  return (
    <Stack gap="md" pb="md">
      {worlds.map(w => { const x = setOf(doc, w); return <Stack key={w} gap="sm">{many && <Text fw={600}>{valOf(doc, w, 'world') ?? w}</Text>}
        <Switch size="md" label={`Celebration ends${x.lead ? ` (${x.lead} min before)` : ''}`} checked={x.fest} onChange={e => put(w, { fest: e.currentTarget.checked })} />
        <Switch size="md" label="Building is done" checked={x.work} onChange={e => put(w, { work: e.currentTarget.checked })} />
        <Switch size="md" label="Troop queue is empty" checked={x.train} onChange={e => put(w, { train: e.currentTarget.checked })} /></Stack>; })}
      <Text fz="sm" c="dimmed">These count for all your devices. Attack sends are ticked on the computer.</Text>
      <Group gap="xs">{push && <><Button size="sm" variant="default" onClick={run(async () => { const n = await testPush(); return n ? 'A test is on its way.' : 'No device could be reached. Turn notifications off and on again.'; })}>Send a test</Button>
        <Button size="sm" variant="subtle" onClick={run(async () => { await disablePush(); setPush(false); return ''; })}>Turn notifications off here</Button></>}
        {!main && <Button size="sm" variant="subtle" color="red" onClick={run(async () => { await disablePush(); await disconnect(false); await forget().catch(() => {}); return ''; })}>Disconnect this phone</Button>}</Group>
      {msg && <Text fz="sm">{msg}</Text>}{permission() === 'denied' && <Text fz="sm" c="orange">Notifications are blocked in this phone's settings.</Text>}
      <Box><Text fw={600} mb="xs">Colour on this phone</Text><BrandPicker /></Box>
    </Stack>
  );
}
