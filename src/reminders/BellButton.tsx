// The bell in the top bar: how many reminders are new, and the way to the Notifications page.
import { ActionIcon, Indicator, Tooltip } from '@mantine/core';
import { IconBell } from '@tabler/icons-react';
import { setPage } from '../app/store';
import { unreadOf, useHistory } from './history';

export function BellButton() {
  const n = unreadOf(useHistory()), label = n ? `Notifications, ${n} new` : 'Notifications';
  return (
    <Tooltip label={label}><Indicator label={n > 99 ? '99+' : n} size={16} disabled={!n} color="red" offset={3}>
      <ActionIcon variant="default" size="md" aria-label={label} onClick={() => setPage('notifications')}><IconBell size={16} /></ActionIcon></Indicator></Tooltip>
  );
}
