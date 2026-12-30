// The map: sidebar with filters, the map, and a right-hand panel (players & villages or alliance plans).
import { Box, Button, Group, Text } from '@mantine/core';
import { IconListDetails, IconMap2 } from '@tabler/icons-react';
import { useMemo } from 'react';
import { set, useApp } from '../app/store';
import { useWorld } from '../data/worldIndex';
import { useAttackLayer } from '../features/attacks/layer';
import { useTradeLayer } from '../features/trade/layer';
import { MapCanvas } from './MapCanvas';
import { PlansPanel, ResultsPanel } from './MapPanels';
import type { MapLayer } from './render';
import { Sidebar } from './Sidebar';
import { MapDataContext, useMapData } from './useMapData';

export function MapView({ onDrawn }: { onDrawn: () => void }) {
  const w = useWorld(), data = useMapData(w);
  const panel = useApp(s => s.panel);
  const trade = useTradeLayer(), attack = useAttackLayer();
  const layers = useMemo(() => [trade, attack].filter((l): l is MapLayer => !!l), [trade, attack]);
  return (
    <MapDataContext value={data}>
      <Box style={{ display: 'flex', height: '100%', minHeight: 0 }}>
        <Box w={320} style={{ flex: 'none', borderRight: '1px solid var(--mantine-color-default-border)', minHeight: 0 }}>
          <Sidebar />
        </Box>
        <Box pos="relative" style={{ flex: 1, minWidth: 0 }}>
          <MapCanvas layers={layers} onDrawn={onDrawn} />
          {!panel && (
            <Group gap={6} pos="absolute" top={10} right={10} style={{ zIndex: 4 }}>
              {w.plans && <Button size="xs" variant="default" leftSection={<IconMap2 size={14} />} onClick={() => set({ panel: 'ap' })}>Alliance plans</Button>}
              <Button size="xs" variant="default" leftSection={<IconListDetails size={14} />} onClick={() => set({ panel: 'res' })}>Players &amp; villages</Button>
            </Group>
          )}
          <Text pos="absolute" bottom={8} left={10} fz={11} c="dimmed" style={{ pointerEvents: 'none', zIndex: 3, textShadow: '0 0 3px var(--mantine-color-body)' }}>
            Scroll to zoom · drag to pan · click a region to highlight it · hover a village for details, click it (zoomed in) for its player · gold ring = victory points (zoomed in)
          </Text>
        </Box>
        {panel && (
          <Box w={panel === 'res' ? 520 : 360} style={{ flex: 'none', borderLeft: '1px solid var(--mantine-color-default-border)', minHeight: 0 }}>
            {panel === 'res' ? <ResultsPanel /> : <PlansPanel />}
          </Box>
        )}
      </Box>
    </MapDataContext>
  );
}
