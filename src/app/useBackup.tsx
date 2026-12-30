// Export and import of everything kept in this browser, as a JSON file.
import { notifications } from '@mantine/notifications';
import { useRef } from 'react';
import { askConfirm } from '../lib/confirm';
import { applyBackup, downloadBackup, readBackup } from './backup';

export function useBackup() {
  const file = useRef<HTMLInputElement>(null);
  const exp = () => { const n = downloadBackup(); notifications.show({ message: `Exported ${n} items`, color: 'green', autoClose: 2500 }); };
  const imp = async (f: File | undefined) => {
    if (!f) return;
    const r = readBackup(await f.text());
    if ('error' in r) { notifications.show({ title: 'Import failed', message: r.error, color: 'red' }); return; }
    const when = new Date(r.b.exported).toLocaleString();
    const ok = await askConfirm(`Import ${r.n} items exported on ${when} (worlds: ${r.worlds.join(', ') || 'none'})? Settings in the file replace the ones in this browser; anything not in the file stays. The page reloads afterwards.`,
      { title: 'Import settings', ok: 'Import', danger: false });
    if (!ok) return;
    if (!applyBackup(r.b)) { notifications.show({ title: 'Import failed', message: 'The browser refused to store the settings (storage full or blocked).', color: 'red' }); return; }
    location.reload();
  };
  const input = <input ref={file} type="file" accept=".json,application/json" aria-label="Settings file" hidden onChange={e => { void imp(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} />;
  return { exp, choose: () => file.current?.click(), input };
}
