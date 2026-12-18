import { modals } from '@mantine/modals';

/** A confirm dialog in place of window.confirm(): resolves to true or false. */
export const askConfirm = (text: string, { title = 'Are you sure?', ok = 'OK', danger = true } = {}) =>
  new Promise<boolean>(resolve => {
    modals.openConfirmModal({
      title,
      children: text,
      labels: { confirm: ok, cancel: 'Cancel' },
      confirmProps: { color: danger ? 'red' : undefined },
      onConfirm: () => resolve(true),
      onCancel: () => resolve(false),
      onClose: () => resolve(false),
    });
  });
