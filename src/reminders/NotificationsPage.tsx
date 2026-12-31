// The notification center: every reminder of the last 30 days, newest first, also the ones that came while TravAtlas was closed.
import { Alert, Button, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { PAGES } from '../app/pages';
import { set, setPage } from '../app/store';
import { Page } from '../components/Page';
import { worldLabel } from '../data/world';
import { useWorld } from '../data/worldIndex';
import { askConfirm } from '../lib/confirm';
import { clearAll, useHistory, type Note } from './history';
import { testHere } from './local';
import { NoteList } from './NoteList';
import { permission } from './push';

export function NotificationsPage() {
  const w = useWorld(), all = useHistory(), [out, setOut] = useState(''), perm = permission();
  const there = all.filter(x => !x.gone);
  const world = (x: Note) => (x.world && x.world !== w.info.id ? w.worlds.find(i => i.id === x.world) : undefined);
  const go = (x: Note) => { const o = world(x); if (o) location.href = `${location.pathname}?w=${encodeURIComponent(o.id)}#${x.tab ?? 'home'}`; else if (x.tab) set({ page: x.tab }); };
  const clear = async () => { if (await askConfirm(`Clear all ${there.length} notifications from the history? Your timers and reminders stay.`, { title: 'Clear history', ok: 'Clear' })) await clearAll().catch(() => {}); };
  const test = () => { testHere().then(setOut).catch(() => {}); };
  return (
    <Page title="Notifications" note="the reminders of the last 30 days · kept in this browser only" maw={900} right={<>
      <Button size="xs" variant="default" onClick={() => setPage('reminders')}>Reminder settings</Button>
      <Button size="xs" variant="default" disabled={!there.length} onClick={() => { void clear(); }}>Clear history</Button></>}>
      <Stack gap="md">
        {perm !== 'granted' && <Alert color="orange" title={perm === 'denied' ? 'System notifications are blocked' : perm === 'none' ? 'This browser has no system notifications' : 'System notifications are off'}>
          <Text fz="sm">Until they are on, reminders show as a popup in this page, which you only see while TravAtlas is in front.{perm === 'denied' && ' Allow them for this site with the icon left of the address.'}</Text>
          {perm === 'default' && <Button size="xs" mt="xs" onClick={test}>Turn on notifications</Button>}</Alert>}
        {out && <Text fz="sm">{out}</Text>}
        <NoteList all={all} worldOf={x => { const o = world(x); return o && worldLabel(o); }} goesTo={x => (x.tab && x.id !== 'test' ? { name: PAGES[x.tab], go: () => go(x) } : undefined)} late="Not announced: TravAtlas was closed" />
      </Stack>
    </Page>
  );
}
