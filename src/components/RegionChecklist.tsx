// A searchable checklist of regions: ticked first, then regions with a count (e.g. loaded oases), then the rest.
import { Box, Checkbox, Group, Text, TextInput } from '@mantine/core';
import { IconSearch } from '@tabler/icons-react';
import { useState } from 'react';
import { useWorld } from '../data/worldIndex';

interface Props {
  value: string[];
  onChange: (v: string[]) => void;
  counts?: Map<string, number>;   // '' = outside any region
  height?: number;
}

export function RegionChecklist({ value, onChange, counts = new Map(), height = 240 }: Props) {
  const w = useWorld(), [q, setQ] = useState(''), on = new Set(value), query = q.trim().toLowerCase();
  const list = [...new Set([...counts.keys(), ...w.names])].filter(r => r && (!query || r.toLowerCase().includes(query)))
    .sort((a, b) => +on.has(b) - +on.has(a) || (counts.get(b) || 0) - (counts.get(a) || 0) || a.localeCompare(b));
  if (counts.has('') && (!query || 'outside any region'.includes(query))) list.push('');
  const toggle = (r: string, v: boolean) => onChange(v ? [...value, r] : value.filter(x => x !== r));
  return (
    <>
      <TextInput size="xs" placeholder="Filter regions…" value={q} onChange={e => setQ(e.currentTarget.value)} leftSection={<IconSearch size={14} />} />
      <Box mah={height} mt={6} style={{ overflow: 'auto' }}>
        {list.map(r => (
          <Group key={r || '-'} gap={6} wrap="nowrap" py={2} style={{ opacity: counts.size && !counts.get(r) && !on.has(r) ? 0.6 : 1 }}>
            <Checkbox size="xs" checked={on.has(r)} onChange={e => toggle(r, e.currentTarget.checked)}
              label={r || <i>outside any region</i>} styles={{ root: { flex: 1 } }} />
            <Text fz="xs" c="dimmed">{counts.get(r) || ''}</Text>
          </Group>
        ))}
      </Box>
    </>
  );
}
