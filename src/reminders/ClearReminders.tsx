// "Clear all" above the reminder popups, shown when there are two or more. Other messages (top centre) are left alone.
import { Button, Portal } from '@mantine/core';
import { notificationsStore, updateNotificationsState, useNotifications, type NotificationData } from '@mantine/notifications';
import { IconX } from '@tabler/icons-react';

/** where the reminder popups are; app.css moves them down while the button shows */
export const CORNER = 'top-right';
const isReminder = (n: NotificationData) => n.position === CORNER;

export function ClearReminders() {
  const { notifications: shown, queue } = useNotifications(), n = [...shown, ...queue].filter(isReminder).length;
  if (n < 2) return null;
  return (
    <Portal>
      <Button className="clear-reminders" size="xs" variant="default" leftSection={<IconX size={14} />}
        onClick={() => updateNotificationsState(notificationsStore, l => l.filter(x => !isReminder(x)))}>Clear all ({n})</Button>
    </Portal>
  );
}
