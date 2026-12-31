// Which reminders are on, a test, and connecting a phone.
import { Button, Group, NumberInput, Stack, Switch, Text } from '@mantine/core';
import { useState } from 'react';
import { useStored } from '../../data/storage';
import { testHere } from '../../reminders/local';
import { PhoneCard } from '../../reminders/PhoneCard';
import { permission } from '../../reminders/push';
import { loadDash } from './reminders';
import { Section } from './Section';

export function RemindersSection({ phone }: { phone: boolean }) {
  const [d] = useStored('dash', loadDash), on = [d.remind && 'celebrations', d.work && 'buildings', d.train && 'troop queues'].filter(Boolean);
  return <Section id="remind" title="Reminders" line={on.length ? `On for ${on.join(', ')}` : 'Turned off'}><Reminders phone={phone} /></Section>;
}

function Reminders({ phone }: { phone: boolean }) {
  const [d, setD] = useStored('dash', loadDash), [out, setOut] = useState(''), perm = permission();
  const sw = (k: 'remind' | 'work' | 'train', label: string) => <Switch size="sm" label={label} checked={d[k]} onChange={e => { const on = e.currentTarget.checked; setD(s => ({ ...s, [k]: on })); }} />;
  return (
    <Stack gap="sm">
      <Group gap="sm">{sw('remind', 'Celebration ends')}
        {d.remind && <Group gap={6}><NumberInput size="xs" w={64} min={0} max={120} aria-label="Minutes before the end" value={d.lead} onChange={x => { const lead = Math.max(0, Math.min(120, Math.round(+x || 0))); setD(s => ({ ...s, lead })); }} /><Text fz="sm">min before</Text></Group>}</Group>
      {sw('work', 'Building is done')}
      {sw('train', 'Troop queue is empty')}
      <Text fz="xs" c="dimmed">Attack sends are ticked in the schedule under Tools, Attack timing{phone ? ' on the computer' : ''}.</Text>
      {phone ? <Text fz="sm" c="dimmed">Notifications for this phone are turned on and tested under Timers.</Text> : <>
      <Group gap="xs"><Button variant="default" onClick={() => { testHere().then(setOut); }}>{perm === 'default' ? 'Turn on notifications' : 'Test on this computer'}</Button>
        <Text fz="xs" c="dimmed">{perm === 'granted' ? 'System notification and sound' : perm === 'denied' ? 'Popup in the page and sound only: notifications are blocked for this site' : 'Popup in the page and sound'} while TravAtlas is open; all are listed under Notifications</Text></Group>
      {out && <Text fz="xs">{out}</Text>}
      <PhoneCard /></>}
    </Stack>
  );
}
