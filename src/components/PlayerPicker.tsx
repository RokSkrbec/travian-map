// Pick a player by name, or by the coordinates of one of their villages.
import { Group, Select, Text } from '@mantine/core';
import { useMemo, useState } from 'react';
import { useWorld } from '../data/worldIndex';
import type { XY } from '../lib/xy';
import { XYInput } from './XYInput';

export function PlayerPicker({ onPick }: { onPick: (pid: number) => void }) {
  const w = useWorld(), [xy, setXY] = useState<XY | null>(null), at = xy && w.villageAt(xy.x, xy.y);
  const data = useMemo(() => {
    const m = new Map<number, { name: string; ally: string; n: number }>();
    for (const v of w.villages) if (v.pid !== 1) { const p = m.get(v.pid); if (p) p.n++; else m.set(v.pid, { name: v.player, ally: v.ally, n: 1 }); }
    return [...m].sort((a, b) => a[1].name.localeCompare(b[1].name)).map(([id, p]) => ({ value: String(id), label: `${p.name}${p.ally ? ` · ${p.ally}` : ''} (${p.n})` }));
  }, [w]);
  return (
    <Group gap="xs">
      <Select w={260} searchable limit={100} data={data} value={null} onChange={v => v && onPick(+v)} aria-label="Player" placeholder="Search your player name" nothingFoundMessage="No such player" />
      <Text fz="sm" c="dimmed">or a village of yours</Text>
      <XYInput value={xy} onChange={p => { setXY(p); const v = p && w.villageAt(p.x, p.y); if (v && v.pid !== 1) onPick(v.pid); }} />
      {xy && !(at && at.pid !== 1) && <Text fz="sm" c="orange">No player's village at {xy.x}|{xy.y}.</Text>}
    </Group>
  );
}
