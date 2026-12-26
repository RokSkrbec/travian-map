// A region name that opens the region on the map.
import { Anchor, Text } from '@mantine/core';
import { gotoRegion } from '../../app/store';
import { useWorld } from '../../data/worldIndex';

export function RLink({ rn, arrow }: { rn: string; arrow?: boolean }) {
  const w = useWorld();
  if (!rn) return <Text span c="dimmed">—</Text>;
  return <Anchor component="button" type="button" fz="inherit" title="Show on the map" onClick={e => { e.stopPropagation(); gotoRegion(w, rn); }}>{arrow ? '↗' : rn}</Anchor>;
}
