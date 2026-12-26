// Connecting a phone: turns the list on, shows the code and the QR picture, and says how the connection is.
import { Alert, Anchor, Button, Group, Stack, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { renderSVG } from 'uqr';
import { useWorld } from '../data/worldIndex';
import { askConfirm } from '../lib/confirm';
import { ago } from '../lib/format';
import { bridge } from './bridge';
import { SERVICE } from './config';
import { showCode } from './crypto';
import { disablePush, enablePush, pushOn, testPush } from './push';
import { connectMain, disconnect, offerCode, sync, useSync } from './sync';

export function PhoneCard() {
  const w = useWorld(), s = useSync(), [code, setCode] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [push, setPush] = useState(false);
  useEffect(() => { pushOn().then(setPush).catch(() => {}); }, [s?.secret]);
  useEffect(() => { if (!code) return; const t = setTimeout(() => setCode(''), 10 * 60000); return () => clearTimeout(t); }, [code]);
  if (!SERVICE) return null;
  const run = (f: () => Promise<unknown>) => async () => { setBusy(true); setMsg(''); try { await f(); } catch (e) { setMsg((e as Error).message); } setBusy(false); };
  const url = new URL('./app.html', location.href.split(/[?#]/)[0]).href;
  const add = run(async () => { connectMain(); bridge(w); await sync(); setCode(await offerCode()); });
  if (s && !s.main) return <Text fz="sm" c="dimmed">This browser is connected as a phone. The list comes from your computer.</Text>;
  return (
    <Stack gap="xs" align="flex-start">
      <Text fz="sm" c="dimmed">Get reminders on your phone and while TravAtlas is closed. Your timers and what the Dashboard shows then also go to the TravAtlas reminder service, encrypted in this browser first: it can see when a reminder is due, not what it says.</Text>
      {code ? <Group align="center" gap="lg">
        <div role="img" aria-label="QR code with the address for the phone" style={{ width: 150, height: 150, background: '#fff', padding: 6, borderRadius: 6 }} dangerouslySetInnerHTML={{ __html: renderSVG(`${url}#code=${code}`, { border: 1 }) }} />
        <div><Text fz="sm">1. Scan this with the phone, or open <Anchor href={url} target="_blank" fz="sm">{url.replace(/^https?:\/\//, '')}</Anchor></Text>
          <Text fz="sm">2. iPhone: Share → Add to Home Screen, open it from there and type the code.</Text>
          <Text fz="xl" fw={700} mt={6} style={{ letterSpacing: 1, fontVariantNumeric: 'tabular-nums' }}>{showCode(code)}</Text><Text fz="xs" c="dimmed">For one phone, good for 10 minutes. Don't share it: it shows your timers and villages.</Text></div>
      </Group> : null}
      <Group gap="xs">
        <Button loading={busy} onClick={add}>{code ? 'New code' : s ? 'Connect another phone' : 'Connect a phone'}</Button>
        {s && <Button variant="default" disabled={busy} onClick={run(async () => { if (push) { await disablePush(); setPush(false); } else { const r = await enablePush(true); setPush(r === 'on'); if (r === 'denied') throw new Error('Notifications are blocked for this site. Allow them with the icon left of the address.'); } })}>{push ? 'Stop reminders here when closed' : 'Remind here too when TravAtlas is closed'}</Button>}
        {s && <Button variant="default" disabled={busy} onClick={run(async () => { const n = await testPush(); setMsg(n ? `Sent a test to ${n} device${n > 1 ? 's' : ''}.` : 'No device has turned on notifications yet.'); })}>Test connected devices</Button>}
        {s && <Button variant="subtle" color="red" disabled={busy} onClick={run(async () => { if (await askConfirm('Disconnect every phone and delete the list at the reminder service? Your villages here stay.', { ok: 'Disconnect' })) { await disablePush().catch(() => {}); await disconnect(true); setCode(''); setPush(false); } })}>Disconnect all</Button>}
      </Group>
      {msg && <Text fz="xs">{msg}</Text>}
      {s && (s.err ? <Alert color="orange" p="xs">Not up to date: {s.err}.{s.ok ? ` Last time it worked: ${ago(s.ok)}.` : ''}</Alert> : s.ok ? <Text fz="xs" c="dimmed">Connected, last checked {ago(s.ok)}.</Text> : null)}
    </Stack>
  );
}
