// Alliance plans: friendly alliances with teams, the region each team settles now, regions taken and planned next;
// enemy alliances with the regions they hold. Anyone views; editors with a GitHub token change and save.
import {
  ActionIcon, Alert, Anchor, Autocomplete, Badge, Box, Button, Card, Code, ColorInput, Collapse, Group, List, PasswordInput, Pill, Progress,
  Select, Stack, Table, Text, Textarea, TextInput, Title, Tooltip,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconCheck, IconCopy, IconKey, IconRefresh, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useApp } from '../../app/store';
import { useWorld, type WorldIndex } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { fmt, plural } from '../../lib/format';
import { defaultColor, swatchCss } from '../../map/colors';
import {
  discardChanges, editPlan, isDirty, loadPlan, reloadDropping, removeToken, savePlan, saveToken, token, usePlanSync,
} from './github';
import { FrontLine } from './FrontLine';
import type { Plan, PlanAlliance } from './model';
import { RLink } from './RLink';
import { useNowTag } from './renames';
import { dayOf } from '../../lib/days';

type Idx = Map<string, { tag: string; st: string }[]>;
const swap = <T,>(arr: T[], i: number, j: number) => { [arr[i], arr[j]] = [arr[j], arr[i]]; };

/** Best guess at the regions an alliance holds: where it has the most population of any alliance and 3+ villages. */
function suggestHeld(w: WorldIndex, tag: string) {
  const out: [string, number][] = [];
  w.regStats.forEach((s, r) => {
    const me = s.by.get(tag); if (!me || me.n < 3) return;
    for (const [t, x] of s.by) if (t && t !== tag && x.pop > me.pop) return;
    out.push([w.names[r], me.pop / s.pop]);
  });
  return out.sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
/** which alliances mention each region, for clash warnings */
function planIndex(plan: Plan): Idx {
  const m: Idx = new Map(), add = (rn: string, tag: string, st: string) => { if (!rn) return; if (!m.has(rn)) m.set(rn, []); m.get(rn)!.push({ tag, st }); };
  for (const a of plan.alliances) {
    if (a.kind === 'enemy') { for (const r of a.taken) add(r, a.tag, 'enemy, holds'); continue; }
    for (const r of a.taken) add(r, a.tag, 'taken');
    for (const t of a.teams) add(t.region, a.tag, 'settling' + (t.name ? ' · ' + t.name : ''));
    a.planned.forEach((p, i) => add(p.region, a.tag, 'planned #' + (i + 1)));
  }
  return m;
}
function planText(plan: Plan) {
  const L: string[] = [];
  for (const a of plan.alliances.filter(a => a.kind === 'enemy')) L.push(`[${a.tag}] enemy, holds: ${a.taken.join(', ') || '—'}` + (a.notes ? `\nNotes: ${a.notes}` : ''), '');
  for (const a of plan.alliances) {
    if (a.kind === 'enemy') continue;
    L.push(`[${a.tag}]`);
    if (a.teams.length) L.push('Settling now: ' + a.teams.map(t => `${t.name} → ${t.region || '(not set)'}`).join(' · '));
    if (a.taken.length) L.push('Taken: ' + a.taken.join(', '));
    if (a.planned.length) L.push('Planned next: ' + a.planned.map((p, i) => `${i + 1}. ${p.region}${p.team ? ` (${p.team})` : ''}`).join(', '));
    if (a.notes) L.push('Notes: ' + a.notes);
    L.push('');
  }
  return L.join('\n').trim();
}

export function PlansTab() {
  const w = useWorld(), plan = useApp(s => s.plan), ps = usePlanSync();
  const ed = ps.editor, dirty = isDirty(plan, ps), idx = useMemo(() => planIndex(plan), [plan]);
  const [kind, setKind] = useState<'friend' | 'enemy'>('friend'), [tag, setTag] = useState(''), [tokOpen, setTokOpen] = useState(false);
  const regions = useMemo(() => [...w.names].sort((a, b) => a.localeCompare(b)), [w]);
  const allyTags = useMemo(() => w.allies.filter(a => a.tag).map(a => a.tag), [w]);

  // ask before leaving with unsaved changes
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  const addAlliance = () => {
    const t = tag.trim(), real = w.allies.find(x => x.tag && x.tag.toLowerCase() === t.toLowerCase());
    if (!real) { usePlanSync.setState({ msg: { text: t ? `No alliance tagged “${t}” in today's map.sql.` : 'Type an alliance tag first.', kind: 'err' } }); return; }
    if (plan.alliances.some(x => x.tag === real.tag)) { usePlanSync.setState({ msg: { text: `${real.tag} is already in the plan.`, kind: 'warn' } }); return; }
    const held = kind === 'enemy' ? suggestHeld(w, real.tag) : [];
    editPlan(p => p.alliances.push({ tag: real.tag, kind, color: defaultColor(real.tag, kind, p.alliances), teams: [], taken: held, planned: [], notes: '' }));
    setTag('');
    usePlanSync.setState({ msg: { text: kind === 'enemy' ? `Added enemy ${real.tag} with ${plural(held.length, 'region')} where it has the most population (3+ villages). map.sql can't show real control, so check the list.` : '', kind: '' } });
  };

  const clash = [...idx].filter(([, l]) => new Set(l.map(o => o.tag)).size > 1).sort((a, b) => a[0].localeCompare(b[0]));
  const fr = plan.alliances.map((a, ai) => [a, ai] as const).filter(([a]) => a.kind !== 'enemy');
  const en = plan.alliances.map((a, ai) => [a, ai] as const).filter(([a]) => a.kind === 'enemy');
  const m = ps.msg;

  return (
    <Stack gap="md" p="md" maw={1400} mx="auto">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Group gap="sm" align="baseline">
          <Title order={2}>Alliance plans</Title>
          {ps.loadedText !== null && <Text fz="sm" c="dimmed">
            {plan.updated ? `Last saved ${plan.updated.replace('T', ' ').slice(0, 16)} UTC` : 'Nothing saved yet'}
            {dirty && <Text span c="orange" inherit> · unsaved changes</Text>}{!ed && ' · view only'}
          </Text>}
        </Group>
        <Group gap={6} wrap="wrap">
          {ed && <>
            <Select size="xs" w={110} value={kind} onChange={v => setKind(v === 'enemy' ? 'enemy' : 'friend')} allowDeselect={false}
              data={[{ value: 'friend', label: 'Friendly' }, { value: 'enemy', label: 'Enemy' }]}
              title="Friendly: full plan with teams. Enemy: list of regions they hold, prefilled from map.sql." />
            <Autocomplete size="xs" w={190} placeholder="Add alliance (tag)…" data={allyTags} limit={30} value={tag} onChange={setTag}
              onKeyDown={e => { if (e.key === 'Enter') addAlliance(); }} />
            <Button size="xs" variant="default" onClick={addAlliance}>Add</Button>
            <Button size="xs" variant="subtle" color="red" disabled={!dirty} onClick={discardChanges}>Discard changes</Button>
            <Button size="xs" disabled={!dirty} loading={ps.saving} onClick={() => savePlan(false)}>Save for everyone</Button>
          </>}
          <Tooltip label="Copy the whole plan as text, e.g. to paste into Discord"><Button size="xs" variant="default" leftSection={<IconCopy size={14} />} onClick={() => copyText(planText(plan), 'Plan copied')}>Copy as text</Button></Tooltip>
          <Tooltip label="Load the latest saved plan"><Button size="xs" variant="default" leftSection={<IconRefresh size={14} />}
            onClick={() => (dirty ? usePlanSync.setState({ msg: { text: 'You have unsaved changes.', kind: 'warn', conflict: 'reload' } }) : loadPlan(false))}>Reload</Button></Tooltip>
          <Button size="xs" variant={ed ? 'light' : 'default'} leftSection={ed ? <IconCheck size={14} /> : <IconKey size={14} />} onClick={() => setTokOpen(o => !o)}>Editor access</Button>
        </Group>
      </Group>

      {m.text && (
        <Alert color={m.kind === 'err' ? 'red' : m.kind === 'warn' ? 'orange' : m.kind === 'ok' ? 'green' : 'gray'} withCloseButton onClose={() => usePlanSync.setState({ msg: { text: '', kind: '' } })} p="xs">
          <Group gap="sm">
            <Text fz="sm">{m.text}</Text>
            {m.conflict === 'save' && <>
              <Button size="compact-xs" variant="default" onClick={reloadDropping}>Load their version (drop my changes)</Button>
              <Button size="compact-xs" color="red" onClick={() => savePlan(true)}>Overwrite with mine</Button>
            </>}
            {m.conflict === 'reload' && <Button size="compact-xs" variant="default" onClick={reloadDropping}>Reload anyway (drop them)</Button>}
          </Group>
        </Alert>
      )}

      <Collapse expanded={tokOpen}><TokenBox onClose={() => setTokOpen(false)} /></Collapse>

      <AutoChanges plan={plan} />
      {clash.length > 0 && (
        <Alert color="orange" title="Regions in more than one alliance's plan" p="xs">
          <Stack gap={2}>{clash.map(([rn, l]) => (
            <Text key={rn} fz="sm"><RLink rn={rn} />: {l.map((o, i) => <span key={i}>{i ? ', ' : ''}{o.tag} <Text span c="dimmed" inherit>({o.st})</Text></span>)}</Text>
          ))}</Stack>
        </Alert>
      )}

      {ps.loadedText !== null && !plan.alliances.length && (
        <Text c="dimmed">No alliances in the plan yet.{ed ? ' Add one with the box above.' : ' Leaders can add them with Editor access.'}</Text>
      )}
      {fr.some(([a]) => a.taken.length) && <FrontLine />}
      {fr.length > 0 && <Title order={3}>Friendly alliances</Title>}
      {fr.map(([a, ai]) => <AllianceCard key={a.tag} a={a} ai={ai} ed={ed} idx={idx} regions={regions} />)}
      {en.length > 0 && <Title order={3}>Enemy alliances</Title>}
      {en.map(([a, ai]) => <AllianceCard key={a.tag} a={a} ai={ai} ed={ed} idx={idx} regions={regions} />)}
    </Stack>
  );
}

/** what the nightly job changed: the newest day, older days on request */
function AutoChanges({ plan }: { plan: Plan }) {
  const [all, setAll] = useState(false), l = plan.changes ?? [], days = [...new Set(l.map(c => c.day))];
  return (
    <Box fz="sm">
      <Text fz="sm" c="dimmed">Regions are added and removed automatically once a day when they change hands on the map. Changes made here by hand stay until then.</Text>
      {(all ? days : days.slice(0, 1)).map(d => (
        <Text key={d} fz="sm"><b>{dayOf(d)}</b>: {l.filter(c => c.day === d).map((c, i) => <span key={c.region}>{i ? ' · ' : ''}<RLink rn={c.region} /> {c.from || 'nobody'} → {c.to || 'nobody'}</span>)}</Text>
      ))}
      {days.length > 1 && <Button size="compact-xs" variant="subtle" onClick={() => setAll(o => !o)}>{all ? 'Only the newest' : `Show ${plural(days.length - 1, 'older day')}`}</Button>}
    </Box>
  );
}

function TokenBox({ onClose }: { onClose: () => void }) {
  const [tk, setTk] = useState(''), [note, setNote] = useState(token() ? 'A token is saved in this browser.' : ''), [busy, setBusy] = useState(false);
  const use = async () => {
    const t = tk.trim(); if (!t) return;
    setBusy(true); setNote('Checking token…');
    try { await saveToken(t); setTk(''); onClose(); usePlanSync.setState({ msg: { text: 'Editor access on. Changes are only shared once you press “Save for everyone”.', kind: 'ok' } }); }
    catch (e) { setNote((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <Card withBorder p="md">
      <Text fw={600}>Editor access</Text>
      <Text fz="sm" c="dimmed">Anyone can view the plans. Saving writes <Code>plans.json</Code> into the GitHub repo, so editors need a GitHub token with write access to it. The token stays in this browser only.</Text>
      <List fz="sm" mt={6} type="ordered">
        <List.Item>Repo owner: <Anchor href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener" fz="sm">create a fine-grained token</Anchor> → Repository access: only <b>RokSkrbec/travian-map</b> → Permissions: <b>Contents: Read and write</b>.</List.Item>
        <List.Item>Other leaders: be added as a collaborator on the repo, then create a <Anchor href="https://github.com/settings/tokens/new?scopes=public_repo&description=Travian%20plans" target="_blank" rel="noopener" fz="sm">classic token</Anchor> with the <b>public_repo</b> scope (fine-grained tokens can't write to someone else's personal repo).</List.Item>
      </List>
      <Group gap={6} mt="sm">
        <PasswordInput size="xs" w={320} placeholder="Paste token (github_pat_… or ghp_…)" autoComplete="off" value={tk} onChange={e => setTk(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') use(); }} />
        <Button size="xs" loading={busy} onClick={use}>Use token</Button>
        <Button size="xs" variant="subtle" color="red" onClick={() => { removeToken(); setNote('Token removed. This browser is view-only now.'); }}>Remove token</Button>
        <Button size="xs" variant="default" onClick={onClose}>Close</Button>
      </Group>
      {note && <Text fz="xs" c="dimmed" mt={6}>{note}</Text>}
    </Card>
  );
}

/** tag: today's tag (for the numbers); self: the tag in the plan (for the clash list) */
function StatCells({ tag, self, rn, idx }: { tag: string; self: string; rn: string; idx: Idx }) {
  const w = useWorld(), r = w.nameIdx.get(rn);
  if (r == null) return <Table.Td colSpan={6} />;
  const s = w.regStats[r], me = s.by.get(tag) ?? { n: 0, pop: 0, vp: 0 }, sh = s.pop ? me.pop / s.pop : 0;
  let rv: { tag: string; n: number; pop: number } | null = null;
  for (const [t, x] of s.by) if (t && t !== tag && (!rv || x.pop > rv.pop)) rv = { tag: t, ...x };
  const others = (idx.get(rn) ?? []).filter(o => o.tag !== self);
  return <>
    <Table.Td ta="right">{me.n} / {s.n}</Table.Td>
    <Table.Td ta="right">{fmt(me.pop)}</Table.Td>
    <Table.Td ta="right">{me.vp ? fmt(me.vp) : ''}</Table.Td>
    <Table.Td><Group gap={6} wrap="nowrap"><Progress value={sh * 100} w={60} size="sm" />{Math.round(sh * 100)}%</Group></Table.Td>
    <Table.Td>{rv ? <>{rv.tag} <Text span c="dimmed" fz="xs">{rv.n} vill. · {fmt(rv.pop)} pop</Text></> : <Text span c="dimmed">—</Text>}</Table.Td>
    <Table.Td>{others.length > 0 && <Text span c="orange" fz="xs">⚠ {others.map(o => `${o.tag} (${o.st})`).join(', ')}</Text>}</Table.Td>
  </>;
}
const StatTh = ({ who = 'Our' }: { who?: string }) => <>
  <Table.Th ta="right" title="Villages of this alliance / all villages in the region">Villages</Table.Th>
  <Table.Th ta="right">{who} pop.</Table.Th><Table.Th ta="right">{who} VP</Table.Th>
  <Table.Th title="This alliance's share of the region's population">Pop. share</Table.Th>
  <Table.Th>Strongest other alliance</Table.Th><Table.Th>Also in plans of</Table.Th>
</>;
const PTable = ({ head, children }: { head: ReactNode; children: ReactNode }) => (
  <Table.ScrollContainer minWidth={700}>
    <Table striped fz="sm" verticalSpacing={4} withTableBorder tabularNums>
      <Table.Thead><Table.Tr>{head}</Table.Tr></Table.Thead>
      <Table.Tbody>{children}</Table.Tbody>
    </Table>
  </Table.ScrollContainer>
);
const Sec = ({ title, note }: { title: string; note?: string }) => (
  <Group gap={8} mt="md" mb={6} align="baseline"><Text fw={600}>{title}</Text>{note && <Text fz="xs" c="dimmed">{note}</Text>}</Group>
);

function RegionAdd({ regions, placeholder, onPick }: { regions: string[]; placeholder: string; onPick: (rn: string) => void }) {
  return <Select size="xs" w={260} mt={6} searchable placeholder={placeholder} data={regions} value={null} onChange={v => v && onPick(v)} limit={200} comboboxProps={{ withinPortal: true }} />;
}

function AllianceCard({ a, ai, ed, idx, regions }: { a: PlanAlliance; ai: number; ed: boolean; idx: Idx; regions: string[] }) {
  const w = useWorld(), plan = useApp(s => s.plan), { now, fate } = useNowTag(w, a.tag), info = w.allyByTag.get(now), en = a.kind === 'enemy';
  const [confirmDel, setConfirmDel] = useState(false), [newTeam, setNewTeam] = useState('');
  const same = plan.alliances.map((x, j) => [x, j] as const).filter(([x]) => x.kind === a.kind).map(([, j]) => j), k = same.indexOf(ai);
  const edit = (f: (x: PlanAlliance, p: Plan) => void) => editPlan(p => f(p.alliances[ai], p));
  const addTeam = () => {
    const n = newTeam.trim();
    if (!n || a.teams.some(x => x.name.toLowerCase() === n.toLowerCase())) return;
    edit(x => x.teams.push({ name: n, region: '' })); setNewTeam('');
  };
  const miss = en && ed ? suggestHeld(w, now).filter(r => !a.taken.includes(r)) : [];
  const Del = ({ onClick, title = 'Remove' }: { onClick: () => void; title?: string }) => <ActionIcon size="sm" variant="subtle" color="red" title={title} onClick={onClick}><IconX size={14} /></ActionIcon>;

  const takenTable = (
    <PTable head={<><Table.Th>Region</Table.Th><StatTh who={en ? 'Their' : 'Our'} />{ed && <Table.Th />}</>}>
      {a.taken.map((rn, i) => (
        <Table.Tr key={rn}><Table.Td><RLink rn={rn} /></Table.Td><StatCells tag={now} self={a.tag} rn={rn} idx={idx} />
          {ed && <Table.Td><Del onClick={() => edit(x => { x.taken.splice(i, 1); })} /></Table.Td>}</Table.Tr>
      ))}
    </PTable>
  );

  return (
    <Card withBorder padding="md" style={en ? { borderLeft: `4px solid ${a.color}` } : undefined}>
      <Group gap="sm" wrap="wrap">
        {ed ? <ColorInput size="xs" w={120} value={a.color} format="hex" title={`Alliance colour (${a.color})`}
          onChangeEnd={v => /^#[0-9a-f]{6}$/i.test(v) && edit(x => { x.color = v.toLowerCase(); })} />
          : <Box w={16} h={16} style={{ background: swatchCss(a.color, en ? 'enemy' : 'taken'), borderRadius: 3 }} title={a.color} />}
        <Title order={3}>{a.tag}</Title>
        {now !== a.tag && <Badge variant="light" color="blue" tt="none" title={`The alliance's players moved to ${now} on ${fate ? dayOf(fate.day) : 'a later day'}: the numbers below are for ${now}`}>now {now}</Badge>}
        {ed && now !== a.tag && <Button size="compact-xs" variant="light" title={`Change this plan's tag to ${now} (then save)`} onClick={() => edit(x => { x.tag = now; })}>Use {now}</Button>}
        {en && <Badge color="red" variant="light">enemy</Badge>}
        <Text fz="sm" c="dimmed">{info ? `${info.players.size} players · ${info.n} villages · ${fmt(info.pop)} pop · ${fmt(w.allyVP.get(now) || 0)} VP` : fate?.kind === 'merge' ? `merged into ${w.allyCanon(fate.to)} on ${dayOf(fate.day)}` : "not in today's map.sql (renamed or disbanded?)"}</Text>
        {ed && <Group gap={4} ml="auto">
          {k > 0 && <ActionIcon variant="default" title="Move up" onClick={() => editPlan(p => swap(p.alliances, ai, same[k - 1]))}><IconArrowUp size={14} /></ActionIcon>}
          {k < same.length - 1 && <ActionIcon variant="default" title="Move down" onClick={() => editPlan(p => swap(p.alliances, ai, same[k + 1]))}><IconArrowDown size={14} /></ActionIcon>}
          <Button size="xs" variant="default" title="Switch between friendly and enemy"
            onClick={() => edit(x => { x.kind = en ? 'friend' : 'enemy'; if (x.kind === 'enemy' && !x.taken.length) x.taken = suggestHeld(w, now); })}>{en ? 'Make friendly' : 'Make enemy'}</Button>
          <Button size="xs" variant={confirmDel ? 'filled' : 'subtle'} color="red" onBlur={() => setConfirmDel(false)}
            onClick={() => (confirmDel ? editPlan(p => { p.alliances.splice(ai, 1); }) : setConfirmDel(true))}>{confirmDel ? 'Click again to remove' : 'Remove alliance'}</Button>
        </Group>}
      </Group>

      {en ? <>
        <Sec title="Regions they hold" note="updated once a day from the map; edit as needed" />
        {a.taken.length ? takenTable : <Text fz="sm" c="dimmed">None listed.</Text>}
        {ed && <Group gap={6} align="flex-end">
          <RegionAdd regions={regions} placeholder="+ Add region they hold…" onPick={rn => edit(x => { if (!x.taken.includes(rn)) x.taken.push(rn); })} />
          {miss.length > 0 && <Button size="xs" variant="light" title={miss.join(', ')} onClick={() => edit(x => { for (const r of miss) if (!x.taken.includes(r)) x.taken.push(r); })}>Add {miss.length} more suggested from map.sql</Button>}
        </Group>}
      </> : <>
        <Sec title="Teams" />
        <Group gap={6}>
          {!a.teams.length && !ed && <Text fz="sm" c="dimmed">No teams.</Text>}
          {a.teams.map((t, ti) => ed
            ? <TeamName key={ti} name={t.name} taken={a.teams.filter((_, j) => j !== ti).map(x => x.name.toLowerCase())}
              onRename={n => edit(x => { const old = x.teams[ti].name; x.teams[ti].name = n; x.planned.forEach(p => { if (p.team === old) p.team = n; }); })}
              onRemove={() => edit(x => { const n = x.teams[ti].name; x.teams.splice(ti, 1); x.planned.forEach(p => { if (p.team === n) p.team = ''; }); })} />
            : <Pill key={ti}>{t.name}</Pill>)}
          {ed && <><TextInput size="xs" w={170} placeholder="New team (e.g. North)" value={newTeam} onChange={e => setNewTeam(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter') addTeam(); }} />
            <Button size="xs" variant="default" onClick={addTeam}>Add team</Button></>}
        </Group>

        <Sec title="Settling now" note="the region each team should settle next" />
        {a.teams.length ? (
          <PTable head={<><Table.Th>Team</Table.Th><Table.Th>Region</Table.Th><StatTh /></>}>
            {a.teams.map((t, ti) => (
              <Table.Tr key={ti}>
                <Table.Td>{t.name}</Table.Td>
                <Table.Td>{ed
                  ? <Group gap={4} wrap="nowrap"><Select size="xs" w={200} searchable clearable placeholder="— choose region —" data={regions} value={t.region || null}
                    onChange={v => edit(x => { x.teams[ti].region = v ?? ''; })} comboboxProps={{ withinPortal: true }} />{t.region && <RLink rn={t.region} arrow />}</Group>
                  : <RLink rn={t.region} />}</Table.Td>
                {t.region ? <StatCells tag={now} self={a.tag} rn={t.region} idx={idx} /> : <Table.Td colSpan={6} />}
              </Table.Tr>
            ))}
          </PTable>
        ) : <Text fz="sm" c="dimmed">{ed ? 'Add a team above, then pick the region it should settle.' : 'No teams yet.'}</Text>}

        <Sec title="Taken" note="regions already claimed" />
        {a.taken.length ? takenTable : <Text fz="sm" c="dimmed">None yet.</Text>}
        {ed && <RegionAdd regions={regions} placeholder="+ Add taken region…" onPick={rn => edit(x => { if (!x.taken.includes(rn)) x.taken.push(rn); x.planned = x.planned.filter(p => p.region !== rn); })} />}

        <Sec title="Planned next" note="in order" />
        {a.planned.length ? (
          <PTable head={<><Table.Th>#</Table.Th><Table.Th>Region</Table.Th><Table.Th>Team</Table.Th><StatTh />{ed && <Table.Th />}</>}>
            {a.planned.map((p, i) => (
              <Table.Tr key={p.region}>
                <Table.Td>{i + 1}</Table.Td>
                <Table.Td><RLink rn={p.region} /></Table.Td>
                <Table.Td>{ed
                  ? <Select size="xs" w={140} clearable placeholder="— any team —" data={a.teams.map(t => t.name)} value={p.team || null} onChange={v => edit(x => { x.planned[i].team = v ?? ''; })} comboboxProps={{ withinPortal: true }} />
                  : p.team || <Text span c="dimmed">any</Text>}</Table.Td>
                <StatCells tag={now} self={a.tag} rn={p.region} idx={idx} />
                {ed && <Table.Td><Group gap={2} wrap="nowrap">
                  {i > 0 && <ActionIcon size="sm" variant="subtle" title="Move up" onClick={() => edit(x => swap(x.planned, i, i - 1))}><IconArrowUp size={14} /></ActionIcon>}
                  {i < a.planned.length - 1 && <ActionIcon size="sm" variant="subtle" title="Move down" onClick={() => edit(x => swap(x.planned, i, i + 1))}><IconArrowDown size={14} /></ActionIcon>}
                  <Button size="compact-xs" variant="light" title="Mark as taken" onClick={() => edit(x => { const rn = x.planned[i].region; x.planned.splice(i, 1); if (!x.taken.includes(rn)) x.taken.push(rn); })}>✓ taken</Button>
                  <Del onClick={() => edit(x => { x.planned.splice(i, 1); })} />
                </Group></Table.Td>}
              </Table.Tr>
            ))}
          </PTable>
        ) : <Text fz="sm" c="dimmed">Nothing planned yet.</Text>}
        {ed && <RegionAdd regions={regions} placeholder="+ Add planned region…" onPick={rn => edit(x => { if (!x.planned.some(p => p.region === rn)) x.planned.push({ region: rn, team: '' }); })} />}
      </>}

      <Sec title="Notes" />
      {ed ? <NotesBox value={a.notes} placeholder={en ? 'Strength, activity, diplomacy…' : 'Anything the teams should know'} onChange={v => edit(x => { x.notes = v; })} />
        : a.notes ? <Text fz="sm" style={{ whiteSpace: 'pre-wrap' }}>{a.notes}</Text> : <Text fz="sm" c="dimmed">—</Text>}
    </Card>
  );
}

/** a team name that can be renamed in place; a clash with another team's name is refused */
function TeamName({ name, taken, onRename, onRemove }: { name: string; taken: string[]; onRename: (n: string) => void; onRemove: () => void }) {
  const [v, setV] = useState(name);
  useEffect(() => setV(name), [name]);
  const commit = () => { const n = v.trim(); if (!n || taken.includes(n.toLowerCase())) setV(name); else if (n !== name) onRename(n); };
  return (
    <TextInput size="xs" w={Math.max(90, v.length * 8 + 40)} value={v} title="Rename team" onChange={e => setV(e.currentTarget.value)} onBlur={commit}
      onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      rightSection={<ActionIcon size="xs" variant="subtle" color="red" title="Remove team" onClick={onRemove}><IconX size={12} /></ActionIcon>} />
  );
}
/** notes are saved when the box loses focus, so typing doesn't rebuild the plan on every key */
function NotesBox({ value, placeholder, onChange }: { value: string; placeholder: string; onChange: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return <Textarea autosize minRows={2} maxRows={10} placeholder={placeholder} value={v} onChange={e => setV(e.currentTarget.value)} onBlur={() => v !== value && onChange(v)} />;
}
