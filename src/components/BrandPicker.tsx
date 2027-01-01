// Picks the app's main colour; the whole app changes while you drag.
import { Box, Button, ColorPicker, Group, Stack, Text, TextInput } from '@mantine/core';
import { useState } from 'react';
import { setBrand, useBrand } from '../app/brand';
import { isColor } from '../lib/shades';
import { GREEN } from '../theme';

const OWN = GREEN[7], SWATCHES = [OWN, '#0c8599', '#1c7ed6', '#4263eb', '#7048e8', '#c2255c', '#e8590c', '#5c6f82'];

export function BrandPicker() {
  const color = useBrand(s => s.color), now = color ?? OWN, [typed, setTyped] = useState<string | null>(null);
  const put = (c: string, save: boolean) => { if (!isColor(c)) return; setTyped(null); setBrand(c.toLowerCase() === OWN ? null : c.toLowerCase(), save); };
  const type = (v: string) => { const c = '#' + v.trim().replace(/^#/, ''); if (isColor(c)) put(c, true); else setTyped(v); };
  return (
    <Stack gap="sm">
      <ColorPicker format="hex" value={now} onChange={c => put(c, false)} onChangeEnd={c => put(c, true)} swatches={SWATCHES} swatchesPerRow={8} fullWidth
        saturationLabel="Strength and brightness" hueLabel="Hue" />
      <Group gap="xs" align="flex-end">
        <TextInput label="Colour code" size="sm" w={130} value={typed ?? now} onChange={e => type(e.currentTarget.value)} onBlur={() => setTyped(null)} error={typed != null && typed.replace(/^#/, '').length >= 6} maxLength={7} spellCheck={false} />
        <Button size="sm" variant="default" disabled={!color} onClick={() => { setTyped(null); setBrand(null); }}>Back to green</Button>
      </Group>
      <Group gap={0} wrap="nowrap" aria-hidden>{Array.from({ length: 10 }, (_, i) => <Box key={i} h={18} flex={1} bg={`brand.${i}`} />)}</Group>
      <Text fz="sm" c="dimmed">The other shades are worked out from it. Light colours are darkened on buttons and links, so text stays readable.</Text>
    </Stack>
  );
}
