import { notifications } from '@mantine/notifications';

/** Copy text and say so in a short notification (falls back to a prompt to copy from). */
export async function copyText(text: string, what = 'Copied to the clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    notifications.show({ message: what, color: 'green', autoClose: 1800 });
  } catch {
    window.prompt('Copy this:', text);
  }
}
/** Rows as tab-separated text, which pastes into spreadsheets. */
export const toTsv = (head: string[], rows: (string | number)[][]) =>
  [head, ...rows].map(r => r.map(c => String(c ?? '').replace(/[\t\n]/g, ' ')).join('\t')).join('\n');
